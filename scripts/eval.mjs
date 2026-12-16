// Scores the local (deterministic) separation methods and any recorded model
// predictions against the annotated scenes in docs/eval/scenes/*.
//   node scripts/eval.mjs            → table + docs/eval/results.json
//   node scripts/eval.mjs --overlay  → also writes <scene>/overlay.png to check annotations
// No AI calls are made: model output is read from <scene>/predictions/<method>.json
// (the inventory JSON schema of decomposition.js, 0..1000 coordinates).
import fs from 'node:fs'
import path from 'node:path'
import { decodePng, encodePng } from '../src/core/pngDecode.js'
import { silhouette } from '../src/core/objectMask.js'
import { detectSurfaces } from '../src/core/imageLevel.js'
import { boxIoU, maskIoU, matchBoxes, fromNormalized, maskBounds, polygonMask, validateAnnotation } from '../src/core/evalMetrics.js'

const root = 'docs/eval/scenes'
const overlay = process.argv.includes('--overlay')
const PAD = 6, CELL = 32
const results = []

for (const id of fs.readdirSync(root).filter(d => fs.existsSync(path.join(root, d, 'annotation.json')))) {
  const dir = path.join(root, id)
  const ann = validateAnnotation(JSON.parse(fs.readFileSync(path.join(dir, 'annotation.json'), 'utf8')))
  const img = decodePng(fs.readFileSync(path.join(dir, ann.image)))
  if (img.width !== ann.width || img.height !== ann.height) throw Error(`${id}: size mismatch`)
  const { width: w, height: h, data } = img
  const out = { scene: id, status: ann.status || 'final', objects: ann.objects.length }

  // 1. Local silhouette (objectMask.silhouette) inside each annotated box: how
  // tightly does the contrast method recover the object's extent?
  out.silhouette = ann.objects.map(o => {
    const [l, t, r, b] = [Math.max(0, o.box[0] - PAD), Math.max(0, o.box[1] - PAD), Math.min(w, o.box[2] + PAD), Math.min(h, o.box[3] + PAD)]
    const cw = r - l, ch = b - t, crop = new Uint8Array(cw * ch * 4)
    for (let y = 0; y < ch; y++) crop.set(data.subarray(((t + y) * w + l) * 4, ((t + y) * w + r) * 4), y * cw * 4)
    const local = silhouette(crop, cw, ch)
    const found = maskBounds(local, cw, ch)
    const iou = found ? boxIoU(o.box, [found[0] + l, found[1] + t, found[2] + l, found[3] + t]) : 0
    // Baseline: a method that returns the whole padded crop. Scores near it mean
    // the silhouette did not isolate anything.
    const baseline = boxIoU(o.box, [l, t, r, b])
    const filled = local.reduce((s, v) => s + v, 0) / local.length
    const row = { label: o.label, size: o.size, iou: +iou.toFixed(3), baseline: +baseline.toFixed(3), filled: +filled.toFixed(3) }
    // Auto-drafted masks are a starting point for hand correction, never ground truth.
    if (o.mask && o.maskStatus !== 'draft-auto') {
      // Shape IoU, measured inside the padded box (the method never sees outside it).
      const gt = decodePng(fs.readFileSync(path.join(dir, o.mask)))
      if (gt.width !== w || gt.height !== h) throw Error(`${id}: mask ${o.mask} size mismatch`)
      const truth = new Uint8Array(cw * ch)
      for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) truth[y * cw + x] = gt.data[((t + y) * w + l + x) * 4 + 3] > 127 ? 1 : 0
      row.maskIoU = +maskIoU(truth, local).toFixed(3)
    }
    return row
  })
  out.silhouetteMeanIoU = +(out.silhouette.reduce((s, x) => s + x.iou, 0) / out.silhouette.length).toFixed(3)
  const avg = k => +(out.silhouette.reduce((s, x) => s + x[k], 0) / out.silhouette.length).toFixed(3)
  out.silhouetteBaseline = avg('baseline')
  out.silhouetteFilled = avg('filled')
  out.draftMasks = ann.objects.filter(o => o.maskStatus === 'draft-auto').length
  const shaped = out.silhouette.filter(x => x.maskIoU !== undefined)
  if (shaped.length) out.silhouetteMeanMaskIoU = +(shaped.reduce((s, x) => s + x.maskIoU, 0) / shaped.length).toFixed(3)

  // 2. Local ledge detection (imageLevel.detectSurfaces) vs. the top cells of
  // annotated ground/platform polygons, with one cell of tolerance.
  const cols = Math.ceil(w / CELL), rows = Math.ceil(h / CELL)
  const truth = new Uint8Array(cols * rows)
  for (const t of ann.terrain.filter(t => t.kind !== 'water')) {
    const m = polygonMask(t.polygon, w, h)
    for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) if (m[y * w + x]) { truth[Math.floor(y / CELL) * cols + Math.floor(x / CELL)] = 1; break }
  }
  const found = detectSurfaces(data, w, h, CELL)
  const near = (mask, i) => { const x = i % cols, y = (i / cols) | 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < cols && Y < rows && mask[Y * cols + X]) return true } return false }
  let tp = 0, nt = 0, nf = 0, fp = 0
  for (let i = 0; i < truth.length; i++) { if (truth[i]) { nt++; if (near(found, i)) tp++ } if (found[i]) { nf++; if (!near(truth, i)) fp++ } }
  out.surfaces = { recall: +(nt ? tp / nt : 1).toFixed(3), precision: +(nf ? (nf - fp) / nf : 1).toFixed(3) }

  // 3. Recorded model inventories.
  out.predictions = {}
  const pdir = path.join(dir, 'predictions')
  for (const f of fs.existsSync(pdir) ? fs.readdirSync(pdir).filter(f => f.endsWith('.json')) : []) {
    const inv = JSON.parse(fs.readFileSync(path.join(pdir, f), 'utf8'))
    const m = matchBoxes(ann.objects.map(o => o.box), (inv.objects || []).map(o => fromNormalized(o, w, h)))
    out.predictions[f.replace(/\.json$/, '')] = { recall: +m.recall.toFixed(3), precision: +m.precision.toFixed(3),
      meanIoU: +m.meanIoU.toFixed(3), missed: m.missed.map(i => ann.objects[i].label) }
  }

  if (overlay) {
    const px = data.slice()
    const rect = ([l, t, r, b], c) => { for (let x = l; x < r; x++) for (const y of [t, b - 1]) px.set(c, (y * w + x) * 4); for (let y = t; y < b; y++) for (const x of [l, r - 1]) px.set(c, (y * w + x) * 4) }
    for (const o of ann.objects.filter(o => o.mask)) {
      const m = decodePng(fs.readFileSync(path.join(dir, o.mask))).data
      for (let k = 0; k < w * h; k++) if (m[k * 4 + 3] > 127) { px[k * 4] = (px[k * 4] + 255) >> 1; px[k * 4 + 1] >>= 1; px[k * 4 + 2] = (px[k * 4 + 2] + 255) >> 1 }
    }
    ann.objects.forEach(o => rect(o.box, [255, 230, 0, 255]))
    for (const t of ann.terrain) { const xs = t.polygon.map(p => p[0]), ys = t.polygon.map(p => p[1]); rect([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], t.kind === 'water' ? [0, 160, 255, 255] : [255, 60, 60, 255]) }
    fs.writeFileSync(path.join(dir, 'overlay.png'), encodePng(w, h, px))
  }
  results.push(out)
}

for (const r of results) {
  console.log(`\n${r.scene} [${r.status}] — ${r.objects} objects`)
  console.log(`  silhouette box IoU (local): mean ${r.silhouetteMeanIoU}  (whole-crop baseline ${r.silhouetteBaseline}, crop filled ${Math.round(r.silhouetteFilled * 100)}%)` + (r.silhouetteMeanMaskIoU !== undefined ? `  |  mask IoU: mean ${r.silhouetteMeanMaskIoU}` : r.draftMasks ? `  |  ${r.draftMasks} draft masks pending review` : '  |  no masks yet'))
  for (const s of r.silhouette) console.log(`    ${s.iou.toFixed(2)}${s.maskIoU !== undefined ? ' / ' + s.maskIoU.toFixed(2) : ''}  ${s.label}`)
  console.log(`  surfaces (local): recall ${r.surfaces.recall}  precision ${r.surfaces.precision}`)
  for (const [k, p] of Object.entries(r.predictions)) console.log(`  ${k}: recall ${p.recall} precision ${p.precision} meanIoU ${p.meanIoU}${p.missed.length ? ' missed: ' + p.missed.join(', ') : ''}`)
}
fs.writeFileSync('docs/eval/results.json', JSON.stringify(results, null, 2) + '\n')
