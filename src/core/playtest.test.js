import test from 'node:test'
import assert from 'node:assert/strict'
import { meadowProject } from './meadow.js'
import { readLevelLayers } from './materialGrid.js'
import { playWorld, spawn, advance } from './playtest.js'

globalThis.ImageData ??= class {
  constructor(data,width,height) { Object.assign(this,{data,width,height}) }
}
const project=meadowProject(16,4242)
const world=playWorld({...project,layers:readLevelLayers(project)})
test('4242: jump from surface to left platform and land',()=>{
  const p=spawn(world)
  assert.equal(p.y,12)
  for(let i=0;i<180;i++) advance(world,p,i>=34 && i<100?-1:0,0,i===0)
  assert.equal(p.y,8)
  assert.ok(p.grounded && world.fits(p.x,p.y))
})
test('Cave ceiling and walls stop player and allow landing',()=>{
  const p=spawn(world,true)
  for(let i=0;i<200;i++){
    advance(world,p,0,0,i===0)
    assert.ok(p.y>=16.9 && world.fits(p.x,p.y))
  }
  assert.equal(p.y,22)
  for(let i=0;i<300;i++) advance(world,p,-1,0,false)
  assert.ok(p.x>=3.29 && p.x<3.35)
})

