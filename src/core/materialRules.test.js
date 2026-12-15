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
      let grid=Uint16Array.from({length:w*h},()=>rnd(6))
      let prev=computeIndexMap(grid,w,h,border,mode)
      for (let i=0;i<100;i++) {
        const next=grid.slice(), cells=[rnd(next.length),rnd(next.length)]
        cells.forEach(c=>next[c]=rnd(6))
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

