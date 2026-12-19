import test from 'node:test'
import assert from 'node:assert/strict'
if (!globalThis.ImageData) globalThis.ImageData = class { constructor(data, width, height) { this.data = data; this.width = width; this.height = height } }
const { BACK_DEFAULT, backAtlas, backGrid, fadeTile, readBack } = await import('./backLayer.js')
const { readLevelLayers } = await import('./materialGrid.js')
const { toDocument, fromDocument } = await import('./levelDocument.js')
const { playWorld } = await import('./playtest.js')

const tile = new ImageData(new Uint8ClampedArray([200, 100, 0, 255, 9, 9, 9, 0]), 2, 1)

test('depth moves colours to the tint and keeps transparency', () => {
  assert.deepEqual([...fadeTile(tile, { depth: 0, tint: '#000000' }).data], [...tile.data])
  assert.deepEqual([...fadeTile(tile, { depth: 1, tint: '#102030' }).data], [16, 32, 48, 255, 9, 9, 9, 0])
  assert.deepEqual([...fadeTile(tile, { depth: 0.5, tint: '#000000' }).data.slice(0, 4)], [100, 50, 0, 255])
})

test('faded atlases keep their reference, frames and layout', () => {
  const atlas = { tiles: [null, tile], frames: [[null, tile]], tileSize: 2, resolve: i => i }
  assert.equal(backAtlas(atlas, null), atlas)
  const a = backAtlas(atlas, BACK_DEFAULT)
  assert.equal(backAtlas(atlas, { ...BACK_DEFAULT }), a)
  assert.equal(a.resolve, atlas.resolve)
  assert.deepEqual([a.tiles.length, a.frames.length, a.tiles[0]], [2, 1, null])
  assert.deepEqual([...atlas.tiles[1].data], [...tile.data])
})

test('background layers are saved, repaired and never solid', () => {
  assert.equal(readBack(undefined), null)
  assert.deepEqual(readBack({ depth: 9, tint: 'red' }), { depth: 1, tint: BACK_DEFAULT.tint })
  const layer = (id, back) => ({ id, name: id, kind: 'autotile', visible: true, tileset: null, grid: Uint8Array.of(1, 1, 1, 1), manualTiles: new Int16Array(4).fill(-1), back })
  const doc = JSON.parse(JSON.stringify(toDocument({ width: 2, height: 2, tileSize: 8, layers: [layer('b', BACK_DEFAULT), layer('f')] })))
  const { layers } = fromDocument(doc)
  assert.deepEqual(layers.map(l => l.back), [BACK_DEFAULT, null])
  assert.equal(readLevelLayers({ width: 2, height: 2, layers: [{ ...doc.layers[0], collision: true }] })[0].collision, false)
  const blocked = ls => playWorld({ layers: ls, width: 2, height: 2 }).blocked(0, 0)
  assert.equal(!!blocked([layers[0]]), false)
  assert.equal(!!blocked(layers), true)
})

test('the first hills rise above the ground and reach the bottom', () => {
  const w = 30, h = 12, front = new Uint8Array(w * h)
  for (let y = 8; y < h; y++) for (let x = 0; x < w; x++) if (x < 10 || x > 13) front[y * w + x] = 1
  for (const g of [front, new Uint8Array(w * h), new Uint8Array(w * h).fill(1)]) {
    const back = backGrid(g, w, h)
    for (let x = 0; x < w; x++) {
      let top = 0
      while (!back[top * w + x]) top++
      assert.ok(top >= 1 && (g !== front || top <= 6), `column ${x} starts at ${top}`)
      for (let y = top; y < h; y++) assert.equal(back[y * w + x], 1)
    }
  }
})
