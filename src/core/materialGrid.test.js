import test from 'node:test'
import assert from 'node:assert/strict'
import { encodeGrid, decodeGrid, migrateGrid, readLevelLayers } from './materialGrid.js'

test('binary and material bytes are distinct and little-endian',()=>{
  const grid = Uint16Array.of(0,1,2,3,4,5)
  const plane = encodeGrid(grid)
  assert.deepEqual([...Buffer.from(plane.materialGrid.data,'base64')],[0,0,1,0,2,0,3,0,4,0,5,0])
  assert.deepEqual(decodeGrid(plane,6),grid)
  const legacy = decodeGrid({gridB64:plane.gridB64},6)
  assert.ok(legacy instanceof Uint8Array)
  assert.deepEqual(migrateGrid(legacy),Uint16Array.of(0,5,5,5,5,5))
})

test('reject unsafe dimensions, unknown versions and broken references before loading',()=>{
  const plane = {id:'a', ...encodeGrid(Uint16Array.of(1))}
  const row = {width:1,height:1,layers:[plane]}
  assert.equal(readLevelLayers(row)[0].grid[0],1)
  for (const patch of [{width:0},{height:1.2},{version:3},{layers:[plane,plane]}])
    assert.throws(()=>readLevelLayers({...row,...patch}))
  for (const patch of [{version:2},{encoding:'raw'},{data:'BgA='},{data:'AAA='},{data:'AA=='}])
    assert.throws(()=>decodeGrid({...plane,materialGrid:{...plane.materialGrid,...patch}},1))
})

test('stone uses the extended grid only while present, preserving the binary fallback',()=>{
  const grid=Uint16Array.of(0,6,5,4,2,1)
  const plane=encodeGrid(grid)
  assert.equal(plane.materialGrid.version,2)
  assert.deepEqual(decodeGrid(plane,6),grid)
  assert.deepEqual([...decodeGrid({gridB64:plane.gridB64},6)],[0,1,1,1,1,1])
  for(const patch of [{version:1},{data:'AAAHAAUABAACAAEA'}])
    assert.throws(()=>decodeGrid({...plane,materialGrid:{...plane.materialGrid,...patch}},6))
  grid[1]=2
  assert.equal(encodeGrid(grid).materialGrid.version,1)
})
