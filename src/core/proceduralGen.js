const clampByte = v => Math.max(0, Math.min(255, Math.round(v)))
import {getPixelIdx,setPixelRGBA} from './canvasUtils.js'
import { BITS, validMasks, BITMASK_TO_INDEX } from '../constants/bitmaskTable.js'
import { generateSpriteCookTiles } from './spritecookGen.js'
import { artTiles } from '../engine/materials.js'
import { generateLayeredPlatformTiles } from './platformProcedural.js'
function rnd(x, y, seed) {
  let n = (x * 374761393 + y * 668265263 + seed * 2246822519) | 0
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}
export function valueNoise(x, y, s, seed, g) {
  const cell = s / g
  const fx = x / cell, fy = y / cell
  const x0 = Math.floor(fx), y0 = Math.floor(fy)
  const tx = fx - x0, ty = fy - y0
  const lat = (i, j) => rnd(((i % g) + g) % g, ((j % g) + g) % g, seed) // wrap → toroidal
  const v00 = lat(x0, y0),     v10 = lat(x0 + 1, y0)
  const v01 = lat(x0, y0 + 1), v11 = lat(x0 + 1, y0 + 1)
  const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty) // smoothstep
  const a = v00 + (v10 - v00) * sx
  const b = v01 + (v11 - v01) * sx
  return a + (b - a) * sy
}

function copyPixelShaded(data, src, x, y, s, f) {
  const i = getPixelIdx(x, y, s)
  data[i] = clampByte(src[i] * f); data[i + 1] = clampByte(src[i + 1] * f); data[i + 2] = clampByte(src[i + 2] * f); data[i + 3] = 255
}

// Copies a border strip from an `edge` texture, beveled across its depth (outer
// rim darker/shadow, inner lip brighter/catch-light). The depth is UNIFORM (= ew
// on every column): a constant-width border has no doubled pixels at the junction
// between two adjacent border tiles and tiles seamlessly along its run.
function paintEdgeFromTexture(data, edge, s, side, ew) {
  for (let p = 0; p < s; p++) {
    for (let d = 0; d < ew; d++) {
      let x, y
      if (side === 0)      { x = p;         y = d }
      else if (side === 1) { x = p;         y = s - 1 - d }
      else if (side === 2) { x = d;         y = p }
      else                 { x = s - 1 - d; y = p }
      // d = 0 is the outermost pixel; d = ew-1 the inner lip.
      const f = ew <= 1 ? 0.78 : 0.62 + (d / (ew - 1)) * 0.5
      copyPixelShaded(data, edge, x, y, s, f)
    }
  }
}

const luma = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b

// Darken a color by `f` while keeping its hue and boosting chroma a touch, so a
// dark border still reads as the SAME material colour (just deeper) instead of
// flat near-black — which is what plain RGB scaling drifts toward on the
// low-saturation greys the AI tends to produce.
function darkenKeepHue([r, g, b], f, sat = 1.18) {
  r *= f; g *= f; b *= f
  const l = luma(r, g, b)
  return [
    clampByte(l + (r - l) * sat),
    clampByte(l + (g - l) * sat),
    clampByte(l + (b - l) * sat),
  ]
}

// Paints one synthesized border strip, beveled by depth using in-material tones:
// outer rim = shadow, body = border, inner lip = highlight (all derived from the
// center's own colour). UNIFORM depth (= ew) → constant width, so a run of border
// tiles connects with no doubled edge pixels.
function paintEdgeBevel(data, s, side, ew, tones) {
  const { sh, bo, hi } = tones
  for (let p = 0; p < s; p++) {
    for (let d = 0; d < ew; d++) {
      let x, y
      if (side === 0)      { x = p;         y = d }
      else if (side === 1) { x = p;         y = s - 1 - d }
      else if (side === 2) { x = d;         y = p }
      else                 { x = s - 1 - d; y = p }
      const c = d === 0 ? sh : (d >= ew - 1 ? hi : bo)
      setPixelRGBA(data, x, y, s, c[0], c[1], c[2], 255)
    }
  }
}

// Inner (concave) corner geometry: 0=TL 1=TR 2=BL 3=BR → the corner pixel + the
// inward step direction.
function cornerGeom(corner, s) {
  const left = corner === 0 || corner === 2
  const top  = corner === 0 || corner === 1
  return { cx: left ? 0 : s - 1, cy: top ? 0 : s - 1, dx: left ? 1 : -1, dy: top ? 1 : -1 }
}

// Paints a DEFINED inner (concave) corner from the material tones — more than a
// single pixel: a short shadow notch down both meeting edges, a border-tone
// diagonal, and a highlight tip — scaled with the border width (`ew`) so it reads
// at every tile size. Replaces the old 1-pixel concave-corner marker.
function paintInnerCornerTones(data, s, corner, tones, ew) {
  const { cx, cy, dx, dy } = cornerGeom(corner, s)
  const cs = Math.max(2, Math.round(ew * 0.7))
  const { sh, bo, hi } = tones
  for (let k = 0; k < cs; k++) {
    setPixelRGBA(data, cx + dx * k, cy,          s, sh[0], sh[1], sh[2], 255)
    setPixelRGBA(data, cx,          cy + dy * k, s, sh[0], sh[1], sh[2], 255)
  }
  for (let k = 1; k < cs; k++) {
    setPixelRGBA(data, cx + dx * k, cy + dy * k, s, bo[0], bo[1], bo[2], 255)
  }
  setPixelRGBA(data, cx, cy, s, hi[0], hi[1], hi[2], 255)
}

// Same defined inner corner, copied from an explicit edge texture (beveled).
function paintInnerCornerTexture(data, edge, s, corner, ew) {
  const { cx, cy, dx, dy } = cornerGeom(corner, s)
  const cs = Math.max(2, Math.round(ew * 0.7))
  for (let k = 0; k < cs; k++) {
    copyPixelShaded(data, edge, cx + dx * k, cy,          s, 0.7)
    copyPixelShaded(data, edge, cx,          cy + dy * k, s, 0.7)
  }
  for (let k = 1; k < cs; k++) copyPixelShaded(data, edge, cx + dx * k, cy + dy * k, s, 0.85)
  copyPixelShaded(data, edge, cx, cy, s, 1.05)
}

// SMOOTH (non-pixel) border: instead of a hard 3-tone bevel, blend a dark tone
// at the outer rim that FADES back into the material toward the inner lip — a
// soft shaded edge that suits cartoon/anime tilesets. `center` is the source so
// the inner part keeps the material's own colour.
function paintEdgeGradient(data, center, s, side, ew, dark) {
  for (let p = 0; p < s; p++) {
    for (let d = 0; d < ew; d++) {
      let x, y
      if (side === 0)      { x = p;         y = d }
      else if (side === 1) { x = p;         y = s - 1 - d }
      else if (side === 2) { x = d;         y = p }
      else                 { x = s - 1 - d; y = p }
      const t = ew <= 1 ? 0 : d / (ew - 1) // 0 outer (dark) → 1 inner (material)
      const i = getPixelIdx(x, y, s)
      data[i]     = clampByte(dark[0] * (1 - t) + center[i] * t)
      data[i + 1] = clampByte(dark[1] * (1 - t) + center[i + 1] * t)
      data[i + 2] = clampByte(dark[2] * (1 - t) + center[i + 2] * t)
      data[i + 3] = 255
    }
  }
}

// Smooth inner (concave) corner: a small quarter that darkens toward the corner
// and fades back into the material (radial blend), matching paintEdgeGradient.
function paintInnerCornerSmooth(data, center, s, corner, ew, dark) {
  const { cx, cy, dx, dy } = cornerGeom(corner, s)
  const cs = Math.max(2, Math.round(ew * 0.7))
  for (let a = 0; a < cs; a++) {
    for (let b = 0; b < cs; b++) {
      const x = cx + dx * a, y = cy + dy * b
      const t = Math.min(1, Math.hypot(a, b) / cs) // 0 at corner → 1 outward
      const i = getPixelIdx(x, y, s)
      data[i]     = clampByte(dark[0] * (1 - t) + center[i] * t)
      data[i + 1] = clampByte(dark[1] * (1 - t) + center[i + 1] * t)
      data[i + 2] = clampByte(dark[2] * (1 - t) + center[i + 2] * t)
      data[i + 3] = 255
    }
  }
}

function makeEmptyTileData(s) {
  const d = new Uint8ClampedArray(s * s * 4)
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const i = (y * s + x) * 4
      const light = ((x + y) % 2 === 0)
      d[i] = light ? 70 : 45; d[i + 1] = light ? 70 : 45; d[i + 2] = light ? 70 : 45; d[i + 3] = 255
    }
  }
  return new ImageData(d, s, s)
}

// Composes all 48 tiles from a CENTER texture + an EDGE source. `edgeData` is an
// ImageData (e.g. an AI snow texture) or null → the border is synthesized from
// the center material's OWN average colour, darkened in-hue (`darkenKeepHue`)
// into a 3-tone bevel (shadow/border/highlight) so it reads as the same colours
// as the center, just deeper — NOT the old near-black/desaturated edge, and NOT
// the even-older palette speckle (which gave e.g. a lava center grass-green
// borders). Using the average — rather than copying the center's boundary rows —
// keeps the border UNIFORM on every side (AI images carry bands/artifacts in
// their edge rows that would make one side differ from another). Always autotiles
// correctly because tiles are composed, not cropped. `biomeColors` is kept for
// signature compatibility only.
export function generateTilesFromTextures(centerData, edgeData, tileSize, biomeColors, smooth = false, proceduralParams = {}) { // eslint-disable-line no-unused-vars
  const s = tileSize
  const center = centerData.data
  const ew = proceduralParams.edgeWidth !== undefined ? proceduralParams.edgeWidth : Math.max(2, Math.round(s / 6))

  // Pick the strip + inner-corner painters: an explicit edge texture is copied
  // (beveled); otherwise the border is synthesized from the center's own colour —
  // a hard 3-tone bevel for pixel tilesets, or a soft fading gradient for smooth
  // (non-pixel) ones.
  let paintStrip, paintCorner
  if (edgeData) {
    const edge = edgeData.data
    paintStrip = (data, side) => paintEdgeFromTexture(data, edge, s, side, ew)
    paintCorner = (data, corner) => paintInnerCornerTexture(data, edge, s, corner, ew)
  } else {
    let ar = 0, ag = 0, ab = 0
    const count = s * s
    for (let i = 0; i < center.length; i += 4) { ar += center[i]; ag += center[i + 1]; ab += center[i + 2] }
    const avg = [ar / count, ag / count, ab / count]
    if (smooth) {
      const dark = darkenKeepHue(avg, 0.45)
      paintStrip = (data, side) => paintEdgeGradient(data, center, s, side, ew, dark)
      paintCorner = (data, corner) => paintInnerCornerSmooth(data, center, s, corner, ew, dark)
    } else {
      // Same colour family as the center, three depths: outer shadow → inner lip.
      const tones = {
        sh: darkenKeepHue(avg, 0.50),
        bo: darkenKeepHue(avg, 0.62),
        hi: darkenKeepHue(avg, 0.78),
      }
      paintStrip = (data, side) => paintEdgeBevel(data, s, side, ew, tones)
      paintCorner = (data, corner) => paintInnerCornerTones(data, s, corner, tones, ew)
    }
  }

  const tiles = new Array(48)
  tiles[0] = makeEmptyTileData(s)

  for (const mask of validMasks) {
    const idx = BITMASK_TO_INDEX.get(mask)
    const t  = (mask & BITS.T)  !== 0, b  = (mask & BITS.B)  !== 0
    const l  = (mask & BITS.L)  !== 0, r  = (mask & BITS.R)  !== 0
    const tl = (mask & BITS.TL) !== 0, tr = (mask & BITS.TR) !== 0
    const bl = (mask & BITS.BL) !== 0, br = (mask & BITS.BR) !== 0

    const data = new Uint8ClampedArray(center) // start from the center texture
    if (!t) paintStrip(data, 0)
    if (!b) paintStrip(data, 1)
    if (!l) paintStrip(data, 2)
    if (!r) paintStrip(data, 3)
    // Inner (concave) corners: a defined notch (0=TL 1=TR 2=BL 3=BR)
    if (t && l && !tl) paintCorner(data, 0)
    if (t && r && !tr) paintCorner(data, 1)
    if (b && l && !bl) paintCorner(data, 2)
    if (b && r && !br) paintCorner(data, 3)

    tiles[idx] = new ImageData(data, s, s)
  }
  return proceduralParams.engine === 'spritecook'
    ? applySpriteCookPlatformMasks(tiles, { colors: biomeColors, proceduralParams }, s)
    : tiles
}

// Generates all 48 tiles procedurally for a given biome
// Bounded memo of generated biome sheets. The signature includes colors and
// procedural params (not just an id) so color edits still regenerate. Callers
// treat the 48 ImageData tiles as read-only (compose/export/infer never mutate
// them), which makes returning shared references safe.
const biomeTilesCache = new Map()
// Animation frames share this cache (one entry per frame), so keep headroom
// for a few biomes × up to 4 frames.
const BIOME_CACHE_MAX = 24

function biomeSignature(biome, tileSize, frameSeed) {
  return `${biome.id||""}|${tileSize}|f${frameSeed}|${JSON.stringify(biome.colors)}|${JSON.stringify(biome.proceduralParams || null)}`
}

// `frameSeed` 0 = the static sheet; 1..N = animation frame variants (see drawTile).
export function generateAllBiomeTiles(biome, tileSize, frameSeed = 0) {
  const sig = biomeSignature(biome, tileSize, frameSeed)
  const cached = biomeTilesCache.get(sig)
  if (cached) return cached

  const p=biome.proceduralParams||{}
  // Side-view platform: a Forest-style cover over any body material.
  if (p.layered) {
    const tiles = generateLayeredPlatformTiles({ coverColors: biome.colors, bodyColors: p.layered.bodyColors,
      body: p.layered.body, cover: p.layered.cover !== false, art: p.art, seed: (p.seed ?? 4242) + frameSeed }, tileSize)
    biomeTilesCache.set(sig, tiles)
    return tiles
  }
  const tiles=artTiles(p.patternFn||'dirt',tileSize,(p.seed??4242)+frameSeed,frameSeed,{
    ...p, colors:biome.colors,
    meadow:biome.id==='g-grass'||biome.id==='grassland',
    platform:biome.id==='forest', depth:biome.id==='forest' ? .43 : .28,
  })

  if (biomeTilesCache.size >= BIOME_CACHE_MAX) {
    biomeTilesCache.delete(biomeTilesCache.keys().next().value)
  }
  biomeTilesCache.set(sig, tiles)
  return tiles
}

// Shared procedural-engine dispatcher. Every consumer must go through this
// function so the live editor, saved definitions, animation, and level layers
// all render the same tileset for the same procedural parameters.
export function generateBiomeTiles(biome, tileSize, frameSeed = 0) {
  if (biome?.proceduralParams?.engine !== 'spritecook') {
    return generateAllBiomeTiles(biome, tileSize, frameSeed)
  }

  // Keep the selected biome/AI material, but cut its 47 variants with the same
  // transparent platform geometry as Base Gen. This lets another terrain layer
  // show through around exposed edges instead of drawing an opaque rectangular
  // bevel across the whole boundary cell.
  const sourceBiome = {
    ...biome,
    proceduralParams: { ...(biome.proceduralParams || {}), engine: 'default' },
  }
  return applySpriteCookPlatformMasks(
    generateAllBiomeTiles(sourceBiome, tileSize, frameSeed),
    biome,
    tileSize,
  )
}

export function applySpriteCookPlatformMasks(tiles, biome, tileSize) {
  const colors = {
    primary: '#808080', secondary: '#707070', border: '#404040',
    highlight: '#a0a0a0', shadow: '#303030',
    ...(biome?.colors || {}),
  }
  const masks = generateSpriteCookTiles({
    ...biome,
    colors,
    proceduralParams: biome?.proceduralParams || {},
  }, tileSize)
  const out = new Array(48)
  // Tile 47 is the fully surrounded, seamless material. Use it as the colour
  // source for every shape; the other legacy variants already contain an opaque
  // painted bevel, which would survive the alpha cut and reappear in the level.
  const seamlessSource = tiles?.[47]?.data

  for (let idx = 0; idx < 48; idx++) {
    const source = seamlessSource || tiles?.[idx]?.data
    const mask = masks[idx]?.data
    const data = new Uint8ClampedArray(tileSize * tileSize * 4)
    if (idx > 0 && source && mask) {
      for (let i = 0; i < data.length; i += 4) {
        const alpha = Math.min(source[i + 3], mask[i + 3])
        if (!alpha) continue
        data[i] = source[i]
        data[i + 1] = source[i + 1]
        data[i + 2] = source[i + 2]
        data[i + 3] = alpha
      }
    }
    out[idx] = new ImageData(data, tileSize, tileSize)
  }
  return out
}
