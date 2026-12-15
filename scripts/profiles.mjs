import assert from 'node:assert/strict'
import fs from 'node:fs/promises'

export async function profiles({page,select,create,click,shot,save,download,openFile}) {
  const actor=page.locator('.play-actor')
  const position=async()=> (await actor.getAttribute('data-position')).split(',').map(Number)
  await select(4242)
  await create()
  await click('Probar')
  await shot('side')
  assert.deepEqual(await position(),[11.5,12])
  await page.keyboard.press('Space')
  await page.waitForFunction(()=>Number(document.querySelector('.play-actor').dataset.position.split(',')[1])<9.5)
  await page.keyboard.down('ArrowLeft')
  await page.waitForFunction(()=>parseFloat(document.querySelector('.play-actor').dataset.position)<9)
  await page.keyboard.up('ArrowLeft')
  await shot('jump')
  assert.equal((await position())[1],8)
  await page.keyboard.press('c')
  await shot('cave')
  assert.deepEqual(await position(),[10.5,22])
  await page.keyboard.press('Escape')
  console.log('Meadow jump and cave OK')

  const start=async id=>{
    await page.locator('.project-new-btn').click()
    await page.locator('.project-modal select').selectOption(id)
    await click('Crear escena')
    await page.waitForTimeout(800)
  }
  const cell=(x,y,size=18)=>page.locator('.level-canvas-wrapper').first().click({position:{x:x*size+size/2,y:y*size+size/2}})
  const png=async name=>{
    const bytes=await fs.readFile(await download('PNG image'))
    if(name) await fs.writeFile('docs/visual/profiles-'+name+'.png',bytes)
    return bytes
  }
  const roundtrip=async name=>{
    const before=await save()
    const file=await download('Project JSON')
    const image=await png(name)
    await openFile(file)
    assert.deepEqual(await save(),before)
    assert.ok(image.equals(await png()))
  }
  await start('rural')
  await shot('farm')
  await roundtrip('rural')
  await click('Roble')
  await cell(26,10)
  assert.equal((await save()).placed_props.at(-1).assetId,'studio.v1.oak')
  await click('Probar')
  await page.keyboard.down('ArrowRight')
  await page.waitForFunction(()=>parseFloat(document.querySelector('.play-actor').dataset.position)>27.1)
  await page.keyboard.up('ArrowRight')
  await shot('canopy')
  await page.keyboard.down('ArrowDown')
  await page.waitForTimeout(350)
  await page.keyboard.up('ArrowDown')
  assert.ok((await position())[1]<=13.01)
  await page.keyboard.press('Escape')
  console.log('Rural assets and canopy OK')
}
