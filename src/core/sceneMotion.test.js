import test from 'node:test'
import assert from 'node:assert/strict'
import {frameCount,motionKind} from './sceneMotion.js'
import {moonProp} from './moonProps.js'

test('the portal and waterfall have distinct, looping animation frames',()=>{
  for(const kind of ['portal','cascade']){
    const pixels=i=>Buffer.from(moonProp(kind,16,i).pixels)
    const frames=Array.from({length:frameCount},(_,i)=>pixels(i).toString('base64'))
    assert.equal(new Set(frames).size,frameCount)
    assert.ok(pixels(0).equals(pixels(frameCount)))
  }
})

test('older moon scene assets use their footprint and name to select motion',()=>{
  assert.equal(motionKind({name:'Cascada lunar',cols:2,rows:4}),'cascade')
  assert.equal(motionKind({name:'portal',cols:4,rows:5}),'portal')
  assert.equal(motionKind({name:'portal',cols:1,rows:1}),null)
  assert.equal(motionKind({name:'Renamed',design:'lamp'}),'lamp')
})
