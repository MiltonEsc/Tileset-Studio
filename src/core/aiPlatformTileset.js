// AI platformer tileset for the Editor: ONE image (a 2x2 sheet) becomes a
// side-view autotile set. Every cell is a picture of 2 by 2 game tiles (4 by 4 when a style sheet asks for
// 16 art pixels per tile: the model draws about 64 pixels across either way):
//   top left     surface cover (grass, moss, snow...) drawn on magenta
//   top right    body material
//   bottom left  hanging underside (roots, drips, icicles) drawn on magenta
//   bottom right the same material again, arranged differently
// The model only paints material. Joins, edges, corners, outline and lighting
// are composed by materialTiles.js, so any material autotiles correctly.
import { generateImage, quantizePixels } from './aiTile.js'
import { bytesToBase64, base64ToBytes } from '../lib/serialize.js'
import { periodic, periodicX } from './quilt.js'
import { ART as FINE, CELL as SIDE } from './materialTiles.js'
import { composerLook, styleLines, parseStyle } from './styleSheet.js'
import { generateText } from './aiText.js'

const magenta = (d, i) => d[i] > 150 && d[i + 2] > 150 && d[i + 1] < 120 && d[i] - d[i + 1] > 70 && d[i + 2] - d[i + 1] > 70

// 'clean' (default): flat 16-bit look. 'detailed': more tones per form.
export const STYLES = ['clean', 'detailed']
const COLORS = { clean: { body: 8, trim: 8 }, detailed: { body: 16, trim: 12 } }
const CLEAN = 'Palette: 5 to 7 flat colours per material. Each form is a flat base tone, one highlight plane and one shadow plane, separated by a thin dark line.'
const DETAILED = 'Palette: 8 to 12 colours per material in a smooth ramp of 5 values. Forms are modelled with highlight, light, mid, shadow and a dark contact line.'

const COVER_EDGE = {
  straight: 'with a flat top and a straight lower edge',
  wavy: 'with a flat top and a softly waving lower edge',
  dripping: 'with a flat top and long rounded drops of different lengths hanging from its lower edge',
  tufted: 'with small tufts sticking out of its top and an irregular lower edge hanging over the ground',
}

export function platformTilesetPrompt(subject, { cover = true, underside = true, reference = false, style = 'clean', sheet = null } = {}) {
  const ART = sheet?.pixels || FINE, SPAN = SIDE / ART, px = (a, b) => `${Math.round(ART * a)} to ${Math.round(ART * b)}`
  const band = sheet?.cover === 'thick' ? [0.5, 0.65] : [0.32, 0.44]
  return [
    `Professional pixel art terrain materials for the autotiled ground of a side-view 2D platformer game: ${subject.trim()}.`,
    ...(sheet ? [
      ...(reference ? ['The input image shows the target art STYLE only. Draw the new material as if the same artist were drawing another area of the same game: same pixel size, same simplicity, same way of stepping tones and cutting shapes. Do not take its materials, objects, colours, text or layout.'] : []),
      ...styleLines(sheet),
    ] : [reference
      ? 'Study the input image and match its craft exactly: palette, how pixels are grouped into clusters, size of the forms, line weight, shading planes and light direction. Use it only as a style guide: do not copy its layout or objects.'
      : style === 'detailed' ? DETAILED : CLEAN]),
    `Canvas: a precise 2 by 2 grid of four equal 512px cells. Every cell is drawn at exactly ${SIDE} by ${SIDE} art pixels: each art pixel is one solid ${512 / SIDE} by ${512 / SIDE} block aligned to the grid. One game tile is ${ART} art pixels, so a cell shows an area of ${SPAN} by ${SPAN} tiles.`,
    'Pixel craft: group pixels into deliberate clusters of 3 or more with clean stepped contours. No single stray pixels, noise, ' + (sheet?.shading === 'soft' ? 'blur or anti-aliasing.' : 'dithering, blur, anti-aliasing or soft gradients.'),
    (sheet ? 'Fill' : 'Form: fill') + ' the material with its own characteristic shapes, whatever it is (stones, bricks, planks, plates, scales, strata, crystals, fibres, flesh, circuits). ' + (sheet ? '' : 'Mix large, medium and small shapes, the largest 12 to 20 art pixels wide. ') + 'Built materials keep regular courses that fit the cell a whole number of times.',
    'Light: the same light from the top left in all four cells. Highlights sit on top left planes, shadows on bottom right planes, shadows shift cooler and highlights warmer. Overall brightness stays even from edge to edge, without vignette, spotlight or darker sides.',
    'Continuity: shapes run off each edge of a material cell and continue on the opposite edge. No frame, outline or gap around a cell.',
    cover
      ? 'Top left: the natural surface that covers the top of this ground (grass, snow, moss, ash, dust, crystals, metal trim or whatever fits), in colours that stand out from the body. A horizontal band ' + (sheet ? `${px(...band)} art pixels thick that crosses the whole cell at mid height, flat enough to walk on, ${COVER_EDGE[sheet.coverEdge]}. The band itself has no dark outline` : '10 to 14 art pixels thick that crosses the whole cell at mid height, flat enough to walk on, with a bright top edge, small tufts or bumps up to 8 art pixels above it and an irregular lower edge hanging over the ground') + '. Draw only the cover itself, without body material under it. All the rest is solid flat #FF00FF.'
      : 'Top left: solid flat #FF00FF only.',
    'Top right: the body material, filling the cell.',
    underside
      ? 'Bottom left: the underside of a floating platform: body material across the upper third, ending in an irregular lower edge with pieces that hang down up to ' + Math.round(ART * 0.38) + ' art pixels (roots, drips, icicles, rubble or whatever fits). All the rest is solid flat #FF00FF.'
      : 'Bottom left: solid flat #FF00FF only.',
    'Bottom right: the same body material with identical palette, brightness and scale, but a different arrangement of shapes.',
    'No text, sky, characters or separate objects. Magenta appears only as the background of the left cells.',
  ].join('\n')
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

// One cell at art resolution. Reads the middle of each drawn block, away from
// its blurred borders. Magenta becomes transparent.
function readCell(image, n, keyed) {
  const step = image.width / 2 / SIDE, ox = (n % 2) * image.width / 2, oy = (n >> 1) * image.width / 2
  const out = new Uint8ClampedArray(SIDE * SIDE * 4), lo = step * 0.25, hi = step * 0.75
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
    let r = 0, g = 0, b = 0, solid = 0, all = 0
    const x0 = Math.floor(ox + x * step + lo), x1 = Math.max(x0 + 1, Math.ceil(ox + x * step + hi))
    const y0 = Math.floor(oy + y * step + lo), y1 = Math.max(y0 + 1, Math.ceil(oy + y * step + hi))
    for (let v = y0; v < y1; v++) for (let u = x0; u < x1; u++) {
      const i = (v * image.width + u) * 4
      all++
      if (keyed && magenta(image.data, i)) continue
      r += image.data[i]; g += image.data[i + 1]; b += image.data[i + 2]; solid++
    }
    if (solid * 2 > all) out.set([r / solid, g / solid, b / solid, 255], (y * SIDE + x) * 4)
  }
  return out
}

// Take out slow brightness changes (vignette, a darker side): they are what
// makes a repeated patch look like a chessboard. Drawn shapes are untouched.
function evenLight(px) {
  const R = SIDE >> 2, lum = new Float64Array(SIDE * SIDE)
  let mean = 0
  for (let i = 0; i < lum.length; i++) mean += lum[i] = px[i * 4] * 0.299 + px[i * 4 + 1] * 0.587 + px[i * 4 + 2] * 0.114
  mean /= lum.length
  const blur = (src, dx, dy) => Float64Array.from(src, (_, i) => {
    const x = i % SIDE, y = Math.floor(i / SIDE)
    let sum = 0, n = 0
    for (let k = -R; k <= R; k++) {
      const u = x + k * dx, v = y + k * dy
      if (u >= 0 && v >= 0 && u < SIDE && v < SIDE) { sum += src[v * SIDE + u]; n++ }
    }
    return sum / n
  })
  const slow = blur(blur(lum, 1, 0), 0, 1), out = new Uint8ClampedArray(px)
  for (let i = 0; i < lum.length; i++) {
    const f = Math.max(0.7, Math.min(1.4, mean / Math.max(1, slow[i])))
    for (let c = 0; c < 3; c++) out[i * 4 + c] = px[i * 4 + c] * f
  }
  return out
}

// Pixels near the border of a keyed drawing may be mixed with the magenta behind
// it (pink grass tips). "Pinkness" is judged against the drawing's own core, so
// purple materials stay purple. A mixed pixel takes the core colour that, mixed
// with magenta, explains it best.
const pink = (d, i) => Math.min(d[i], d[i + 2]) - d[i + 1]
function cleanFringe(px, w, h) {
  const at = (x, y) => x < 0 || x >= w || y < 0 || y >= h ? 1 : px[(y * w + x) * 4 + 3]
  const near = (x, y, r) => { for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) if (!at(x + u, y + v)) return true; return false }
  const core = [], rim = []
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (at(x, y)) (near(x, y, 2) ? rim : core).push((y * w + x) * 4)
  if (core.length < 20) return px
  const levels = core.map(i => pink(px, i)).sort((a, b) => a - b), limit = levels[Math.floor(levels.length * 0.9)] + 12
  const colors = [...new Map([...core, ...rim].filter(i => pink(px, i) <= limit)
    .map(i => [px[i] >> 2 << 16 | px[i + 1] >> 2 << 8 | px[i + 2] >> 2, [px[i], px[i + 1], px[i + 2]]])).values()]
  const out = new Uint8ClampedArray(px)
  for (const i of rim) {
    if (pink(px, i) <= limit) continue
    let best = null, dist = Infinity
    for (const c of colors) {
      const m = [255 - c[0], -c[1], 255 - c[2]], v = [px[i] - c[0], px[i + 1] - c[1], px[i + 2] - c[2]]
      const t = Math.max(0, Math.min(0.8, (v[0] * m[0] + v[1] * m[1] + v[2] * m[2]) / (m[0] ** 2 + m[1] ** 2 + m[2] ** 2)))
      const d = (v[0] - t * m[0]) ** 2 + (v[1] - t * m[1]) ** 2 + (v[2] - t * m[2]) ** 2
      if (d < dist) { dist = d; best = c }
    }
    if (best) out.set(best, i)
  }
  return out
}

// Flat colours without stray pixels. Transparent pixels do not cost a colour.
function paint(px, w, h, colors) {
  const solid = new Uint8ClampedArray(px)
  let any = 0
  for (let i = 0; i < px.length; i += 4) if (px[i + 3]) { any = i; break }
  for (let i = 0, last = any; i < px.length; i += 4) {
    if (px[i + 3]) last = i
    else solid.set([px[last], px[last + 1], px[last + 2], 255], i)
  }
  const q = quantizePixels(solid, w, h, colors, 'nearest').data
  for (let i = 0; i < q.length; i += 4) if (!px[i + 3]) q.fill(0, i, i + 4)
  return q
}

const coverage = (px, y) => { let n = 0; for (let x = 0; x < SIDE; x++) if (px[(y * SIDE + x) * 4 + 3]) n++; return n / SIDE }
const rows = (px, list) => {
  const out = new Uint8ClampedArray(SIDE * list.length * 4)
  list.forEach((from, y) => { if (from >= 0 && from < SIDE) out.set(px.subarray(from * SIDE * 4, (from + 1) * SIDE * 4), y * SIDE * 4) })
  return out
}
const drawn = px => { let n = 0; for (let i = 3; i < px.length; i += 4) if (px[i]) n++; return n / (px.length / 4) }

// The cover as a strip one tile tall. capLine: the row you stand on. Tufts keep
// their tips: the strip starts at the highest one when it fits.
function coverStrip(px, colors, ART, thick) {
  const u = ART / FINE
  const share = drawn(px)
  if (share < 0.04 || share > 0.85) return null
  const all = Array.from({ length: SIDE }, (_, y) => coverage(px, y))
  const ground = all.findIndex(c => c >= 0.6), tip = all.findIndex(c => c > 0.02)
  if (ground < 0) return null
  const start = Math.max(tip, ground - 10 * u), capLine = ground - start
  const deep = Math.min(ART - 5 * u, capLine + (thick ? 23 : 18) * u)
  const strip = rows(px, Array.from({ length: ART }, (_, y) => y < deep ? start + y : -1))
  const joined = periodicX({ data: cleanFringe(strip, SIDE, ART), w: SIDE, h: ART }).data
  return { pixels: paint(joined, SIDE, ART, colors), line: capLine }
}

// The underside, aligned to the bottom of the tile. Long pieces are shortened.
function underStrip(px, colors, ART) {
  const u = ART / FINE
  const share = drawn(px)
  if (share < 0.04 || share > 0.85) return null
  const all = Array.from({ length: SIDE }, (_, y) => coverage(px, y))
  const solid = all.findLastIndex(c => c >= 0.9), tip = all.findLastIndex(c => c > 0.01)
  if (solid < 5 * u || tip <= solid) return null
  const hang = Math.min(Math.round(13 * u), tip - solid), keep = 6 * u, line = ART - hang - keep
  const list = Array.from({ length: ART }, (_, y) => y < line ? -1
    : y < line + keep ? solid - keep + 1 + y - line
      : solid + Math.round((y - line - keep + 1) * (tip - solid) / hang))
  const joined = periodicX({ data: cleanFringe(rows(px, list), SIDE, ART), w: SIDE, h: ART }).data
  return { pixels: paint(joined, SIDE, ART, colors), line }
}

const meanColor = px => [0, 1, 2].map(c => { let s = 0; for (let i = c; i < px.length; i += 4) s += px[i]; return s / (px.length / 4) })

export function sheetToDefinition(image, { cover = true, underside = true, label = '', style = 'clean', sheet = null } = {}) {
  const ART = sheet?.pixels || FINE
  if (image.width !== image.height || image.width < 256) throw Error('Unexpected image size')
  const colors = sheet ? { body: 14, trim: 10 } // the composer flattens it (cartoon.js), so the sheet can change later
     : COLORS[style] || COLORS.clean
  const body = evenLight(readCell(image, 1, false)), other = evenLight(readCell(image, 3, false))
  // The second arrangement is only useful if it really is the same material.
  const a = meanColor(body), b = meanColor(other)
  const same = Math.max(...a.map((v, i) => Math.abs(v - b[i]))) < 14
  // One palette for both, so a swapped interior never changes colour.
  const both = new Uint8ClampedArray(body.length * (same ? 2 : 1))
  both.set(periodic({ data: body, w: SIDE, h: SIDE }).data)
  if (same) both.set(periodic({ data: other, w: SIDE, h: SIDE }).data, body.length)
  const flat = paint(both, SIDE, SIDE * (same ? 2 : 1), colors.body)
  const tidy = px => bytesToBase64(despeckle(px, SIDE, true))
  const cap = cover ? coverStrip(readCell(image, 0, true), colors.trim, ART, sheet?.cover === 'thick') : null
  const under = underside ? underStrip(readCell(image, 2, true), colors.trim, ART) : null
  return {
    mode: 'platform', version: 2, label, style,
    ...(sheet ? { art: ART, look: composerLook(sheet), styleSheet: sheet } : {}),
    bodyPixels: tidy(flat.slice(0, body.length)),
    ...(same ? { altPixels: tidy(flat.slice(body.length)) } : {}),
    ...(cap ? { capPixels: bytesToBase64(cap.pixels), capLine: cap.line } : {}),
    ...(under ? { underPixels: bytesToBase64(under.pixels), underLine: under.line } : {}),
    artSource: 'generated',
  }
}

// Another style for a tileset that already exists, without a new image. Strips
// are one tile tall, so they are refitted when the art resolution changes.
export function restyle(def, sheet) {
  const from = def.art === 16 ? 16 : 32, art = sheet.pixels, out = { ...def, art, look: composerLook(sheet), styleSheet: sheet }
  delete out.overrides // hand edits belong to the old drawing
  const refit = (b64, offset) => {
    const old = base64ToBytes(b64)
    return bytesToBase64(rows(old, Array.from({ length: art }, (_, y) => y + offset < from ? y + offset : -1)))
  }
  if (from !== art && def.capPixels) {
    const skip = art < from ? Math.max(0, def.capLine - 4) : 0
    out.capPixels = refit(def.capPixels, skip); out.capLine = def.capLine - skip
  }
  if (from !== art && def.underPixels) {
    out.underPixels = refit(def.underPixels, from - art); out.underLine = Math.max(0, def.underLine - (from - art))
  }
  return out
}

// One text call that looks at the reference and describes how it is drawn.
export async function analyseStyle(image, signal) {
  return parseStyle(await generateText({ prompt: 'Describe the drawing style of the attached pixel art.', style: true, image, signal }))
}

export async function generatePlatformTilesetWithAI({ subject, cover = true, underside = true, reference, signal, style = 'clean', sheet = null }) {
  if (!subject?.trim()) throw Error('Describe the ground material.')
  const prompt = platformTilesetPrompt(subject, { cover, underside, reference: !!reference, style, sheet })
  const image = await generateImage({ prompt, signal, quality: 'low', ...(reference ? { image: reference } : {}) })
  const definition = sheetToDefinition(image, { cover, underside, label: subject.trim().slice(0, 40), style, sheet })
  const missing = [cover && !definition.capPixels && 'cover', underside && !definition.underPixels && 'underside'].filter(Boolean)
  return { definition, sheet: { data: image.data, width: image.width, height: image.height }, missing, prompt }
}
