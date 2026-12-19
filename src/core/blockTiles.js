// Geometric block tilesets: every tile is a framed block with a figure, drawn
// by code. 'separate' blocks keep the whole frame in all 47 cases; 'joined'
// ones share a single frame around the platform. Light comes from the top left.
import { BITS, INDEX_TO_BITMASK } from '../constants/bitmaskTable.js'
import { shapes } from '../engine/structural.js'

export const FIGURES = ['diamond', 'circle', 'triangle', 'cross', 'spiral', 'rivets', 'none']
export const RELIEFS = ['out', 'in', 'flat']
export const CORNERS = ['square', 'cut', 'round']
export const TEXTURES = ['plain', 'grain', 'cracked']
export const JOINS = ['separate', 'joined']
export const MAX_FRAME = 6

export const BLOCK_DEFAULT = {
  version: 1, figure: 'diamond', figureSize: 50, frame: 3, relief: 'out', corner: 'square', texture: 'grain', join: 'separate',
}

const colors = (primary, secondary, border, highlight, shadow) => ({ primary, secondary, border, highlight, shadow })
// The look only needs a palette and a few choices: these are starting points.
export const BLOCK_PRESETS = [
  { id: 'temple', es: 'Templo dorado', en: 'Golden temple', colors: colors('#a85a32', '#8a4630', '#3a2038', '#ffc55c', '#6a3238'), blocks: {} },
  { id: 'ruins', es: 'Ruinas', en: 'Ruins', colors: colors('#7f8a86', '#69746f', '#252d33', '#c3cfbe', '#46525a'), blocks: { figure: 'spiral', figureSize: 80, texture: 'cracked', corner: 'cut' } },
  { id: 'factory', es: 'Fábrica', en: 'Factory', colors: colors('#5d7183', '#516374', '#1b2430', '#a9c4d2', '#35445a'), blocks: { figure: 'rivets', texture: 'plain', frame: 2, join: 'joined' } },
  { id: 'crystal', es: 'Cristal', en: 'Crystal', colors: colors('#3f9fc4', '#3587b4', '#152e5c', '#c4f6ff', '#2a5a9a'), blocks: { figure: 'diamond', figureSize: 90, texture: 'plain', corner: 'round', frame: 2 } },
  { id: 'crypt', es: 'Cripta', en: 'Crypt', colors: colors('#54456e', '#48395f', '#17122a', '#a78ccf', '#30264a'), blocks: { figure: 'cross', figureSize: 70, relief: 'in', texture: 'cracked' } },
]

// A complete, valid spec from whatever was saved.
export function blockSpec(raw = {}) {
  const pick = (key, list) => list.includes(raw?.[key]) ? raw[key] : BLOCK_DEFAULT[key]
  const num = (key, lo, hi) => Number.isFinite(raw?.[key]) ? Math.max(lo, Math.min(hi, Math.round(raw[key]))) : BLOCK_DEFAULT[key]
  return { version: 1, figure: pick('figure', FIGURES), figureSize: num('figureSize', 20, 100), frame: num('frame', 0, MAX_FRAME),
    relief: pick('relief', RELIEFS), corner: pick('corner', CORNERS), texture: pick('texture', TEXTURES), join: pick('join', JOINS) }
}

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t))
const hash = (x, y, n) => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(n, 1442695041)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

const SPIRAL = ['1111111', '1.....1', '1.111.1', '1.1...1', '1.11111', '1......', '1111111']

// Figure as a function: 0 nothing, 1 lit plane, -1 shaded plane.
function figure(spec, n, inset) {
  const c = (n - 1) / 2, room = Math.max(1, n / 2 - inset - 1), r = Math.max(1.5, room * spec.figureSize / 100)
  // Solid figures have two planes: `lit` says which points face the light.
  const solid = (inside, lit) => (x, y) => inside(x - c, y - c) ? (lit(x - c, y - c) ? 1 : -1) : 0
  // Line figures are lit and cast one line of shadow down and right.
  const line = (inside, k) => (x, y) => inside(x, y) ? 1 : inside(x - k, y - k) ? -1 : 0
  if (spec.figure === 'diamond') return solid((u, v) => Math.abs(u) + Math.abs(v) <= r, (u, v) => v < 0)
  if (spec.figure === 'circle') return solid((u, v) => Math.hypot(u, v) <= r, (u, v) => Math.hypot(u + r * 0.35, v + r * 0.35) <= r)
  if (spec.figure === 'triangle') return solid((u, v) => Math.abs(v) <= r * 0.8 && Math.abs(u) <= (v + r * 0.8) * 0.6 + 0.5, u => u < 0)
  const k = Math.max(1, Math.round(n / 32))
  if (spec.figure === 'cross') {
    const arm = Math.max(1, r * 0.28)
    return line((x, y) => { const u = Math.abs(x - c), v = Math.abs(y - c); return Math.max(u, v) <= r && Math.min(u, v) <= arm }, k)
  }
  if (spec.figure === 'spiral') {
    const s = Math.max(1, Math.round(r * 2 / 7)), at = Math.floor((n - s * 7) / 2)
    return line((x, y) => SPIRAL[Math.floor((y - at) / s)]?.[Math.floor((x - at) / s)] === '1', k)
  }
  if (spec.figure === 'rivets') {
    const s = Math.max(1, Math.round(n * spec.figureSize / 800)), at = inset + Math.max(1, Math.round(n / 16))
    const on = v => { const a = Math.min(v, n - 1 - v); return a >= at && a < at + s }
    return line((x, y) => on(x) && on(y), k)
  }
  return () => 0
}

// Cracks: thin broken lines that start at the frame and die inside the block.
function cracks(n, inset, seed) {
  const dark = new Set()
  for (let line = 0; line < 2; line++) {
    const side = Math.floor(hash(line, 1, seed) * 4), span = n - inset * 2
    let a = inset + Math.floor(span * (0.2 + hash(line, 2, seed) * 0.6)), b = inset
    const steps = Math.floor(span * (0.3 + hash(line, 3, seed) * 0.3))
    for (let i = 0; i < steps; i++) {
      const [x, y] = [[a, b], [n - 1 - b, a], [a, n - 1 - b], [b, a]][side]
      if (Math.min(x, y, n - 1 - x, n - 1 - y) >= inset) dark.add(y * n + x)
      const turn = hash(i, line, seed + 9)
      if (turn < 0.35) a++
      else if (turn < 0.7) a--
      if (turn < 0.15 || turn > 0.3) b++
    }
  }
  return dark
}

function render(spec, tones, mask, size, seed, copy) {
  const n = Math.min(size, 32), unit = n / 32
  const w = spec.frame ? Math.max(1, Math.round(spec.frame * unit)) : 0
  const radius = spec.corner === 'square' ? 0 : Math.max(1, Math.round(5 * unit))
  if (spec.join === 'separate') mask = 0
  const open = b => !(mask & b)
  const l = open(BITS.L), r = open(BITS.R), t = open(BITS.T), b = open(BITS.B)
  const inset = w + (w ? 1 : 0), draw = figure(spec, n, inset)
  const cracked = spec.texture === 'cracked' ? cracks(n, Math.max(1, inset), seed + copy * 97) : null
  const art = new Uint8ClampedArray(n * n * 4)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const X = n - 1 - x, Y = n - 1 - y
    let d = Infinity, lit = false
    const near = (v, light) => { if (v < d || (v === d && light)) { d = v; lit = light } }
    if (t) near(y, true)
    if (l) near(x, true)
    if (b) near(Y, false)
    if (r) near(X, false)
    if (radius) for (const [on, a, c, light] of [[t && l, x, y, true], [t && r, X, y, y <= X], [b && l, x, Y, x <= Y], [b && r, X, Y, false]]) {
      if (!on || a >= radius || c >= radius) continue
      const v = spec.corner === 'cut' ? Math.floor((a + c - radius + 1) * 0.8) : Math.floor(radius - Math.hypot(radius - a - 0.5, radius - c - 0.5))
      if (v < d) { d = v; lit = light }
    }
    // A missing diagonal: the frames of both neighbours meet in this corner.
    if (!l && !t && open(BITS.TL)) near(Math.max(x, y), true)
    if (!r && !t && open(BITS.TR)) near(Math.max(X, y), y >= X)
    if (!l && !b && open(BITS.BL)) near(Math.max(x, Y), x >= Y)
    if (!r && !b && open(BITS.BR)) near(Math.max(X, Y), false)
    if (d < 0) continue

    const up = spec.relief === 'in' ? !lit : lit
    let c
    if (d < w) {
      if (spec.relief === 'flat') c = d ? tones.mid : tones.border
      else if (up) c = d ? tones.light : tones.highlight
      else c = d ? tones.shadow : tones.border
      // Sunk frames still need their own silhouette against the sky.
      if (spec.relief === 'in' && !d && lit) c = tones.border
    } else if (w && d === w) c = spec.relief === 'flat' ? tones.shadow : up ? tones.shadow : tones.mid
    else {
      // The outermost pixels are the same in every copy, so copies still join.
      const salt = Math.min(x, y, X, Y) < 1 ? 0 : copy, g = Math.max(1, Math.round(2 * unit))
      c = tones.primary
      if (spec.texture !== 'plain') {
        const v = hash(Math.floor(x / g), Math.floor(y / g), seed + salt * 31), fine = hash(x, y, seed + salt * 31 + 7)
        if (v < (cracked ? 0.12 : 0.3)) c = tones.secondary
        else if (v > 0.92) c = tones.soft
        if (!cracked && fine < 0.08) c = tones.secondary
      }
      if (cracked?.has(y * n + x)) c = tones.shadow
      else if (cracked?.has((y - 1) * n + x)) c = tones.soft
      const f = draw(x, y)
      if (f) c = (f > 0) === (spec.relief !== 'in') ? tones.mid : tones.shadow
    }
    art.set([...c, 255], (y * n + x) * 4)
  }
  if (n === size) return new ImageData(art, size, size)
  const out = new Uint8ClampedArray(size * size * 4)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const k = (Math.floor(y * n / size) * n + Math.floor(x * n / size)) * 4
    out.set(art.subarray(k, k + 4), (y * size + x) * 4)
  }
  return new ImageData(out, size, size)
}

export function generateBlockTiles(raw, palette, size, seed = 4242) {
  const spec = blockSpec(raw)
  const [primary, secondary, border, highlight, shadow] = ['primary', 'secondary', 'border', 'highlight', 'shadow'].map(k => rgb(palette[k]))
  const tones = { primary, secondary, border, highlight, shadow,
    light: mix(primary, highlight, 0.65), mid: mix(primary, highlight, 0.45), soft: mix(primary, highlight, 0.18) }
  return INDEX_TO_BITMASK.map((mask, i) => {
    if (!i) return new ImageData(new Uint8ClampedArray(size * size * 4), size, size)
    const tile = render(spec, tones, mask, size, seed, 0)
    // Scenes pick other grain and cracks per cell. Plain blocks declare none,
    // which also stops the generic variants from turning the lit frame around.
    shapes.set(tile, { amount: spec.texture === 'plain' ? 0 : 100, seed, render: n => render(spec, tones, mask, size, seed, n) })
    return tile
  })
}
