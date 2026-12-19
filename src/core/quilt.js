// Seam repair for pixel art. Nothing is blended or averaged: pixels are only
// copied, and the joins follow the path where both pictures already look alike
// (minimum error cut), so stones and bricks are not sliced in a straight line.
// Images are { data: RGBA, w, h }.

const step = (a, i, b, j) => {
  if (!a[i + 3] && !b[j + 3]) return 0
  if (!a[i + 3] !== !b[j + 3]) return 300
  return Math.abs(a[i] - b[j]) + Math.abs(a[i + 1] - b[j + 1]) + Math.abs(a[i + 2] - b[j + 2])
}

export const transpose = ({ data, w, h }) => {
  const out = new Uint8ClampedArray(data.length)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++)
    out.set(data.subarray((y * w + x) * 4, (y * w + x) * 4 + 4), (x * h + y) * 4)
  return { data: out, w: h, h: w }
}

// Colour step from the last column back to the first, relative to the steps
// inside the picture. Around 1 the repeat is invisible.
export function wrapRatioX({ data, w, h }) {
  let inner = 0, wrap = 0
  for (let y = 0; y < h; y++) {
    for (let x = 1; x < w; x++) inner += step(data, (y * w + x) * 4, data, (y * w + x - 1) * 4)
    wrap += step(data, (y * w) * 4, data, (y * w + w - 1) * 4)
  }
  return (wrap / h) / Math.max(1, inner / (h * (w - 1)))
}

// Cheapest top-to-bottom path through an n-wide, h-tall cost grid. `closed`:
// the path must end next to where it starts, so it also joins when stacked.
export function cheapestPath(cost, n, h, closed = false) {
  let best = { total: Infinity, path: null }
  const starts = closed ? Array.from({ length: n }, (_, i) => i) : [-1]
  for (const s of starts) {
    let prev = new Float64Array(n).fill(Infinity)
    const from = new Int8Array(n * h)
    for (let x = 0; x < n; x++) if (s < 0 || x === s) prev[x] = cost[x]
    for (let y = 1; y < h; y++) {
      const cur = new Float64Array(n)
      for (let x = 0; x < n; x++) {
        let k = 0
        if (x > 0 && prev[x - 1] < prev[x + k]) k = -1
        if (x < n - 1 && prev[x + 1] < prev[x + k]) k = 1
        cur[x] = prev[x + k] + cost[y * n + x]
        from[y * n + x] = k
      }
      prev = cur
    }
    for (let x = 0; x < n; x++) {
      if (s >= 0 && Math.abs(x - s) > 1) continue
      if (prev[x] >= best.total) continue
      const path = new Int16Array(h)
      for (let y = h - 1, c = x; y >= 0; y--) { path[y] = c; c += from[y * n + c] }
      best = { total: prev[x], path }
    }
  }
  return best
}

// Make the left and right sides join. The picture is rolled by half, which
// moves the bad join to the middle, and a strip of the original covers it.
export function periodicX(img, { closed = false, limit = 1.15 } = {}) {
  if (wrapRatioX(img) <= limit) return img
  const { data, w, h } = img, half = w >> 1
  const rolled = new Uint8ClampedArray(data.length)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++)
    rolled.set(data.subarray((y * w + (x + half) % w) * 4, (y * w + (x + half) % w) * 4 + 4), (y * w + x) * 4)
  const band = Math.max(6, (w * 3 >> 3) & ~1), n = (band >> 1) - 1, x0 = (w - band) >> 1
  let best = null
  for (let o = 0; o + band <= w; o++) {
    const left = new Float64Array(n * h), right = new Float64Array(n * h)
    for (let y = 0; y < h; y++) for (let k = 0; k < n; k++) {
      const r = band - n + k
      left[y * n + k] = step(data, (y * w + o + k) * 4, rolled, (y * w + x0 + k) * 4)
      right[y * n + k] = step(data, (y * w + o + r) * 4, rolled, (y * w + x0 + r) * 4)
    }
    // A quick open-path estimate ranks the strips; only the best is closed.
    const total = cheapestPath(left, n, h).total + cheapestPath(right, n, h).total
    if (!best || total < best.total) best = { total, o, left, right }
  }
  const a = cheapestPath(best.left, n, h, closed).path, b = cheapestPath(best.right, n, h, closed).path
  for (let y = 0; y < h; y++) for (let k = a[y]; k <= band - n + b[y]; k++)
    rolled.set(data.subarray((y * w + best.o + k) * 4, (y * w + best.o + k) * 4 + 4), (y * w + x0 + k) * 4)
  return { data: rolled, w, h }
}

// Seamless in both directions.
export const periodic = img =>
  transpose(periodicX(transpose(periodicX(img)), { closed: true }))

// A copy of `tile` (n x n) with another picture inside it. The outermost pixels
// never change, so the copy can stand anywhere the original can.
export function graft(tile, inner, n) {
  const t = Math.max(3, n * 5 >> 4)
  const cost = new Float64Array(n * n)
  for (let i = 0; i < n * n; i++) cost[i] = step(tile, i * 4, inner, i * 4)
  const side = at => {
    const grid = new Float64Array((t - 1) * n)
    for (let a = 0; a < n; a++) for (let d = 1; d < t; d++) grid[a * (t - 1) + d - 1] = cost[at(d, a)]
    return cheapestPath(grid, t - 1, n)
  }
  const L = side((d, a) => a * n + d), R = side((d, a) => a * n + n - 1 - d)
  const T = side((d, a) => d * n + a), B = side((d, a) => (n - 1 - d) * n + a)
  const out = new Uint8ClampedArray(tile)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++)
    if (x > L.path[y] + 1 && n - 1 - x > R.path[y] + 1 && y > T.path[x] + 1 && n - 1 - y > B.path[x] + 1)
      out.set(inner.subarray((y * n + x) * 4, (y * n + x) * 4 + 4), (y * n + x) * 4)
  return { data: out, error: (L.total + R.total + T.total + B.total) / (4 * n) }
}
