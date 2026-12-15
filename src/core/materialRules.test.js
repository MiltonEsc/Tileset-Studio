import test from 'node:test'
import assert from 'node:assert/strict'
import { computeIndexMap, patchIndexMap, patchIndexMapFromCells } from './autotile.js'
import { priority, missingTransitions, MATERIAL_KEY } from './materialRules.js'
import { migrateGrid } from './materialGrid.js'
import { materialTile, bakeMaterials } from './materialArt.js'

globalThis.ImageData ??= class {
  constructor(data,width,height) { Object.assign(this,{data,width,height}) }
}

for (const mode of ['blob47','cardinal-17','dual-grid-15']) {
  test(mode+' incremental edits match full recomputation',()=>{
    let seed=4242
    const rnd=n=>((seed=Math.imul(seed,1664525)+1013904223>>>0)>>>8)%n
    for (const [w,h] of [[1,1],[1,5],[6,1],[17,13]]) for (const border of [0,1]) {
      let grid=Uint16Array.from({length:w*h},()=>rnd(7))
      let prev=computeIndexMap(grid,w,h,border,mode)
      for (let i=0;i<100;i++) {
        const next=grid.slice(), cells=[rnd(next.length),rnd(next.length)]
        cells.forEach(c=>next[c]=rnd(7))
        const full=computeIndexMap(next,w,h,border,mode)
        const dirty=[]
        assert.deepEqual(patchIndexMapFromCells(prev,next,cells,w,h,border,dirty,mode).map,full)
        assert.deepEqual(patchIndexMap(prev,grid,next,w,h,border,null,mode).map,full)
        assert.deepEqual(dirty.sort((a,b)=>a-b),Array.from(full.keys()).filter(j=>full[j]!==prev[j]))
        grid=next
        prev=full
      }
    }
  })
  test(mode+' migration preserves native slots and export matches composed pixels',()=>{
    const binary=Uint8Array.of(1,0,1,1)
    for (const border of [0,1]) {
      assert.deepEqual([...computeIndexMap(migrateGrid(binary),2,2,border,mode)],[...computeIndexMap(binary,2,2,border,mode)])
      const grid=Uint16Array.of(1,2,4,3)
      const keys=computeIndexMap(grid,2,2,border,mode)
      const atlas={tileSize:16,tiles:Array(48).fill(null)}
      const result=bakeMaterials(atlas,keys)
      keys.forEach((key,i)=>{
        assert.ok(key>=MATERIAL_KEY)
        const tile=result.atlas.tiles[result.indices[i]]
        assert.deepEqual(tile.data,materialTile(atlas,key).data)
        assert.ok(tile.data.some(v=>v))
      })
    }
  })
}

test('one owner per pair and warnings for unruled native pairs',()=>{
  for(let a=1;a<=4;a++) for(let b=a+1;b<=4;b++) assert.notEqual(!!priority(a,b),!!priority(b,a))
  assert.deepEqual(missingTransitions(Uint16Array.of(1,5,1,5),2),[{a:1,b:5,x:0,y:0}])
})

const paints=[1,2,3,4,6]
test('all ten brush pairs have one transition owner, original remains untouched',()=>{
  for(const a of paints)for(const b of paints){
    if(a!==b)assert.notEqual(!!priority(a,b),!!priority(b,a))
    assert.equal(priority(a,5)+priority(5,a),0)
  }
  assert.deepEqual(missingTransitions(Uint16Array.of(1,6,3,4,6,2),3),[])
})

for(const mode of ['blob47','cardinal-17','dual-grid-15']){
  test(mode+' neighbouring grains are distinct, contacts are opaque and export matches at every size',()=>{
    for(const tileSize of [16,32,64]){
      const atlas={tileSize,tiles:Array(48).fill(null)}
      const flat=computeIndexMap(new Uint16Array(64).fill(6),8,8,1,mode)
      flat.forEach((key,i)=>{
        if(i%8)assert.notEqual(key,flat[i-1])
        if(i>=8)assert.notEqual(key,flat[i-8])
        if(i>=8&&i%8)assert.notEqual(key,flat[i-9])
      })
      for(const a of paints)for(const b of paints){
        if(a>=b)continue
        const grid=Uint16Array.of(a,a,b,b,a,a,b,b,b,b,a,a)
        const keys=computeIndexMap(grid,4,3,1,mode)
        const baked=bakeMaterials(atlas,keys)
        keys.forEach((key,i)=>{
          const tile=materialTile(atlas,key)
          assert.equal(tile,baked.atlas.tiles[baked.indices[i]])
          for(let k=3;k<tile.data.length;k+=4)if(tile.data[k]!==255)assert.fail('transparent join')
        })
      }
    }
  })
  for(const s of [16,32,64])test(mode+' beach profile meets its neighbour on both axes at '+s+' px',()=>{
    const atlas={tileSize:s,tiles:Array(48).fill(null)}
    for(const horizontal of [true,false]){
      const grid=Uint16Array.from({length:16},(_,i)=>(horizontal?i<8:i%4<2)?3:4)
      const keys=computeIndexMap(grid,4,4,1,mode)
      const i=mode==='dual-grid-15'?5:horizontal?9:6
      const a=materialTile(atlas,keys[i]),b=materialTile(atlas,keys[i+(horizontal?1:4)])
      for(let k=0;k<s;k++){
        const p=4*(horizontal?k*s+s-1:s*(s-1)+k)
        const q=4*(horizontal?k*s:k)
        assert.deepEqual(a.data.slice(p,p+4),b.data.slice(q,q+4))
      }
    }
  })
}
