// Block 3: AI art for a generated platformer level, within ~15 units:
// one terrain sheet (4 side-view textures) + up to two prop sheets (4 each).
// With a reference image every sheet is an edit of it, so style and palette
// follow the reference; without one the style comes from the description.
import { generateImage, postprocessTilePixels } from './aiTile.js'
import { extractProps } from './propSheet.js'
import { sheetSlots, terrainSlots } from './sceneArtwork.js'
import { bytesToBase64 } from '../lib/serialize.js'

const GRASSY = ['forest', 'g-grass', 'grassland', 'g-moss']
// Which cell of the terrain sheet a layer's body uses.
export function terrainRole(biome) {
  if (GRASSY.includes(biome) || ['g-dirt', 'g-sand'].includes(biome)) return 'soil'
  if (['g-stonebrick'].includes(biome)) return 'blocks'
  return 'rock'
}
const CELLS = { cap: 0, soil: 1, rock: 2, blocks: 3 }

const styleLine = reference => reference
  ? 'Match the input image exactly: its pixel art style, palette, outline weight, shading and lighting. Do not copy its layout or objects; produce only what is described.'
  : 'Crisp detailed pixel art with a coherent limited palette, readable shading and one light source from the top left.'

export function terrainPrompt(plan, bundle, reference) {
  const layers = terrainSlots(bundle).map(i => plan.layers[i]).filter(Boolean)
  const grassy = layers.find(l => GRASSY.includes(l.biome))
  const pal = role => (layers.find(l => terrainRole(l.biome) === role) || layers[0])?.colors
  const tones = c => c ? ` in ${c.primary}, ${c.secondary}, ${c.shadow} and ${c.highlight}` : ''
  return [
    `Four seamless tileable terrain textures for a 2D side-scrolling platformer level, "${plan.name}".`,
    styleLine(reference),
    'A precise 2 by 2 grid of four equal 512px square cells. Each cell is filled edge to edge with ONE continuous material that repeats seamlessly in every direction, seen from the side. No borders, frames, gaps, text, sky, background, characters or objects.',
    `Top left: the walkable surface cover (${grassy ? grassy.name : 'grass'}), dense blades or moss filling the whole cell${tones(grassy?.colors)}.`,
    `Top right: earth or soil body under the surface${tones(pal('soil'))}.`,
    `Bottom left: natural rock or cave stone${tones(pal('rock'))}.`,
    `Bottom right: stacked stone bricks or clay blocks${tones(pal('blocks'))}.`,
  ].join('\n')
}

// Cut a 2x2 sheet into four texture cells at tile size (centre 70% of each
// cell, to stay clear of any seam the model drew between cells).
export function sheetCells(image, size) {
  const half = image.width / 2, crop = Math.round(half * 0.7), off = Math.round((half - crop) / 2)
  const src = new Uint8ClampedArray(image.data)
  return [0, 1, 2, 3].map(n => {
    const ox = (n % 2) * half + off, oy = (n >> 1) * half + off
    const cell = new Uint8ClampedArray(crop * crop * 4)
    for (let y = 0; y < crop; y++) cell.set(src.subarray(((oy + y) * image.width + ox) * 4, ((oy + y) * image.width + ox + crop) * 4), y * crop * 4)
    return bytesToBase64(postprocessTilePixels(cell, crop, crop, size).pixels)
  })
}

export async function drawTerrainSheet(plan, bundle, { signal, reference, confirmed = false } = {}) {
  const slots = terrainSlots(bundle)
  if (!slots.length) return []
  const image = await generateImage({ prompt: terrainPrompt(plan, bundle, reference), signal, quality: 'low', confirmed, ...(reference ? { image: reference } : {}) })
  if (image.width !== image.height) return []
  const cells = sheetCells(image, bundle.level.tile_size)
  return slots.map(i => {
    const biome = plan.layers[i]?.biome
    return { layer: i, bodyPixels: cells[CELLS[terrainRole(biome)]], ...(GRASSY.includes(biome) ? { capPixels: cells[CELLS.cap] } : {}) }
  })
}

export function propPrompt(plan, bundle, slots, reference) {
  const positions = ['top left', 'top right', 'bottom left', 'bottom right']
  return [
    `Original pixel art sprites for "${plan.name}", a 2D side-scrolling platformer, seen from the side. A precise 2 by 2 contact sheet.`,
    styleLine(reference),
    'Four equal 512px square cells. Solid flat #FF00FF background everywhere. No grid lines, text, labels, scenery, shadows or ground. Never use magenta inside sprites.',
    'One complete isolated sprite centred in each assigned cell with 12% empty margins, standing on the bottom of its cell.',
    ...positions.map((at, k) => {
      const i = slots[k], prop = plan.props[i], asset = bundle.assets[i]
      return at + ': ' + (prop ? `${prop.name} in ${prop.palette.join(' ')}, aspect ${asset.cols}:${asset.rows}` : 'blank')
    }),
  ].join('\n')
}

export async function drawPropSheets(plan, bundle, { signal, reference, sheets = 2 } = {}) {
  const all = sheetSlots(bundle)
  const artwork = []
  for (let s = 0; s < sheets && s * 4 < all.length; s++) {
    const slots = all.slice(s * 4, s * 4 + 4)
    const image = await generateImage({ prompt: propPrompt(plan, bundle, slots, reference), signal, quality: 'low', ...(reference ? { image: reference } : {}) })
    artwork.push(...extractProps(image, bundle, slots))
  }
  return artwork
}
