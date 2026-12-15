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

  await start('retro')
  const retro=await save()
  await png('orchard')
  await click('Bolsillo')
  await shot('preview')
  assert.deepEqual(await save(),retro)
  await click('Cancelar')
  await click('Bolsillo')
  await click('Aplicar paleta')
  await roundtrip('retro')
  const chosen=(await save()).layers[0].tileset.profile.palette
  assert.equal(chosen.length,8)
  const tiled=await fs.readFile(await download('Tiled (.tmj)'))
  await fs.writeFile('docs/visual/profiles-atlas.png',tiled)
  const result=await page.evaluate(async ([encoded,allowed])=>{
    const img=new Image()
    img.src='data:image/png;base64,'+encoded
    await img.decode()
    const c=document.createElement('canvas')
    c.width=img.width;c.height=img.height
    const ctx=c.getContext('2d')
    ctx.drawImage(img,0,0)
    const bytes=ctx.getImageData(0,0,c.width,c.height).data
    const colors=new Set(allowed.map(h=>parseInt(h.slice(1),16)))
    let invalid=0,empty=0
    for(let i=0;i<bytes.length;i+=4){
      if(!bytes[i+3]) empty++
      else if(!colors.has((bytes[i]<<16)|(bytes[i+1]<<8)|bytes[i+2])) invalid++
    }
    return {invalid,empty}
  },[tiled.toString('base64'),chosen])
  assert.equal(result.invalid,0)
  assert.ok(result.empty>0)
  await click('Hierba alta')
  const box=await page.locator('.level-canvas-wrapper').first().boundingBox()
  await page.mouse.move(box.x+16*5+8,box.y+16*15+8)
  await page.mouse.down()
  await page.mouse.move(box.x+16*10+8,box.y+16*15+8,{steps:12})
  await page.mouse.up()
  assert.equal((await save()).placed_props.length,retro.placed_props.length+6)
  await click('Deshacer')
  await click('Probar')
  await shot('village')
  await page.keyboard.press('Escape')
  console.log('Retro palette, brush and Tiled atlas OK',result)
}
