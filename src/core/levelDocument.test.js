import test from 'node:test'
import assert from 'node:assert/strict'
import { toDocument, fromDocument, migrateRow } from './levelDocument.js'
import { bytesToBase64 } from '../lib/serialize.js'

test('level document round-trips layers and props losslessly', () => {
  const grid = Uint8Array.from({ length: 12 }, (_, i) => i % 3 === 0 ? 1 : 0)
  const manualTiles = Int16Array.from({ length: 12 }, (_, i) => i === 5 ? 7 : -1)
  const level = { name: 'Gruta', width: 4, height: 3, tileSize: 16,
    layers: [{ id: 'l1', name: 'Ground', kind: 'autotile', visible: true, tileset: null, grid, manualTiles }],
    placedProps: [{ id: 'p', assetId: 'tree', x: 1, y: 1, flipX: true }] }
  const doc = JSON.parse(JSON.stringify(toDocument(level)))
  assert.equal(doc.version, 3); assert.deepEqual(doc.materials, [])
  const back = fromDocument(doc)
  assert.deepEqual([...back.layers[0].grid], [...grid])
  assert.deepEqual([...back.layers[0].manualTiles], [...manualTiles])
  assert.deepEqual(back.placedProps, level.placedProps)
  assert.throws(() => fromDocument({ ...doc, version: 2 }))
})

test('legacy single-layer rows migrate to v3', () => {
  const doc = migrateRow({ name: 'Old', width: 2, height: 2, tile_size: 8, grid: bytesToBase64(Uint8Array.of(1, 0, 0, 1)) })
  assert.equal(doc.version, 3)
  assert.deepEqual([...fromDocument(doc).layers[0].grid], [1, 0, 0, 1])
})
