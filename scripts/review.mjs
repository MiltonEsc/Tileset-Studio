import {chromium} from 'playwright'
const browser = await chromium.launch()
console.log(browser.version())
const page = await browser.newPage({viewport:{width:1600,height:960},locale:'en-US'})
await page.route('**/*', r=>r.request().url().startsWith('http://127.0.0.1:3000/')?r.continue():r.abort())
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
await page.goto('http://127.0.0.1:3000/')
const shot = async name=>{
  await page.waitForTimeout(900)
  await page.screenshot({path:'docs/visual/'+process.argv[2]+'-'+name+'.png'})
}
const click = text=>page.getByText(text,{exact:true}).first().click({timeout:4000})
const menu=()=>page.locator('details:has(.export-popover) summary').click({timeout:5000})
async function openFile(path){
  await menu()
  await page.locator('.level-import-action input').setInputFiles(path)
  await click('Import level')
  await page.waitForTimeout(700)
  if (await page.locator('.export-popover').isVisible()) await menu()
}
await page.locator('.project-modal input').first().fill('Demo')
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
page.setDefaultTimeout(6000)
const select = async seed=>{
  await page.locator('.project-modal select').selectOption('meadow')
  await page.locator('[inputmode=numeric]').last().fill(String(seed))
}
const create = async ()=>{
  await click('Crear pradera')
  await page.locator('.level-canvas-wrapper').first().waitFor()
  await page.waitForTimeout(800)
}
async function download(label){
  if (!(await page.locator('.export-popover').isVisible())) await menu()
  const wait=page.waitForEvent('download')
  await click(label)
  const file=await wait
  if (await page.locator('.export-popover').isVisible()) await menu()
  return file.path()
}
const save=async()=>JSON.parse(await fs.readFile(await download('Project JSON')))
const paint=()=>page.locator('.level-canvas-wrapper').first().click({position:{x:405,y:45}})
if (process.argv[2] === 'before') {
  await shot('editor')
  await click('OK')
  await click('Niveles')
  await openFile('docs/fixtures/autotile.json')
  await shot('level')
  await menu()
  await shot('export')

} else {
  await select(4242)
  const preview = await page.locator('.project-preview').evaluate(c=>c.toDataURL())
  await shot('editor')
  await create()
  await shot('level')
  await menu()
  await shot('export')
  await menu()
  const base=await save()
  assert.equal(base.layers[0].tileset.profile.seed,4242)
  await paint()
  assert.notEqual((await save()).layers[0].gridB64,base.layers[0].gridB64)
  await click('Deshacer')
  assert.deepEqual(await save(),base)
  await page.locator('.project-new-btn').click()
  await select(4243)
  await click('Cancelar')
  assert.deepEqual(await save(),base)
  const path=await download('Project JSON')
  await page.reload()
  await click('OK')
  await click('Niveles')
  await openFile(path)
  assert.deepEqual(await save(),base)
  const png=await fs.readFile(await download('PNG image'))
  assert.equal(png.readUInt32BE(16),1536)
  assert.equal(png.readUInt32BE(20),768)
  const samePixels = await page.evaluate(async sources=>{
    const hashes = await Promise.all(sources.map(async src=>{
      const img=new Image()
      img.src=src
      await img.decode()
      const canvas=document.createElement('canvas')
      canvas.width=img.width
      canvas.height=img.height
      const ctx=canvas.getContext('2d')
      ctx.drawImage(img,0,0)
      const rgba=ctx.getImageData(0,0,img.width,img.height).data
      return String(new Uint8Array(await crypto.subtle.digest('SHA-256',rgba)))
    }))
    return hashes[0]===hashes[1]
  },[preview,'data:image/png;base64,'+png.toString('base64')])
  assert.ok(samePixels,'Preview and exported RGBA must match')
  await fs.writeFile('docs/visual/meadow.png',png)
  console.log('paint undo cancel reload PNG OK')

  for (const kind of ['manual','animation','objects','autotile']) {
    const fixture='docs/fixtures/'+kind+'.json'
    await openFile(fixture)
    const original=JSON.parse(await fs.readFile(fixture))
    const loaded=await save()
    assert.deepEqual(loaded.placed_props,original.placed_props)
    for(const key of ['gridB64','manualTilesB64','tileset','kind'])
      assert.deepEqual(loaded.layers[0][key],original.layers[0][key])
    await paint()
    const edited=await save()
    assert.notDeepEqual(edited,loaded)
    await openFile(await download('Project JSON'))
    assert.deepEqual(await save(),edited)
    console.log(kind,'round trip OK')
  }
}
await browser.close()
assert.deepEqual(errors,[])
