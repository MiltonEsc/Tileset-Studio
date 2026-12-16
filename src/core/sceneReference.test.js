import test from 'node:test'
import assert from 'node:assert/strict'
import {referenceColors,sceneReferenceInput} from './sceneReference.js'
import {harmonize} from './referenceTones.js'
import {buildScene} from './sceneBundle.js'
import {applyArtwork} from './sceneArtwork.js'
import {moonPlan} from '../../scripts/moonFixture.mjs'

test('swatches ignore transparent pixels and local mode keeps the image out of the request',()=>{
  const colors=referenceColors([0,0,0,0,10,20,30,255,10,20,30,255,240,2,3,255])
  assert.deepEqual(colors,['#0a141e','#f00203'])
  const data=sceneReferenceInput('night',{mode:'palette',colors})
  assert.equal(data.input,'night')
  assert.ok(data.instructions.includes(colors[1]))
  assert.throws(()=>sceneReferenceInput('night',{mode:'palette',colors,png:'hidden'}))
  assert.throws(()=>sceneReferenceInput('night',{mode:'layout',colors,png:'bad'}))
})
test('color matching keeps lightness ordering and alpha',()=>{
  const bytes=Uint8Array.from([0,50,0,255,0,180,0,255,55,33,12,0])
  harmonize(bytes,['#2d2999','#a1bbef'])
  assert.ok(bytes[2]>0&&bytes[0]<bytes[4]&&bytes[1]<bytes[5])
  assert.deepEqual([...bytes.slice(7)],[255,55,33,12,0])
})
test('reference colors are saved with tilesets and never alter collision data or animated sheets',()=>{
  const a=buildScene(moonPlan,32)
  const b=applyArtwork(buildScene(moonPlan,32),[],['#111144','#ffaadd'])
  assert.deepEqual(a.level.placed_props,b.level.placed_props)
  assert.equal(a.assets[0].pixels,b.assets[0].pixels)
  assert.notEqual(a.assets[1].pixels,b.assets[1].pixels)
  assert.equal(b.level.layers[0].tileset.definition.proceduralParams.referenceColors[1],'#ffaadd')
  assert.throws(()=>applyArtwork(a,[],['invalid']))
})
