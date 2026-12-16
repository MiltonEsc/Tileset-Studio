import test from 'node:test'
import assert from 'node:assert/strict'

if (!globalThis.ImageData) globalThis.ImageData = class { constructor(data, width, height) { this.data = data; this.width = width; this.height = height } }
const { generateLayeredPlatformTiles, BODY_MATERIALS } = await import('./platformProcedural.js')
const { parsePlatformSpec, platformFormat } = await import('./artSpec.js')
const { tilesFromDefinition } = await import('./tilesetDefinition.js')
const { BITMASK_TO_INDEX, BITS } = await import('../constants/bitmaskTable.js')

const P = (primary, secondary, border, highlight, shadow) => ({ primary, secondary, border, highlight, shadow })
const cover = P('#eef6ff', '#c9dcef', '#4a6280', '#ffffff', '#9db4cc'), body = P('#7b8796', '#5f6a78', '#262d38', '#a9b4c0', '#454e5a')
const all = BITS.T | BITS.B | BITS.L | BITS.R | BITS.TL | BITS.TR | BITS.BL | BITS.BR
const surface = BITS.B | BITS.L | BITS.R | BITS.BL | BITS.BR
const isMagenta = d => { for (let i = 0; i < d.length; i += 4) if (d[i] === 255 && d[i + 1] === 0 && d[i + 2] >= 244) return true; return false }
const bright = (t, y) => { let n = 0; for (let x = 0; x < 32; x++) { const k = (y * 32 + x) * 4; if (t.data[k + 3] && t.data[k] > 200 && t.data[k + 2] > 200) n++ } return n }

test('every body material gets the cover on top only, and no marker leaks', () => {
  for (const material of BODY_MATERIALS) {
    const tiles = generateLayeredPlatformTiles({ coverColors: cover, bodyColors: body, body: material, seed: 3 }, 32)
    assert.equal(tiles.length, 48)
    for (const t of tiles) assert.ok(!isMagenta(t.data), material + ': marker leaked')
    const top = tiles[BITMASK_TO_INDEX.get(surface)], fill = tiles[BITMASK_TO_INDEX.get(all)]
    const topRows = [2, 3, 4, 5, 6].reduce((s, y) => s + bright(top, y), 0)
    assert.ok(topRows > 10, material + ': snow cover on the surface')
    assert.ok(fill.data.every((v, i) => i % 4 !== 3 || v === 255), material + ': solid fill')
  }
})

test('cover false paints the bare body', () => {
  const tiles = generateLayeredPlatformTiles({ coverColors: cover, bodyColors: body, body: 'brick', cover: false, seed: 3 }, 32)
  const top = tiles[BITMASK_TO_INDEX.get(surface)]
  assert.ok([2, 3, 4].reduce((s, y) => s + bright(top, y), 0) < 6)
})

test('a GPT platform spec becomes a saveable procedural definition', () => {
  const raw = JSON.stringify({ name: 'Nieve', cover: true, coverColors: cover, body: 'stone', bodyColors: body, seed: 9,
    art: { vegetation: 30, height: 50, roots: 0, stones: 0, rockSize: 50, light: 'left', intensity: 60, decoration: 'none', density: 30, accent: '#ffffff', budget: 16, variation: 70 } })
  const spec = parsePlatformSpec(raw)
  assert.equal(spec.biomeId, 'forest'); assert.equal(spec.proceduralParams.layered.body, 'stone')
  const tiles = tilesFromDefinition({ mode: 'procedural', ...spec }, 16)
  assert.equal(tiles.length, 48)
  assert.throws(() => parsePlatformSpec(raw.replace('"stone"', '"plastic"')))
  assert.deepEqual(platformFormat.schema.properties.body.enum, BODY_MATERIALS)
})
