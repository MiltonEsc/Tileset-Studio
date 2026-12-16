import {test} from 'node:test'
import assert from 'node:assert/strict'
import {imageLevel} from './imageLevel.js'
import {bytesToBase64,base64ToBytes} from '../lib/serialize.js'
import {separateObject} from './objectMask.js'

function fixture(){
  const data=new Uint8Array(32*32*4)
  for(let y=0;y<32;y++)for(let x=0;x<32;x++){
    const object=Math.abs(x-16)+Math.abs(y-16)<8
    data.set(object?[244,52,16,255]:[30,46,96,255],(y*32+x)*4)
  }
  return data
}
const region={x:0,y:0,cols:1,rows:1,label:'Gem',box:[2,3,27,28]}
test('moving a diamond reveals a continuous sheet with the original background colour',()=>{
  const data=fixture()
  const {tilesets,assets}=imageLevel({name:'Test',segmented:true,width:32,height:32,
    pixels:bytesToBase64(data),regions:[region]},32)
  const background=base64ToBytes(tilesets[0].definition.tiles[0])
  const sprite=base64ToBytes(assets[0].pixels)
  assert.equal(sprite[3],0)
  assert.equal(sprite[(16*32+16)*4+3],255)
  for(let i=0;i<data.length;i+=4){
    assert.deepEqual([...background.slice(i,i+4)],[30,46,96,255])
    const layer=sprite[i+3]?sprite:background
    assert.deepEqual([...layer.slice(i,i+4)],[...data.slice(i,i+4)])
  }
})
test('transparent input stays transparent under the separated sprite',()=>{
  const data=fixture()
  for(let i=0;i<data.length;i+=4)if(data[i]===30)data.fill(0,i,i+4)
  const original=data.slice()
  const sprite=separateObject(data,32,32,region,32)
  assert.deepEqual(sprite,original)
  assert.ok(!data.some(Boolean))
})
test('invalid subregions and selections without contrast fail before saving',()=>{
  for(const patch of [{box:[-1,0,31,31]},{box:[0,0,33,32]},{threshold:999}]){
    assert.throws(()=>separateObject(fixture(),32,32,{...region,...patch},32))
  }
  assert.throws(()=>separateObject(fixture().fill(255),32,32,region,32),/NO_OUTLINE/)
})
