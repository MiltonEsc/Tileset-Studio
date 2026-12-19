import {shapes,structuralAtlas} from '../engine/structural.js'
import {isMaterial,materialAtlas} from './materialTiles.js'
// Tile anti-repetition: the "fill" tile (fully-interior, all neighbours present)
// repeats across big solid areas and shows the grid. We derive a few VARIANTS of
// just that tile and pick one per cell with a deterministic hash, breaking the
// repetition. Variants only shuffle INTERIOR pixels (border row/col untouched) so
// seamless tiling is preserved and no new colours are introduced.
import { BITMASK_TO_INDEX } from '../constants/bitmaskTable.js'

// Sheet index of the fill tile (bitmask 0xFF = every neighbour solid).
export const FILL_INDEX = BITMASK_TO_INDEX.get(0xFF)

// Interior transforms applied to derive each variant. The interior is the
// (size-2)×(size-2) square inside the 1px border ring; it's square, so 90°/270°
// rotations and (anti)transpose are valid too — giving genuinely different-looking
// fills, not just mirrors. The border ring is always copied as-is, so every
// variant's edges are identical to the original fill → seamless tiling preserved.
const VARIANT_MODES = ['flipX', 'flipY', 'rot180', 'rot90', 'rot270', 'transpose', 'antitranspose']

export const VARIANT_COUNT = VARIANT_MODES.length

// Deterministic per-cell pick in [0, total). total = 1 (base) + variant count.
export function pickVariant(x, y, total) {
  if (total <= 1) return 0
  let h = (x * 374761393 + y * 668265263) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h = (h ^ (h >>> 16)) >>> 0
  return h % total
}

// Map a destination interior coord (ix,iy in 0..n-1) to its source interior coord
// for a given transform. n = size-2 (the interior side length).
function srcInterior(mode, ix, iy, n) {
  switch (mode) {
    case 'flipX':         return [n - 1 - ix, iy]
    case 'flipY':         return [ix, n - 1 - iy]
    case 'rot180':        return [n - 1 - ix, n - 1 - iy]
    case 'rot90':         return [iy, n - 1 - ix]
    case 'rot270':        return [n - 1 - iy, ix]
    case 'transpose':     return [iy, ix]
    case 'antitranspose': return [n - 1 - iy, n - 1 - ix]
    default:              return [ix, iy]
  }
}

// One variant: remap the INTERIOR region per `mode` (border row/col untouched, so
// seamless tiling and the palette are preserved) — a clearly visible "the texture
// moved" change with no new colours introduced.
function transformInterior(src, size, mode) {
  const n = size - 2
  const out = new Uint8ClampedArray(src.data) // border kept as-is
  for (let iy = 0; iy < n; iy++) {
    for (let ix = 0; ix < n; ix++) {
      const [six, siy] = srcInterior(mode, ix, iy, n)
      const di = ((iy + 1) * size + (ix + 1)) * 4
      const si = ((siy + 1) * size + (six + 1)) * 4
      if (src.data[di+3] !== 255 || src.data[si+3] !== 255) continue
      out[di] = src.data[si]
      out[di + 1] = src.data[si + 1]
      out[di + 2] = src.data[si + 2]
      out[di + 3] = src.data[si + 3]
    }
  }
  return new ImageData(out, size, size)
}

// Builds `count` variant ImageData from the fill tile. Returns [] if no fill tile
// (or it's too small to vary safely).
export function makeFillVariants(fillTile, size, count = VARIANT_COUNT) {
  if (!fillTile?.data || size < 4 || fillTile.width !== size || fillTile.height !== size) return []
  const variants = []
  for (let v = 0; v < count; v++) {
    variants.push(transformInterior(fillTile, size, VARIANT_MODES[v % VARIANT_MODES.length]))
  }
  return variants
}

export const motifDefaults = {
  version: 1, enabled: false, seed: 4242, density: 64, intensity: 80,
  stone: 55, tuft: 20, crack: 25,
}

const motifs = {
  stone: ['...444....', '..43332...', '.4333221..', '.3322211..', '..21110.43', '...000..10'],
  tuft: ['4...4..', '.3.3..4', '.323.3.', '..121..', '.00100.'],
  crack: ['.04....', '..04...', '...04..', '...04.1', '..0040.', '.04....', '.1.....'],
}

export const protectedWidth = size => Math.max(1, Math.floor(size / 8))

// Take shades from the material, including its grain, without inventing colors.
function shades(tile, intensity, colors) {
  const pixels = []
  for (let i = 0; i < tile.data.length; i += 4) {
    if (tile.data[i + 3] === 255) pixels.push(tile.data.subarray(i, i + 3))
  }
  for (const hex of Object.values(colors || {})) {
    if (/^#[0-9a-f]{6}$/i.test(hex)) pixels.push(hex.slice(1).match(/../g).map(v => parseInt(v,16)))
  }
  const light = p => p[0] * 3 + p[1] * 6 + p[2]
  pixels.sort((a,b) => light(a) - light(b))
  return [-1,-0.6,0,0.62,1].map(k =>
    pixels[Math.round((pixels.length - 1) * (0.5 + k * (1 - (1 - intensity / 100) ** 6) / 2))])
}

function stamp(tile, shape, palette, salt, fill) {
  const size = tile.width
  const inset = protectedWidth(size)
  const span = size - inset * 2
  const scale = Math.min(span / Math.max(shape[0].length, shape.length), Math.max(1, size / 20))
  const w = Math.floor(shape[0].length * scale)
  const h = Math.floor(shape.length * scale)
  const left = inset + pickVariant(salt, 7, span - w + 1)
  const top = inset + pickVariant(salt, 11, span - h + 1)
  const out = tile.data.slice()
  if (fill) {
    // Vary grain independently of the motif while preserving the full rim.
    for (let y = 0; y < span; y++) {
      for (let x = 0; x < span; x++) {
        const [sx,sy] = srcInterior(VARIANT_MODES[salt % VARIANT_COUNT], x,y,span)
        const to = ((y + inset) * size + x + inset) * 4
        const from = ((sy + inset) * size + sx + inset) * 4
        if (out[to+3] === 255 && tile.data[from+3] === 255)
          out.set(tile.data.subarray(from,from+3),to)
      }
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sx = Math.floor((salt % 2 ? w - x - 1 : x) / scale)
      const tone = shape[Math.floor(y / scale)][sx]
      const p = ((top + y) * size + left + x) * 4
      if (tone !== '.' && out[p + 3] === 255) out.set(palette[tone], p)
    }
  }
  return new ImageData(out, size, size)
}

const cache = new WeakMap()

// The immutable layer descriptor owns the derived atlas. Slots 0..47 retain
// their original meaning. Every animation frame has exactly the same layout.
export function variantAtlas(source, legacy = false) {
  if (!source?.tiles || source.resolve || source.smooth) return source
  // Drawn materials continue across tiles: their position decides the piece.
  if (isMaterial(source)) return materialAtlas(source)
  if(!source.variation && source.tiles.some(t=>shapes.has(t)))return structuralAtlas(source,pickVariant)
  const opts = source.variation?.enabled === false ? null : source.variation
  if (!opts && !legacy) return source
  if (cache.has(source)) return cache.get(source)
  const frames = [source.tiles, ...(source.frames || [])]
  const blocks = frames.map(frame => frame.slice())
  const origins = []
  let resolve
  if (!opts) {
    if (source.overrides?.[FILL_INDEX]) return source
    frames.forEach((frame, f) => blocks[f].push(...makeFillVariants(frame[FILL_INDEX], source.tileSize)))
    origins.push(...blocks[0].slice(48).map(() => FILL_INDEX))
    resolve = (idx,x,y) => {
      if (idx !== FILL_INDEX) return idx
      const n = pickVariant(x,y,blocks[0].length - 47)
      return n ? 47 + n : idx
    }
  } else {
    if (source.handDrawn) return source
    const weights = Object.keys(motifs).map(key => Math.min(100, Math.max(0, opts[key] | 0)))
    const total = weights.reduce((sum,n) => sum + n, 0)
    if (opts.version !== 1 || !opts.enabled || !total || !opts.density || !opts.intensity) return source
    const size = source.tileSize
    if (size < 8 || size > 64 || !source.tiles[FILL_INDEX]?.data) return source
    const palette = shades(source.tiles[FILL_INDEX], Math.min(100, Math.max(0, opts.intensity | 0)), source.colors)
    if (!palette[0]) return source
    const starts = []
    for (let i = 1; i < 48; i++) {
      if (source.overrides?.[i] || frames.some(frame => !frame[i]?.data || frame[i].width !== size)) continue
      starts[i] = blocks[0].length
      const copies = i === FILL_INDEX ? 4 : 1
      for (let j = 0; j < copies; j++) {
        for (const shape of Object.values(motifs)) {
          origins.push(i)
          frames.forEach((frame,f) => blocks[f].push(stamp(frame[i], shape, palette, i * 5 + j, i === FILL_INDEX)))
        }
      }
    }
    const seed = (opts.seed | 0) ^ source.salt
    resolve = (idx,x,y) => {
      if (!starts[idx] || pickVariant(x ^ seed,y,100) >= opts.density) return idx
      const roll = pickVariant(x,y ^ seed ^ 0x31bc,total)
      const type = roll < weights[0] ? 0 : roll < weights[0] + weights[1] ? 1 : 2
      const copy = idx === FILL_INDEX ? pickVariant(x ^ seed,y + 51,4) : 0
      return starts[idx] + copy * 3 + type
    }
  }
  const atlas = { ...source, tiles: blocks[0], frames: blocks.slice(1), origins, resolve }
  cache.set(source, atlas)
  return atlas
}

export function visualIndex(atlas, idx, manualIdx, x, y) {
  return manualIdx >= 0 || !atlas.resolve ? idx : atlas.resolve(idx, x, y)
}
