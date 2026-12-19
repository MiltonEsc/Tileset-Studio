import { validMasks } from '../constants/bitmaskTable.js'
import { computeIndexMap } from './autotile.js'
import { protectedWidth } from './tileVariants.js'

// Separate 3x3 neighbourhoods by a gutter. The lower strip exercises long
// runs, a ring with a hole, a cross and a single-cell bridge between islands.
export function inspectionMap() {
  const width = 32, height = 32
  const grid = new Uint8Array(width * height)
  const centers = [null]
  const offsets = [-width-1,-width,1-width,-1,1,width-1,width,width+1]
  validMasks.forEach((mask, i) => {
    const center = (1 + 4 * Math.floor(i / 8)) * width + 1 + 4 * (i % 8)
    centers.push(center)
    grid[center] = 1
    offsets.forEach((offset, bit) => {
      grid[center + offset] = (mask >> bit) & 1
    })
  })
  const strip = [
    '00000000000000000000000000000000',
    '01111111000010000011100000011100',
    '01000001000010000011100000011100',
    '01000001001111100011111111111100',
    '01000001000010000011100000011100',
    '01111111000010000011100000011100',
    '00000000000000000000000000000000',
    '01111111111111111111111111111110',
  ]
  grid.set(Array.from(strip.join(''), Number), 24 * width)
  return { width, height, grid, centers, indices:computeIndexMap(grid,width,height) }
}

const rgb = (data,p) => (data[p] << 16) | (data[p+1] << 8) | data[p+2]

// Only derived pixels have a strict reference. Authored joins with different
// silhouettes are warnings, since a deliberate notch can also be valid art.
export function inspectAtlas(atlas, reference, map = inspectionMap(), allowed = null) {
  const size = reference.tileSize
  const issues = []
  const visuals = map.indices.slice()
  const record = (code, cell, slot, frame = 0, warning = false) => {
    issues.push({ code, x:cell % map.width, y:Math.floor(cell / map.width), slot, frame, warning })
  }
  const frames = [atlas.tiles, ...(atlas.frames || [])]
  const refs = [reference.tiles, ...(reference.frames || [])]
  const palette = new Set(allowed)
  if (!allowed) {
    for (const frame of refs) for (const tile of frame) {
      if (!tile?.data) continue
      for (let i=0; i<tile.data.length; i+=4) if (tile.data[i+3]) palette.add(rgb(tile.data,i))
    }
    for (const hex of Object.values(reference.colors || {})) if (typeof hex === 'string') palette.add(parseInt(hex.slice(1),16))
  }
  const count = 48 + (atlas.origins?.length || 0)
  const first = new Map()
  map.indices.forEach((idx,cell) => {
    if (!map.grid[cell]) return
    const slot = atlas.resolve?.(idx, cell % map.width, Math.floor(cell/map.width)) ?? idx
    if (idx < 1 || idx > 47 || !Number.isInteger(slot) || slot < 1 || slot >= count ||
        (slot < 48 ? slot : atlas.origins[slot-48]) !== idx) {
      record('index',cell,slot)
      return
    }
    visuals[cell] = slot
    if (!first.has(slot)) first.set(slot,cell)
  })
  const rim = atlas.variation?.enabled ? protectedWidth(size) : 1
  for (let f=0; f<Math.max(refs.length,frames.length); f++) {
    for (let slot=1; slot<count; slot++) {
      const idx = slot < 48 ? slot : atlas.origins[slot-48]
      const cell = first.get(slot) ?? map.centers[idx]
      const tile = frames[f]?.[slot]
      const base = refs[f]?.[idx]?.data
      if (!base || tile?.width !== size || tile?.height !== size || tile.data?.length !== size*size*4) {
        record('missing',cell,slot,f)
        continue
      }
      let visible = false, outside = false, broken = false
      for (let y=0; y<size; y++) for (let x=0; x<size; x++) {
        const p = (y*size+x)*4
        const a = tile.data[p+3]
        visible ||= !!a
        outside ||= !!a && !palette.has(rgb(tile.data,p))
        const fixed = Math.min(x,y,size-x-1,size-y-1) < rim || reference.overrides?.[idx]
        // Position-dependent pieces are not copies of the base tile.
        if (atlas.material && slot >= 48) { outside = false; continue }
        broken ||= a !== base[p+3] || (fixed && rgb(tile.data,p) !== rgb(base,p))
      }
      if (!visible) record('missing',cell,slot,f)
      if (outside) record('palette',cell,slot,f)
      if (broken) record('seam',cell,slot,f)
    }
    const warned = new Set()
    visuals.forEach((slot,cell) => {
      if (!slot) return
      for (const step of [1,map.width]) {
        if (step === 1 && cell % map.width === map.width-1) continue
        const next = visuals[cell+step]
        if (!next) continue
        const a = frames[f]?.[slot]?.data, b = frames[f]?.[next]?.data
        if (!a || !b) continue
        for (let k=0; k<size; k++) {
          const left = step === 1 ? k*size+size-1 : (size-1)*size+k
          const right = step === 1 ? k*size : k
          if (!!a[left*4+3] !== !!b[right*4+3] && !warned.has(slot)) {
            record('outline',cell,slot,f,true)
            warned.add(slot)
          }
        }
      }
    })
  }
  return { ...map, visuals, issues }
}
