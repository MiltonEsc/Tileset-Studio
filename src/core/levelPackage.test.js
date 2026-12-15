import test from 'node:test'
import assert from 'node:assert/strict'
import {packageIssues,objectLayout,collisionRuns,packageMaps} from './levelPackage.js'

test('preflight deduplicates missing objects and detects truncated pixels',()=>{
  const level={layers:[{name:'Floor'}],placedProps:[{assetId:'oak'},{assetId:'oak'}]}
  assert.deepEqual(packageIssues({level,layerTiles:[],assetsById:{oak:{cols:1,rows:1,tileSize:8,pixels:[1]}}}),['Floor','oak'])
  assert.equal(objectLayout([]),null)
})

test('padded Tiled slots preserve the crop centre, rotation and both flips',()=>{
  const layout=objectLayout([{id:'a',cols:2,rows:3,tileSize:16},{id:'b',cols:1,rows:1,tileSize:8}])
  const model={tileSize:16,width:10,height:10,tilesets:[],layers:[],
    props:[{asset:'b',cols:1,rows:1,x:2,y:4,rotation:90,flipX:true,flipY:true}]}
  const {data,map}=packageMaps(model,layout,[])
  const obj=map.layers[0].objects[0]
  assert.deepEqual([obj.gid,obj.x,obj.y,obj.rotation,obj.width,obj.height],[0xc0000002,40,72,90,64,96])
  assert.equal(data.props[0].scaleX,2)
  assert.equal(layout.crops[1].width,8)
})

test('solid runs include hidden collision masks and stop at row boundaries',()=>{
  const level={width:3,height:2,layers:[{collision:true,visible:false,grid:[0,1,1,1,0,0],manualTiles:[-1,-1,-1,-1,-1,0]}]}
  assert.deepEqual(collisionRuns(level,{}),[
    {x:1,y:0,width:2,height:1},{x:0,y:1,width:1,height:1},{x:2,y:1,width:1,height:1},
  ])
})
