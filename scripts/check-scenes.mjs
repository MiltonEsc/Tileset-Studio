import {moonPlan} from './moonFixture.mjs'
import {chromium,request} from 'playwright'
import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {unzipSync} from 'fflate'
import {sceneFixture,platformFixture} from './sceneFixture.mjs'

const example=process.argv.includes('--forest')
const moon=process.argv.includes('--moon')
const platform=moon||example||process.argv.includes('--platform')
const prefix=moon?'moon':example?'forest':platform?(process.argv.includes('--before')?'platform-before':'platform'):'scene'
const baseURL='http://127.0.0.1:3080'
const browser=await chromium.launch()
const other=await request.newContext({baseURL})
const password=randomUUID(),email=randomUUID()+'@example.invalid',second=randomUUID()+'@example.invalid'
try{
  const page=await browser.newPage({baseURL,viewport:{width:1440,height:900}})
  const api=page.request,errors=[]
  page.setDefaultTimeout(6500)
  page.on('pageerror',e=>{console.log(e.message);errors.push(e.message)})
  let calls=0,saves=0
  await page.route('**/api/art',route=>{
    const body=route.request().postDataJSON()
    assert.equal(body.scene,true)
    assert.equal(body.kind,'text')
    return route.fulfill({json:{text:++calls===1?'{}':JSON.stringify(moon?moonPlan:platform?platformFixture:sceneFixture)}})
  })
  await page.route('**/api/scenes',async route=>{
    const res=await route.fetch()
    console.log('Scene save',res.status())
    if(++saves===1)return route.fulfill({status:503,json:{}})
    return route.fulfill({response:res})
  })
  assert.equal((await api.post('/api/scenes',{data:{}})).status(),401)
  for(const [ctx,account] of [[api,email],[other,second]]){
    assert.ok((await ctx.post('/api/auth/signup',{data:{email:account,password}})).ok())
  }
  const list=async(kind,ctx=api)=>(await ctx.get('/api/items/'+kind)).json()
  const click=text=>page.getByText(text,{exact:true}).filter({visible:true}).first().click()
  const shot=async name=>{
    await page.waitForTimeout(600)
    await page.screenshot({path:'docs/art-engine/'+prefix+'-'+name+'.png',maskColor:'#101827',mask:[page.locator('.account-email')]})
  }
  await page.goto('/')
  await click('Crear proyecto')
  await click('Niveles')
  await click('Crear con IA')
  if(example)await click('Crear bosque de plataformas (gratis)')
  else{
    await click('Usar ejemplo')
    if(!platform)await shot('input')
    await click('Generar y guardar')
    await page.locator('.scene-generator [role=alert]').waitFor()
    assert.equal((await list('levels')).length,0)
    await click('Generar y guardar')
  }
  await click('Reintentar guardado')
  await page.locator('.scene-generator [role=status]').filter({hasText:'Guardado en tu biblioteca'}).waitFor()
  assert.equal(calls,example?0:2)
  assert.equal(saves,2)
  const [levels,assets,tiles]=await Promise.all(['levels','assets','tilesets'].map(k=>list(k)))
  assert.deepEqual([levels.length,assets.length,tiles.length],[1,moon?10:example?6:7,moon?3:example?5:4])
  const level=levels[0]
  assert.ok(level.placed_props.length>(platform?0:50))
  assert.ok(level.placed_props.every(p=>assets.some(a=>a.id===p.assetId)))
  assert.ok(level.layers.every(l=>tiles.some(t=>t.id===l.tileset.savedId)))
  for(const kind of ['levels','assets','tilesets'])assert.equal((await list(kind,other)).length,0)
  const motionCheck=async selector=>{
    const el=page.locator(selector)
    await el.waitFor({state:'visible'})
    const read=()=>el.evaluate(c=>c.toDataURL())
    const a=await read()
    await page.waitForTimeout(340)
    assert.ok(a!==await read(),'motion stopped in '+selector)
  }
  if(moon){
    assert.ok(level.layers[0].tileset.profile.backgroundPng.startsWith('iVBOR'))
    await motionCheck('.scene-stack .scene-motion')
  }
  if(!platform||moon)await shot('saved')
  const preview=await page.locator('.scene-image').evaluate(el=>el.toDataURL())
  fs.writeFileSync('docs/art-engine/'+prefix+'-map.png',Buffer.from(preview.split(',')[1],'base64'))
  await click('Abrir nivel')
  await page.locator('.level-toolbar-project').filter({hasText:level.name}).waitFor()
  if(moon){
    await motionCheck('.level-canvas-wrapper .scene-motion')
    const [background]=await Promise.all([page.waitForEvent('download'),click('Fondo PNG')])
    const data=fs.readFileSync(await background.path())
    assert.equal(data.readUInt32BE(16),1536)
    assert.equal(data.readUInt32BE(20),864)
    fs.writeFileSync('docs/art-engine/moon-background.png',data)
    await click('Pausar')
    await page.getByText('Animar',{exact:true}).filter({visible:true}).first().waitFor()
    const image=()=>page.locator('.level-canvas-wrapper .scene-motion').evaluate(c=>c.toDataURL())
    const paused=await image()
    await page.waitForTimeout(260)
    assert.ok(paused===await image())
    await page.keyboard.press('Control+z')
    await motionCheck('.level-canvas-wrapper .scene-motion')
  }
  await shot('editor')
  assert.equal(await page.locator('.scene-picks button').count(),moon?10:example?6:7)
  const download=async label=>{
    const menu=page.locator('details:has(.export-popover) summary')
    if(!await page.locator('.export-popover').isVisible())await menu.click()
    const [file]=await Promise.all([page.waitForEvent('download',{timeout:18000}),click(label)]).catch(async e=>{
      console.log(await page.locator('.export-popover').innerText())
      throw e
    })
    const bytes=fs.readFileSync(await file.path())
    if(await page.locator('.export-popover').isVisible())await menu.click()
    return bytes
  }
  const project=JSON.parse(await download('Project JSON'))
  assert.deepEqual(project.placed_props,level.placed_props)
  const zip=unzipSync(await download('Paquete ZIP'))
  const manifest=JSON.parse(Buffer.from(zip['manifest.json']))
  assert.equal(manifest.tilesets.length,moon?3:example?5:4)
  assert.equal(manifest.props.length,project.placed_props.length)
  if(!prefix.endsWith('before'))assert.equal(manifest.objectAtlas.crops.length,moon?10:example?6:7)
  if(moon){
    assert.equal(manifest.motion.length,2)
    assert.ok(zip['portal.png']&&zip['cascade.png'])
    assert.ok(manifest.motion.every(m=>m.frameCount===24&&m.frameMs===80))
  }
  if(platform&&!prefix.endsWith('before')){
    assert.ok(level.placed_props.length>=(moon?24:example?20:40))
    assert.ok(zip['background.png'].length>100)
    assert.equal(JSON.parse(Buffer.from(zip['level.tmj'])).layers[0].image,'background.png')
    await click('Probar')
    await page.locator('.play-actor').waitFor()
    if(moon)await motionCheck('.level-canvas-wrapper .scene-motion')
    await shot('play')
    await page.keyboard.press('Escape')
  }
  await page.reload()
  await click('Crear proyecto')
  if(!await page.locator('.level-workspace:visible').count())await click('Niveles')
  await click('Crear con IA')
  await page.locator('.scene-recent button').filter({hasText:level.name}).first().click()
  await page.locator('.level-toolbar-project').filter({hasText:level.name}).waitFor()
  assert.deepEqual(JSON.parse(await download('Project JSON')).placed_props,project.placed_props)
  if(moon)await motionCheck('.level-canvas-wrapper .scene-motion')
  assert.deepEqual(errors,[])
  console.log('Scene OK',level.placed_props.length,'props, PNG preview, ZIP, retry, reload, isolation')
}finally{
  await browser.close()
  await other.dispose()
  execFileSync('docker',['compose','exec','-T','db','psql','-U','postgres','-d','studio','-c',"delete from accounts where email in ('"+email+"','"+second+"')"])
}
