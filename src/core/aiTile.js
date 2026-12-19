import {requestArt} from './openAI.js'
import { utils as iqUtils, buildPaletteSync, applyPaletteSync } from 'image-q'
import { downscaleRgba } from './imageResize.js'

// Dithering modes exposed in the AI tile panels (UI label → image-q mode).
export const DITHER_OPTIONS = [
  { value: 'nearest',         label: 'Off' },
  { value: 'floyd-steinberg', label: 'Floyd–Steinberg' },
  { value: 'atkinson',        label: 'Atkinson' },
]
const DEFAULT_DITHER = 'nearest'
const QUANT_FORMULA = 'euclidean-bt709'

const MAX_TILE_COLORS=10

export function buildTilePrompt({
  subject,
  role = 'center',
  tileSize = 16,
  paletteHint = null,
  contextPrompt = '',

}) {
  const cleanedSubject = (subject || '').trim()
  const palette = paletteHint
    ? [
        paletteHint.primary,
        paletteHint.secondary,
        paletteHint.border,
        paletteHint.highlight,
        paletteHint.shadow,
      ].filter(Boolean).join(', ')
    : ''

  const shared = [
    'Hand-crafted pixel art ground texture for a 2D game, in the polished style of modern indie pixel art (Eastward, Sea of Stars, Stardew Valley).',
    'Strict top-down orthographic view, filling the whole square edge to edge.',
    'Seamless tileable: the pattern continues across all four edges.',
    'Hand-picked palette of 6 to 10 colors with 4 to 5 value steps; shadows shift toward cooler hues and highlights toward warmer hues; never pure black or white.',
    'Light comes from the top-left: every clump, stone or blade has a lit top-left side and a darker bottom-right side.',
    'Chunky readable pixel clusters with clean hard edges; no anti-aliasing, blur or smooth gradients.',
    'Organic hand-placed variation in size and density, with no regular grid or repeated motif, and an even average brightness across the tile.',
    'Texture only: no objects, characters, icons, text, cast shadows, UI or perspective.',
    `Must stay readable when downscaled to ${tileSize}px, so use fewer, larger shapes for small tiles.`,
    palette ? `Use this color mood as guidance, not as exact text: ${palette}.` : '',
  ].filter(Boolean)

  if (role === 'edge') {
    return [
      ...shared,
      'Generate the exposed edge or border material for an autotile.',
      'Use slightly stronger contrast than the center material.',
      contextPrompt ? `It must visually match this center material: ${contextPrompt.trim()}.` : '',
      `Border material subject: ${cleanedSubject}`,
    ].filter(Boolean).join(' ')
  }

  return [
    ...shared,
    'Generate the center fill material only.',
    'Avoid drawing an outer border; the app will compose autotile borders separately.',
    `Center material subject: ${cleanedSubject}`,
  ].join(' ')
}

function decodeGeneratedImage(src, crossOrigin) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    if (crossOrigin) img.crossOrigin = 'anonymous'
    img.onload = () => {
      const c = document.createElement('canvas')
      c.width = img.width
      c.height = img.height
      const ctx = c.getContext('2d')
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(img, 0, 0)
      try {
        const id = ctx.getImageData(0, 0, c.width, c.height)
        resolve({
          data: new Uint8ClampedArray(id.data),
          width: c.width,
          height: c.height,
        })
      } catch {
        reject(new Error('Could not read the OpenAI image response. Check browser CORS or model access.'))
      }
    }
    img.onerror = () => reject(new Error('Failed to load the generated image.'))
    img.src = src
  })
}

export async function generateImage({prompt,quality='low',image,signal,confirmed=false}){
  const result=await requestArt({kind:image?'edit':'image',prompt,quality,image},signal,{confirmed})
  if(!result.image?.startsWith('iVBOR'))throw Error('Invalid OpenAI image')
  const decoded=await decodeGeneratedImage('data:image/png;base64,'+result.image,false)
  return {...decoded,meta:{provider:'openai',model:result.model,quality,size:'1024x1024'}}
}

export async function editImageWithAI({imageBlob,prompt,signal}){
  const image=await new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(reader.result.split(',')[1])
    reader.onerror=()=>reject(reader.error)
    reader.readAsDataURL(imageBlob)
  })
  return generateImage({prompt,image,signal})
}

const clampByte = (v) => Math.max(0, Math.min(255, Math.round(v)))

function sharpenPixels(data, w, h, amount = 0.38) {
  const out = new Uint8ClampedArray(data)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      let br = 0, bg = 0, bb = 0, samples = 0
      for (let dy = -1; dy <= 1; dy++) {
        const sy = y + dy
        if (sy < 0 || sy >= h) continue
        for (let dx = -1; dx <= 1; dx++) {
          const sx = x + dx
          if (sx < 0 || sx >= w) continue
          const bi = (sy * w + sx) * 4
          br += data[bi]
          bg += data[bi + 1]
          bb += data[bi + 2]
          samples++
        }
      }
      br /= samples
      bg /= samples
      bb /= samples
      out[i] = clampByte(data[i] + (data[i] - br) * amount)
      out[i + 1] = clampByte(data[i + 1] + (data[i + 1] - bg) * amount)
      out[i + 2] = clampByte(data[i + 2] + (data[i + 2] - bb) * amount)
      out[i + 3] = 255
    }
  }
  return out
}

function nearestPaletteColor(r, g, b, palette) {
  let best = palette[0]
  let bestDist = Number.POSITIVE_INFINITY
  for (const c of palette) {
    const dr = r - c[0]
    const dg = g - c[1]
    const db = b - c[2]
    const dist = dr * dr + dg * dg + db * db
    if (dist < bestDist) {
      bestDist = dist
      best = c
    }
  }
  return best
}

// Quantize to <= maxColors using image-q (Wu palette + optional dithering),
// replacing the hand-rolled median cut. Returns the quantized RGBA plus the
// actually-used palette as [[r,g,b]] (for seam repair) — same shape as before.
export function quantizePixels(data, w, h, maxColors = MAX_TILE_COLORS, dither = DEFAULT_DITHER) {
  const pc = iqUtils.PointContainer.fromUint8Array(data, w, h)
  const palette = buildPaletteSync([pc], {
    colors: maxColors,
    paletteQuantization: 'wuquant',
    colorDistanceFormula: QUANT_FORMULA,
  })
  const outPc = applyPaletteSync(pc, palette, {
    imageQuantization: dither,
    colorDistanceFormula: QUANT_FORMULA,
  })
  const out = new Uint8ClampedArray(outPc.toUint8Array())
  for (let i = 3; i < out.length; i += 4) out[i] = 255 // keep tiles opaque

  const seen = new Set()
  const pal = []
  for (let i = 0; i < out.length; i += 4) {
    const key = (out[i] << 16) | (out[i + 1] << 8) | out[i + 2]
    if (!seen.has(key)) { seen.add(key); pal.push([out[i], out[i + 1], out[i + 2]]) }
  }
  return { data: out, palette: pal, colorCount: pal.length }
}

export function measureSeamScore(data, w, h) {
  let total = 0
  let samples = 0
  for (let x = 0; x < w; x++) {
    const top = x * 4
    const bottom = ((h - 1) * w + x) * 4
    total += Math.abs(data[top] - data[bottom])
      + Math.abs(data[top + 1] - data[bottom + 1])
      + Math.abs(data[top + 2] - data[bottom + 2])
    samples += 3
  }
  for (let y = 0; y < h; y++) {
    const left = (y * w) * 4
    const right = (y * w + w - 1) * 4
    total += Math.abs(data[left] - data[right])
      + Math.abs(data[left + 1] - data[right + 1])
      + Math.abs(data[left + 2] - data[right + 2])
    samples += 3
  }
  return samples ? Number((total / samples).toFixed(2)) : 0
}

function repairSeams(data, w, h, palette = null) {
  const out = new Uint8ClampedArray(data)
  for (let x = 0; x < w; x++) {
    const top = x * 4
    const bottom = ((h - 1) * w + x) * 4
    const snapped = palette
      ? nearestPaletteColor(
          Math.round((out[top] + out[bottom]) / 2),
          Math.round((out[top + 1] + out[bottom + 1]) / 2),
          Math.round((out[top + 2] + out[bottom + 2]) / 2),
          palette,
        )
      : null
    for (let c = 0; c < 3; c++) {
      const avg = snapped ? snapped[c] : Math.round((out[top + c] + out[bottom + c]) / 2)
      out[top + c] = avg
      out[bottom + c] = avg
    }
    out[top + 3] = 255
    out[bottom + 3] = 255
  }
  for (let y = 0; y < h; y++) {
    const left = (y * w) * 4
    const right = (y * w + w - 1) * 4
    const snapped = palette
      ? nearestPaletteColor(
          Math.round((out[left] + out[right]) / 2),
          Math.round((out[left + 1] + out[right + 1]) / 2),
          Math.round((out[left + 2] + out[right + 2]) / 2),
          palette,
        )
      : null
    for (let c = 0; c < 3; c++) {
      const avg = snapped ? snapped[c] : Math.round((out[left + c] + out[right + c]) / 2)
      out[left + c] = avg
      out[right + c] = avg
    }
    out[left + 3] = 255
    out[right + 3] = 255
  }
  return out
}


// Color budget scales with tile size: tiny tiles read best with a tight palette,
// larger tiles can hold more colors so AI shading/detail survives the downscale.
function tileColorBudget(tileSize) {
  if (tileSize <= 8) return 8
  if (tileSize <= 16) return 12
  if (tileSize <= 32) return 16
  return 20
}

// Stronger unsharp on heavy downscales — small tiles lose the most edge contrast.
function tileSharpenAmount(tileSize) {
  if (tileSize <= 16) return 0.5
  if (tileSize <= 32) return 0.42
  return 0.34
}

export function postprocessTilePixels(rawPixels, rawWidth, rawHeight, tileSize, {
  maxColors = null,
  dither = DEFAULT_DITHER,
  smooth = false,
} = {}) {
  let pixels = downscaleRgba(rawPixels, rawWidth, rawHeight, tileSize, tileSize)
  for (let i = 0; i < pixels.length; i += 4) pixels[i + 3] = 255
  if (smooth) {
    // Non-pixel ("smooth") tilesets: keep the full colour + gradients of the
    // source (cartoon/anime). No palette quantize and no posterize — just a
    // gentle sharpen and a plain seam repair so the tile still tiles seamlessly.
    pixels = sharpenPixels(pixels, tileSize, tileSize, 0.12)
    pixels = repairSeams(pixels, tileSize, tileSize)
  } else {
    const budget = maxColors ?? tileColorBudget(tileSize)
    pixels = sharpenPixels(pixels, tileSize, tileSize, tileSharpenAmount(tileSize))
    pixels = repairSeams(pixels, tileSize, tileSize)
    const quantized = quantizePixels(pixels, tileSize, tileSize, budget, dither)
    pixels = repairSeams(quantized.data, tileSize, tileSize, quantized.palette)
  }
  const colorCount = new Set(Array.from({ length: pixels.length / 4 }, (_, idx) => {
    const i = idx * 4
    return `${pixels[i]},${pixels[i + 1]},${pixels[i + 2]}`
  })).size

  return {
    pixels,
    meta: {
      seamScore: measureSeamScore(pixels, tileSize, tileSize),
      colorCount,
    },
  }
}

// Keep the central fraction of an RGBA image (returns { data, width, height }).
// Exported for tests.
export function cropCenterRgba(data, width, height, frac) {
  if (!frac || frac >= 1) return { data, width, height }
  const cw = Math.max(1, Math.round(width * frac))
  const ch = Math.max(1, Math.round(height * frac))
  const x0 = (width - cw) >> 1
  const y0 = (height - ch) >> 1
  const out = new Uint8ClampedArray(cw * ch * 4)
  for (let y = 0; y < ch; y++) {
    const src = ((y0 + y) * width + x0) * 4
    out.set(data.subarray(src, src + cw * 4), y * cw * 4)
  }
  return { data: out, width: cw, height: ch }
}

// Diffusion models bias toward centered compositions with vignettes/frames even
// when prompted for a uniform texture; keeping only the central region cuts that
// off before the downscale. The fraction ALSO adapts to tile size: small tiles
// crop TIGHTER so fewer, bigger features survive the heavy downscale (legible
// detail at 16/32 px), while large tiles keep more of the frame for coverage.
const TILE_CROP_BASE = { 8: 0.30, 16: 0.40, 32: 0.55, 64: 0.72 }
const DEFAULT_CROP = 0.6
// When the image reads as a centered blob/vignette (centre colour far from the
// outer ring's), crop harder still to sample the blob's interior material.
const BLOB_CROP_MULT = 0.7
const VIGNETTE_THRESHOLD = 48

// Mean RGB distance between the image's central box (middle 30%) and its outer
// ring (outermost 12%). Uniform textures score near 0; centered blob/vignette
// compositions score high. Sampled with a stride for speed. Exported for tests.
export function vignetteScore(data, width, height) {
  const cx0 = Math.floor(width * 0.35), cx1 = Math.ceil(width * 0.65)
  const cy0 = Math.floor(height * 0.35), cy1 = Math.ceil(height * 0.65)
  const ring = Math.max(1, Math.floor(Math.min(width, height) * 0.12))
  const step = Math.max(1, Math.floor(Math.min(width, height) / 128))
  let cr = 0, cg = 0, cb = 0, cn = 0
  let rr = 0, rg = 0, rb = 0, rn = 0
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const i = (y * width + x) * 4
      if (x >= cx0 && x < cx1 && y >= cy0 && y < cy1) {
        cr += data[i]; cg += data[i + 1]; cb += data[i + 2]; cn++
      } else if (x < ring || x >= width - ring || y < ring || y >= height - ring) {
        rr += data[i]; rg += data[i + 1]; rb += data[i + 2]; rn++
      }
    }
  }
  if (!cn || !rn) return 0
  const dr = cr / cn - rr / rn
  const dg = cg / cn - rg / rn
  const db = cb / cn - rb / rn
  return Math.sqrt(dr * dr + dg * dg + db * db)
}

// Crop fraction for a diffusion image: tighter for small tiles (more legible
// detail) and tighter still when it reads as a centered blob. Exported for tests.
export function pickCropFraction(data, width, height, tileSize = 16) {
  const base = TILE_CROP_BASE[tileSize] ?? DEFAULT_CROP
  return vignetteScore(data, width, height) > VIGNETTE_THRESHOLD ? base * BLOB_CROP_MULT : base
}

export async function generateBaseTileWithAI({
  prompt,
  signal, tileSize,
  role = 'center',
  paletteHint = null,
  contextPrompt = '',
  dither = DEFAULT_DITHER,
}) {
  if (!prompt || !prompt.trim()) throw new Error('Enter a prompt describing the tile.')

  const finalPrompt=buildTilePrompt({subject:prompt,role,tileSize,paletteHint,contextPrompt})
  const decoded=await generateImage({prompt:finalPrompt,signal})
  const source=decoded
  const processed = postprocessTilePixels(source.data, source.width, source.height, tileSize, { dither })

  return {
    pixels: processed.pixels,
    rawPixels: decoded.data,
    meta: {
      ...decoded.meta,
      role,
      prompt: finalPrompt,
      rawSize: `${decoded.width}x${decoded.height}`,
      tileSize,
      seamScore: processed.meta.seamScore,
      colorCount: processed.meta.colorCount,
    },
  }
}

// Run an arbitrary RGBA image through the same downscale + sharpen + quantize
// pipeline as generateBaseTileWithAI — minus the network call — so a user can
// IMPORT their own 1024×1024 texture and feed it to the procedural composer.
// Returns the same shape (pixels + rawPixels + meta) so callers (the procedural
// handler, the raw-image preview) treat it exactly like an AI generation. No
// center-crop here: the user controls the image, so we process the whole frame.
export function processImageToTile({ data, width, height, tileSize, role = 'center', dither = DEFAULT_DITHER, source = 'import', smooth = false }) {
  if (!data || !width || !height) throw new Error('Invalid image data to import.')
  const processed = postprocessTilePixels(data, width, height, tileSize, { dither, smooth })
  return {
    pixels: processed.pixels,
    rawPixels: new Uint8ClampedArray(data),
    meta: {
      provider: source,
      model: source,
      role,
      rawSize: `${width}x${height}`,
      tileSize,
      smooth,
      seamScore: processed.meta.seamScore,
      colorCount: processed.meta.colorCount,
    },
  }
}
