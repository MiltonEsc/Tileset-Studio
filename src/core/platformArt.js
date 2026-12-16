// Block 3: AI art for a generated platformer level, within ~20 units:
// one terrain sheet, up to two prop sheets (4 props each) and one backdrop.
// With a reference image every image is an edit of it, so style and palette
// follow the reference; without one the style comes from the description.
import { generateImage, postprocessTilePixels } from './aiTile.js'
import { downscaleRgba } from './imageResize.js'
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
// Each sheet cell is drawn as ART_PX x ART_PX chunky pixel-art pixels, so a
// whole cell maps onto one tile and every art pixel survives the downscale.
export const ART_PX = 32

const styleLine = reference => reference
  ? 'Match the input image exactly: its pixel art style, palette, outline weight, shading and lighting. Do not copy its layout or objects; produce only what is described.'
  : 'Crisp detailed pixel art with a coherent limited palette, readable shading and one light source from the top left.'

export function terrainPrompt(plan, bundle, reference) {
  const layers = terrainSlots(bundle).map(i => plan.layers[i]).filter(Boolean)
  const grassy = layers.find(l => GRASSY.includes(l.biome))
  const pal = role => (layers.find(l => terrainRole(l.biome) === role) || layers[0])?.colors
  const tones = c => c ? ` in ${c.primary}, ${c.secondary}, ${c.shadow} and ${c.highlight}` : ''
  return [
    `Terrain tiles for a 2D side-scrolling platformer level, "${plan.name}", seen from the side.`,
    styleLine(reference),
    `A precise 2 by 2 grid of four equal 512px square cells. Inside every cell draw at a resolution of exactly ${ART_PX} by ${ART_PX} big chunky pixels (each pixel a solid 16 by 16 block), like one game tile magnified. Bold readable shapes: individual stones, clods and cracks a few pixels wide, never fine noise.`,
    `Top left: the grass edge that tops the ground${grassy ? ' (' + grassy.name + ')' : ''}${tones(grassy?.colors)}: a horizontal band across the upper third of the cell, continuous from the left edge to the right edge, with tufts sticking up and uneven blades hanging down. Everything else in that cell is solid flat #FF00FF.`,
    `Top right: earth or soil body that sits under the grass${tones(pal('soil'))}, filling the cell edge to edge and repeating seamlessly.`,
    `Bottom left: natural rock or cave stone${tones(pal('rock'))}, filling the cell and repeating seamlessly.`,
    `Bottom right: stacked stone bricks or clay blocks${tones(pal('blocks'))}, filling the cell and repeating seamlessly.`,
    'No borders, frames, gaps between cells, text, sky, characters or objects. Never use magenta outside the top left cell.',
  ].join('\n')
}

const magenta = (d, i) => d[i] > 150 && d[i + 2] > 150 && d[i + 1] < 120 && d[i] - d[i + 1] > 70 && d[i + 2] - d[i + 1] > 70

function cellPixels(image, n, margin) {
  const half = image.width / 2, side = half - 2 * margin
  const ox = (n % 2) * half + margin, oy = (n >> 1) * half + margin
  const out = new Uint8ClampedArray(side * side * 4)
  for (let y = 0; y < side; y++) out.set(image.data.subarray(((oy + y) * image.width + ox) * 4, ((oy + y) * image.width + ox + side) * 4), y * side * 4)
  return { data: out, side }
}

// Body cells: the whole cell (minus one art pixel of margin) becomes one tile.
export function bodyCell(image, n, size) {
  const { data, side } = cellPixels(image, n, image.width / 2 / ART_PX)
  return bytesToBase64(postprocessTilePixels(data, side, side, size).pixels)
}

// The grass edge keeps its own silhouette: magenta becomes transparent and the
// alpha is snapped to 0/255 after the downscale. Null if nothing usable.
export function capCell(image, size) {
  const { data, side } = cellPixels(image, 0, 0)
  for (let i = 0; i < data.length; i += 4) if (magenta(data, i)) data[i + 3] = 0
  const small = downscaleRgba(data, side, side, size, size)
  let drawn = 0
  for (let i = 0; i < small.length; i += 4) {
    if (small[i + 3] >= 128) { small[i + 3] = 255; drawn++ } else small.fill(0, i, i + 4)
  }
  // A usable edge covers most columns and leaves the bottom of the cell open.
  return drawn >= size * 2 && drawn < size * size * 0.8 ? bytesToBase64(small) : null
}

export async function drawTerrainSheet(plan, bundle, { signal, reference, confirmed = false } = {}) {
  const slots = terrainSlots(bundle)
  if (!slots.length) return []
  const image = await generateImage({ prompt: terrainPrompt(plan, bundle, reference), signal, quality: 'low', confirmed, ...(reference ? { image: reference } : {}) })
  if (image.width !== image.height) return []
  const size = bundle.level.tile_size
  const bodies = [1, 2, 3].map(n => bodyCell(image, n, size))
  const cap = capCell(image, size)
  return slots.map(i => {
    const biome = plan.layers[i]?.biome
    return { layer: i, bodyPixels: bodies[CELLS[terrainRole(biome)] - 1], ...(GRASSY.includes(biome) && cap ? { capPixels: cap } : {}) }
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

export async function drawPropSheet(plan, bundle, sheet, { signal, reference, confirmed = false } = {}) {
  const slots = sheetSlots(bundle).slice(sheet * 4, sheet * 4 + 4)
  if (!slots.length) return []
  const image = await generateImage({ prompt: propPrompt(plan, bundle, slots, reference), signal, quality: 'low', confirmed, ...(reference ? { image: reference } : {}) })
  return extractProps(image, bundle, slots)
}

export function backdropPrompt(plan, description, reference) {
  return [
    `Background scenery for a 2D side-scrolling platformer level, "${plan.name}": ${description.slice(0, 600)}`,
    styleLine(reference),
    'Pixel art. A wide landscape seen from the side, composed for a horizontal strip through the middle of the image: sky at the top, distant layered scenery (hills, trees, ruins, mountains, caves as fitting) towards the bottom.',
    'It is only the far background: no ground, platforms, grass edge, characters, items, user interface or text in front. Keep it slightly muted and lower in contrast than gameplay art so platforms read clearly in front of it.',
  ].join('\n')
}

// The backdrop is stored at the level's sky resolution (12 px a cell), cut from
// the middle band of the square image so it fills the 2:1 level.
export async function drawBackdrop(plan, bundle, description, { signal, reference, confirmed = false } = {}) {
  const { width, height } = bundle.level
  const image = await generateImage({ prompt: backdropPrompt(plan, description, reference), signal, quality: 'low', confirmed, ...(reference ? { image: reference } : {}) })
  const W = width * 12, H = height * 12
  const bandH = Math.round(image.width * H / W)
  const src = document.createElement('canvas')
  src.width = image.width; src.height = image.height
  src.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(image.data), image.width, image.height), 0, 0)
  const c = document.createElement('canvas')
  c.width = W; c.height = H
  const ctx = c.getContext('2d')
  ctx.imageSmoothingEnabled = true
  ctx.drawImage(src, 0, Math.round((image.height - bandH) / 2), image.width, bandH, 0, 0, W, H)
  // The server stores at most ~900 KB of base64: posterize until it fits.
  let png = c.toDataURL('image/png').split(',')[1]
  for (let bits = 1; png.length > BACKDROP_LIMIT && bits <= 4; bits++) {
    const img = ctx.getImageData(0, 0, W, H)
    for (let i = 0; i < img.data.length; i += 4) for (let ch = 0; ch < 3; ch++) img.data[i + ch] = (img.data[i + ch] >> bits) << bits
    ctx.putImageData(img, 0, 0)
    png = c.toDataURL('image/png').split(',')[1]
  }
  if (png.length > BACKDROP_LIMIT) throw Error('Backdrop too large')
  return png
}
export const BACKDROP_LIMIT = 850000
