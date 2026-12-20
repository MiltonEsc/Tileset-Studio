import assert from 'node:assert/strict'
import fs from 'node:fs'
import {unzipSync} from 'fflate'
import {sceneProject} from '../src/core/scenes.js'
import {encodeGrid,decodeGrid} from '../src/core/materialGrid.js'

export async function reviewPackage({page,click,menu,openFile,download,shot}) {
  const project=sceneProject('rural',16,4242)
  const layer=project.layers[0]
  const grid=decodeGrid(layer,project.width*project.height)
  grid[0]=grid[grid.length-1]=5
  const stone=process.argv.includes('--stone')
  if(stone)grid[1]=6
  Object.assign(layer,encodeGrid(grid))
  layer.tileset.definition.animationFrames=3
  Object.assign(project.placed_props[0],{flipX:true})
  const path='docs/fixtures/pattern.json'
  if(!stone)fs.writeFileSync(path,JSON.stringify(project))
  await click('Crear proyecto')
  await click('Niveles')
  await openFile('docs/fixtures/objects.json')
  await menu()
  await page.locator('.export-popover [role=alert]').waitFor()
  assert.ok(await page.getByText('Paquete ZIP').isDisabled())
  await page.keyboard.press('Escape')
  await openFile(stone?{name:'stone.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(project))}:path)
  if(!stone)await shot('pattern')
  await menu()
  if(!stone)await shot('export')
  const zip=fs.readFileSync(await download('Paquete ZIP'))
  const files=unzipSync(zip)
  const read=name=>JSON.parse(Buffer.from(files[name]))
  const m=read('manifest.json'),map=read(m.tiled),level=read(m.level)
  console.log(m.tilesets,m.props.length,m.colliders.length)
  for(const name of [...m.files,m.godot,m.unity,'level_animation.gd']){
    assert.match(name,/^[\w.-]+$/)
    assert.ok(files[name]?.length)
  }
  for(const ts of map.tilesets){
    const img=Buffer.from(files[ts.image])
    assert.equal(img.readUInt32BE(16),ts.imagewidth)
    assert.equal(img.readUInt32BE(20),ts.imageheight)
    for(const t of ts.tiles||[]) for(const f of t.animation) assert.ok(f.tileid<ts.tilecount && f.duration>0)
  }
  assert.ok(map.tilesets[0].tiles?.length)
  assert.ok(m.colliders.length)
  if(stone)assert.ok(level.layers[0].data[1]>=48)
  for(const [i,l] of level.layers.entries()){
    const ts=map.tilesets[l.tileset]
    assert.equal(l.data.length,grid.length)
    assert.ok(l.data[0]>=0 && l.data.at(-1)>=0)
    l.data.forEach((v,j)=>{
      assert.ok(v<ts.tilecount)
      assert.equal(map.layers[i].data[j],v<0?0:ts.firstgid+v)
    })
  }
  assert.ok(files[m.objectAtlas.image])
  const props=map.layers.find(l=>l.name==='props').objects
  assert.ok(props[0].gid>>>31)
  level.props.forEach((p,i)=>{
    const c=m.objectAtlas.crops[p.crop]
    assert.equal(c.asset,p.asset)
    assert.equal(props[i].gid&0xfffffff,map.tilesets.at(-1).firstgid+p.crop)
    assert.ok(c.left+c.width<=m.objectAtlas.width && c.top+c.height<=m.objectAtlas.height)
  })
  const dir='node_modules/level-check/'
  fs.mkdirSync(dir,{recursive:true})
  for(const [name,data] of Object.entries(files)){
    assert.match(name,/^[\w-]+\.\w+$/)
    fs.writeFileSync(dir+name,data)
  }
  fs.writeFileSync(dir+'project.godot','config_version=5\n[application]\nconfig/name="Package check"\n')
  fs.copyFileSync('scripts/verify.gd',dir+'verify.gd')
  if(!stone)fs.writeFileSync('docs/fixtures/pattern.zip',zip)
}
