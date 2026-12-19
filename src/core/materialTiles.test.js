import test from 'node:test'
import assert from 'node:assert/strict'

if (!globalThis.ImageData) globalThis.ImageData = class { constructor(data, width, height) { this.data = data; this.width = width; this.height = height } }
const { materialTiles, materialBlocks, ART } = await import('./materialTiles.js')
const { variantAtlas, visualIndex, FILL_INDEX } = await import('./tileVariants.js')
const { computeIndexMap } = await import('./autotile.js')
const { periodic, transpose, graft } = await import('./quilt.js')

const P = 64
// Every pixel of the patch has its own colour, so any misplaced one is found.
function coded() {
  const d = new Uint8ClampedArray(P * P * 4)
  for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) d.set([60 + x * 3, 60 + y * 3, 100, 255], (y * P + x) * 4)
  return d
}
// Irregular blobs that do not repeat: a drawing with a bad join.
function blobs() {
  const d = new Uint8ClampedArray(P * P * 4)
  for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) {
    const v = Math.round((Math.sin(x * 0.31) + Math.sin(y * 0.23 + x * 0.11) + 2) * 2) * 24
    d.set([v + 20, v, v >> 1, 255], (y * P + x) * 4)
  }
  return d
}
const draw = (tiles, size, grid, w, h) => {
  const atlas = variantAtlas({ tiles, tileSize: size }), out = new Uint8ClampedArray(w * h * size * size * 4)
  computeIndexMap(grid, w, h).forEach((id, i) => {
    const x = i % w, y = Math.floor(i / w), t = atlas.tiles[visualIndex(atlas, id, -1, x, y)]
    for (let r = 0; r < size; r++) out.set(t.data.subarray(r * size * 4, (r + 1) * size * 4), ((y * size + r) * w * size + x * size) * 4)
  })
  return out
}

test('buried ground shows one continuous drawing across tiles', () => {
  const body = coded(), w = 6, h = 6, W = w * ART
  const out = draw(materialTiles({ body }, ART), ART, new Uint8Array(w * h).fill(1), w, h)
  // Away from the edges and from swapped interiors every pixel is in its place.
  let right = 0, all = 0
  for (let y = ART; y < W - ART; y++) for (let x = ART; x < W - ART; x++) {
    const a = (y * W + x) * 4, b = ((y % P) * P + x % P) * 4, e = Math.min(x % ART, y % ART, ART - 1 - x % ART, ART - 1 - y % ART)
    const same = out[a] === body[b] && out[a + 1] === body[b + 1]
    if (e === 0) assert.ok(same, 'tile border at ' + x + ',' + y)
    right += same; all++
  }
  assert.ok(right / all > 0.4)
})

test('the silhouette continues from one tile to the next', () => {
  const w = 5, h = 6, W = w * ART, grid = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 1; x < 4; x++) grid[y * w + x] = 1
  const out = draw(materialTiles({ body: blobs() }, ART), ART, grid, w, h)
  const edge = y => { for (let x = 0; x < W; x++) if (out[(y * W + x) * 4 + 3]) return x }
  for (let y = ART; y < (h - 1) * ART; y++) assert.ok(Math.abs(edge(y) - edge(y + 1)) <= 1, 'jump at row ' + y)
})

test('tile sizes keep exact dimensions, binary alpha and an empty first tile', () => {
  for (const size of [8, 16, 32, 64]) {
    const tiles = materialTiles({ body: blobs() }, size)
    assert.equal(tiles.length, 48)
    assert.ok(tiles[0].data.every(v => v === 0))
    for (const t of tiles.slice(1)) {
      assert.equal(t.data.length, size * size * 4)
      for (let i = 3; i < t.data.length; i += 4) assert.ok(t.data[i] === 0 || t.data[i] === 255)
    }
  }
})

test('blocks of 2 x 2 tiles vary, edges included, and still join', () => {
  const body = new Uint8ClampedArray(P * P * 4) // round stones on a flat base
  for (let y = 0; y < P; y++) for (let x = 0; x < P; x++)
    body.set([...(Math.hypot(x % 21 - 10, y % 32 - 14) < 6 + (x * y >> 9) ? [200, 160, 90] : [90, 60, 40]), 255], (y * P + x) * 4)
  const atlas = variantAtlas({ tiles: materialTiles({ body }, ART), tileSize: ART })
  const bottom = computeIndexMap(new Uint8Array(9).fill(1), 3, 3)[7], seen = new Set()
  for (let x = 0; x < 80; x += 2) seen.add(atlas.resolve(bottom, x, 0))
  assert.ok(seen.size > 1)
  // Left column of the block: identical in every version.
  const [a, ...rest] = [...seen].map(n => atlas.tiles[n].data)
  for (const b of rest) {
    assert.notDeepEqual(a, b)
    for (let y = 0; y < ART; y++) assert.deepEqual([...a.slice(y * ART * 4, y * ART * 4 + 4)], [...b.slice(y * ART * 4, y * ART * 4 + 4)])
  }
})

test('a hand-edited tile keeps its drawing in every position', () => {
  const tiles = materialTiles({ body: blobs() }, 16).slice()
  tiles[FILL_INDEX] = new ImageData(new Uint8ClampedArray(16 * 16 * 4).fill(255), 16, 16)
  const atlas = variantAtlas({ tiles, tileSize: 16 })
  for (let i = 0; i < 9; i++) assert.equal(atlas.resolve(FILL_INDEX, i % 3, Math.floor(i / 3)), FILL_INDEX)
  assert.notEqual(atlas.resolve(1, 0, 0), 1)
})

test('the atlas is shared, its slots know their origin and the export has four blocks', () => {
  const source = { tiles: materialTiles({ body: blobs() }, 16), tileSize: 16 }, atlas = variantAtlas(source)
  assert.equal(variantAtlas(source), atlas)
  assert.equal(atlas.tiles.length, 48 + atlas.origins.length)
  for (let i = 1; i < 48; i++) assert.equal(atlas.origins[atlas.resolve(i, 3, 5) - 48], i)
  const blocks = materialBlocks(source.tiles, 16)
  assert.equal(blocks.length, 4)
  assert.ok(blocks.every(b => b.length === 48 && b.every(t => t.width === 16)))
  assert.equal(materialBlocks([new ImageData(new Uint8ClampedArray(4), 1, 1)], 1), null)
})

test('the seam repair joins both directions and only copies pixels', () => {
  const img = { data: blobs(), w: P, h: P }, known = new Set()
  for (let i = 0; i < img.data.length; i += 4) known.add(img.data.slice(i, i + 3).join())
  const out = periodic(img)
  // Roughest join between neighbouring columns inside the original drawing.
  const join = ({ data, w, h }, x0, x1) => { let s = 0; for (let y = 0; y < h; y++) s += Math.abs(data[(y * w + x0) * 4 + 1] - data[(y * w + x1) * 4 + 1]); return s / h }
  for (const turn of [v => v, transpose]) {
    const before = turn(img), after = turn(out)
    const worst = Math.max(...Array.from({ length: P - 1 }, (_, x) => join(before, x, x + 1)))
    assert.ok(join(before, P - 1, 0) > worst * 1.2, 'the sample must start with a visible seam')
    assert.ok(join(after, P - 1, 0) <= worst * 1.05)
  }
  for (let i = 0; i < out.data.length; i += 4) assert.ok(known.has(out.data.slice(i, i + 3).join()))
})

test('a swapped interior never touches the tile border', () => {
  const n = 32, a = new Uint8ClampedArray(n * n * 4).fill(200), b = new Uint8ClampedArray(n * n * 4).fill(90)
  const { data } = graft(a, b, n)
  let changed = 0
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = data[(y * n + x) * 4]
    if (Math.min(x, y, n - 1 - x, n - 1 - y) === 0) assert.equal(v, 200)
    else if (v === 90) changed++
  }
  assert.ok(changed > 100)
})
