// Flat cartoon drawing from a detailed one. The image model always adds veins,
// specks and extra tones, so a style sheet's promises (how many colours, how big
// the shapes, how thick the cover) are kept here, in code. Body pixels take colours
// the material already has; only shadows and cover tones may be darkened to be
// seen. No imports: the server shares this file.
const key = (d, i) => d[i] << 16 | d[i + 1] << 8 | d[i + 2]
const rgb = k => [k >> 16, k >> 8 & 255, k & 255]
const luma = k => (k >> 16) * 0.299 + (k >> 8 & 255) * 0.587 + (k & 255) * 0.114
const far = (a, b) => { const p = rgb(a), q = rgb(b); return 2 * (p[0] - q[0]) ** 2 + 4 * (p[1] - q[1]) ** 2 + 3 * (p[2] - q[2]) ** 2 }

const TWINS = 900 // about 15 levels per channel: reads as a stain, not as a tone

// Spots smaller than `min` pixels take the colour that surrounds them most.
// The picture repeats on both sides, so spots are followed across its border.
function absorb(map, w, h, min) {
  for (let pass = 0; pass < 6; pass++) {
    const seen = new Uint8Array(w * h)
    let changed = false
    for (let s = 0; s < w * h; s++) {
      if (seen[s]) continue
      const spot = [s], around = new Map(), color = map[s]
      seen[s] = 1
      for (let n = 0; n < spot.length; n++) {
        const x = spot[n] % w, y = Math.floor(spot[n] / w)
        for (const j of [y * w + (x + 1) % w, y * w + (x + w - 1) % w, (y + 1) % h * w + x, (y + h - 1) % h * w + x]) {
          if (map[j] === color) { if (!seen[j]) { seen[j] = 1; spot.push(j) } }
          else around.set(map[j], (around.get(map[j]) || 0) + 1)
        }
      }
      if (spot.length >= min || !around.size) continue
      const best = [...around].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0]
      for (const j of spot) map[j] = best
      changed = true
    }
    if (!changed) break
  }
}

// Expects drawings already reduced to a small palette (sheetToDefinition does it).
// Light shapes lying on one plain ground (stones in soil): rounder shapes, each
// with its own shadow right below, and no loose shadows. Materials without a
// clear ground, such as bricks, are left as drawn.
function embed(maps, w, h, unit) {
  const count = new Map()
  for (const m of maps) for (const k of m) count.set(k, (count.get(k) || 0) + 1)
  const list = [...count].sort((a, b) => b[1] - a[1]), total = maps.length * w * h, base = list[0][0]
  const above = list.filter(([k]) => luma(k) > luma(base)), under = list.find(([k]) => luma(k) < luma(base))
  const share = above.reduce((s, [, n]) => s + n, 0) / total
  if (!under || list[0][1] / total < 0.55 || share < 0.05) return
  const size = 3 * unit, deep = 2 * unit, at = (x, y) => (y + h) % h * w + (x + w) % w
  // The drawing's own shadow tone, darker when it would hardly show.
  const k = Math.min(1, luma(base) * 0.7 / Math.max(1, luma(under[0])))
  const shade = rgb(under[0]).reduce((s, v) => s << 8 | Math.round(v * k), 0)
  for (const m of maps) {
    const keep = new Uint8Array(w * h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let whole = true
      for (let v = 0; v < size && whole; v++) for (let u = 0; u < size && whole; u++) whole = luma(m[at(x + u, y + v)]) > luma(base)
      if (whole) for (let v = 0; v < size; v++) for (let u = 0; u < size; u++) keep[at(x + u, y + v)] = 1
    }
    for (let i = 0; i < m.length; i++) if (!keep[i]) m[i] = base
    absorb(m, w, h, 16 * unit * unit) // what is left of slivers is a bare square
    for (let i = 0; i < m.length; i++) keep[i] = Number(m[i] !== base)
    // The shadow is the same shape, dropped two steps.
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!keep[at(x, y)]) {
      for (let d = 1; d <= deep; d++) if (keep[at(x, y - d)]) m[at(x, y)] = shade
    }
  }
}

// Same palette and same simplification for every picture of one material.
// `shadow`: art pixels per cartoon step, to give light shapes their own shadow.
export function flatten(pictures, w, h, colors, min, shadow = 0) {
  const maps = pictures.map(p => Int32Array.from({ length: w * h }, (_, i) => key(p, i * 4)))
  for (const m of maps) absorb(m, w, h, Math.max(2, min >> 1))
  const count = new Map()
  for (const m of maps) for (const k of m) count.set(k, (count.get(k) || 0) + 1)
  // Join shades that can hardly be told apart, then the two colours whose
  // difference is least missed. The commoner one stays.
  for (;;) {
    const list = [...count]
    let best = null, twins = null
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const gap = far(list[i][0], list[j][0]), cost = gap * Math.min(list[i][1], list[j][1])
      const [keep, drop] = list[i][1] >= list[j][1] ? [list[i][0], list[j][0]] : [list[j][0], list[i][0]]
      if (!best || cost < best.cost) best = { cost, keep, drop }
      if (gap < TWINS && (!twins || gap < twins.cost)) twins = { cost: gap, keep, drop }
    }
    if (count.size > 2 && twins) best = twins
    else if (count.size <= colors) break
    count.set(best.keep, count.get(best.keep) + count.get(best.drop))
    count.delete(best.drop)
    for (const m of maps) for (let i = 0; i < m.length; i++) if (m[i] === best.drop) m[i] = best.keep
  }
  for (const m of maps) absorb(m, w, h, min)
  if (shadow) embed(maps, w, h, shadow)
  return maps.map(m => { const out = new Uint8ClampedArray(w * h * 4); m.forEach((k, i) => out.set([...rgb(k), 255], i * 4)); return out })
}

const hash = (x, n) => {
  let h = Math.imul(x, 374761393) + Math.imul(n, 1442695041) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

// Bright, middle and dark tone of a drawn cover, picked by share of its light
// and pushed apart when the drawing had little contrast.
export function coverTones(strip) {
  const list = []
  for (let i = 0; i < strip.length; i += 4) if (strip[i + 3]) list.push(key(strip, i))
  if (!list.length) return null
  list.sort((a, b) => luma(a) - luma(b))
  const at = t => rgb(list[Math.min(list.length - 1, Math.floor(list.length * t))])
  const light = at(0.85), bright = c => c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114
  const below = (c, most) => { const k = Math.min(1, most / Math.max(1, bright(c))); return c.map(v => Math.round(v * k)) }
  const mid = below(at(0.45), bright(light) * 0.7)
  return { light, mid, dark: below(at(0.08), bright(mid) * 0.42) }
}

// A cover in three flat bands, w pixels long (it repeats) and one tile tall.
export function drawCover({ light, mid, dark }, w, art, { thick, edge }) {
  const u = art / 16, base = (thick ? 8 : 5) * u, dripping = edge === 'dripping', low = new Int16Array(w), split = new Int16Array(w)
  for (let x = 0, n = 0; x < w; n++) {
    // Drops of different width and length, with one narrow notch between them.
    let width = Math.round((dripping ? 6 + hash(n, 1) * 2 : 5 + hash(n, 1) * 3) * u)
    if (w - x - width < 5 * u) width = w - x
    const notch = Math.round(u), drop = edge === 'dripping' ? (n % 2 ? 1 + hash(n, 2) : thick ? 3.5 + hash(n, 2) * 1.5 : 2.5 + hash(n, 2)) * u : 0
    for (let k = 0; k < width; k++, x++) {
      const a = Math.min(k, width - notch - 1 - k) // distance to the side of the drop
      low[x] = Math.round(edge !== 'dripping' ? base : a < 0 ? base - u : base + drop - Math.max(0, 1.7 * u - a)) // stepped tip
      split[x] = Math.round(base * (dripping ? 0.65 : 0.55) + (edge === 'straight' ? 0 : edge === 'dripping' ? drop * 0.3 - (a < 0 ? 1.5 * u : 0) : 0))
    }
  }
  if (edge === 'wavy') for (let x = 0; x < w; x++) {
    const wave = Math.sin(x / w * Math.PI * 8) * 1.6 + Math.sin(x / w * Math.PI * 4 + 1) * 0.8
    low[x] = Math.round(base + wave * u); split[x] = Math.round(base * 0.5 + wave * 0.8 * u)
  }
  const out = new Uint8ClampedArray(w * art * 4), line = Math.max(1, Math.round(u))
  for (let x = 0; x < w; x++) for (let y = 0; y < low[x]; y++) {
    // A contour under every drop, up its sides and inside the notches.
    const rim = y >= low[x] - line || y >= Math.min(low[(x + w - line) % w], low[(x + line) % w])
    out.set([...(rim ? dark : y < split[x] ? light : mid), 255], (y * w + x) * 4)
  }
  return out
}
