import test from 'node:test'
import assert from 'node:assert/strict'
import {artTiles} from './materials.js'
import {BITMASK_TO_INDEX} from '../constants/bitmaskTable.js'

globalThis.ImageData=class {
  constructor(bytes,w,h){
    this.data=h?bytes:new Uint8ClampedArray(bytes*w*4)
    this.width=w
    this.height=h||w
  }
}
for(const name of ['grass','dirt','stone'])for(const s of [16,32,64]){
  test(name+' '+s+' deterministic shapes, stable rims and binary coverage',()=>{
    const tiles=artTiles(name,s)
    assert.equal(tiles.length,48)
    assert.deepEqual(tiles,artTiles(name,s))
    assert.ok(tiles[0].data.every(v=>!v))
    const index=BITMASK_TO_INDEX.get(name==='grass'?248:255)
    assert.notDeepEqual(tiles[index].data,artTiles(name,s,103)[index].data)
    const unique=new Set()
    for(let variant=0;variant<8;variant++){
      const batch=variant?artTiles(name,s,4242,variant):tiles
      unique.add(Buffer.from(batch[index].data).toString('base64'))
      for(let i=1;i<48;i++){
        const pixels=new Uint32Array(batch[i].data.buffer)
        const base=new Uint32Array(tiles[i].data.buffer)
        for(let j=0;j<s*s;j++){
          const x=j%s,y=Math.floor(j/s)
          if(!x||!y||x===s-1||y===s-1)assert.equal(pixels[j],base[j])
          if(x>=s/4 && x<3*s/4 && y>=s/4 && y<3*s/4)assert.equal(batch[i].data[j*4+3],255)
        }
      }
    }
    assert.ok(unique.size>=6)
  })
}

test('forest ledges have a green crown, warm soil and transparent outside corners',()=>{
  for(const size of [8,16,32,64]){
    const tiles=artTiles('grass',size,17,0,{sideArt:'turf'})
    assert.equal(tiles.length,48)
    const tile=tiles[BITMASK_TO_INDEX.get(0x40)]
    const pixel=(x,y)=>tile.data.slice((y*size+x)*4,(y*size+x)*4+4)
    assert.equal(pixel(0,0)[3],0)
    const [r,g,b]=pixel(size/2,size/8)
    assert.ok(g>r&&g>b)
    const [red,green,blue]=pixel(size/2,size*7/8)
    assert.ok(red>green&&red>blue)
  }
})
