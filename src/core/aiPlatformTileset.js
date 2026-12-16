// AI platformer tileset for the Editor: ONE image (a 2x2 sheet) becomes a
// side-view autotile set. Cells:
//   top left     surface cover edge (grass, moss, snow...) drawn on magenta
//   top right    body material, chunky pixels, seamless
//   bottom left  hanging underside (roots, drips, icicles) drawn on magenta
//   bottom right rim material for exposed sides (cliff face, bricks...)
// The engine composes the 47 tiles from them (platformTiles.js), so autotiling
// is always correct. With a reference image the sheet is an edit of it.
import { generateImage } from './aiTile.js'
import { ART_PX } from './platformArt.js'
import { postprocessTilePixels, quantizePixels } from './aiTile.js'
import { bytesToBase64 } from '../lib/serialize.js'

const magenta = (d, i) => d[i] > 150 && d[i + 2] > 150 && d[i + 1] < 120 && d[i] - d[i + 1] > 70 && d[i + 2] - d[i + 1] > 70

// 'clean' (default): classic 16-bit platformer look — few flat colours, simple
// sparse motifs, no noise. 'detailed': richer illustration-like pixel art.
export const STYLES = ['clean', 'detailed']
const CLEAN = 'Clean classic 16-bit platformer pixel art: at most 5 or 6 flat colours per material, large flat areas of one base colour, simple sparse motifs (a few bricks, pebbles or cracks spaced apart on the flat base), a 1-pixel darker outline where materials meet, bright saturated top cover. No texture noise, no speckles, no dithering, no gradients, no realistic detail.'
const DETAILED = 'Crisp hand-made pixel art, coherent limited palette, readable shading, light from the top left.'

export function platformTilesetPrompt(subject, { cover = true, underside = true, reference = false, style = 'clean' } = {}) {
  return [
    `A side-view terrain tileset for a 2D platformer game: ${subject.trim()}.`,
    reference
      ? 'Match the input image exactly: its pixel art style, palette, outline weight, shading and lighting. Do not copy its layout or objects.'
      : style === 'detailed' ? DETAILED : CLEAN,
    `A precise 2 by 2 grid of four equal 512px square cells. Inside every cell draw at a resolution of exactly ${ART_PX} by ${ART_PX} big chunky pixels (each pixel a solid 16 by 16 block), like one game tile magnified. Bold readable shapes a few pixels wide, never fine noise or gradients.`,
    cover
      ? 'Top left: the surface cover that grows on top of this ground (grass, moss, snow, crystals or whatever fits): a horizontal band across the upper third, continuous from the left edge to the right edge, with tufts sticking up and uneven bits hanging down. Everything else in that cell is solid flat #FF00FF.'
      : 'Top left: solid flat #FF00FF only.',
    'Top right: the ground body material, filling the cell edge to edge and repeating seamlessly in every direction.',
    underside
      ? 'Bottom left: what hangs under a floating platform of this ground (roots, drips, icicles, vines or stalactites): a band across the upper half that is solid body material along its top edge, with uneven pieces hanging down. Everything below and around is solid flat #FF00FF.'
      : 'Bottom left: solid flat #FF00FF only.',
    'Bottom right: the outer rim of this ground as seen on a cliff side (a slightly darker, more weathered or bricked version of the body), filling the cell and repeating seamlessly.',
    'No borders, frames, gaps between cells, text, sky, characters or objects. Never use magenta in the top right and bottom right cells.',
  ].join('\n')
}

function cell(image, n, margin) {
  const half = image.width / 2, side = half - 2 * margin
  const ox = (n % 2) * half + margin, oy = (n >> 1) * half + margin
  const out = new Uint8ClampedArray(side * side * 4)
  for (let y = 0; y < side; y++) out.set(image.data.subarray(((oy + y) * image.width + ox) * 4, ((oy + y) * image.width + ox + side) * 4), y * side * 4)
  return { data: out, side }
}

// The model rarely draws exactly ART_PX pixels per cell: find the grid of its
// pixel blocks so one drawn pixel becomes one tile pixel instead of being
// averaged into noise. Strong colour changes sit on block boundaries, so the
// block size is the LARGEST period on which nearly all of them line up (every
// divisor of the true size also lines up; multiples of it do not). Works for
// detailed art and for flat art with large plain areas alike.
export function estimatePixelSize(data, side) {
  const edges = []
  const diff = (a, b) => Math.abs(data[a] - data[b]) + Math.abs(data[a + 1] - data[b + 1]) + Math.abs(data[a + 2] - data[b + 2])
  for (let y = 3; y < side; y += 9) for (let x = 1; x < side; x++)
    if (diff((y * side + x) * 4, (y * side + x - 1) * 4) > 60) edges.push(x)
  for (let x = 3; x < side; x += 9) for (let y = 1; y < side; y++)
    if (diff((y * side + x) * 4, ((y - 1) * side + x) * 4) > 60) edges.push(y)
  if (edges.length < 20) return 0
  for (let b = 24; b >= 3; b--) {
    const phase = new Array(b).fill(0)
    for (const e of edges) phase[e % b]++
    // Allow one pixel of slack around the boundary (anti-aliased model output).
    let best = 0
    for (let p = 0; p < b; p++) best = Math.max(best, phase[p] + phase[(p + 1) % b] + phase[(p + b - 1) % b])
    if (best / edges.length >= (b <= 4 ? 0.95 : 0.8)) return b
  }
  return 0 // no block structure found
}

// Point-sample one pixel per drawn block: crisp, no averaging.
function sample(data, side, x0, y0, step, size) {
  const out = new Uint8ClampedArray(size * size * 4)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const sx = Math.min(side - 1, Math.floor(x0 + (x + 0.5) * step)), sy = Math.min(side - 1, Math.floor(y0 + (y + 0.5) * step))
    out.set(data.subarray((sy * side + sx) * 4, (sy * side + sx) * 4 + 4), (y * size + x) * 4)
  }
  return out
}

// Area-average a tile-sized window: keeps thin outlines of flat art, which
// point sampling at a large step would skip.
// Alpha-weighted: transparent (keyed magenta) pixels add coverage but never
// colour, so drawn pieces keep clean edges instead of a pink fringe.
export function area(data, side, x0, y0, step, size) {
  const win = Math.min(side, Math.round(step * size))
  x0 = Math.max(0, Math.min(side - win, Math.round(x0))); y0 = Math.max(0, Math.min(side - win, Math.round(y0)))
  const out = new Uint8ClampedArray(size * size * 4)
  for (let ty = 0; ty < size; ty++) for (let tx = 0; tx < size; tx++) {
    const sx0 = x0 + Math.floor(tx * win / size), sx1 = x0 + Math.max(Math.floor((tx + 1) * win / size), Math.floor(tx * win / size) + 1)
    const sy0 = y0 + Math.floor(ty * win / size), sy1 = y0 + Math.max(Math.floor((ty + 1) * win / size), Math.floor(ty * win / size) + 1)
    let r = 0, g = 0, b = 0, a = 0, n = 0
    for (let y = sy0; y < sy1; y++) for (let x = sx0; x < sx1; x++) {
      const k = (y * side + x) * 4, w = data[k + 3]
      r += data[k] * w; g += data[k + 1] * w; b += data[k + 2] * w; a += w; n++
    }
    const o = (ty * size + tx) * 4
    if (a) { out[o] = r / a; out[o + 1] = g / a; out[o + 2] = b / a }
    out[o + 3] = a / n
  }
  return out
}

// How many source pixels one tile pixel covers: one drawn block, but never a
// window bigger than the cell.
const stepFor = (block, side, size) => block >= 2 ? Math.min(block, side / size) : side / size

// Clean style: snap to a few flat colours and drop isolated pixels, so a
// piece reads as flat areas with simple motifs even if the model added grain.
const CLEAN_COLORS = 6
export function despeckle(px, size, wrap = false) {
  const out = new Uint8ClampedArray(px)
  const at = (x, y) => {
    if (wrap) { x = (x + size) % size; y = (y + size) % size } else if (x < 0 || y < 0 || x >= size || y >= size) return -1
    const k = (y * size + x) * 4
    return px[k + 3] ? (px[k] << 16) | (px[k + 1] << 8) | px[k + 2] : -1
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const me = at(x, y)
    if (me < 0) continue
    const n = [at(x - 1, y), at(x + 1, y), at(x, y - 1), at(x, y + 1)].filter(c => c >= 0)
    const count = new Map()
    for (const c of n) count.set(c, (count.get(c) || 0) + 1)
    let best = me, most = 0
    for (const [c, k] of count) if (k > most) { most = k; best = c }
    if (best !== me && most >= 3 && !n.includes(me)) {
      const k = (y * size + x) * 4
      out[k] = best >> 16; out[k + 1] = (best >> 8) & 255; out[k + 2] = best & 255
    }
  }
  return out
}

function flatten(px, size, wrap) {
  const opaque = new Uint8ClampedArray(px)
  for (let i = 3; i < opaque.length; i += 4) opaque[i] = 255
  const q = quantizePixels(opaque, size, size, CLEAN_COLORS, 'nearest').data
  for (let i = 3; i < q.length; i += 4) q[i] = px[i]
  return despeckle(q, size, wrap)
}

// Body/rim: a tile-sized window of drawn blocks, then the palette and seam pass.
export function bodyTexture(image, n, size, block, style = 'clean', scale) {
  const { data, side } = cell(image, n, 0)
  const step = scale ?? stepFor(block ?? estimatePixelSize(data, side), side, size)
  const win = step * size, off = (side - win) / 2
  if (style === 'clean') {
    const px = area(data, side, off, off, step, size)
    return bytesToBase64(flatten(postprocessTilePixels(px, size, size, size, { maxColors: CLEAN_COLORS }).pixels, size, true))
  }
  const px = sample(data, side, off, off, step, size)
  return bytesToBase64(postprocessTilePixels(px, size, size, size).pixels)
}

// A drawn piece on magenta → hard-alpha texture at tile size, or null if the
// model left the cell empty or filled it. `anchor`: 'top' keeps the cover's
// upper edge near the top of the tile; 'start' takes the underside from its top.
export function shapedCell(image, n, size, anchor = 'top', block, style = 'clean', scale) {
  const { data, side } = cell(image, n, 0)
  for (let i = 0; i < data.length; i += 4) if (magenta(data, i)) data[i + 3] = 0
  let top = -1, bottom = -1
  for (let y = 0; y < side; y++) {
    let row = 0
    for (let x = 0; x < side; x++) if (data[(y * side + x) * 4 + 3]) row++
    if (row > side * 0.2) { if (top < 0) top = y; bottom = y }
  }
  if (top < 0) return null
  const step = scale ?? stepFor(block ?? estimatePixelSize(data, side), side, size)
  const win = step * size
  // Keep the whole drawn band in the window when it fits, starting a little above it.
  const y0 = Math.max(0, Math.min(side - win, anchor === 'top' ? top - step : top))
  const small = style === 'clean' ? area(data, side, 0, y0, step, size) : sample(data, side, 0, y0, step, size)
  let drawn = 0
  for (let i = 0; i < small.length; i += 4) {
    if (small[i + 3] >= 128) { small[i + 3] = 255; drawn++ } else small.fill(0, i, i + 4)
  }
  if (!(drawn >= size * 2 && drawn < size * size * 0.85)) return null
  return bytesToBase64(style === 'clean' ? flatten(small, size, false) : small)
}

const COVER_SHARE = 0.5
export function cleanScale(image, side, size, cover = true) {
  const max = side / size
  if (!cover) return max * 0.75
  const { data } = cell(image, 0, 0)
  let top = -1, bottom = -1
  for (let y = 0; y < side; y++) {
    let row = 0
    for (let x = 0; x < side; x++) if (!magenta(data, (y * side + x) * 4)) row++
    if (row > side * 0.2) { if (top < 0) top = y; bottom = y }
  }
  if (top < 0) return max * 0.75
  return Math.max(max * 0.35, Math.min(max, (bottom - top + 1) / (COVER_SHARE * size)))
}

export function sheetToDefinition(image, size, { cover = true, underside = true, label = '', style = 'clean' } = {}) {
  if (image.width !== image.height || image.width < 64) throw Error('Unexpected image size')
  // All four cells are drawn at one scale: measure it on the body, the most
  // regular cell (shading on magenta pieces can fool the measurement).
  const body = cell(image, 1, 0)
  const block = estimatePixelSize(body.data, body.side)
  // The model draws the cover band much larger than the body motifs: size the
  // cover (and underside) so the band takes about half of the tile height (blade tips thin out when averaged).
  const scale = style === 'clean' ? cleanScale(image, body.side, size, cover) : undefined
  const capPixels = cover ? shapedCell(image, 0, size, 'top', block, style, scale) : null
  const underPixels = underside ? shapedCell(image, 2, size, 'start', block, style, scale) : null
  return {
    mode: 'platform', label, style,
    // Body and rim keep the drawn pixel scale (their motifs are drawn small);
    // only the cover and underside are sized by the cover band.
    bodyPixels: bodyTexture(image, 1, size, block, style),
    edgePixels: bodyTexture(image, 3, size, block, style),
    ...(capPixels ? { capPixels } : {}),
    ...(underPixels ? { underPixels } : {}),
    artSource: 'generated',
  }
}

export async function generatePlatformTilesetWithAI({ subject, tileSize, cover = true, underside = true, reference, signal, style = 'clean' }) {
  if (!subject?.trim()) throw Error('Describe the ground material.')
  const prompt = platformTilesetPrompt(subject, { cover, underside, reference: !!reference, style })
  const image = await generateImage({ prompt, signal, quality: 'low', ...(reference ? { image: reference } : {}) })
  const definition = sheetToDefinition(image, tileSize, { cover, underside, label: subject.trim().slice(0, 40), style })
  const missing = [cover && !definition.capPixels && 'cover', underside && !definition.underPixels && 'underside'].filter(Boolean)
  return { definition, sheet: { data: image.data, width: image.width, height: image.height }, missing, prompt }
}
