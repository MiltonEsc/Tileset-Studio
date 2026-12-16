import {validateScene} from './sceneSpec.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {platformFixture,sceneFixture as sample} from '../../scripts/sceneFixture.mjs'
import {buildScene} from './sceneBundle.js'
import {parseScene} from './sceneSpec.js'
import {readLevelLayers} from './materialGrid.js'
import {playWorld,spawn,advance} from './playtest.js'

test('scene data is deterministic and props are reusable with bounded footprints',()=>{
  const plan=parseScene('```json\n'+JSON.stringify(sample)+'\n```')
  const a=buildScene(plan,16)
  assert.deepEqual(a,buildScene(plan,16))
  assert.equal(a.tilesets.length,4)
  assert.equal(a.assets.length,7)
  // The engine never puts top-down props on paths or water; in this crowded map
  // that leaves room for 78 of the requested copies.
  assert.equal(a.level.placed_props.length,78)
  const layersNow=readLevelLayers(a.level)
  for(const p of a.level.placed_props){
    const asset=a.assets[p.assetId]
    for(let y=p.y;y<p.y+asset.rows;y++)for(let x=p.x;x<p.x+asset.cols;x++)
      for(const l of layersNow.slice(1))assert.equal(l.grid[y*48+x],0,'prop on a path or water at '+x+','+y)
  }
  const occupied=new Set()
  for(const prop of a.level.placed_props){
    const asset=a.assets[prop.assetId]
    assert.ok(prop.x>=0&&prop.x+asset.cols<=48&&prop.y>=0&&prop.y+asset.rows<=24)
    for(let y=0;y<asset.rows;y++)for(let x=0;x<asset.cols;x++){
      const key=(prop.y+y)*48+prop.x+x
      assert.ok(!occupied.has(key))
      occupied.add(key)
    }
  }
  const layers=readLevelLayers(a.level)
  const world=playWorld({...a.level,layers,placedProps:a.level.placed_props},a.assets)
  assert.ok(world.top&&world.blocked(35,10)&&!world.blocked(19,14)&&spawn(world))
  assert.equal(layers[3].tileset.definition.biomeId,'g-dirt')
  for(const item of a.assets)assert.equal(Buffer.from(item.pixels,'base64').length,item.cols*item.rows*16*16*4)
})

test('platform scenes place props on solid terrain at each tile size',()=>{
  const plan={...sample,perspective:'platforms',layers:[{...sample.layers[0],biome:'forest',
    regions:[{x:0,y:20,w:48,h:4,shape:'box'},{x:10,y:14,w:10,h:2,shape:'box'}]}]}
  for(const s of [8,16,32,64]){
    const {level,assets}=buildScene(plan,s)
    const layers=readLevelLayers(level)
    const world=playWorld({...level,layers})
    assert.ok(!world.top&&spawn(world))
    for(const p of level.placed_props){
      const asset=assets[p.assetId]
      assert.ok(world.blocked(p.x+Math.floor(asset.cols/2),p.y+asset.rows))
      assert.equal(Buffer.from(asset.pixels,'base64').length,asset.cols*asset.rows*s*s*4)
    }
  }
})

test('invalid scenes never become gallery records',()=>{
  for(const patch of [{seed:-1},{layers:[]},{layers:Array(6).fill(sample.layers[0])},
    {props:[{...sample.props[0],design:'unknown'}]},{props:[{...sample.props[0],count:999}]},
    {props:[{...sample.props[0],design:Array(16).fill('.'.repeat(16))}]},
    {props:[{...sample.props[0],palette:['#abc']}]},{owner:'fake'},
    {layers:[{...sample.layers[0],biome:'__proto__'}]}]){
    assert.throws(()=>buildScene({...sample,...patch},16),/Invalid scene/)
  }
  assert.throws(()=>buildScene(sample,1024))
  assert.throws(()=>parseScene('bad JSON'))
})

test('platform lakes cut through turf, preserve the bed and support intermediate steps',()=>{
  const {level}=buildScene(platformFixture,32)
  const layers=readLevelLayers(level)
  const world=playWorld({...level,layers})
  assert.equal(world.profile.backdrop,'woodland')
  for(let x=18;x<32;x++){
    for(let y=20;y<=22;y++)assert.equal(world.blocked(x,y),false)
    assert.equal(world.blocked(x,23),true)
  }
  assert.ok(world.blocked(20,18)&&world.blocked(25,18))
  assert.ok(world.blocked(17,20)&&world.blocked(32,20))
  assert.ok(spawn(world))
})

test('platform items requested inside dirt find the exposed floor without overlapping',()=>{
  const {level,assets}=buildScene(platformFixture,32)
  const world=playWorld({...level,layers:readLevelLayers(level)})
  assert.ok(level.placed_props.length>=40)
  assert.equal(new Set(level.placed_props.map(p=>p.assetId)).size,assets.length)
  const occupied=new Set()
  for(const {assetId,x,y} of level.placed_props){
    const {cols,rows}=assets[assetId]
    assert.ok(world.blocked(x+Math.floor(cols/2),y+rows))
    for(let j=y;j<y+rows;j++)for(let i=x;i<x+cols;i++){
      assert.ok(!world.blocked(i,j)&&!occupied.has(j*48+i))
      occupied.add(j*48+i)
    }
  }
})

test('the upper route crosses the fixture lake using the actual playtest jump',()=>{
  const {level}=buildScene(platformFixture,32)
  const world=playWorld({...level,layers:readLevelLayers(level)})
  const p=spawn(world)
  for(const [takeoff,landing] of [[7,15],[13,14],[21,14],[28,12],[34,17]]){
    for(let i=0;i<160&&p.x<takeoff-.05;i++)advance(world,p,1,0,false)
    assert.ok(p.grounded)
    for(let i=0;i<200;i++){
      advance(world,p,1,0,i===0)
      if(p.grounded)break
    }
    assert.ok(p.grounded)
    assert.equal(p.y,landing)
  }
  assert.ok(p.x>=42)
})

test('the forest example is editable at every scale and its upper path reaches the clay blocks',async()=>{
  const {platformExample}=await import('./platformExample.js')
  for(const s of [8,16,32,64]){
    const {level,assets,tilesets}=buildScene(platformExample,s)
    assert.equal(level.placed_props.length,20)
    assert.equal(assets.length,6)
    assert.deepEqual(tilesets.map(t=>t.definition.proceduralParams.sideArt),['turf','turf','soil','pool','block'])
    const world=playWorld({...level,layers:readLevelLayers(level)})
    assert.equal(world.profile.backdrop,'night')
    const p=spawn(world)
    for(const [jumpAt,y] of [[6,15],[13,14],[21,14],[28,12],[34,17]]){
      for(let i=0;i<160&&p.x<jumpAt-.05;i++)advance(world,p,1,0,false)
      for(let i=0;i<200;i++){
        advance(world,p,1,0,i===0)
        if(p.grounded)break
      }
      assert.ok(p.grounded)
      assert.equal(p.y,y)
    }
    assert.ok(p.x>=42)
  }
})

test('moonlit forest keeps the route, distributes missing props and anchors the portal',async()=>{
  const {moonPlan}=await import('../../scripts/moonFixture.mjs')
  const {level,assets}=buildScene(moonPlan,32)
  const layers=readLevelLayers(level)
  assert.equal(level.width/level.height,16/9)
  assert.equal(layers[0].tileset.profile.backdrop,'moonforest')
  assert.equal(level.placed_props.length,29)
  assert.equal(new Set(level.placed_props.map(p=>p.assetId)).size,assets.length)
  const portal=level.placed_props.find(p=>assets[p.assetId].name==='portal')
  assert.equal(portal.x,40)
  const world=playWorld({...level,layers})
  for(let x=40;x<44;x++)assert.ok(world.blocked(x,20))
  const fall=level.placed_props.find(p=>assets[p.assetId].name==='Cascada lunar')
  assert.ok(world.blocked(fall.x,fall.y-1))
  assert.ok(layers[1].grid[(fall.y+4)*48+fall.x])
  assert.ok(spawn(world))
})

test('the moon forest player reaches the portal in six jumps',async()=>{
  const {moonPlan}=await import('../../scripts/moonFixture.mjs')
  const {level}=buildScene(moonPlan,32)
  const world=playWorld({...level,layers:readLevelLayers(level)})
  const player=spawn(world)
  for(const x of [2,9,14,21,26,32]){
    for(let i=0;i<150&&player.x<x-.05&&player.grounded;i++)advance(world,player,1,0,false)
    for(let i=0;i<200;i++){
      advance(world,player,player.x>=42?0:1,0,i===0)
      if(player.grounded)break
    }
    assert.ok(player.grounded)
  }
  assert.ok(player.x>=42&&player.x<43)
  assert.equal(player.y,20)
})

test('top-down groups near a path line it, spill out of a small box and never block it',()=>{
  const plan=validateScene({...sample,props:[{...sample.props.find(p=>p.design==='lamp'),count:8,x:0,y:0,w:1,h:2,near:'path'}]})
  const {level,assets}=buildScene(plan,16)
  const [floor,...rest]=readLevelLayers(level)
  const path=new Uint8Array(48*24)
  rest.forEach((l,i)=>{if(!plan.layers[i+1].blocks&&plan.layers[i+1].biome!=='ocean')l.grid.forEach((v,k)=>{if(v)path[k]=1})})
  assert.equal(level.placed_props.length,8)
  for(const p of level.placed_props){
    const a=assets[p.assetId],fx=p.x,fy=p.y+a.rows-1
    let close=false
    for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)if(path[(fy+dy)*48+fx+dx])close=true
    assert.ok(close,'lamp at '+p.x+','+p.y+' is not next to a path')
  }
})
