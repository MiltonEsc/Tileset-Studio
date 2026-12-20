// Side-view autotiles from drawn material (definition: platform, version 2).
//
// Everything is computed at ART pixels per tile, in WORLD coordinates that
// repeat every SPAN tiles (see spanOf). The material is a patch of SPAN x SPAN tiles and a
// cell shows the part its position falls on, so a stone crosses from one tile to
// the next. Silhouette, outline and shading come from one field, the distance to
// the nearest open air, so borders also continue across tiles and corners.
//
// The 48 base tiles are a one-tile version of the same material that repeats on
// its own (classic sheet export). Scenes and engine exports use the full atlas.
import { BITS, INDEX_TO_BITMASK } from '../constants/bitmaskTable.js'
import { downscaleRgba } from './imageResize.js'
import { periodic, periodicX, graft } from './quilt.js'
import { flatten, coverTones, drawCover } from './cartoon.js'

export const ART = 32 // default; a style sheet may ask for 16 (see buildKit)
export const CELL = 64 // art pixels along a drawn patch, whatever its style
const spanOf = art => CELL / art // tiles along the patch: 2 at 32 art pixels, 4 at 16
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

// How the composer draws contours. Without a style sheet: the original look.
// Lengths follow the art resolution (u = 1 at 32 art pixels per tile).
function contour(look, art) {
  const u = art / 32
  if (!look) return { u, line: 1, radius: 5, rough: true, shade: true, wrap: false }
  const line = look.outline === 'none' ? 0 : look.outline === 'thick' ? Math.max(1, Math.round(2 * u)) : 1
  return { u, line, radius: look.corners === 'square' ? 0 : Math.max(2, Math.round(6 * u)), rough: look.edge !== 'straight',
    // Version 2 looks: flat drawings get one stepped band at the bottom instead of side shading.
    shade: look.version === 2 ? look.shading === 'soft' : look.shading !== 'flat', lip: look.version === 2 && look.shading === 'cel', wrap: line > 0 }
}
const bend = (x, r) => x >= r ? 0 : Math.round(r - Math.sqrt(r * r - (r - x - 0.5) ** 2))

// Is there open air within n pixels, sideways or up (down for undersides)?
const reach = (n, gap, down) => {
  for (let k = 1; k <= n; k++) if (gap(k, 0) || gap(-k, 0) || gap(0, down ? k : -k)) return true
  return false
}

// kit: { body, cap?, capLine, under?, span, outline, art, look }; strips are one tile tall.
function render(kit, mask, px, py, fill) {
  const { body, cap, under, span, outline, art: ART } = kit
  const { u: unit, line, radius, rough, shade, lip, wrap } = kit.look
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
    const round = (on, a, c2, light) => { if (on && a < radius && c2 < radius) near(radius - Math.hypot(radius - a, radius - c2), light) }
    round(l && ft, fx, fy, true); round(r && ft, gx, fy, false)
    round(l && fb, fx, gy, false); round(r && fb, gx, gy, false)
    for (const [on, sx, sy, light] of diag) if (on) near(Math.hypot(sx ? gx : fx, sy ? gy : fy), light)

    if (lip && fb && gy - line < (2.5 + noise(X, 0, P, 4, 11) * 3) * 2 * unit) c = tone(c, 0.74)

    let alpha = 255
    if (d < 14) {
      const inset = rough ? Math.round(noise(X, Y, P, 4, 3) * 1.7 * unit) : 0
      const depth = d - inset
      if (depth < 0) alpha = 0
      else if (depth < line) c = outline
      else if (shade) {
        const ragged = noise(X, Y, P, 4, 8)
        const deep = depth - line // from the inside of the outline
        if (lit) { if (deep < 1 && ragged > 0.3) c = tone(c, 1.22) }
        else if (deep < (1.5 + ragged * 2.5) * unit) c = tone(c, 0.7)
        else if (deep < (4.5 + ragged * 4) * unit) c = tone(c, 0.86)
      }
    }

    if (hung) {
      const u = (y * P + X) * 4, start = kit.underLine + Math.round(noise(X, 0, P, 4, 5) * 3 * unit)
      if (y >= start) {
        if (!under[u + 3]) alpha = 0
        else if (alpha && !(c === outline && wrap)) {
          const gap = (dx, dy) => y + dy >= ART || !under[((y + dy) * P + (X + dx + P) % P) * 4 + 3]
          c = wrap && reach(line, gap, true) ? outline : [under[u], under[u + 1], under[u + 2]]
        }
      }
    }

    if (capped) {
      // The cover bends down at the open ends of a ledge and hangs over them.
      const drop = Math.max(l ? bend(x, radius) : 0, r ? bend(ART - 1 - x, radius) : 0)
      const sy = y - drop, q = sy >= 0 ? (sy * P + X) * 4 : -1
      if (q >= 0 && cap[q + 3]) {
        const end = (l && x === 0) || (r && x === ART - 1)
        c = [cap[q], cap[q + 1], cap[q + 2]]; alpha = 255
        const gap = (dx, dy) => sy + dy < 0 || (sy + dy <= kit.capLine && !cap[((sy + dy) * P + (X + dx + P) % P) * 4 + 3])
        if (wrap && ((l && x < line) || (r && ART - 1 - x < line) || reach(line, gap, false))) c = outline
        else if (end && !wrap) c = tone(c, 0.62)
        else if (shade && r && ART - 1 - x < 3 * unit) c = tone(c, 0.82)
      } else if (sy < kit.capLine) alpha = 0
      else if (alpha && c !== outline) {
        const shadow = unit < 1 ? [0, 0.6, 0.82] : [0, 0.55, 0.7, 0.86], far = shadow.length
        let gap = 1
        while (gap < far && !(sy - gap >= 0 && cap[((sy - gap) * P + X) * 4 + 3])) gap++
        if (gap < far) c = tone(c, shadow[gap])
      }
    } else if (cap) {
      // Next to a ledge the cover climbs a few pixels onto the wall.
      for (const [on, sx, sy] of diag) if (on && !sy) {
        const a = sx ? ART - 1 - x : x, q = (y * P + X) * 4
        const climb = 5 * unit - Math.abs(y - kit.capLine - 1) * 0.55
        if (a < climb && cap[q + 3]) { c = [cap[q], cap[q + 1], cap[q + 2]]; alpha = 255 }
        else if (a < climb + 1 && alpha && c !== outline) c = tone(c, 0.7)
      }
    }
    if (alpha) { out[k] = c[0]; out[k + 1] = c[1]; out[k + 2] = c[2]; out[k + 3] = 255 }
  }
  return out
}

// ART pixels → the requested tile size. Bigger: whole pixels. Smaller: averaged,
// then back to colours the material really has, so it does not turn blurry.
function scale(art, size, palette, ART) {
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

// What the style sheet promises about the drawing itself.
function simplify({ body, alt, cap, capLine }, art, look) {
  const flat = look.shading !== 'soft', small = { large: 14, mixed: 5, small: 2 }[look.shapes] * (art / 16) ** 2
  if (flat) [body, alt] = flatten([body, alt].filter(Boolean), CELL, CELL, look.colors, small,
    look.shading === 'cel' && look.shapes !== 'small' ? art / 16 : 0)
  // Tufts are the model's own drawing. The other edges are drawn here, in the
  // cover's colours, because the model rarely respects thickness or drops.
  const tones = cap && flat && look.coverEdge !== 'tufted' && coverTones(cap)
  if (tones) { cap = drawCover(tones, CELL, art, { thick: look.cover === 'thick', edge: look.coverEdge }); capLine = 0 }
  return { body, alt, cap, capLine }
}

function buildKit({ body, cap, capLine = 0, under, underLine = 0, alt, art = 32, look }) {
  const ART = art === 16 ? 16 : 32, SPAN = spanOf(ART)
  const P = CELL
  if (look?.version === 2) ({ body, alt, cap, capLine } = simplify({ body, alt, cap, capLine }, ART, look))
  const swatches = colorsOf(body).sort((a, b) => luma(a, 0) - luma(b, 0))
  const outline = tone(swatches[0], look?.version === 2 && look.outline === 'thick' ? 0.4 : 0.5)
  const world = { body, cap, capLine, under, underLine, span: SPAN, outline, alt, art: ART, look: contour(look, ART) }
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
function novelty(a, b, ART) {
  const P = CELL, SPAN = spanOf(ART), count = new Array(SPAN * SPAN).fill(0)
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
function patches({ body, alt, art: ART }) {
  if (ART < 32) return [body] // 4 x 4 tiles of drawing are varied enough
  const P = CELL, move = ART >> 2, limit = Math.max(6, grain(body) * 1.15), found = [], chosen = [body]
  for (const source of [alt, body]) if (source) for (let y = 0; y < P; y += move) for (let x = 0; x < P; x += move) {
    if (source === body && !x && !y) continue
    const { data, error } = graft(body, crop(source, P, x, y, P, P), P)
    if (error <= limit) found.push({ data, score: novelty(data, body, ART) })
  }
  while (chosen.length < PATCHES) {
    const best = found.reduce((a, b) => (b.score > (a?.score ?? 0.1) ? b : a), null)
    if (!best) break
    chosen.push(best.data)
    for (const f of found) f.score = Math.min(f.score, novelty(f.data, best.data, ART))
  }
  return chosen
}

// Other interiors for one buried tile, joined where the drawing matches.
function swaps(body, alt, px, py, ART) {
  const P = CELL, tile = crop(body, P, px * ART, py * ART, ART, ART), limit = Math.max(6, grain(tile) * 0.8), found = []
  for (const source of [alt, body]) if (source) for (let n = 0; n < 48; n++) {
    const x = Math.floor(hash(n, px + py * 2, 21) * P), y = Math.floor(hash(n, px + py * 2, 22) * P)
    const far = v => Math.min(v, P - v) >= ART >> 2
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
    const tile = new ImageData(new Uint8ClampedArray(scale(render(kit.single, mask, 0, 0), size, kit.palette, kit.world.art)), size, size)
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
    tiles.push(new ImageData(new Uint8ClampedArray(scale(art, size, palette, world.art)), size, size))
    origins.push(idx)
    return tiles.length - 1
  }
  const bodies = patches(world), SPAN = world.span
  bodies.forEach((body, n) => {
    const kit = { ...world, body }
    for (let py = 0; py < SPAN; py++) for (let px = 0; px < SPAN; px++) {
      const at = (n * SPAN * SPAN + py * SPAN + px) * 48
      for (let i = 1; i < 48; i++) if (origin.has(source.tiles[i]))
        slots.set(at + i, [add(i, render(kit, INDEX_TO_BITMASK[i], px, py))])
      if (slots.has(at + FILL)) for (const art of swaps(body, world.alt, px, py, world.art))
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
  const atlas = { ...source, tiles, first, span: SPAN, origins, resolve, frames: undefined, material: true }
  cache.set(source, atlas)
  return atlas
}

// Tiles along the patch of a drawn material, or 0 for other tilesets.
export const materialSpan = tiles => origin.get(tiles?.find(t => origin.has(t)))?.world.span || 0

// The sheet as SPAN x SPAN blocks of 48: use block (y % SPAN) * SPAN + x % SPAN
// for the cell at x, y. Returns null for other kinds of tileset.
export function materialBlocks(tiles, tileSize) {
  if (!isMaterial({ tiles })) return null
  const atlas = materialAtlas({ tiles, tileSize })
  const blocks = [], SPAN = atlas.span
  for (let n = 0; n < SPAN * SPAN; n++)
    blocks.push(tiles.map((tile, i) => i ? atlas.tiles[atlas.first(i, n % SPAN, Math.floor(n / SPAN))] : tile))
  return blocks
}
