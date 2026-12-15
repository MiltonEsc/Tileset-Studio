import test from 'node:test'
import assert from 'node:assert/strict'
import { inspectionMap, inspectAtlas } from './tileInspector.js'
import { variantAtlas, motifDefaults } from './tileVariants.js'

globalThis.ImageData ??= class {
  constructor(data,width,height) { Object.assign(this,{data,width,height}) }
}

function sheet() {
  const tiles = Array.from({length:48}, () => new ImageData(new Uint8ClampedArray(256).fill(255),8,8))
  return { tileSize:8, tiles, frames:[tiles], variation:{...motifDefaults,enabled:true} }
}

test('The probe reaches every nonempty blob slot at its intended center', () => {
  const map = inspectionMap()
  assert.deepEqual(map.centers.slice(1).map(c=>map.indices[c]),Array.from({length:47},(_,i)=>i+1))
  const original = sheet()
  assert.deepEqual(inspectAtlas(variantAtlas(original),original,map).issues,[])
})

test('Report invalid indices, empty and missing tiles, foreign colors and frame-specific damage', () => {
  const source = sheet()
  const sample = sheet()
  sample.tiles[5] = null
  sample.tiles[6].data.fill(0)
  sample.tiles[8].data[4*36] = 0
  sample.frames = [sheet().tiles]
  sample.frames[0][47].data[3] = 0
  const map = inspectionMap()
  map.indices[map.centers[2]] = 99
  const { issues } = inspectAtlas(sample,source,map)
  const has = (code,slot,frame=0) => issues.some(i=>i.code===code && i.slot===slot && i.frame===frame)
  assert.ok(has('index',99))
  assert.ok(has('missing',5))
  assert.ok(has('missing',6))
  assert.ok(has('palette',8))
  assert.ok(has('seam',47,1))
  assert.ok(!has('seam',47))
  assert.ok(issues.some(i=>i.code==='outline' && i.warning))
  assert.ok(issues.every(i=>Number.isInteger(i.x) && Number.isInteger(i.y)))
})

test('Inspect even unused variants against their source without changing the source', () => {
  const source = sheet()
  const atlas = variantAtlas(source)
  const last = atlas.tiles.length-1
  atlas.tiles[last].data[0] = 0
  const { issues } = inspectAtlas(atlas,source)
  assert.ok(issues.some(i=>i.slot===last && i.code==='seam'))
  assert.equal(source.tiles[47].data[0],255)
})

