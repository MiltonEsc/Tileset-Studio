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
import { postprocessTilePixels } from './aiTile.js'
import { bytesToBase64 } from '../lib/serialize.js'

const magenta = (d, i) => d[i] > 150 && d[i + 2] > 150 && d[i + 1] < 120 && d[i] - d[i + 1] > 70 && d[i + 2] - d[i + 1] > 70

export function platformTilesetPrompt(subject, { cover = true, underside = true, reference = false } = {}) {
  return [
    `A side-view terrain tileset for a 2D platformer game: ${subject.trim()}.`,
    reference
      ? 'Match the input image exactly: its pixel art style, palette, outline weight, shading and lighting. Do not copy its layout or objects.'
      : 'Crisp hand-made pixel art, coherent limited palette, readable shading, light from the top left.',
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

// The model rarely draws exactly ART_PX pixels per cell: measure the size of
// its pixel blocks (the most common short run of equal colour), so one drawn
// pixel can become one tile pixel instead of being averaged into noise.
export function estimatePixelSize(data, side) {
  const runs = new Map()
  const same = (a, b) => Math.abs(data[a] - data[b]) + Math.abs(data[a + 1] - data[b + 1]) + Math.abs(data[a + 2] - data[b + 2]) < 24
  for (let y = 0; y < side; y += 7) {
    let run = 1
    for (let x = 1; x < side; x++) {
      if (same((y * side + x) * 4, (y * side + x - 1) * 4)) { run++; continue }
      if (run >= 2 && run <= 40) runs.set(run, (runs.get(run) || 0) + 1)
      run = 1
    }
  }
  // Runs are multiples of the block size: score each candidate by how many runs it divides.
  let best = 1, score = 0
  for (let b = 3; b <= 24; b++) {
    let s = 0
    for (const [r, n] of runs) if (Math.abs(r / b - Math.round(r / b)) < 0.15 && r >= b) s += n * Math.sqrt(b)
    if (s > score) { score = s; best = b }
  }
  return score ? best : 0 // 0: no block structure found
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

// How many source pixels one tile pixel covers: one drawn block, but never a
// window bigger than the cell.
const stepFor = (block, side, size) => block >= 2 ? Math.min(block, side / size) : side / size

// Body/rim: a tile-sized window of drawn blocks, then the usual palette and seam pass.
export function bodyTexture(image, n, size, block) {
  const { data, side } = cell(image, n, 0)
  const step = stepFor(block ?? estimatePixelSize(data, side), side, size)
  const win = step * size, off = (side - win) / 2
  const px = sample(data, side, off, off, step, size)
  return bytesToBase64(postprocessTilePixels(px, size, size, size).pixels)
}

// A drawn piece on magenta → hard-alpha texture at tile size, or null if the
// model left the cell empty or filled it. `anchor`: 'top' keeps the cover's
// upper edge near the top of the tile; 'start' takes the underside from its top.
export function shapedCell(image, n, size, anchor = 'top', block) {
  const { data, side } = cell(image, n, 0)
  for (let i = 0; i < data.length; i += 4) if (magenta(data, i)) data[i + 3] = 0
  let top = -1, bottom = -1
  for (let y = 0; y < side; y++) {
    let row = 0
    for (let x = 0; x < side; x++) if (data[(y * side + x) * 4 + 3]) row++
    if (row > side * 0.2) { if (top < 0) top = y; bottom = y }
  }
  if (top < 0) return null
  const step = stepFor(block ?? estimatePixelSize(data, side), side, size)
  const win = step * size
  // Keep the whole drawn band in the window when it fits, starting a little above it.
  const y0 = Math.max(0, Math.min(side - win, anchor === 'top' ? top - step : top))
  const small = sample(data, side, 0, y0, step, size)
  let drawn = 0
  for (let i = 0; i < small.length; i += 4) {
    if (small[i + 3] >= 128) { small[i + 3] = 255; drawn++ } else small.fill(0, i, i + 4)
  }
  return drawn >= size * 2 && drawn < size * size * 0.85 ? bytesToBase64(small) : null
}

export function sheetToDefinition(image, size, { cover = true, underside = true, label = '' } = {}) {
  if (image.width !== image.height || image.width < 64) throw Error('Unexpected image size')
  // All four cells are drawn at one scale: measure it on the body, the most
  // regular cell (shading on magenta pieces can fool the measurement).
  const body = cell(image, 1, 0)
  const block = estimatePixelSize(body.data, body.side)
  const capPixels = cover ? shapedCell(image, 0, size, 'top', block) : null
  const underPixels = underside ? shapedCell(image, 2, size, 'start', block) : null
  return {
    mode: 'platform', label,
    bodyPixels: bodyTexture(image, 1, size, block),
    edgePixels: bodyTexture(image, 3, size, block),
    ...(capPixels ? { capPixels } : {}),
    ...(underPixels ? { underPixels } : {}),
    artSource: 'generated',
  }
}

export async function generatePlatformTilesetWithAI({ subject, tileSize, cover = true, underside = true, reference, signal }) {
  if (!subject?.trim()) throw Error('Describe the ground material.')
  const prompt = platformTilesetPrompt(subject, { cover, underside, reference: !!reference })
  const image = await generateImage({ prompt, signal, quality: 'low', ...(reference ? { image: reference } : {}) })
  const definition = sheetToDefinition(image, tileSize, { cover, underside, label: subject.trim().slice(0, 40) })
  const missing = [cover && !definition.capPixels && 'cover', underside && !definition.underPixels && 'underside'].filter(Boolean)
  return { definition, sheet: { data: image.data, width: image.width, height: image.height }, missing, prompt }
}
