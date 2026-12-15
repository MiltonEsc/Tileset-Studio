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
}
