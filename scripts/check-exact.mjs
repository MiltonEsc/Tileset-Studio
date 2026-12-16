import {chromium} from 'playwright'
import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {readLevelLayers} from '../src/core/materialGrid.js'
import {playWorld,spawn} from '../src/core/playtest.js'

const input=process.argv[2]||'docs/art-engine/moon-map.png'
const userSample=!!process.argv[2]
const out=userSample?'node_modules/exact-review':'docs/art-engine'
fs.mkdirSync(out,{recursive:true})
const browser=await chromium.launch()
const email=randomUUID()+'@example.invalid'
try{
  const page=await browser.newPage({baseURL:'http://127.0.0.1:3080',viewport:{width:1600,height:1030}})
  page.setDefaultTimeout(20000)
  const errors=[]
  page.on('pageerror',e=>{console.log(e.message);errors.push(e.message)})
  await page.route('**/api/art',r=>{errors.push('unexpected AI call');return r.abort()})
  const api=page.request
  assert.ok((await api.post('/api/auth/signup',{data:{email,password:randomUUID()}})).ok())
  const click=label=>page.getByText(label,{exact:true}).filter({visible:true}).first().click()
  const open=async()=>{
    await page.goto('/')
    await click('OK')
    if(!await page.locator('.level-workspace:visible').count())await click('Niveles')
    await click('Crear con IA')
  }
  await open()
  const dialog=page.locator('.scene-generator')
  await dialog.locator('input[type=file]').setInputFiles(input)
  const cut=page.locator('.image-cut')
  await cut.waitFor()
  const title=userSample?'Gruta del planeta violeta':'Importación por celdas'
  await page.getByLabel('Nombre del nivel',{exact:true}).fill(title)
  const original=fs.readFileSync(input)
  const w=original.readUInt32BE(16),h=original.readUInt32BE(20)
  const zones=userSample?[[0,3,7,8,'Árbol'],[18,7,6,4,'Arco'],[15,0,8,4,'Planeta'],[7,9,2,2,'Farol']]:[[19,7,3,3,'Portal']]
  for(const [i,[x,y,cols,rows,label]] of zones.entries()){
    await cut.scrollIntoViewIfNeeded()
    const b=await cut.boundingBox()
    const move=(x,y)=>page.mouse.move(b.x+x*64*b.width/w,b.y+y*64*b.height/h)
    await move(x+.3,y+.3);await page.mouse.down()
    await move(x+cols-.3,y+rows-.3);await page.mouse.up()
    await dialog.getByLabel('Prop '+(i+1),{exact:true}).fill(label)
  }
  await dialog.screenshot({path:out+'/exact-input.png'})
  await dialog.getByText(/Importar y guardar/).click()
  await dialog.locator('[role=status]').filter({hasText:'Guardado en tu biblioteca'}).waitFor()
  const [level]=await (await api.get('/api/items/levels')).json()
  const layers=readLevelLayers(level)
  const collision=layers.at(-1)
  console.log('Mask',Array.from(collision.grid,i=>i?'#':'.').join('').match(new RegExp('.{'+level.width+'}','g')))
  console.log('Spawn',spawn(playWorld({...level,layers})))
  assert.equal(level.placed_props.length,zones.length)
  assert.ok(collision.collision&&!collision.visible)
  await dialog.screenshot({path:out+'/exact-result.png'})
  await click('Abrir nivel')
  await page.locator('.level-toolbar-project').filter({hasText:title}).waitFor()
  await page.reload()
  await click('OK')
  if(!await page.locator('.level-workspace:visible').count())await click('Niveles')
  await click('Crear con IA')
  await page.locator('.scene-recent button').filter({hasText:title}).click()
  await page.locator('.level-toolbar-project').filter({hasText:title}).waitFor()
  await page.waitForTimeout(1300)
  await page.screenshot({path:out+'/exact-editor.png',mask:[page.locator('.account-email')],maskColor:'#101827'})
  const menu=page.locator('details:has(.export-popover) summary')
  await menu.click()
  const [download]=await Promise.all([page.waitForEvent('download'),click('PNG image')])
  const exported=fs.readFileSync(await download.path())
  fs.writeFileSync(out+'/exact-export.png',exported)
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
