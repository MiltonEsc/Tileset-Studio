// Scoring for the annotated evaluation set (docs/eval). Boxes are [left, top,
// right, bottom] in image pixels, right/bottom exclusive.

export function boxIoU(a, b) {
  const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0])
  const h = Math.min(a[3], b[3]) - Math.max(a[1], b[1])
  if (w <= 0 || h <= 0) return 0
  const inter = w * h
  const area = r => (r[2] - r[0]) * (r[3] - r[1])
  return inter / (area(a) + area(b) - inter)
}

export function maskIoU(a, b) {
  if (a.length !== b.length) throw Error('Mask size mismatch')
  let inter = 0, union = 0
  for (let i = 0; i < a.length; i++) {
    const x = !!a[i], y = !!b[i]
    if (x && y) inter++
    if (x || y) union++
  }
  return union ? inter / union : 1
}

// Greedy one-to-one matching by descending IoU (labels are free text from the
// model, so matching is geometric only).
export function matchBoxes(truth, predicted, threshold = 0.5) {
  const pairs = []
  truth.forEach((t, i) => predicted.forEach((p, j) => {
    const iou = boxIoU(t, p)
    if (iou >= threshold) pairs.push({ i, j, iou })
  }))
  pairs.sort((a, b) => b.iou - a.iou)
  const usedT = new Set(), usedP = new Set(), matches = []
  for (const p of pairs) {
    if (usedT.has(p.i) || usedP.has(p.j)) continue
    usedT.add(p.i); usedP.add(p.j); matches.push(p)
  }
  return {
    matches,
    recall: truth.length ? matches.length / truth.length : 1,
    precision: predicted.length ? matches.length / predicted.length : 1,
    meanIoU: matches.length ? matches.reduce((s, m) => s + m.iou, 0) / matches.length : 0,
    missed: truth.map((_, i) => i).filter(i => !usedT.has(i)),
  }
}

// Model inventories use 0..1000 normalized coordinates.
export const fromNormalized = (o, w, h) =>
  [Math.round(o.left * w / 1000), Math.round(o.top * h / 1000), Math.round(o.right * w / 1000), Math.round(o.bottom * h / 1000)]

export function maskBounds(mask, w, h) {
  let l = w, t = h, r = -1, b = -1
  for (let i = 0; i < mask.length; i++) if (mask[i]) {
    const x = i % w, y = (i / w) | 0
    if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y
  }
  return r < 0 ? null : [l, t, r + 1, b + 1]
}

export function polygonMask(points, w, h) {
  const mask = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    const cy = y + 0.5, xs = []
    for (let i = 0; i < points.length; i++) {
      const [x1, y1] = points[i], [x2, y2] = points[(i + 1) % points.length]
      if ((y1 <= cy) !== (y2 <= cy)) xs.push(x1 + (cy - y1) * (x2 - x1) / (y2 - y1))
    }
    xs.sort((a, b) => a - b)
    for (let k = 0; k + 1 < xs.length; k += 2)
      for (let x = Math.max(0, Math.ceil(xs[k] - 0.5)); x < Math.min(w, xs[k + 1] - 0.5); x++) mask[y * w + x] = 1
  }
  return mask
}

export function validateAnnotation(a) {
  const box = b => Array.isArray(b) && b.length === 4 && b.every(Number.isInteger) && b[0] < b[2] && b[1] < b[3]
  if (!a || typeof a.image !== 'string' || !Number.isInteger(a.width) || !Number.isInteger(a.height)) throw Error('Invalid header')
  for (const o of a.objects || []) if (!o.label || !box(o.box) || (o.mask !== undefined && !/^masks\/[\w-]+\.png$/.test(o.mask))) throw Error('Invalid object ' + JSON.stringify(o))
  for (const t of a.terrain || []) if (!['ground', 'platform', 'water'].includes(t.kind) || !(t.polygon?.length >= 3)) throw Error('Invalid terrain')
  return a
}
