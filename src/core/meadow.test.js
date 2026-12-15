import test from 'node:test'
import assert from 'node:assert/strict'
import { meadowProject } from './meadow.js'
import { computeIndexMap } from './autotile.js'
import { tilesFromDefinition } from './tilesetDefinition.js'
import { base64ToBytes } from '../lib/serialize.js'
import { BITS, INDEX_TO_BITMASK } from '../constants/bitmaskTable.js'

globalThis.ImageData ??= class {
  constructor(data,width,height) { Object.assign(this,{data,width,height}) }
}

for (const size of [8,16,32,64]) test('Meadow reproducibility at '+size, () => {
  function render(seed) {
    const {layers:[layer],width,height} = meadowProject(size,seed)
    const indices = computeIndexMap(base64ToBytes(layer.gridB64),width,height)
    const def = layer.tileset.definition
    const tiles = tilesFromDefinition(def,size)
    for(let i=1;i<48;i++) assert.equal(!!def.overrides[i], !(INDEX_TO_BITMASK[i] & BITS.T))
    assert.equal(indices.length,1152)
    assert.equal(indices[18*width+10],0)
    assert.ok(indices[23*width+10])
    return {indices,rgba:tiles.map(t=>t.data)}
  }
  const a = render(4242)
  assert.deepEqual(a,render(4242))
  assert.notDeepEqual(a.indices,render(4243).indices)
})
test('Meadow rejects invalid seeds',()=>{
  for(const seed of [-1,NaN,2.5,2**32]) assert.throws(()=>meadowProject(32,seed),RangeError)
})
