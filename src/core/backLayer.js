// Background layers: the same tiles seen further away. Never solid; their
// colours move towards one tint. No imports: the server shares this file.
export const BACK_DEFAULT = { depth: 0.5, tint: '#1c2740' }

// A layer's `back` value, repaired; null for a normal layer.
export function readBack(v) {
  if (!v || typeof v !== 'object') return null
  const depth = Number(v.depth)
  return {
    depth: Number.isFinite(depth) ? Math.min(1, Math.max(0, depth)) : BACK_DEFAULT.depth,
    tint: /^#[0-9a-f]{6}$/i.test(v.tint) ? v.tint : BACK_DEFAULT.tint,
  }
}

export function fadeTile(tile, { depth, tint }) {
  if (!tile?.data) return tile
  const goal = [1, 3, 5].map(i => parseInt(tint.slice(i, i + 2), 16) * depth)
  const data = new Uint8ClampedArray(tile.data)
  for (let i = 0; i < data.length; i += 4) if (data[i + 3]) {
    for (let c = 0; c < 3; c++) data[i + c] = data[i + c] * (1 - depth) + goal[c]
  }
  return new ImageData(data, tile.width, tile.height)
}

// Fade an atlas AFTER its variants are resolved: variants are found by tile
// identity. Results keep their reference, so painting never redraws the layer.
const cache = new WeakMap()
export function backAtlas(atlas, value) {
  const back = readBack(value)
  if (!back || !atlas?.tiles) return atlas
  if (!cache.has(atlas)) cache.set(atlas, new Map())
  const looks = cache.get(atlas), key = back.depth + back.tint
  if (!looks.has(key)) {
    if (looks.size >= 6) looks.delete(looks.keys().next().value)
    const fade = tiles => tiles.map(t => fadeTile(t, back))
    looks.set(key, { ...atlas, tiles: fade(atlas.tiles), frames: atlas.frames?.map(fade), back, front: atlas })
  }
  return looks.get(key)
}

// Stepped hills that rise behind the front terrain, to start from something.
export function backGrid(front, width, height, seed = 7) {
  const roll = n => {
    let h = Math.imul(n + seed, 374761393)
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296
  }
  const floor = Array.from({ length: width }, (_, x) => {
    let y = height
    while (y > 0 && front[(y - 1) * width + x]) y--
    return y
  })
  const ground = floor.filter(y => y < height)
  const usual = ground.length ? ground.sort((a, b) => a - b)[ground.length >> 1] : Math.round(height * 0.75)
  const out = new Uint8Array(width * height)
  for (let x = 0, n = 0; x < width; n++) {
    const end = Math.min(width, x + 3 + Math.floor(roll(n * 2) * 3))
    let y = usual
    for (let i = x; i < end; i++) if (floor[i] < height) y = Math.min(y, floor[i])
    const rise = Math.max(2, Math.round(height * (0.12 + roll(n * 2 + 1) * 0.22)))
    for (const top = Math.max(1, y - rise); x < end; x++) for (let row = top; row < height; row++) out[row * width + x] = 1
  }
  return out
}
