// Draft pixel masks for docs/eval scenes, to be corrected by hand in
// /eval-annotator.html. Deliberately NOT the contrast silhouette being
// evaluated: a pixel is foreground when its colour is far from every colour
// seen in a ring just outside the box (a local background model). Keeps the
// components touching the box's central area, then fills enclosed holes.
//   node scripts/draft-masks.mjs <scene> [<scene>...]
import fs from 'node:fs'
import path from 'node:path'
import { decodePng, encodePng } from '../src/core/pngDecode.js'

const RING = 8, TOL = 12, STEP = 2

for (const id of process.argv.slice(2)) {
  const dir = path.join('docs/eval/scenes', id)
  const ann = JSON.parse(fs.readFileSync(path.join(dir, 'annotation.json'), 'utf8'))
  const { width: w, height: h, data } = decodePng(fs.readFileSync(path.join(dir, ann.image)))
  fs.mkdirSync(path.join(dir, 'masks'), { recursive: true })
  ann.objects.forEach((o, n) => {
    const [l, t, r, b] = o.box
    // Background palette: quantized colours in the ring around the box.
    const bg = new Map()
    for (let y = Math.max(0, t - RING); y < Math.min(h, b + RING); y++)
      for (let x = Math.max(0, l - RING); x < Math.min(w, r + RING); x++) {
        if (x >= l && x < r && y >= t && y < b) continue
        const i = (y * w + x) * 4
        const k = (data[i] >> STEP) << 16 | (data[i + 1] >> STEP) << 8 | (data[i + 2] >> STEP)
        if (!bg.has(k)) bg.set(k, [data[i], data[i + 1], data[i + 2]])
      }
    const palette = [...bg.values()]
    const bw = r - l, bh = b - t, fg = new Uint8Array(bw * bh)
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
      const i = ((t + y) * w + l + x) * 4
      let near = Infinity
      for (const c of palette) {
        const d = Math.max(Math.abs(data[i] - c[0]), Math.abs(data[i + 1] - c[1]), Math.abs(data[i + 2] - c[2]))
        if (d < near) near = d
        if (near <= TOL) break
      }
      fg[y * bw + x] = near > TOL ? 1 : 0
    }
    // Keep components that reach the central half of the box.
    const label = new Int32Array(bw * bh).fill(-1), keep = new Set()
    let next = 0
    for (let s = 0; s < fg.length; s++) {
      if (!fg[s] || label[s] >= 0) continue
      const q = [s]; label[s] = next
      let central = false
      while (q.length) {
        const k = q.pop(), x = k % bw, y = (k / bw) | 0
        if (x > bw / 4 && x < bw * 3 / 4 && y > bh / 4 && y < bh * 3 / 4) central = true
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const X = x + dx, Y = y + dy, m = Y * bw + X
          if (X < 0 || Y < 0 || X >= bw || Y >= bh || !fg[m] || label[m] >= 0) continue
          label[m] = next; q.push(m)
        }
      }
      if (central) keep.add(next)
      next++
    }
    // Fill holes: background not reachable from the box border.
    const mask = Uint8Array.from(label, v => keep.has(v) ? 1 : 0)
    const outside = new Uint8Array(bw * bh), q = []
    for (let x = 0; x < bw; x++) for (const y of [0, bh - 1]) if (!mask[y * bw + x]) { outside[y * bw + x] = 1; q.push(y * bw + x) }
    for (let y = 0; y < bh; y++) for (const x of [0, bw - 1]) if (!mask[y * bw + x] && !outside[y * bw + x]) { outside[y * bw + x] = 1; q.push(y * bw + x) }
    while (q.length) {
      const k = q.pop(), x = k % bw, y = (k / bw) | 0
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const X = x + dx, Y = y + dy, m = Y * bw + X
        if (X < 0 || Y < 0 || X >= bw || Y >= bh || mask[m] || outside[m]) continue
        outside[m] = 1; q.push(m)
      }
    }
    const png = new Uint8Array(w * h * 4)
    let area = 0
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) if (mask[y * bw + x] || !outside[y * bw + x]) {
      png.set([255, 255, 255, 255], ((t + y) * w + l + x) * 4); area++
    }
    const name = `masks/${String(n).padStart(2, '0')}.png`
    fs.writeFileSync(path.join(dir, name), encodePng(w, h, png))
    o.mask = name
    o.maskStatus = 'draft-auto'
    console.log(`${id} ${name} ${Math.round(100 * area / (bw * bh))}%  ${o.label}`)
  })
  fs.writeFileSync(path.join(dir, 'annotation.json'), JSON.stringify(ann, null, 1) + '\n')
}
