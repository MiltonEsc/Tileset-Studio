import test from 'node:test'
import assert from 'node:assert/strict'

if (!globalThis.ImageData) globalThis.ImageData = class { constructor(data, width, height) { this.data = data; this.width = width; this.height = height } }
const { sheetToDefinition, platformTilesetPrompt, estimatePixelSize } = await import('./aiPlatformTileset.js')
const { tilesFromDefinition } = await import('./tilesetDefinition.js')

// Synthetic 512px sheet: green band on magenta (TL), brown body (TR),
// purple drips on magenta (BL), grey rim (BR).
function sheet({ emptyCover = false } = {}) {
  const W = 512, h = 256, d = new Uint8ClampedArray(W * W * 4)
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const cx = x % h, cy = y % h, q = (y >= h ? 2 : 0) + (x >= h ? 1 : 0)
    let c
    if (q === 0) c = !emptyCover && cy >= 30 && cy < 90 ? [50, 190, 60] : [255, 0, 255]
    else if (q === 1) c = (cx >> 3) % 2 ? [120, 70, 40] : [100, 55, 30]
    else if (q === 2) c = cy < 60 || (cy < 140 && cx % 32 < 8) ? [90, 40, 150] : [255, 0, 255]
    else c = [130, 130, 130]
    d.set([...c, 255], (y * W + x) * 4)
  }
  return { data: d, width: W, height: W }
}

test('a 2x2 sheet becomes a platform definition with shaped cover and underside', () => {
  const def = sheetToDefinition(sheet(), 32, { label: 'tierra' })
  assert.equal(def.mode, 'platform')
  for (const k of ['bodyPixels', 'edgePixels', 'capPixels', 'underPixels']) assert.equal(typeof def[k], 'string', k)
  const tiles = tilesFromDefinition(def, 32)
  assert.equal(tiles.length, 48)
  assert.ok(tiles.slice(1).every(t => t.width === 32))
})

test('an empty cover cell is dropped instead of painting magenta or nothing', () => {
  const def = sheetToDefinition(sheet({ emptyCover: true }), 32)
  assert.equal(def.capPixels, undefined)
  assert.equal(typeof def.underPixels, 'string')
})

test('the prompt follows the options and asks for chunky pixels', () => {
  const p = platformTilesetPrompt('tierra con raíces', { cover: false, underside: true, reference: true })
  assert.match(p, /32 by 32 big chunky pixels/)
  assert.match(p, /Top left: solid flat #FF00FF only/)
  assert.match(p, /Match the input image/)
})

test('the drawn pixel size is measured from the art', () => {
  for (const block of [6, 8, 12]) {
    const side = 256, d = new Uint8ClampedArray(side * side * 4)
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
      const v = ((Math.floor(x / block) * 7 + Math.floor(y / block) * 13) % 5) * 40
      d.set([v, 255 - v, (v * 3) % 255, 255], (y * side + x) * 4)
    }
    assert.equal(estimatePixelSize(d, side), block)
  }
})
