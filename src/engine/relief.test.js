import test from 'node:test'
import assert from 'node:assert/strict'
import {deposits,turfProfile} from './relief.js'
import {pickVariant} from '../core/tileVariants.js'
import {rockField} from './directed.js'

const random=seed=>(n,max)=>pickVariant(seed+n*137,31,max)

for(const size of [16,32,64]){
  test('Turf silhouettes have matching endpoints and varying interiors at '+size+' px',()=>{
    const silhouettes=new Set()
    for(let seed=0;seed<24;seed++){
      const {roots,tips}=turfProfile(size,random(seed),70)
      assert.equal(tips[0],1)
      assert.equal(tips.at(-1),1)
      assert.equal(roots[0],roots.at(-1))
      assert.ok(roots.every((depth,x)=>depth>tips[x]&&depth<size))
      silhouettes.add(tips.join(','))
    }
    assert.ok(silhouettes.size>=8)
  })
  test('Stable shading across stone grain perimeters at '+size+' px',()=>{
    const fields=[1,2,3,4].map(seed=>rockField(size,{light:'left',rockSize:53},random(seed),random(4242)))
    for(const field of fields.slice(1)){
      assert.notDeepEqual(field,fields[0])
      for(let x=0;x<size;x++)for(const i of [x,size*size-x-1,x*size,x*size+size-1]){
        assert.equal(field[i],fields[0][i])
      }
    }
  })
}

test('Changing the light moves highlights without moving the soil deposits',()=>{
  function render(direction){
    const map=new Map()
    deposits(32,random(4242),direction,(x,y,c)=>map.set(x+32*y,c),[0,1,2])
    return map
  }
  const a=render(-1),b=render(1)
  assert.deepEqual([...a.keys()],[...b.keys()])
  assert.notDeepEqual(a,b)
})
