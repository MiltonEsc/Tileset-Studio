import {chromium} from 'playwright'
import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {readLevelLayers} from '../src/core/materialGrid.js'
import {playWorld,spawn} from '../src/core/playtest.js'

const auto=process.argv.includes('--auto')
const file=process.argv.slice(2).find(arg=>!arg.startsWith('--'))
const input=file||'docs/art-engine/moon-map.png'
const userSample=!!file
const out=userSample?'node_modules/exact-review':'docs/art-engine'
fs.mkdirSync(out,{recursive:true})
const browser=await chromium.launch()
const email=randomUUID()+'@example.invalid'
try{
  const page=await browser.newPage({baseURL:'http://127.0.0.1:3080',viewport:{width:1600,height:1030}})
  page.setDefaultTimeout(20000)
  const errors=[]
  page.on('pageerror',e=>{console.log(e.message);errors.push(e.message)})
  const calls=[]
  await page.route('**/api/art',r=>{
    if(!auto){errors.push('unexpected AI call');return r.abort()}
    const body=r.request().postDataJSON()
    calls.push(body.kind)
    if(userSample){
      const cached=JSON.parse(fs.readFileSync(out+'/'+(body.inventory?'inventory':'plate')+'.json','utf8'))
      return r.fulfill({json:cached})
    }
    const rect=(kind,l,t,r,b)=>({kind,outline:[{x:l,y:t},{x:r,y:t},{x:r,y:b},{x:l,y:b}]})
    const inventory={
      objects:[{label:'Portal',left:828,top:560,right:925,bottom:739},
        {label:'Tree',left:351,top:585,right:467,bottom:851}],
      terrain:[rect('ground',792,740,917,925),rect('platform',710,667,790,740),rect('water',730,890,780,960)],
      particles:[{x:462,y:462,color:'#ff99bb'}]
    }
    if(body.inventory&&body.reference.png)return r.fulfill({json:{inventory}})
    if(body.kind==='edit'&&body.image)return r.fulfill({json:{image:fs.readFileSync('docs/art-engine/seg-background.png','base64')}})
    errors.push('bad request')
    return r.abort()
  })
  const api=page.request
  assert.ok((await api.post('/api/auth/signup',{data:{email,password:randomUUID()}})).ok())
  const click=label=>page.getByText(label,{exact:true}).filter({visible:true}).first().click()
  const open=async()=>{
    await page.goto('/')
    await click('Crear proyecto')
    if(!await page.locator('.level-workspace:visible').count())await click('Niveles')
    await click('Crear con IA')
  }
  await open()
  const dialog=page.locator('.scene-generator')
  await dialog.locator('input[type=file]').setInputFiles(input)
  const title=auto?input.split(/[\\/]/).at(-1).replace(/\.[^.]+$/,'')+' - Capas':userSample?'Gruta del planeta violeta':'Importaci\u00f3n por celdas'
  const original=fs.readFileSync(input)
  const w=original.readUInt32BE(16),h=original.readUInt32BE(20)
  let zones
  if(auto){
    await dialog.getByText(/Reconstruir y guardar/).click()
  }else{
    await dialog.locator('.reference-card select').selectOption('exact')
    const cut=page.locator('.image-cut')
    await cut.waitFor()
    await page.getByLabel('Nombre del nivel',{exact:true}).fill(title)
    zones=userSample?[[1,217,424,694,'\u00c1rbol',16],[1191,450,1493,694,'Arco',20],
      [995,39,1427,256,'Planeta',14],[486,586,540,694,'Farol',22]]:
      [[.828*w,.56*h,.925*w,.739*h,'Portal',16]]
    for(const [i,[x,y,right,bottom,label,contrast]] of zones.entries()){
      await cut.scrollIntoViewIfNeeded()
      const b=await cut.boundingBox()
      const move=(x,y)=>page.mouse.move(b.x+(x+.5)*b.width/w,b.y+(y+.5)*b.height/h)
      await move(x,y);await page.mouse.down()
      await move(right-1,bottom-1);await page.mouse.up()
      await dialog.locator('input[type=range]').last().fill(String(contrast))
      await dialog.getByLabel('Prop '+(i+1),{exact:true}).fill(label)
    }
    for(const [label,key] of [['Solo objetos','objects'],['Fondo reconstruido','background']]){
      await click(label)
      await cut.locator('canvas[data-view="'+key+'"]').waitFor()
      const data=await cut.locator('canvas').evaluate(el=>el.toDataURL().split(',')[1])
      fs.writeFileSync(out+(auto?'/auto-':'/seg-')+''+key+'.png',Buffer.from(data,'base64'))
    }
    // Composite the preview planes off their original anchors to expose seams.
    const moved=await cut.locator('canvas').evaluate(async (canvas,url)=>{
      const ctx=canvas.getContext('2d')
      const image=new Image()
      image.src='data:image/png;base64,'+url
      await image.decode()
      const bg=ctx.getImageData(0,0,canvas.width,canvas.height).data
      if(!bg.every((v,i)=>i%4!==3||v===255))throw Error('Unexpected background holes')
      const copy=canvas.cloneNode()
      const draw=copy.getContext('2d')
      draw.drawImage(canvas,0,0)
      draw.drawImage(image,64,-32)
      return copy.toDataURL().split(',')[1]
    },fs.readFileSync(out+(auto?'/auto-':'/seg-')+'objects.png','base64'))
    fs.writeFileSync(out+(auto?'/auto-':'/seg-')+'moved.png',Buffer.from(moved,'base64'))
    await click('Original')
    await dialog.getByText(/Importar y guardar/).click()
  }
  await dialog.locator('[role=status]').filter({hasText:'Guardado en tu biblioteca'}).waitFor()
  const [level]=await (await api.get('/api/items/levels')).json()
  const layers=readLevelLayers(level)
  const collision=layers.at(-1)
  console.log('Mask',Array.from(collision.grid,i=>i?'#':'.').join('').match(new RegExp('.{'+level.width+'}','g')))
  console.log('Spawn',spawn(playWorld({...level,layers})))
  if(auto){
    assert.deepEqual(calls,['text','edit'])
    assert.ok(level.placed_props.length>=2)
    const particles=level.layers[0].tileset.profile.particles
    console.log('Saved props, particles, layers',level.placed_props.length,particles.length,layers.length)
    assert.ok(particles.length)
    for(const name of ['Fondo','Agua','Suelo','Plataformas'])assert.ok(layers.some(l=>l.name.startsWith(name)))
  }else assert.equal(level.placed_props.length,zones.length)
  assert.ok(collision.collision&&!collision.visible)
  await dialog.screenshot({path:out+(auto?'/auto-':'/seg-')+'result.png'})
  await click(auto?'Usar como base':'Abrir nivel')
  await page.locator('.level-toolbar-project').filter({hasText:auto?'Copia de '+title:title}).waitFor()
  if(auto){
    await click('Pausar part\u00edculas')
    await click('Animar part\u00edculas')
  }
  await page.reload()
  await click('Crear proyecto')
  if(!await page.locator('.level-workspace:visible').count())await click('Niveles')
  await click('Crear con IA')
  await page.locator('.scene-recent button').filter({hasText:title}).click()
  await page.locator('.level-toolbar-project').filter({hasText:title}).waitFor()
  await page.waitForTimeout(1300)
  await page.screenshot({path:out+(auto?'/auto-':'/seg-')+'editor.png',mask:[page.locator('.account-email')],maskColor:'#101827'})
  const menu=page.locator('details:has(.export-popover) summary')
  await menu.click()
  const [download]=await Promise.all([page.waitForEvent('download'),click('PNG image')])
  const exported=fs.readFileSync(await download.path())
  fs.writeFileSync(out+(auto?'/auto-':'/seg-')+'export.png',exported)
  const mismatches=await page.evaluate(async urls=>{
    const buffers=await Promise.all(urls.map(async url=>{
      const im=new Image();im.src='data:image/png;base64,'+url;await im.decode()
      const c=document.createElement('canvas')
      c.width=im.width;c.height=im.height
      const ctx=c.getContext('2d')
      ctx.drawImage(im,0,0)
      return ctx.getImageData(0,0,im.width,im.height).data
    }))
    const [a,b]=buffers
    if(a.length!==b.length)return -1
    let bad=0
    for(let i=0;i<a.length;i+=4)if(a[i]!==b[i]||a[i+1]!==b[i+1]||a[i+2]!==b[i+2]||a[i+3]!==b[i+3])bad++
    return bad
  },[original,exported].map(f=>f.toString('base64')))
  console.log('Different pixels',mismatches,'of',w*h)
  assert.equal(mismatches,0)
  assert.deepEqual(errors,[])
}finally{
  await browser.close()
  execFileSync('docker',['compose','exec','-T','db','psql','-U','postgres','-d','studio','-c',"delete from accounts where email='"+email+"'"])
}
