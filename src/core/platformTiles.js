// Side-view (platformer) autotiles from two textures: a body material (soil,
// rock, bricks) and an optional surface cap (grass, moss, snow) that only grows
// on top-exposed tiles. The body comes from the generic texture composer
// (beveled exposed edges, defined inner corners), so autotiling stays correct
// whatever the textures look like; the cap is laid over it per tile.
import { generateTilesFromTextures } from './proceduralGen.js'
import { BITS, INDEX_TO_BITMASK } from '../constants/bitmaskTable.js'

const hash = (x, n) => {
  let h = (x * 374761393 + n * 668265263) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return (h ^ (h >>> 16)) >>> 0
}

export function capDepth(size) {
  return Math.max(2, Math.round(size * 0.28))
}

export function generatePlatformTiles(body, cap, size, colors = {}) {
  const tiles = generateTilesFromTextures(body, null, size, colors)
  if (!cap) return tiles
  const c = cap.data
  const depth = capDepth(size)
  const drip = Math.max(1, Math.round(size * 0.14))
  const side = Math.max(1, Math.round(size / 10))
  // Per-column cap bottom: irregular so the grass hangs over the soil.
  const bottom = Array.from({ length: size }, (_, x) => depth + hash(x, 1) % (drip + 1))
  return tiles.map((tile, i) => {
    const mask = INDEX_TO_BITMASK[i]
    if (!i || mask & BITS.T) return tile
    const d = new Uint8ClampedArray(tile.data)
    const left = !(mask & BITS.L), right = !(mask & BITS.R)
    for (let x = 0; x < size; x++) {
      for (let y = 0; y <= bottom[x] && y < size; y++) {
        const k = (y * size + x) * 4
        if (y === bottom[x]) {
          // A dark line under the cap gives it thickness.
          for (let ch = 0; ch < 3; ch++) d[k + ch] = d[k + ch] * 0.55
          continue
        }
        for (let ch = 0; ch < 4; ch++) d[k + ch] = c[k + ch]
        d[k + 3] = 255
        // Rounded, shaded ends where the cap meets an exposed side.
        const edge = Math.min(left ? x : size, right ? size - 1 - x : size)
        if (edge < side) for (let ch = 0; ch < 3; ch++) d[k + ch] = d[k + ch] * 0.72
        if (edge === 0 && y === 0) d[k + 3] = 0
      }
      // Tufts: a broken top row reads as grass rather than a flat strip.
      if (hash(x, 2) % 3 === 0) d[x * 4 + 3] = 0
      else if (hash(x, 3) % 4 === 0) for (let ch = 0; ch < 3; ch++) d[x * 4 + ch] = Math.min(255, d[x * 4 + ch] * 1.25)
    }
    return new ImageData(d, size, size)
  })
}
