// Flat cartoon drawing from a detailed one. The image model always adds veins,
// specks and extra tones, so a style sheet's promises (how many colours, how big
// the shapes, how thick the cover) are kept here, in code. Pixels only ever take
// colours the material already has. No imports: the server
// shares this file.
const key = (d, i) => d[i] << 16 | d[i + 1] << 8 | d[i + 2]
const rgb = k => [k >> 16, k >> 8 & 255, k & 255]
const luma = k => (k >> 16) * 0.299 + (k >> 8 & 255) * 0.587 + (k & 255) * 0.114
const far = (a, b) => { const p = rgb(a), q = rgb(b); return 2 * (p[0] - q[0]) ** 2 + 4 * (p[1] - q[1]) ** 2 + 3 * (p[2] - q[2]) ** 2 }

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
// Same palette and same simplification for every picture of one material.
export function flatten(pictures, w, h, colors, min) {
  const maps = pictures.map(p => Int32Array.from({ length: w * h }, (_, i) => key(p, i * 4)))
  for (const m of maps) absorb(m, w, h, Math.max(2, min >> 1))
  const count = new Map()
  for (const m of maps) for (const k of m) count.set(k, (count.get(k) || 0) + 1)
  // Join the two colours whose difference is least missed, keeping the commoner.
  while (count.size > colors) {
    const list = [...count]
    let best = null
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const cost = far(list[i][0], list[j][0]) * Math.min(list[i][1], list[j][1])
      if (!best || cost < best.cost) best = { cost, keep: list[i][1] >= list[j][1] ? list[i][0] : list[j][0], drop: list[i][1] >= list[j][1] ? list[j][0] : list[i][0] }
    }
    count.set(best.keep, count.get(best.keep) + count.get(best.drop))
    count.delete(best.drop)
    for (const m of maps) for (let i = 0; i < m.length; i++) if (m[i] === best.drop) m[i] = best.keep
  }
  for (const m of maps) absorb(m, w, h, min)
  return maps.map(m => { const out = new Uint8ClampedArray(w * h * 4); m.forEach((k, i) => out.set([...rgb(k), 255], i * 4)); return out })
}

const hash = (x, n) => {
  let h = Math.imul(x, 374761393) + Math.imul(n, 1442695041) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

// Bright, middle and dark tone of a drawn cover, picked by share of its light.
export function coverTones(strip) {
  const list = []
  for (let i = 0; i < strip.length; i += 4) if (strip[i + 3]) list.push(key(strip, i))
  if (!list.length) return null
  list.sort((a, b) => luma(a) - luma(b))
  const at = t => rgb(list[Math.min(list.length - 1, Math.floor(list.length * t))])
  return { light: at(0.85), mid: at(0.45), dark: at(0.08).map(v => v * 0.75) }
}

// A cover in three flat bands, w pixels long (it repeats) and one tile tall.
export function drawCover({ light, mid, dark }, w, art, { thick, edge }) {
  const u = art / 16, base = (thick ? 8 : 5) * u, low = new Int16Array(w), split = new Int16Array(w)
  for (let x = 0, n = 0; x < w; n++) {
    // Drops of different width and length, with one narrow notch between them.
    let width = Math.round((5 + hash(n, 1) * 3) * u)
    if (w - x - width < 5 * u) width = w - x
    const notch = Math.round(u), drop = edge === 'dripping' ? (n % 2 ? 0.5 + hash(n, 2) * 1.5 : thick ? 2.5 + hash(n, 2) * 2 : 2 + hash(n, 2)) * u : 0
    for (let k = 0; k < width; k++, x++) {
      const a = Math.min(k, width - notch - 1 - k) // distance to the side of the drop
      low[x] = Math.round(edge !== 'dripping' ? base : a < 0 ? base - u : base + drop - (a < u ? u : 0))
      split[x] = Math.round(base * 0.55 + (edge === 'straight' ? 0 : edge === 'dripping' ? drop * 0.3 - (a < 0 ? 1.5 * u : 0) : 0))
    }
  }
  if (edge === 'wavy') for (let x = 0; x < w; x++) {
    const wave = Math.sin(x / w * Math.PI * 8) * 1.6 + Math.sin(x / w * Math.PI * 4 + 1) * 0.8
    low[x] = Math.round(base + wave * u); split[x] = Math.round(base * 0.5 + wave * 0.8 * u)
  }
  const out = new Uint8ClampedArray(w * art * 4), line = Math.max(1, Math.round(u))
  for (let x = 0; x < w; x++) for (let y = 0; y < low[x]; y++) {
    const rim = y >= low[x] - line // a contour under every drop and inside the notches
    out.set([...(rim ? dark : y < split[x] ? light : mid), 255], (y * w + x) * 4)
  }
  return out
}
