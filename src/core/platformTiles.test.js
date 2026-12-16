import test from 'node:test'
import assert from 'node:assert/strict'

if (!globalThis.ImageData) globalThis.ImageData = class { constructor(data, width, height) { this.data = data; this.width = width; this.height = height } }
const { generatePlatformTiles, capDepth } = await import('./platformTiles.js')
const { BITMASK_TO_INDEX, BITS } = await import('../constants/bitmaskTable.js')
const { tilesFromDefinition } = await import('./tilesetDefinition.js')
const { bytesToBase64 } = await import('../lib/serialize.js')

const S = 32
const solid = (r, g, b) => { const d = new Uint8ClampedArray(S * S * 4); for (let i = 0; i < d.length; i += 4) d.set([r, g, b, 255], i); return new ImageData(d, S, S) }
const body = solid(120, 70, 40), cap = solid(40, 200, 60)
const px = (t, x, y) => [...t.data.slice((y * S + x) * 4, (y * S + x) * 4 + 4)]
const isCap = p => p[1] > 150 && p[0] < 100
const all = BITS.T | BITS.B | BITS.L | BITS.R | BITS.TL | BITS.TR | BITS.BL | BITS.BR

test('the cap only grows on top-exposed tiles', () => {
  const tiles = generatePlatformTiles(body, cap, S)
  assert.equal(tiles.length, 48)
  const fill = tiles[BITMASK_TO_INDEX.get(all)]
  const surface = tiles[BITMASK_TO_INDEX.get(BITS.B | BITS.L | BITS.R | BITS.BL | BITS.BR)]
  const underside = tiles[BITMASK_TO_INDEX.get(BITS.T | BITS.L | BITS.R | BITS.TL | BITS.TR)]
  assert.ok(!fill.data.some((_, i) => i % 4 === 1 && fill.data[i] > 150), 'no cap inside the mass')
  assert.ok(isCap(px(surface, 16, 2)), 'cap on a surface tile')
  assert.ok(!isCap(px(surface, 16, S - 2)), 'body below the cap')
  assert.ok(!isCap(px(underside, 16, 2)), 'no cap under a platform')
  assert.ok(capDepth(S) >= 2 && capDepth(8) >= 2)
})

test('the top edge has a broken silhouette and the rest of the tile is opaque', () => {
  const surface = generatePlatformTiles(body, cap, S)[BITMASK_TO_INDEX.get(BITS.B | BITS.L | BITS.R | BITS.BL | BITS.BR)]
  const topAlpha = Array.from({ length: S }, (_, x) => px(surface, x, 0)[3])
  assert.ok(topAlpha.some(a => a === 0) && topAlpha.some(a => a === 255))
  for (let y = 1; y < S; y++) for (let x = 0; x < S; x++) assert.equal(px(surface, x, y)[3], 255)
})

test('platform definitions regenerate at any size, with and without a cap', () => {
  const def = { mode: 'platform', bodyPixels: bytesToBase64(body.data), capPixels: bytesToBase64(cap.data) }
  for (const size of [16, 32, 64]) assert.equal(tilesFromDefinition(def, size)[5].width, size)
  const plain = tilesFromDefinition({ mode: 'platform', bodyPixels: def.bodyPixels }, 32)
  assert.ok(!plain.some(t => t.data.some((_, i) => i % 4 === 1 && t.data[i] > 150)))
})

test('a shaped cap is used as drawn: sky above its silhouette, grass, then body', () => {
  // Grass band rows 4..9 with a hanging blade down to row 12 in column 10.
  const d = new Uint8ClampedArray(S * S * 4)
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const on = (y >= 4 && y <= 9) || (x === 10 && y <= 12 && y >= 4)
    if (on) d.set([40, 200, 60, 255], (y * S + x) * 4)
  }
  const shaped = new ImageData(d, S, S)
  const t = generatePlatformTiles(body, shaped, S)[BITMASK_TO_INDEX.get(BITS.B | BITS.L | BITS.R | BITS.BL | BITS.BR)]
  assert.equal(px(t, 5, 2)[3], 0, 'open above the grass')
  assert.ok(isCap(px(t, 16, 6)), 'grass band')
  assert.ok(isCap(px(t, 10, 12)), 'hanging blade kept')
  assert.ok(!isCap(px(t, 16, 20)) && px(t, 16, 20)[3] === 255, 'body below')
  const fill = generatePlatformTiles(body, shaped, S)[BITMASK_TO_INDEX.get(all)]
  assert.ok(fill.data.every((v, i) => i % 4 !== 3 || v === 255), 'inner tiles untouched')
})

test('a shaped underside hangs below bottom-exposed tiles only, and a rim texture lines the sides', () => {
  const d = new Uint8ClampedArray(S * S * 4)
  for (let y = 20; y <= 26; y++) for (let x = 0; x < S; x++) if (y <= 23 || x % 4 === 0) d.set([90, 40, 160, 255], (y * S + x) * 4)
  const under = new ImageData(d, S, S), rim = solid(200, 200, 200)
  const tiles = generatePlatformTiles(body, null, S, {}, { under, edge: rim })
  const floating = tiles[BITMASK_TO_INDEX.get(BITS.T | BITS.L | BITS.R | BITS.TL | BITS.TR)]
  assert.equal(px(floating, 1, 30)[3], 0, 'air below the hanging pixels')
  assert.deepEqual(px(floating, 4, 25).slice(0, 3), [90, 40, 160], 'drip kept')
  assert.equal(px(floating, 16, 8)[3], 255, 'body above')
  const fill = tiles[BITMASK_TO_INDEX.get(all)]
  assert.ok(fill.data.every((v, i) => i % 4 !== 3 || v === 255))
  const key = BITMASK_TO_INDEX.get(BITS.T | BITS.B | BITS.R | BITS.TR | BITS.BR)
  const plainSide = generatePlatformTiles(body, null, S)[key]
  assert.ok(px(tiles[key], 0, 16)[2] > px(plainSide, 0, 16)[2] + 30, 'rim texture on the exposed left side')
})
