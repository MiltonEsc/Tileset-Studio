import test from 'node:test'
import assert from 'node:assert/strict'
import {imageLevel} from './imageLevel.js'
import {bytesToBase64,base64ToBytes} from '../lib/serialize.js'
import {locatePlatformArt} from './platformVision.js'

const pixels=new Uint8ClampedArray(64*64*4)
for(let y=0;y<64;y++)for(let x=0;x<64;x++){
  pixels.set((x-20)**2+(y-20)**2<60?[240,100,20,255]:[20,20,30,255],(y*64+x)*4)
}
const box={label:'Glow',left:100,top:100,right:500,bottom:500}
const inventory={objects:[box,box],terrain:[{kind:'water',outline:[
  {x:0,y:750},{x:1000,y:750},{x:1000,y:1000},{x:0,y:1000}
]}],particles:[{x:125,y:180,color:'#ae00ff'}]}
const source={width:64,height:64,name:'Layers',pixels:bytesToBase64(pixels),inventory,
  plate:{pixels:bytesToBase64(new Uint8Array([22,44,120,255])),width:1,height:1}}

test('overlapping detections have unique pixels and transparent terrain composes losslessly',()=>{
  const {level,tilesets,assets}=imageLevel(source,64)
  assert.equal(assets.length,1)
  assert.equal(tilesets.length,2)
  assert.deepEqual(level.layers[0].tileset.profile.particles,inventory.particles)
  const [bg,water]=tilesets.map(t=>base64ToBytes(t.definition.tiles[0]))
  const prop=base64ToBytes(assets[0].pixels)
  assert.equal(water[3],0)
  assert.equal(water.at(-1),255)
  assert.equal(bg[(20*64+20)*4+3],255)
  for(const layer of [water,prop])for(let i=0;i<bg.length;i+=4)if(layer[i+3])bg.set(layer.subarray(i,i+4),i)
  assert.deepEqual(bg,pixels)
})
test('rejects unbounded inventory, malformed plate and invalid terrain types',()=>{
  for(const patch of [{plate:null},{plate:{...source.plate,width:769}},
    {inventory:{...inventory,objects:Array(65).fill(box)}},
    {inventory:{...inventory,terrain:[{...inventory.terrain[0],kind:'other'}]}}])
    assert.throws(()=>imageLevel({...source,...patch},64))
})
test('local platform detector does not invent ground on a quiet background',()=>{
  assert.equal(locatePlatformArt(pixels,64,64,[]),undefined)
})
