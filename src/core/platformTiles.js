// Side-view (platformer) autotiles from two textures: a body material (soil,
// rock, bricks) and an optional surface cap (grass, moss, snow) that only grows
// on top-exposed tiles. The body comes from the generic texture composer
// (beveled exposed edges, defined inner corners), so autotiling stays correct
// whatever the textures look like; the cap is laid over it per tile.
//
// Two kinds of cap:
// - shaped (has transparent pixels): an AI-drawn grass edge with its own
//   silhouette (tufts, hanging blades). Used as drawn: transparent above the
//   grass, grass where it is opaque, body below.
// - opaque texture (legacy): the top rows are cut from it with a procedural
//   irregular drip and a broken top row.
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

export const isShapedCap = cap => {
  for (let i = 3; i < cap.data.length; i += 4) if (cap.data[i] === 0) return true
  return false
}

function shapedCap(d, c, size, left, right) {
  const side = Math.max(1, Math.round(size / 10))
  for (let x = 0; x < size; x++) {
    let top = -1, last = -1
    for (let y = 0; y < size; y++) if (c[(y * size + x) * 4 + 3]) { if (top < 0) top = y; last = y }
    if (top < 0) continue // a gap in the grass: plain body
    const edge = Math.min(left ? x : size, right ? size - 1 - x : size)
    for (let y = 0; y < size; y++) {
      const k = (y * size + x) * 4
      if (y < top) { d[k + 3] = 0; continue } // open sky above the grass silhouette
      if (c[k + 3]) {
        for (let ch = 0; ch < 3; ch++) d[k + ch] = c[k + ch] * (edge < side ? 0.75 : 1)
        d[k + 3] = 255
      } else if (y === last + 1) for (let ch = 0; ch < 3; ch++) d[k + ch] *= 0.6 // shade under the blades
    }
  }
}

function textureCap(d, c, size, left, right) {
  const depth = capDepth(size)
  const drip = Math.max(1, Math.round(size * 0.14))
  const side = Math.max(1, Math.round(size / 10))
  for (let x = 0; x < size; x++) {
    const bottom = depth + hash(x, 1) % (drip + 1)
    for (let y = 0; y <= bottom && y < size; y++) {
      const k = (y * size + x) * 4
      if (y === bottom) {
        for (let ch = 0; ch < 3; ch++) d[k + ch] = d[k + ch] * 0.55
        continue
      }
      for (let ch = 0; ch < 3; ch++) d[k + ch] = c[k + ch]
      d[k + 3] = 255
      const edge = Math.min(left ? x : size, right ? size - 1 - x : size)
      if (edge < side) for (let ch = 0; ch < 3; ch++) d[k + ch] = d[k + ch] * 0.72
      if (edge === 0 && y === 0) d[k + 3] = 0
    }
    if (hash(x, 2) % 3 === 0) d[x * 4 + 3] = 0
    else if (hash(x, 3) % 4 === 0) for (let ch = 0; ch < 3; ch++) d[x * 4 + ch] = Math.min(255, d[x * 4 + ch] * 1.25)
  }
}

// Hanging underside (roots, drips, icicles) under bottom-exposed tiles: body
// above the silhouette, the drawn pixels, then open air below them.
function shapedUnder(d, u, size) {
  for (let x = 0; x < size; x++) {
    let first = -1, last = -1
    for (let y = 0; y < size; y++) if (u[(y * size + x) * 4 + 3]) { if (first < 0) first = y; last = y }
    if (last < 0) continue
    for (let y = first; y < size; y++) {
      const k = (y * size + x) * 4
      if (y > last) { d[k + 3] = 0; continue }
      if (u[k + 3]) { for (let ch = 0; ch < 3; ch++) d[k + ch] = u[k + ch]; d[k + 3] = 255 }
    }
  }
}

// `edge`: optional rim texture for exposed sides (copied as a beveled strip);
// `under`: optional shaped hanging underside.
export function generatePlatformTiles(body, cap, size, colors = {}, { edge = null, under = null } = {}) {
  const tiles = generateTilesFromTextures(body, edge, size, colors)
  if (!cap && !under) return tiles
  const shaped = cap && isShapedCap(cap)
  return tiles.map((tile, i) => {
    const mask = INDEX_TO_BITMASK[i]
    const top = cap && !(mask & BITS.T), bottom = under && !(mask & BITS.B)
    if (!i || (!top && !bottom)) return tile
    const d = new Uint8ClampedArray(tile.data)
    if (bottom) shapedUnder(d, under.data, size)
    if (top) (shaped ? shapedCap : textureCap)(d, cap.data, size, !(mask & BITS.L), !(mask & BITS.R))
    return new ImageData(d, size, size)
  })
}
