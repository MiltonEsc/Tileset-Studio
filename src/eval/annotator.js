// Dev tool (npm run dev → /eval-annotator.html): paint per-object pixel masks
// for docs/eval scenes. Exports a zip with masks/<n>.png and the annotation
// updated with each object's "mask" path.
import { zipSync, strToU8 } from 'fflate'

const $ = id => document.getElementById(id)
const view = $('view'), ctx = view.getContext('2d')
let image = null, pixels = null, W = 0, H = 0, ann = null, masks = [], sel = 0, tool = 'paint'
const history = []

const fileToImage = f => new Promise((ok, err) => { const i = new Image(); i.onload = () => ok(i); i.onerror = err; i.src = URL.createObjectURL(f) })
const pngToMask = async blob => {
  const i = await createImageBitmap(blob), c = new OffscreenCanvas(W, H), x = c.getContext('2d')
  x.drawImage(i, 0, 0)
  const d = x.getImageData(0, 0, W, H).data, m = new Uint8Array(W * H)
  for (let k = 0; k < m.length; k++) m[k] = d[k * 4 + 3] > 127 ? 1 : 0
  return m
}

$('img').onchange = async e => {
  image = await fileToImage(e.target.files[0]); W = image.width; H = image.height
  const c = new OffscreenCanvas(W, H), x = c.getContext('2d'); x.drawImage(image, 0, 0)
  pixels = x.getImageData(0, 0, W, H).data
  masks = []; draw()
}
$('ann').onchange = async e => {
  ann = JSON.parse(await e.target.files[0].text())
  if (image && (ann.width !== W || ann.height !== H)) alert('El tamaño de annotation.json no coincide con la imagen')
  masks = ann.objects.map(() => new Uint8Array(W * H)); sel = 0; list(); draw()
}
for (const t of ['paint', 'fill']) $(t).onclick = () => { tool = t; $('paint').classList.toggle('on', t === 'paint'); $('fill').classList.toggle('on', t === 'fill') }
$('zoom').oninput = draw
$('clear').onclick = () => { push(); masks[sel].fill(0); list(); draw() }
$('undo').onclick = () => { const h = history.pop(); if (h) { masks[h.i] = h.m; list(); draw() } }
const push = () => { history.push({ i: sel, m: masks[sel].slice() }); if (history.length > 40) history.shift() }

function list() {
  $('list').innerHTML = ''
  ann.objects.forEach((o, i) => {
    const li = document.createElement('li')
    li.textContent = o.label
    li.className = (i === sel ? 'sel ' : '') + (masks[i].some(Boolean) ? 'done' : '')
    li.onclick = () => { sel = i; list(); draw(); scrollToBox(o.box) }
    $('list').append(li)
  })
}
const scrollToBox = b => { const z = +$('zoom').value; view.parentElement.scrollTo({ left: b[0] * z - 100, top: b[1] * z - 100, behavior: 'smooth' }) }

function draw() {
  if (!image) return
  const z = +$('zoom').value
  view.width = W; view.height = H; view.style.width = W * z + 'px'; view.style.height = H * z + 'px'
  ctx.drawImage(image, 0, 0)
  if (!ann) return
  const over = ctx.getImageData(0, 0, W, H), d = over.data
  masks.forEach((m, i) => {
    const color = i === sel ? [47, 214, 166] : [255, 200, 0]
    for (let k = 0; k < m.length; k++) if (m[k]) for (let c = 0; c < 3; c++) d[k * 4 + c] = (d[k * 4 + c] + color[c] * (i === sel ? 1.2 : 0.6)) / 2
  })
  ctx.putImageData(over, 0, 0)
  ann.objects.forEach((o, i) => {
    ctx.strokeStyle = i === sel ? '#2fd6a6' : 'rgba(255,230,0,.6)'
    ctx.strokeRect(o.box[0] + .5, o.box[1] + .5, o.box[2] - o.box[0] - 1, o.box[3] - o.box[1] - 1)
  })
}

const cell = e => { const r = view.getBoundingClientRect(), z = +$('zoom').value; return [Math.floor((e.clientX - r.left) / z), Math.floor((e.clientY - r.top) / z)] }
function brush(x, y, v) {
  const s = +$('brush').value, h = s >> 1
  for (let j = y - h; j < y - h + s; j++) for (let i = x - h; i < x - h + s; i++) if (i >= 0 && j >= 0 && i < W && j < H) masks[sel][j * W + i] = v
}
function fill(x, y, v) {
  const [l, t, r, b] = ann.objects[sel].box, tol = +$('tol').value
  if (x < l || y < t || x >= r || y >= b) return
  const s = (y * W + x) * 4, seen = new Uint8Array(W * H), q = [y * W + x]
  const near = k => Math.max(...[0, 1, 2, 3].map(c => Math.abs(pixels[k * 4 + c] - pixels[s + c]))) <= tol
  seen[q[0]] = 1
  while (q.length) {
    const k = q.pop(), kx = k % W, ky = (k / W) | 0
    masks[sel][k] = v
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = kx + dx, ny = ky + dy, n = ny * W + nx
      if (nx < l || ny < t || nx >= r || ny >= b || seen[n] || !near(n)) continue
      seen[n] = 1; q.push(n)
    }
  }
}
let down = null
view.oncontextmenu = e => e.preventDefault()
view.onpointerdown = e => {
  if (!ann) return
  push(); down = e.button === 2 ? 0 : 1
  const [x, y] = cell(e)
  tool === 'fill' ? fill(x, y, down) : brush(x, y, down)
  draw()
}
view.onpointermove = e => { if (down === null || tool !== 'paint') return; const [x, y] = cell(e); brush(x, y, down); draw() }
window.onpointerup = () => { if (down !== null) { down = null; list() } }

$('export').onclick = async () => {
  const files = {}, out = structuredClone(ann)
  for (const [i, m] of masks.entries()) {
    if (!m.some(Boolean)) { delete out.objects[i].mask; continue }
    const c = new OffscreenCanvas(W, H), x = c.getContext('2d'), img = x.createImageData(W, H)
    for (let k = 0; k < m.length; k++) if (m[k]) img.data.set([255, 255, 255, 255], k * 4)
    x.putImageData(img, 0, 0)
    const name = `masks/${String(i).padStart(2, '0')}.png`
    files[name] = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer())
    out.objects[i].mask = name
    // Painting over a draft makes it a reviewed mask.
    if (history.some(h => h.i === i)) delete out.objects[i].maskStatus
  }
  files['annotation.json'] = strToU8(JSON.stringify(out, null, 2) + '\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([zipSync(files)], { type: 'application/zip' }))
  a.download = 'eval-annotation.zip'; a.click()
}

// Re-open masks already saved next to the annotation (drop the masks/ files).
window.addEventListener('drop', async e => {
  e.preventDefault()
  if (!ann) return
  for (const f of e.dataTransfer.files) {
    const i = ann.objects.findIndex(o => o.mask?.endsWith(f.name))
    if (i >= 0) masks[i] = await pngToMask(f)
  }
  list(); draw()
})
window.addEventListener('dragover', e => e.preventDefault())
