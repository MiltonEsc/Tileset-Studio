// Side-view autotiles from drawn material (definition: platform, version 2).
//
// Everything is computed at ART pixels per tile, in WORLD coordinates that
// repeat every SPAN tiles. The material is a patch of SPAN x SPAN tiles and a
// cell shows the part its position falls on, so a stone crosses from one tile to
// the next. Silhouette, outline and shading come from one field, the distance to
// the nearest open air, so borders also continue across tiles and corners.
//
// The 48 base tiles are a one-tile version of the same material that repeats on
// its own (classic sheet export). Scenes and engine exports use the full atlas.
import { BITS, INDEX_TO_BITMASK } from '../constants/bitmaskTable.js'
import { downscaleRgba } from './imageResize.js'
import { periodic, periodicX, graft } from './quilt.js'

export const ART = 32
export const SPAN = 2
const FILL = 47
const PATCHES = 3 // versions of the whole SPAN x SPAN patch, with the same border
const SWAPS = 1 // extra interiors of each fully buried tile

const hash = (x, y, n) => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(n, 1442695041)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

// Smooth value noise that repeats every `period` pixels.
function noise(x, y, period, cell, n) {
  const c = period / cell, gx = Math.floor(x / cell), gy = Math.floor(y / cell)
  const fade = t => t * t * (3 - 2 * t)
  const u = fade(x / cell - gx), v = fade(y / cell - gy)
  const at = (i, j) => hash((gx + i) % c, (gy + j) % c, n)
  return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v
}

const luma = (d, i) => d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114

// Shadows lean towards red and blue and highlights towards yellow, as a painter
// would do it. Scaling the three channels alike gives muddy olive shadows.
function tone(c, f) {
  const vivid = (Math.max(...c) - Math.min(...c)) / Math.max(1, ...c) // greys stay grey
  const s = Math.max(0, 1 - f) * vivid, h = Math.max(0, f - 1) * vivid
  return [c[0] * (f + h * 0.2), c[1] * (f - s * 0.22 + h * 0.1), c[2] * (f + s * 0.1 - h * 0.3)]
}

const CORNER = 5
const bend = (x, r) => x >= r ? 0 : Math.round(r - Math.sqrt(r * r - (r - x - 0.5) ** 2))

// kit: { body, cap?, capLine, under?, span, outline }; strips are ART tall.
function render(kit, mask, px, py, fill) {
  const { body, cap, under, span, outline } = kit
  const P = span * ART, out = new Uint8ClampedArray(ART * ART * 4)
  const open = b => !(mask & b)
  const l = open(BITS.L), r = open(BITS.R), t = open(BITS.T), b = open(BITS.B)
  const capped = cap && t, hung = under && b
  const ft = t && !cap, fb = b && !under
  const diag = [
    [!l && !t && open(BITS.TL), 0, 0, true], [!r && !t && open(BITS.TR), 1, 0, false],
    [!l && !b && open(BITS.BL), 0, 1, false], [!r && !b && open(BITS.BR), 1, 1, false],
  ]
  for (let y = 0; y < ART; y++) for (let x = 0; x < ART; x++) {
    const X = px * ART + x, Y = py * ART + y, k = (y * ART + x) * 4, w = (Y * P + X) * 4
    const fx = x + 0.5, fy = y + 0.5, gx = ART - fx, gy = ART - fy
    let c = fill ? [fill[k], fill[k + 1], fill[k + 2]] : [body[w], body[w + 1], body[w + 2]]

    // Distance to open air and whether that side faces the light (top left).
    let d = Infinity, lit = false
    const near = (v, light) => { if (v < d) { d = v; lit = light } }
    if (l) near(fx, true)
    if (r) near(gx, false)
    if (ft) near(fy, true)
    if (fb) near(gy, false)
    const round = (on, a, c2, light) => { if (on && a < CORNER && c2 < CORNER) near(CORNER - Math.hypot(CORNER - a, CORNER - c2), light) }
    round(l && ft, fx, fy, true); round(r && ft, gx, fy, false)
    round(l && fb, fx, gy, false); round(r && fb, gx, gy, false)
    for (const [on, sx, sy, light] of diag) if (on) near(Math.hypot(sx ? gx : fx, sy ? gy : fy), light)

    let alpha = 255
    if (d < 14) {
      const inset = Math.round(noise(X, Y, P, 4, 3) * 1.7)
      const depth = d - inset
      if (depth < 0) alpha = 0
      else if (depth < 1) c = outline
      else {
        const ragged = noise(X, Y, P, 4, 8)
        if (lit) { if (depth < 2 && ragged > 0.3) c = tone(c, 1.22) }
        else if (depth < 2.5 + ragged * 2.5) c = tone(c, 0.7)
        else if (depth < 5.5 + ragged * 4) c = tone(c, 0.86)
      }
    }

    if (hung) {
      const u = (y * P + X) * 4, start = kit.underLine + Math.round(noise(X, 0, P, 4, 5) * 3)
      if (y >= start) {
        if (!under[u + 3]) alpha = 0
        else if (alpha) c = [under[u], under[u + 1], under[u + 2]]
      }
    }

    if (capped) {
      // The cover bends down at the open ends of a ledge and hangs over them.
      const drop = Math.max(l ? bend(x, CORNER) : 0, r ? bend(ART - 1 - x, CORNER) : 0)
      const sy = y - drop, q = sy >= 0 ? (sy * P + X) * 4 : -1
      if (q >= 0 && cap[q + 3]) {
        const end = (l && x === 0) || (r && x === ART - 1)
        c = [cap[q], cap[q + 1], cap[q + 2]]; alpha = 255
        if (end) c = tone(c, 0.62)
        else if (r && ART - 1 - x < 3) c = tone(c, 0.82)
      } else if (sy < kit.capLine) alpha = 0
      else if (alpha && c !== outline) {
        let gap = 1
        while (gap < 4 && !(sy - gap >= 0 && cap[((sy - gap) * P + X) * 4 + 3])) gap++
        if (gap < 4) c = tone(c, [0, 0.55, 0.7, 0.86][gap])
      }
    } else if (cap) {
      // Next to a ledge the cover climbs a few pixels onto the wall.
      for (const [on, sx, sy] of diag) if (on && !sy) {
        const a = sx ? ART - 1 - x : x, q = (y * P + X) * 4
        const reach = 5 - Math.abs(y - kit.capLine - 1) * 0.55
        if (a < reach && cap[q + 3]) { c = [cap[q], cap[q + 1], cap[q + 2]]; alpha = 255 }
        else if (a < reach + 1 && alpha && c !== outline) c = tone(c, 0.7)
      }
    }
    if (alpha) { out[k] = c[0]; out[k + 1] = c[1]; out[k + 2] = c[2]; out[k + 3] = 255 }
  }
  return out
}

// ART pixels → the requested tile size. Bigger: whole pixels. Smaller: averaged,
// then back to colours the material really has, so it does not turn blurry.
function scale(art, size, palette) {
  if (size === ART) return art
  if (size > ART) return downscaleRgba(art, ART, ART, size, size)
  const pre = new Uint8ClampedArray(art), out = new Uint8ClampedArray(size * size * 4), f = ART / size
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let r = 0, g = 0, b = 0, n = 0
    for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) {
      const k = ((y * f + j) * ART + x * f + i) * 4
      if (pre[k + 3]) { r += pre[k]; g += pre[k + 1]; b += pre[k + 2]; n++ }
    }
    if (n * 2 < f * f) continue
    r /= n; g /= n; b /= n
    let best = null, dist = Infinity
    for (const c of palette) {
      const e = (c[0] - r) ** 2 + (c[1] - g) ** 2 + (c[2] - b) ** 2
      if (e < dist) { dist = e; best = c }
    }
    out.set([...best, 255], (y * size + x) * 4)
  }
  return out
}

const colorsOf = (...buffers) => {
  const seen = new Map()
  for (const d of buffers) if (d) for (let i = 0; i < d.length; i += 4)
    if (d[i + 3]) seen.set(d[i] << 16 | d[i + 1] << 8 | d[i + 2], [d[i], d[i + 1], d[i + 2]])
  return [...seen.values()]
}

function crop(data, w, x0, y0, cw, ch) {
  const out = new Uint8ClampedArray(cw * ch * 4)
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const k = (((y0 + y) % (data.length / 4 / w)) * w + (x0 + x) % w) * 4
    out.set(data.subarray(k, k + 4), (y * cw + x) * 4)
  }
  return out
}

function buildKit({ body, cap, capLine = 0, under, underLine = 0, alt }) {
  const P = SPAN * ART
  const swatches = colorsOf(body).sort((a, b) => luma(a, 0) - luma(b, 0))
  const outline = tone(swatches[0], 0.5)
  const world = { body, cap, capLine, under, underLine, span: SPAN, outline, alt }
  const strip = s => s && periodicX({ data: crop(s, P, 0, 0, ART, ART), w: ART, h: ART }).data
  const single = { ...world, span: 1, cap: strip(cap), under: strip(under),
    body: periodic({ data: crop(body, P, 0, 0, ART, ART), w: ART, h: ART }).data }
  const shades = [...swatches, ...colorsOf(cap, under)]
  const palette = [outline, ...shades, ...shades.map(c => tone(c, 0.7)), ...shades.map(c => tone(c, 0.86))]
    .map(c => c.map(v => Math.max(0, Math.min(255, Math.round(v)))))
  return { world, single, palette }
}

// How much a drawing changes from one pixel to the next: a join below this is
// no more visible than the drawing itself.
function grain(px) {
  let sum = 0
  for (let i = 4; i < px.length; i += 4) sum += Math.abs(px[i] - px[i - 4]) + Math.abs(px[i + 1] - px[i - 3]) + Math.abs(px[i + 2] - px[i - 2])
  return sum / (px.length / 4)
}

// Share of changed pixels in the tile of the patch that changed least.
function novelty(a, b) {
  const P = SPAN * ART, count = new Array(SPAN * SPAN).fill(0)
  for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) {
    const i = (y * P + x) * 4
    if (a[i] !== b[i] || a[i + 1] !== b[i + 1]) count[Math.floor(y / ART) * SPAN + Math.floor(x / ART)]++
  }
  return Math.min(...count) / (ART * ART)
}

// The patch with other shapes inside and the same border, so whole blocks of
// SPAN x SPAN tiles can be exchanged. Edge and corner
// tiles vary too. Among the clean joins the most different ones win: the very
// cleanest are those that hardly change anything. Materials that match nowhere
// keep the single patch.
function patches({ body, alt }) {
  const P = SPAN * ART, limit = Math.max(6, grain(body) * 1.15), found = [], chosen = [body]
  for (const source of [alt, body]) if (source) for (let y = 0; y < P; y += 8) for (let x = 0; x < P; x += 8) {
    if (source === body && !x && !y) continue
    const { data, error } = graft(body, crop(source, P, x, y, P, P), P)
    if (error <= limit) found.push({ data, score: novelty(data, body) })
  }
  while (chosen.length < PATCHES) {
    const best = found.reduce((a, b) => (b.score > (a?.score ?? 0.1) ? b : a), null)
    if (!best) break
    chosen.push(best.data)
    for (const f of found) f.score = Math.min(f.score, novelty(f.data, best.data))
  }
  return chosen
}

// Other interiors for one buried tile, joined where the drawing matches.
function swaps(body, alt, px, py) {
  const P = SPAN * ART, tile = crop(body, P, px * ART, py * ART, ART, ART), limit = Math.max(6, grain(tile) * 0.8), found = []
  for (const source of [alt, body]) if (source) for (let n = 0; n < 48; n++) {
    const x = Math.floor(hash(n, px + py * 2, 21) * P), y = Math.floor(hash(n, px + py * 2, 22) * P)
    const far = v => Math.min(v, P - v) >= 8
    if (source === body && !far(Math.abs(x - px * ART)) && !far(Math.abs(y - py * ART))) continue
    found.push(graft(tile, crop(source, P, x, y, ART, ART), ART))
  }
  return found.filter(f => f.error <= limit).sort((a, b) => a.error - b.error).slice(0, SWAPS).map(f => f.data)
}

// Tiles remember the material they were cut from. A hand-edited tile is a new
// ImageData, so it keeps its drawing everywhere.
const origin = new WeakMap()

export function materialTiles(parts, size) {
  const kit = buildKit(parts)
  return INDEX_TO_BITMASK.map((mask, i) => {
    if (!i) return new ImageData(new Uint8ClampedArray(size * size * 4), size, size)
    const tile = new ImageData(new Uint8ClampedArray(scale(render(kit.single, mask, 0, 0), size, kit.palette)), size, size)
    origin.set(tile, kit)
    return tile
  })
}

export const isMaterial = source => !!source?.tiles?.some(t => origin.has(t))

const cache = new WeakMap()
export function materialAtlas(source) {
  if (cache.has(source)) return cache.get(source)
  const size = source.tileSize, tiles = source.tiles.slice(), origins = [], slots = new Map()
  const { world, palette } = origin.get(source.tiles.find(t => origin.has(t)))
  const add = (idx, art) => {
    tiles.push(new ImageData(new Uint8ClampedArray(scale(art, size, palette)), size, size))
    origins.push(idx)
    return tiles.length - 1
  }
  const bodies = patches(world)
  bodies.forEach((body, n) => {
    const kit = { ...world, body }
    for (let py = 0; py < SPAN; py++) for (let px = 0; px < SPAN; px++) {
      const at = (n * SPAN * SPAN + py * SPAN + px) * 48
      for (let i = 1; i < 48; i++) if (origin.has(source.tiles[i]))
        slots.set(at + i, [add(i, render(kit, INDEX_TO_BITMASK[i], px, py))])
      if (slots.has(at + FILL)) for (const art of swaps(body, world.alt, px, py))
        slots.get(at + FILL).push(add(FILL, render(kit, 0xFF, px, py, art)))
    }
  })
  const mod = v => ((v % SPAN) + SPAN) % SPAN
  const resolve = (idx, x, y) => {
    const patch = Math.floor(hash(Math.floor(x / SPAN), Math.floor(y / SPAN), 78) * bodies.length)
    const options = slots.get((patch * SPAN * SPAN + mod(y) * SPAN + mod(x)) * 48 + idx)
    return options ? options[Math.floor(hash(x, y, 77) * options.length)] : idx
  }
  const first = (idx, px, py) => slots.get((py * SPAN + px) * 48 + idx)?.[0] ?? idx
  const atlas = { ...source, tiles, first, origins, resolve, frames: undefined, material: true }
  cache.set(source, atlas)
  return atlas
}

// The sheet as SPAN x SPAN blocks of 48: use block (y % SPAN) * SPAN + x % SPAN
// for the cell at x, y. Returns null for other kinds of tileset.
export function materialBlocks(tiles, tileSize) {
  if (!isMaterial({ tiles })) return null
  const atlas = materialAtlas({ tiles, tileSize })
  const blocks = []
  for (let n = 0; n < SPAN * SPAN; n++)
    blocks.push(tiles.map((tile, i) => i ? atlas.tiles[atlas.first(i, n % SPAN, Math.floor(n / SPAN))] : tile))
  return blocks
}
