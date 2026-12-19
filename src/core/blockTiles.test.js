import test from 'node:test'
import assert from 'node:assert/strict'
globalThis.ImageData ??= class { constructor(data, width, height) { this.data = data; this.width = width; this.height = height } }
const { generateBlockTiles, blockSpec, BLOCK_PRESETS, BLOCK_DEFAULT, FIGURES, RELIEFS, CORNERS, TEXTURES, JOINS } = await import('./blockTiles.js')
const { tilesFromDefinition } = await import('./tilesetDefinition.js')
const { variantAtlas } = await import('./tileVariants.js')
const { inspectAtlas } = await import('./tileInspector.js')
const { INDEX_TO_BITMASK, BITS } = await import('../constants/bitmaskTable.js')

const palette = BLOCK_PRESETS[0].colors
const px = (tile, x, y) => [...tile.data.slice((y * tile.width + x) * 4, (y * tile.width + x) * 4 + 4)]
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)).concat(255)

test('separate blocks keep their whole frame in every case', () => {
  const tiles = generateBlockTiles({ join: 'separate' }, palette, 32)
  assert.equal(tiles.length, 48)
  for (let i = 2; i < 48; i++) assert.deepEqual(tiles[i].data, tiles[1].data)
  assert.deepEqual(px(tiles[47], 10, 0), hex(palette.highlight))
  assert.deepEqual(px(tiles[47], 10, 31), hex(palette.border))
})

test('joined blocks only draw the frame on open sides', () => {
  const tiles = generateBlockTiles({ join: 'joined', texture: 'plain', figure: 'none' }, palette, 32)
  INDEX_TO_BITMASK.forEach((mask, i) => {
    if (!i) return
    const lit = JSON.stringify(px(tiles[i], 16, 0)) === JSON.stringify(hex(palette.highlight))
    assert.equal(lit, !(mask & BITS.T), `tile ${i}`)
  })
  // Inner corner: the notch continues the frames of both neighbours.
  const notch = tiles[INDEX_TO_BITMASK.indexOf(0xFF & ~BITS.TL)]
  const top = tiles[INDEX_TO_BITMASK.indexOf(BITS.L | BITS.R | BITS.B | BITS.BL | BITS.BR)]
  for (let y = 0; y < 4; y++) assert.deepEqual(px(notch, 0, y), px(top, 31, y))
})

test('every option draws valid tiles at every size and passes the inspector', () => {
  const specs = [...FIGURES.map(figure => ({ figure })), ...RELIEFS.map(relief => ({ relief })), ...CORNERS.map(corner => ({ corner })),
    ...TEXTURES.map(texture => ({ texture })), { frame: 0 }, { frame: 6, figureSize: 100 }]
  for (const join of JOINS) for (const spec of specs) for (const size of [8, 16, 32, 64]) {
    const source = { tiles: generateBlockTiles({ ...spec, join }, palette, size), tileSize: size, colors: palette }
    const { issues } = inspectAtlas(variantAtlas(source, true), source)
    assert.deepEqual(issues.filter(i => !i.warning && i.code !== 'palette'), [], JSON.stringify({ ...spec, join, size }))
  }
})

test('bigger tiles are whole pixels of the 32px drawing', () => {
  const a = generateBlockTiles({}, palette, 32)[1], b = generateBlockTiles({}, palette, 64)[1]
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) assert.deepEqual(px(b, x, y), px(a, x >> 1, y >> 1))
})

test('a saved definition regenerates the same blocks, and bad values are repaired', () => {
  const definition = { mode: 'procedural', biomeId: 'g-stonebrick', colors: palette, proceduralParams: { seed: 9, blocks: { figure: 'cross' } } }
  const saved = tilesFromDefinition(JSON.parse(JSON.stringify(definition)), 32)
  assert.deepEqual(saved[1].data, generateBlockTiles({ figure: 'cross' }, palette, 32, 9)[1].data)
  assert.deepEqual(blockSpec({ figure: 'x', frame: 99, figureSize: 'a' }), { ...BLOCK_DEFAULT, frame: 6 })
})

test('textured blocks vary per cell and plain ones never get turned around', () => {
  const of = texture => variantAtlas({ tiles: generateBlockTiles({ texture }, palette, 32), tileSize: 32 }, true)
  const seen = new Set(Array.from({ length: 20 }, (_, x) => of('grain').resolve(47, x, 0)))
  assert.ok(seen.size > 2)
  assert.equal(of('plain').tiles.length, 48)
})
