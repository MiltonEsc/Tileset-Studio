// Minimal PNG decoder for Node scripts (8-bit RGB/RGBA/grey, non-interlaced) → RGBA.
import { unzlibSync, zlibSync } from 'fflate'

export function decodePng(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength)
  let pos = 8, w, h, depth, type, interlace
  const idat = []
  while (pos < u8.length) {
    const len = view.getUint32(pos), kind = String.fromCharCode(...u8.subarray(pos + 4, pos + 8))
    const data = u8.subarray(pos + 8, pos + 8 + len)
    if (kind === 'IHDR') { w = view.getUint32(pos + 8); h = view.getUint32(pos + 12); depth = data[8]; type = data[9]; interlace = data[12] }
    else if (kind === 'IDAT') idat.push(data)
    else if (kind === 'IEND') break
    pos += 12 + len
  }
  const channels = { 0: 1, 2: 3, 4: 2, 6: 4 }[type]
  if (depth !== 8 || !channels || interlace) throw Error('Unsupported PNG')
  const joined = new Uint8Array(idat.reduce((s, d) => s + d.length, 0))
  let o = 0
  for (const d of idat) { joined.set(d, o); o += d.length }
  const raw = unzlibSync(joined), stride = w * channels
  const px = new Uint8Array(h * stride)
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1))
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? px[y * stride + x - channels] : 0
      const b = y ? px[(y - 1) * stride + x] : 0
      const c = x >= channels && y ? px[(y - 1) * stride + x - channels] : 0
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c)
      const pred = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f]
      px[y * stride + x] = (line[x] + pred) & 255
    }
  }
  const rgba = new Uint8Array(w * h * 4)
  for (let i = 0; i < w * h; i++) {
    const s = px.subarray(i * channels, i * channels + channels)
    if (channels === 1) rgba.set([s[0], s[0], s[0], 255], i * 4)
    else if (channels === 2) rgba.set([s[0], s[0], s[0], s[1]], i * 4)
    else if (channels === 3) rgba.set([s[0], s[1], s[2], 255], i * 4)
    else rgba.set(s, i * 4)
  }
  return { width: w, height: h, data: rgba }
}

// Uncompressed-filter PNG encoder (RGBA) for review overlays.

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
const crc = bytes => { let c = 0xffffffff; for (const b of bytes) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
export function encodePng(w, h, rgba) {
  const raw = new Uint8Array(h * (w * 4 + 1))
  for (let y = 0; y < h; y++) raw.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), y * (w * 4 + 1) + 1)
  const chunk = (type, data) => {
    const out = new Uint8Array(12 + data.length), v = new DataView(out.buffer)
    v.setUint32(0, data.length); out.set([...type].map(c => c.charCodeAt(0)), 4); out.set(data, 8)
    v.setUint32(8 + data.length, crc(out.subarray(4, 8 + data.length)))
    return out
  }
  const ihdr = new Uint8Array(13), v = new DataView(ihdr.buffer)
  v.setUint32(0, w); v.setUint32(4, h); ihdr.set([8, 6, 0, 0, 0], 8)
  const parts = [Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), chunk('IHDR', ihdr), chunk('IDAT', zlibSync(raw)), chunk('IEND', new Uint8Array())]
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0)); let o = 0
  for (const p of parts) { out.set(p, o); o += p.length }
  return out
}
