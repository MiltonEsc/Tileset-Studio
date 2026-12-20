import {chromium} from 'playwright'
import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {moonPlan} from './moonFixture.mjs'
import {platformExample} from '../src/core/platformExample.js'
import {buildScene} from '../src/core/sceneBundle.js'
import {handle} from '../server/art.js'

const browser=await chromium.launch()
const email=randomUUID()+'@example.invalid'
const baseURL='http://127.0.0.1:3080'
try{
  const page=await browser.newPage({baseURL,viewport:{width:1440,height:960}})
  page.setDefaultTimeout(12000)
  const errors=[],requests=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('dialog',d=>d.accept())
  const api=page.request
  assert.ok((await api.post('/api/auth/signup',{data:{email,password:randomUUID()}})).ok())
  const list=async k=>(await api.get('/api/items/'+k)).json()
  const click=label=>page.getByText(label,{exact:true}).filter({visible:true}).first().click()
  await page.goto('/')
  await click('Crear proyecto')
  await click('Niveles')
  await click('Crear con IA')
  const modal=page.locator('.scene-generator')
  const shot=async name=>modal.screenshot({path:'docs/art-engine/reference-'+name+'.png'})
  const native=buildScene(moonPlan,32)
  const forest=buildScene(platformExample,32)
  // Simulate the provider with isolated original test sprites, including one broken cell.
  const sheet=await page.evaluate(assets=>{
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=1024
    const ctx=canvas.getContext('2d')
    ctx.imageSmoothingEnabled=false
    ctx.fillStyle='#ff00ff'
    ctx.fillRect(0,0,1024,1024)
    assets.forEach((a,i)=>{
      const c=document.createElement('canvas')
      c.width=a.cols*32;c.height=a.rows*32
      const pixels=Uint8ClampedArray.from(atob(a.pixels),c=>c.charCodeAt(0))
      c.getContext('2d').putImageData(new ImageData(pixels,c.width,c.height),0,0)
      const scale=410/Math.max(c.width,c.height)
      ctx.drawImage(c,i%2*512+256-c.width*scale/2,(i>>1)*512+256-c.height*scale/2,c.width*scale,c.height*scale)
    })
    return canvas.toDataURL().split(',')[1]
  },[forest.assets[0],forest.assets[1],forest.assets[2]])
  writeFileSync('docs/art-engine/reference-sheet.png',Buffer.from(sheet,'base64'))
  await page.route('**/api/art',async route=>{
    const body=route.request().postDataJSON()
    const result=await handle(new Request(baseURL,{method:'POST',headers:{authorization:'Bearer fake'},body:JSON.stringify(body)}),{
      key:'fake',auth:()=>({id:'fixture'}),charge:async()=>true,
      send:async(url,options)=>{
        requests.push(JSON.parse(options.body))
        return Response.json(url.endsWith('responses')?{status:'completed',output:[{content:[
          {type:'output_text',text:JSON.stringify(moonPlan)}]}]}:{data:[{b64_json:sheet}]})
      },
    })
    await route.fulfill({status:result.status,json:await result.json()})
  })
  const file=modal.locator('input[type=file]')
  await file.setInputFiles({name:'bad.png',mimeType:'image/png',buffer:Buffer.from('bad')})
  await modal.locator('[role=alert]').waitFor()
  assert.equal(requests.length,0)
  const ref='docs/art-engine/moon-map.png'
  await file.setInputFiles(ref)
  await modal.locator('.reference-card img').waitFor()
  assert.ok(await modal.locator('.reference-swatches span').count()>3)
  await modal.locator('.reference-card select').selectOption('layout')
  await modal.locator('.scene-originals input').check()
  await shot('input')
  await click('Generar y guardar')
  const saved=()=>modal.locator('[role=status]').filter({hasText:'Guardado en tu biblioteca'}).waitFor()
  await saved()
  assert.equal(requests.length,2)
  const image=requests[0].input[0].content[1].image_url
  assert.ok(image.startsWith('data:image/png;base64,'))
  assert.equal(Buffer.from(image.split(',')[1],'base64').readUInt32BE(16),1024)
  assert.equal(requests[1].n,1)
  assert.match(await modal.locator('.scene-result').innerText(),/3\/4/)
  const [level]=await list('levels'),assets=await list('assets')
  assert.equal(assets.filter(a=>a.artSource==='generated').length,3)
  assert.ok(!JSON.stringify(level).includes(image.slice(30,330)))
  assert.ok(level.placed_props.every(p=>assets.some(a=>a.id===p.assetId)))
  const retained=assets.find(a=>a.name===native.assets[4].name)
  assert.ok(!retained.artSource)
  assert.equal(retained.design,'mushroom')
  assert.equal(level.layers[0].tileset.profile.referenceColors.length,8)
  await shot('result')
  await click('Otra escena')
  await file.setInputFiles(ref)
  await modal.locator('.reference-card select').selectOption('palette')
  await modal.locator('textarea').fill('Bosque nocturno con setas y rocas.')
  await click('Generar y guardar')
  await saved()
  assert.equal(requests.length,3)
  assert.equal(typeof requests[2].input,'string')
  assert.ok(!JSON.stringify(requests[2]).includes('base64'))
  assert.match(requests[2].instructions,/reference colors/)
  assert.equal((await list('levels')).length,2)
  await click('Abrir nivel')
  await page.reload()
  await click('Crear proyecto')
  if(!await page.locator('.level-workspace:visible').count())await click('Niveles')
  await click('Crear con IA')
  await modal.locator('.scene-recent button').last().click()
  await page.locator('.scene-picks button').nth(9).waitFor()
  assert.deepEqual(errors,[])
  console.log('Reference OK: invalid file, vision, local palette, 3/4 sheet, fallback, reload')
}finally{
  await browser.close()
  execFileSync('docker',['compose','exec','-T','db','psql','-U','postgres','-d','studio','-c',"delete from accounts where email='"+email+"'"])
}
