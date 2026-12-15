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


test('top-down walk under a crown, stop at trunk and water',()=>{
  const layer={tileset:{profile:{perspective:'topdown'}},grid:new Uint16Array(25).fill(1)}
  layer.grid[9]=4
  const map=playWorld({width:5,height:5,layers:[layer],placedProps:[{x:1,y:0,assetId:'oak'}]},
    {oak:{cols:3,rows:4,base:1}})
  const p={x:1.5,y:1.5}
  for(let i=0;i<22;i++) advance(map,p,1,0,false)
  assert.ok(p.x>2.4 && p.x<2.6)
  for(let i=0;i<50;i++) advance(map,p,0,1,false)
  assert.ok(p.y<=3 && p.y>2.9)
  assert.ok(!map.fits(4.5,1.75))
})

