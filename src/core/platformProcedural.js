// Procedural side-view platform tilesets in the Forest style for ANY material:
// a surface cover (grass, snow, moss, sand, ash...) drawn exactly like the
// Forest turf, over a body painted by any engine material (dirt, stone, brick,
// cobble, sand, ice, lava...). Two engine passes per tile are merged: the cover
// pass paints its soil in a marker ramp, and marker pixels take the body pass.
import { artTiles } from '../engine/materials.js'
import { inks } from '../engine/directed.js'
import { BITS, INDEX_TO_BITMASK } from '../constants/bitmaskTable.js'

// Seven marker colours no palette uses (pure magenta shades).
const MARKER = Array.from({ length: 7 }, (_, i) => [255, 0, 250 - i])
const isMarker = (d, k) => d[k] === 255 && d[k + 1] === 0 && d[k + 2] >= 244 && d[k + 2] <= 250

import { BODY_MATERIALS } from '../constants/platformMaterials.js'
export { BODY_MATERIALS }

const ART_DEFAULT = { version: 1, vegetation: 65, height: 85, roots: 50, stones: 0, rockSize: 60, light: 'left', intensity: 65, decoration: 'none', density: 25, accent: '#ffcc42', budget: 16, variation: 80 }

// spec: { coverColors, bodyColors, body, cover:true|false, art, seed }
export function generateLayeredPlatformTiles(spec, size) {
  const art = { ...ART_DEFAULT, ...(spec.art || {}) }
  // A tile is reused along every surface, so decorations are either on every
  // surface tile or on none: when asked for, make sure they show.
  if (art.decoration !== 'none') art.density = Math.max(art.density, 75)
  const seed = spec.seed ?? 4242
  const body = artTiles(BODY_MATERIALS.includes(spec.body) ? spec.body : 'dirt', size, seed, 0, {
    colors: spec.bodyColors, platform: true, depth: 0.28,
    art: { ...art, vegetation: 0, roots: 0, decoration: 'none' },
  })
  if (spec.cover === false) return body
  const cover = artTiles('grass', size, seed, 0, {
    colors: spec.coverColors, platform: true, soilOverride: MARKER,
    // Stones belong to the body pass; roots and decorations stay with the cover.
    art: { ...art, stones: 0 },
  })
  // The cover pass's own inks (same derivation as the engine): only these
  // colours, plus the decoration accent, belong to the cover. Anything else in a
  // top tile (marker soil, the crown's soil shading, roots) becomes body.
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
  const c7 = spec.coverColors
  const mix = (x, y) => x.map((v, i) => Math.round((v + y[i]) / 2))
  const base = c7 && [c7.border, c7.shadow, c7.secondary, c7.primary, c7.highlight].map(rgb)
  const ramp = base && [base[0], base[1], base[2], base[3], mix(base[3], base[4]), base[4], mix(base[4], [255, 244, 196])]
  const tones = inks(ramp || [[23, 48, 55], [29, 77, 64], [40, 112, 74], [72, 151, 67], [129, 191, 66], [183, 223, 82], [248, 239, 135]], art, true)
  const keep = new Set([...tones.main, tones.accent, tones.shine].map(([r, g, b]) => (r << 16) | (g << 8) | b))
  const isCover = (d, k) => keep.has((d[k] << 16) | (d[k + 1] << 8) | d[k + 2])
  const decor = new Set([tones.accent, tones.shine].map(([r, g, b]) => (r << 16) | (g << 8) | b))
  const isDecor = (d, k) => d[k + 3] && decor.has((d[k] << 16) | (d[k + 1] << 8) | d[k + 2])
  return INDEX_TO_BITMASK.map((mask, i) => {
    if (!i) return cover[0]
    if (mask & BITS.T) return body[i] // not top-exposed: pure body
    const c = cover[i].data, b = body[i].data
    const out = new Uint8ClampedArray(c)
    for (let x = 0; x < size; x++) {
      // The cover ends at its last own pixel above the soil (marker) start;
      // stems and shading of decorations inside the band are kept.
      let soil = size
      for (let y = 0; y < size; y++) if (isMarker(c, (y * size + x) * 4)) { soil = y; break }
      let last = -1, band = -1
      for (let y = 0; y < soil; y++) if (c[(y * size + x) * 4 + 3] && isCover(c, (y * size + x) * 4)) band = last = y
      // Decorations (flowers, crystals...) can sit a little below the band.
      for (let y = soil; y < Math.min(size, soil + 8); y++) if (isDecor(c, (y * size + x) * 4)) last = y
      for (let y = 0; y < size; y++) {
        const k = (y * size + x) * 4
        const keepCover = y <= last && !isMarker(c, k) && (y <= band || isDecor(c, k))
        if (keepCover || (last < 0 && !c[k + 3]) || (y <= band && !c[k + 3])) continue
        out[k] = b[k]; out[k + 1] = b[k + 1]; out[k + 2] = b[k + 2]; out[k + 3] = b[k + 3]
        if (y === band + 1 && band >= 0) for (let ch = 0; ch < 3; ch++) out[k + ch] = out[k + ch] * 0.6
      }
    }
    return new ImageData(out, size, size)
  })
}
