import test from 'node:test'
import assert from 'node:assert/strict'
import {woodlandKeys,woodlandPixels} from './sceneProps.js'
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
    }
    assert.equal(masks.size,woodlandKeys.length)
  }
})

test('named and malformed legacy designs use the same local artwork, custom sprites remain available for other designs',()=>{
  const prop=sceneFixture.props.at(-1)
  const render=(design,name=prop.name)=>buildScene({...sceneFixture,props:[{...prop,design,name}]},16).assets[0].pixels
  const block=Array(16).fill('3'.repeat(16))
  assert.equal(render('crystal'),render(block))
  assert.equal(render('crystal'),render(prop.design))
  assert.notEqual(render('crystal'),render(prop.design,'Rune'))
  assert.throws(()=>render(block,'Test'),/Invalid scene/)
  for(const key of woodlandKeys)assert.ok(render(key))
})
