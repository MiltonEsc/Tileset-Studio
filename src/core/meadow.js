import { generatePlatforms } from './levelGenerator.js'
import { tilesFromDefinition } from './tilesetDefinition.js'
import { BITS, INDEX_TO_BITMASK } from '../constants/bitmaskTable.js'
import { bytesToBase64 } from '../lib/serialize.js'

const width = 48
const height = 24
const colors = { primary:'#a26043', secondary:'#834336', border:'#422339', highlight:'#ce8752', shadow:'#602f36' }
const turf = [[190,232,85], [118,191,61], [61,143,59], [33,88,57], [82,43,45]]

function meadowSheet(size, seed) {
  const base = { mode:'procedural', biomeId:'g-dirt', label:'Pradera', colors }
  const overrides = {}
  // Keep the original mask, including transparent corners. Adjacent caps share
  // the same boundary depth regardless of the side and diagonal bits.
  tilesFromDefinition(base, size).forEach((tile, i) => {
    if (!i || (INDEX_TO_BITMASK[i] & BITS.T)) return
    const pixels = tile.data.slice()
    const depth = Math.max(3, Math.round(size / 3))
    for (let x = 0; x < size; x++) {
      const cluster = Math.floor(x / Math.max(1, size / 16))
      const noise = Math.imul(cluster ^ seed, 0x45d9f3b) >>> 24
      const fringe = x === 0 || x === size-1 ? 0 : noise % 3
      for (let y = 0; y < depth + fringe; y++) {
        const offset = (y * size + x) * 4
        if (!pixels[offset+3]) continue
        const band = y === 0 ? 0 : y === depth + fringe - 1 ? 4
          : Math.min(3, 1 + Math.floor((y + (noise % 2)) * 2 / depth))
        pixels.set(turf[band], offset)
      }
    }
    overrides[i] = bytesToBase64(pixels)
  })
  return { ...base, overrides }
}

export function meadowProject(size, seed) {
  if (![8,16,32,64].includes(size) || !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
    throw new RangeError('Invalid meadow parameters')
  const grid = new Uint8Array(width * height)
  const sky = generatePlatforms(width, 14, { seed, rows:2, minWidth:4, maxWidth:9 })
  grid.set(sky.subarray(0, width * 12))
  // Drop isolated remnants clipped by the right edge of the generator.
  for (const row of [4,8]) {
    const end = row * width + width - 2
    if (grid[end] && !grid[end - 1]) grid[end] = grid[end + width] = 0
  }
  for (let x = 0; x < width; x++) {
    const surface = 13 + Math.round(Math.sin((x + seed % 17) / 4))
    for (let y = surface; y < height; y++) grid[y * width + x] = 1
  }
  // Carve stepped arches below a continuous roof, preserving a solid floor.
  for (const [center, radius] of [[10,7], [26,5], [39,6]]) {
    for (let dx = -radius; dx <= radius; dx++) {
      const roof = 16 + Math.floor(4 * (dx / radius) ** 2)
      for (let y = roof; y <= 21; y++) grid[y * width + center + dx] = 0
    }
  }
  const profile = { profileId:'meadow', profileVersion:1, generatorVersion:1, perspective:'side', spawn:[11,11], seed }
  const tileset = { name:'Pradera', tileSize:size, definition:meadowSheet(size, seed), profile }
  const layer = { id:'meadow', name:'Pradera', kind:'autotile', collision:false, tileset, gridB64:bytesToBase64(grid) }
  return { width, height, tile_size:size, layers:[layer], placed_props:[], seamless_edges:false }
}
