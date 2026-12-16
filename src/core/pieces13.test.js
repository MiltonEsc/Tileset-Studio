import test from 'node:test'
import assert from 'node:assert/strict'

if (!globalThis.ImageData) globalThis.ImageData = class { constructor(data, width, height) { this.data = data; this.width = width; this.height = height } }
const { composeBlobFromPieces, quarterPiece, PIECES } = await import('./pieces13.js')
const { BITMASK_TO_INDEX, BITS } = await import('../constants/bitmaskTable.js')

const S = 16
// Each piece is a flat colour whose red channel encodes its index.
const pieces = Object.fromEntries(PIECES.map((p, k) => {
  const d = new Uint8ClampedArray(S * S * 4)
  for (let i = 0; i < d.length; i += 4) d.set([k * 10 + 5, 0, 0, 255], i)
  return [p, d]
}))
const pieceAt = (tile, x, y) => PIECES[(tile.data[(y * S + x) * 4] - 5) / 10]
const all = BITS.T | BITS.B | BITS.L | BITS.R | BITS.TL | BITS.TR | BITS.BL | BITS.BR

test('quarters pick centre, edge, outer and inner corner pieces', () => {
  assert.equal(quarterPiece('TL', true, true, true), 'C')
  assert.equal(quarterPiece('TL', true, true, false), 'ITL')
  assert.equal(quarterPiece('TL', true, false, false), 'L')
  assert.equal(quarterPiece('TL', false, true, false), 'T')
  assert.equal(quarterPiece('BR', false, false, false), 'BR')
  assert.equal(quarterPiece('BR', false, true, true), 'B')
})

test('every blob tile is assembled from the right quarters', () => {
  const tiles = composeBlobFromPieces(pieces, S)
  assert.equal(tiles.length, 48)
  assert.ok(tiles[0].data.every(v => v === 0), 'index 0 stays empty')
  const fill = tiles[BITMASK_TO_INDEX.get(all)]
  for (const [x, y] of [[0, 0], [15, 0], [0, 15], [15, 15]]) assert.equal(pieceAt(fill, x, y), 'C')
  const single = tiles[BITMASK_TO_INDEX.get(0)]
  assert.deepEqual([pieceAt(single, 0, 0), pieceAt(single, 15, 0), pieceAt(single, 0, 15), pieceAt(single, 15, 15)], ['TL', 'TR', 'BL', 'BR'])
  const surface = tiles[BITMASK_TO_INDEX.get(BITS.B | BITS.L | BITS.R | BITS.BL | BITS.BR)]
  assert.deepEqual([pieceAt(surface, 0, 0), pieceAt(surface, 15, 0), pieceAt(surface, 0, 15)], ['T', 'T', 'C'])
  // Everything solid except the top-left diagonal: inner corner in that quarter only.
  const notch = tiles[BITMASK_TO_INDEX.get(all & ~BITS.TL)]
  assert.deepEqual([pieceAt(notch, 0, 0), pieceAt(notch, 15, 0)], ['ITL', 'C'])
})
