import test from 'node:test'
import assert from 'node:assert/strict'
if (!globalThis.ImageData) globalThis.ImageData = class { constructor(data, width, height) { this.data = data; this.width = width; this.height = height } }
const { STYLE_DEFAULT, STYLE_FIELDS, parseStyle, readStyle, styleFormat, styleInput, validReferencePng } = await import('./styleSheet.js')
const { sheetToDefinition, platformTilesetPrompt, restyle } = await import('./aiPlatformTileset.js')
const { tilesFromDefinition } = await import('./tilesetDefinition.js')
const { variantAtlas } = await import('./tileVariants.js')
const { inspectAtlas } = await import('./tileInspector.js')
const { handle } = await import('../../server/art.js')
const { BITMASK_TO_INDEX } = await import('../constants/bitmaskTable.js')

const chunky = { ...STYLE_DEFAULT, pixels: 16, outline: 'thick', edge: 'straight', colors: 4, shapes: 'large', cover: 'thick', coverEdge: 'dripping', notes: 'Simple stepped forms.' }
function image() {
  const W = 1024, d = new Uint8ClampedArray(W * W * 4)
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const cx = x % 512, cy = y % 512, q = (y >= 512 ? 2 : 0) + (x >= 512 ? 1 : 0)
    const c = q === 0 ? (cy >= 160 && cy < (cx % 128 < 48 ? 304 : 256) ? [90, 220, 40] : [255, 0, 255])
      : q === 2 ? (cy < 160 ? [140, 80, 40] : [255, 0, 255])
        : (cx >> 6) + (cy >> 6) & 1 ? [150, 90, 50] : [120, 70, 40]
    d.set([...c, 255], (y * W + x) * 4)
  }
  return { data: d, width: W, height: W }
}

test('sheets are repaired when read and rejected when an answer is incomplete', () => {
  assert.deepEqual(readStyle({ pixels: 99, outline: 'thick', notes: 5 }), { ...STYLE_DEFAULT, outline: 'thick' })
  assert.throws(() => parseStyle('{"pixels":16}'))
  assert.deepEqual(parseStyle(JSON.stringify(chunky)), chunky)
  assert.deepEqual(styleFormat.schema.required, ['measured', ...Object.keys(STYLE_FIELDS), 'notes'])
  const measured = { tileWidth: 15, coverRows: 10, cornerSteps: 1, outlineWidth: 1 }
  const seen = parseStyle(JSON.stringify({ ...chunky, pixels: 32, cover: 'thin', corners: 'square', measured }))
  assert.deepEqual([seen.pixels, seen.cover, seen.corners, seen.measured], [16, 'thick', 'rounded', undefined])
})

test('the sheet replaces the built-in style rules in the prompt', () => {
  const p = platformTilesetPrompt('ladrillo de castillo', { sheet: chunky, reference: true, style: 'clean' })
  for (const r of [/ladrillo de castillo/, /exactly 64 by 64 art pixels/, /4 by 4 tiles/, /at most 4 solid colours/, /big and simple shapes/, /long rounded drops/, /Simple stepped forms/, /Do not take its materials/]) assert.match(p, r)
  assert.doesNotMatch(p, /12 to 20 art pixels|5 to 7 flat colours|undefined|match its craft/)
})

test('a 16 pixel style composes real 16 pixel tiles with a thick contour', () => {
  const def = sheetToDefinition(image(), { sheet: chunky })
  assert.equal(def.art, 16)
  const tiles = tilesFromDefinition(JSON.parse(JSON.stringify(def)), 32)
  for (const t of tiles.slice(1)) for (let y = 0; y < 32; y += 2) for (let x = 0; x < 32; x += 2) for (const [u, v] of [[1, 0], [0, 1], [1, 1]])
    for (let c = 0; c < 4; c++) assert.equal(t.data[(y * 32 + x) * 4 + c], t.data[((y + v) * 32 + x + u) * 4 + c])
  // The whole left side of an isolated block is contour or air.
  const alone = tiles[BITMASK_TO_INDEX.get(0)].data
  for (let y = 12; y < 22; y++) assert.ok(alone[y * 32 * 4] < 70, 'contour at row ' + y)
})

test('every look composes complete atlases at every tile size', () => {
  for (const pixels of STYLE_FIELDS.pixels) for (const outline of STYLE_FIELDS.outline) for (const corners of STYLE_FIELDS.corners) {
    const def = sheetToDefinition(image(), { sheet: { ...chunky, pixels, outline, corners } })
    for (const size of [8, 32, 64]) {
      const source = { tiles: tilesFromDefinition(def, size), tileSize: size }
      const bad = inspectAtlas(variantAtlas(source), source).issues.filter(i => !i.warning && i.code !== 'palette')
      assert.deepEqual(bad, [], JSON.stringify({ pixels, outline, corners, size }))
    }
  }
})

test('a style can change later without a new image', () => {
  const plain = sheetToDefinition(image()) // made without a sheet, 32 art pixels
  for (const pixels of [16, 32]) for (const coverEdge of STYLE_FIELDS.coverEdge) {
    const def = restyle({ ...plain, overrides: { 1: 'x' } }, { ...chunky, pixels, coverEdge })
    assert.equal(def.overrides, undefined)
    const tiles = tilesFromDefinition(JSON.parse(JSON.stringify(def)), 32)
    // Flat colours: base, shape, cover tones, contour and their stepped shadows.
    const colors = new Set(), d = tiles[47].data
    for (let i = 0; i < d.length; i += 4) colors.add(d[i] << 16 | d[i + 1] << 8 | d[i + 2])
    assert.ok(colors.size <= chunky.colors, `${colors.size} colours`)
    const top = tiles[BITMASK_TO_INDEX.get(0)].data, k = (10 * 32 + 16) * 4
    assert.ok(top[k + 1] > top[k], 'the cover is still green on top')
  }
})

test('the server analyses one valid image for one unit', async () => {
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
  assert.ok(validReferencePng(png))
  let sent, units
  const call = body => handle(new Request('http://localhost', { method: 'POST', headers: { Authorization: 'Bearer t' }, body: JSON.stringify(body) }), {
    key: 'k', auth: async () => ({ id: 'u' }), charge: async (_, n) => { units = n; return true },
    send: async (_, init) => { sent = JSON.parse(init.body); return Response.json({ status: 'completed', output: [{ content: [{ type: 'output_text', text: JSON.stringify(chunky) }] }] }) } })
  const res = await call({ kind: 'text', prompt: 'a', style: true, image: png })
  assert.deepEqual(JSON.parse((await res.json()).text), chunky)
  assert.equal(units, 1)
  assert.deepEqual(sent.input, styleInput('a', png))
  assert.equal(sent.text.format.name, 'style_sheet')
  assert.equal((await call({ kind: 'text', prompt: 'a', style: true })).status, 400)
  assert.equal((await call({ kind: 'text', prompt: 'a', image: png })).status, 400)
})
