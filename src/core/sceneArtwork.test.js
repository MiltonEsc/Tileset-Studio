import test from 'node:test'
import assert from 'node:assert/strict'
import {buildScene} from './sceneBundle.js'
import {moonPlan} from '../../scripts/moonFixture.mjs'
import {platformExample} from './platformExample.js'
import {sheetSlots,applyArtwork,applyTerrainArt,terrainSlots,MAX_PROPS} from './sceneArtwork.js'

test('the sheet keeps motion, links and footprints intact and rejects invalid pixels',()=>{
  const bundle=buildScene(moonPlan,32)
  const ids=sheetSlots(bundle)
  assert.ok(ids.length>4&&ids.length<=MAX_PROPS)
  for(const index of ids)assert.ok(!['portal','cascade'].includes(bundle.assets[index].design))
  const index=ids[0],a=bundle.assets[index]
  const invalid=Buffer.alloc(a.rows*a.cols*32*32*4).toString('base64')
  for(const input of [[{index,pixels:invalid}],[{index,pixels:'a'}],[{index:99,pixels:a.pixels}],null])
    assert.throws(()=>applyArtwork(bundle,input),/Invalid artwork/)
  const pixels=Buffer.from(invalid,'base64')
  for(let i=pixels.length/2;i<pixels.length;i+=4){pixels[i]=i%256;pixels[i+3]=255}
  const before=JSON.stringify(bundle.level)
  applyArtwork(bundle,[{index,pixels:pixels.toString('base64')}])
  assert.equal(a.artSource,'generated')
  assert.equal(JSON.stringify(bundle.level),before)
})
test('the forest seed changes the artwork while keeping native sizes stable',()=>{
  const original=buildScene(platformExample,32)
  const other=buildScene({...platformExample,seed:71},32)
  assert.notEqual(original.assets[0].pixels,other.assets[0].pixels)
  assert.deepEqual(original.assets.map(a=>[a.cols,a.rows]),other.assets.map(a=>[a.cols,a.rows]))
})

test('terrain art swaps a layer look for platform textures, never its grid or water',()=>{
  const bundle=buildScene(platformExample,16)
  const slots=terrainSlots(bundle)
  assert.ok(slots.length>0)
  for(const i of slots)assert.ok(!bundle.level.layers[i].tileset.liquid)
  const tex=Buffer.alloc(16*16*4,255).toString('base64')
  const i=slots[0],grid=bundle.level.layers[i].gridB64
  applyTerrainArt(bundle,[{layer:i,bodyPixels:tex,capPixels:tex}])
  assert.equal(bundle.tilesets[i].definition.mode,'platform')
  assert.equal(bundle.level.layers[i].tileset.definition.mode,'platform')
  assert.equal(bundle.level.layers[i].gridB64,grid)
  const water=bundle.level.layers.findIndex(l=>l.tileset.liquid)
  const holes=Buffer.alloc(16*16*4).toString('base64')
  for(const input of [[{layer:water,bodyPixels:tex}],[{layer:slots[1]??i,bodyPixels:holes}],[{layer:i,bodyPixels:'a'}],{}])
    assert.throws(()=>applyTerrainArt(buildScene(platformExample,16),input),/Invalid terrain art/)
})
