import test from 'node:test'
import assert from 'node:assert/strict'
import {woodlandKeys,woodlandPixels,propRepair,woodlandType} from './sceneProps.js'
import {sceneFixture} from '../../scripts/sceneFixture.mjs'
import {buildScene} from './sceneBundle.js'

test('woodland sprites have independent silhouettes, transparent corners and shading at every size',()=>{
  for(const size of [8,16,32,64]){
    const masks=new Set()
    for(const key of woodlandKeys){
      const data=woodlandPixels(key,size)
      const rgba=new Uint32Array(data.buffer)
      assert.equal(rgba.length,size**2)
      assert.equal(rgba[0],0)
      assert.equal(rgba[size-1],0)
      assert.ok(new Set(rgba).size>=5)
      masks.add(rgba.map(v=>Number(!!v)).join(''))
      assert.equal(propRepair({name:key,cols:1,rows:1,tileSize:size,pixels:data}),null)
    }
    assert.equal(masks.size,woodlandKeys.length)
  }
})

test('legacy repairs are optional copies restricted to recognizable single-cell props',()=>{
  const pixels=new Uint8ClampedArray(16*16*4).fill(255)
  for(const name of ['Hongos rojos','Setas azules','Cristales','Flores silvestres','Arbustos','Troncos caídos']){
    const old={name,cols:1,rows:1,tileSize:16,pixels}
    assert.ok(woodlandType(name))
    assert.ok(propRepair(old).pixels.includes(0))
    assert.equal(propRepair({...old,rows:2}),null)
    assert.ok(pixels.every(v=>v===255))
  }
  assert.equal(woodlandType('Ladrillos'),undefined)
})

test('named and malformed legacy designs use the same local artwork, valid custom sprites survive',()=>{
  const prop=sceneFixture.props.at(-1)
  const render=(design,name=prop.name)=>buildScene({...sceneFixture,props:[{...prop,design,name}]},16).assets[0].pixels
  const block=Array(16).fill('3'.repeat(16))
  assert.equal(render('crystal'),render(block))
  assert.notEqual(render('crystal'),render(prop.design))
  assert.throws(()=>render(block,'Test'),/Invalid scene/)
  for(const key of woodlandKeys)assert.ok(render(key))
})
