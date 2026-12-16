import test from 'node:test'
import assert from 'node:assert/strict'
import {imageLevel,nativeBounds,detectSurfaces} from './imageLevel.js'
import {readLevelLayers} from './materialGrid.js'
import {bytesToBase64,base64ToBytes} from '../lib/serialize.js'

test('manual sheets and extracted props exactly reconstruct nonaligned images at both cell sizes',()=>{
  const width=341,height=191
  const data=Uint8Array.from({length:width*height*4},(_,i)=>(i*17+(i>>10))%256)
  for(const size of [32,64]){
    const {level,assets,tilesets}=imageLevel({width,height,pixels:bytesToBase64(data),name:'Image',
      regions:[{x:2,y:1,cols:2,rows:2,label:'Arch'}]},size)
    const layers=readLevelLayers(level)
    const profile=layers[0].tileset.profile
    assert.deepEqual(nativeBounds(profile,level.width,level.height,size),[width,height])
    assert.deepEqual(nativeBounds(profile,level.width+1,level.height,size),[(level.width+1)*size,level.height*size])
    assert.ok(tilesets.every(row=>row.definition.tiles.length<=48))
    const result=new Uint8Array(data.length)
    const seen=new Set()
    function draw(x,y,cols,rows,pixels){
      const bytes=base64ToBytes(pixels)
      for(let v=0;v<rows*size&&v+y*size<height;v++){
        const count=Math.min(width-x*size,cols*size)
        result.set(bytes.subarray(v*cols*size*4,(v*cols*size+count)*4),((y*size+v)*width+x*size)*4)
      }
    }
    for(const layer of layers)layer.manualTiles.forEach((slot,i)=>{
      if(slot<0)return
      assert.ok(!seen.has(i))
      seen.add(i)
      draw(i%level.width,Math.floor(i/level.width),1,1,layer.tileset.definition.tiles[slot])
    })
    for(const p of level.placed_props){
      const a=assets[p.assetId]
      draw(p.x,p.y,a.cols,a.rows,a.pixels)
    }
    assert.deepEqual(result,data)
  }
})
test('an isolated ledge does not fill the intervening water',()=>{
  const w=256,h=128,bytes=new Uint8Array(w*h*4)
  for(let x=0;x<w;x++)if(x<96||x>=160)bytes.fill(255,(64*w+x)*4,(64*w+x+1)*4)
  const mask=detectSurfaces(bytes,w,h,32)
  assert.deepEqual([...mask.slice(16,24)],[1,1,1,0,0,1,1,1])
})
test('reject overlapping props, invalid sizes, oversized source and truncated RGBA',()=>{
  const source={width:64,height:64,pixels:bytesToBase64(new Uint8Array(64*64*4)),name:'Map'}
  const area={x:0,y:0,cols:1,rows:1,label:'A'}
  for(const patch of [{regions:[area,area]},{width:5000},{pixels:'AAA='},{regions:[{...area,x:-1}]}]){
    assert.throws(()=>imageLevel({...source,...patch},32))
  }
  assert.throws(()=>imageLevel(source,8))
})
