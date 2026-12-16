// 13-piece platform tileset: the AI draws real edge and corner pieces (3x3
// block + 4 inner corners, plus centre variants) and every Blob-47 tile is
// assembled from QUARTERS of those pieces, chosen per quarter from its
// neighbours. All edges and corners are the drawn ones, not synthesized.
import { BITS, INDEX_TO_BITMASK } from '../constants/bitmaskTable.js'
import { area, despeckle } from './aiPlatformTileset.js'
import { quantizePixels, generateImage } from './aiTile.js'
import { bytesToBase64, base64ToBytes } from '../lib/serialize.js'

export const PIECES = ['TL', 'T', 'TR', 'L', 'C', 'R', 'BL', 'B', 'BR', 'ITL', 'ITR', 'IBL', 'IBR']

// Which piece supplies a quarter: v = the vertical neighbour on that side is
// solid, h = the horizontal one, d = the diagonal one.
export function quarterPiece(q, v, h, d) {
  const top = q[0] === 'T', left = q[1] === 'L'
  if (v && h) return d ? 'C' : 'I' + q
  if (v) return left ? 'L' : 'R'
  if (h) return top ? 'T' : 'B'
  return q
}

const QUARTERS = [
  ['TL', BITS.T, BITS.L, BITS.TL, 0, 0],
  ['TR', BITS.T, BITS.R, BITS.TR, 1, 0],
  ['BL', BITS.B, BITS.L, BITS.BL, 0, 1],
  ['BR', BITS.B, BITS.R, BITS.BR, 1, 1],
]

// pieces: { name: Uint8ClampedArray(size*size*4) } → ImageData[48] (0 empty).
export function composeBlobFromPieces(pieces, size) {
  for (const p of PIECES) if (!pieces[p]) throw Error('Missing piece ' + p)
  const half = size / 2
  return INDEX_TO_BITMASK.map((mask, i) => {
    const out = new Uint8ClampedArray(size * size * 4)
    if (i) for (const [q, vb, hb, db, qx, qy] of QUARTERS) {
      const src = pieces[quarterPiece(q, !!(mask & vb), !!(mask & hb), !!(mask & db))]
      for (let y = 0; y < half; y++) {
        const row = (qy * half + y) * size + qx * half
        out.set(src.subarray(row * 4, (row + half) * 4), row * 4)
      }
    }
    return new ImageData(out, size, size)
  })
}

// AI sheet layout: a 4x4 grid of 256px cells on magenta.
//   TL  T   TR  ITL
//   L   C   R   ITR
//   BL  B   BR  IBL
//   C2  C3  C4  IBR      (C2-C4: centre variants against repetition)
export const LAYOUT = [['TL', 'T', 'TR', 'ITL'], ['L', 'C', 'R', 'ITR'], ['BL', 'B', 'BR', 'IBL'], ['C2', 'C3', 'C4', 'IBR']]

export function pieces13Prompt(subject, { reference = false } = {}) {
  return [
    `A side-view tileset for a 2D platformer game: ${subject.trim()}.`,
    reference
      ? 'Match the input image exactly: its pixel art style, palette, outline weight and shading. Do not copy its layout or objects.'
      : 'Clean classic 16-bit platformer pixel art: 5 or 6 flat colours, big flat areas, simple sparse motifs (a few stones, bricks or cracks), bright surface cover (grass, snow, moss or what fits) on every top edge, a dark 1-pixel outline on outer edges. No noise, no dithering, no gradients.',
    'Layout: an exact 4 by 4 grid of square tiles, each 256 by 256 pixels, no gaps, no borders, no grid lines, no text. Background where nothing is drawn: solid flat #FF00FF. Each tile is drawn at a resolution of 32 by 32 big pixels.',
    'Columns 1 to 3, rows 1 to 3: ONE 3 by 3 tile platform block drawn as a single continuous piece of ground: top-left outer corner, top edge, top-right outer corner; left edge, solid middle, right edge; bottom-left outer corner, bottom edge, bottom-right outer corner. The surface cover runs along its whole top. Edges and corners are rounded and organic where they meet the magenta sky.',
    'Column 4, rows 1 to 4: four INNER corner tiles, each a fully solid tile except one small concave notch of magenta sky in one corner, where the surface cover curves into the notch: notch at the top-left, then top-right, then bottom-left, then bottom-right.',
    'Row 4, columns 1 to 3: three variants of the solid middle tile, same material with different small motifs, seamless with each other and with the middle tile.',
    'All solid middle areas must tile seamlessly with each other. Never use magenta inside the ground.',
  ].join('\n')
}

const magenta = (d, i) => d[i] > 150 && d[i + 2] > 150 && d[i + 1] < 120 && d[i] - d[i + 1] > 70 && d[i + 2] - d[i + 1] > 70

// Cut the 16 cells, key out magenta, average each cell to the tile size with
// alpha weighting and quantize ALL pieces with one shared palette so they join
// without colour jumps.
export function sheetToPieces(image, size, { colors = 8 } = {}) {
  if (image.width !== image.height || image.width % 4) throw Error('Unexpected image size')
  const cellSide = image.width / 4
  const data = new Uint8ClampedArray(image.data)
  for (let i = 0; i < data.length; i += 4) if (magenta(data, i)) data[i + 3] = 0
  const raw = {}
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
    const cell = new Uint8ClampedArray(cellSide * cellSide * 4)
    for (let y = 0; y < cellSide; y++) {
      const src = ((r * cellSide + y) * image.width + c * cellSide) * 4
      cell.set(data.subarray(src, src + cellSide * 4), y * cellSide * 4)
    }
    const small = area(cell, cellSide, 0, 0, cellSide / size, size)
    for (let i = 3; i < small.length; i += 4) small[i] = small[i] >= 128 ? 255 : 0
    raw[LAYOUT[r][c]] = small
  }
  // One palette for every piece: quantize a strip of all of them.
  const names = Object.keys(raw)
  const strip = new Uint8ClampedArray(size * size * 4 * names.length)
  names.forEach((n, k) => strip.set(raw[n], k * size * size * 4))
  const opaque = new Uint8ClampedArray(strip)
  for (let i = 3; i < opaque.length; i += 4) opaque[i] = 255
  const q = quantizePixels(opaque, size, size * names.length, colors, 'nearest').data
  const out = {}
  names.forEach((n, k) => {
    const piece = q.slice(k * size * size * 4, (k + 1) * size * size * 4)
    for (let i = 3; i < piece.length; i += 4) piece[i] = raw[n][i]
    for (let i = 0; i < piece.length; i += 4) if (!piece[i + 3]) piece.fill(0, i, i + 3)
    out[n] = despeckle(piece, size, false)
  })
  return out
}

// A piece set is usable when the solid middle is solid and the edges leave sky.
export function piecesIssues(p, size) {
  const cover = d => { let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n / (size * size) }
  const issues = []
  if (cover(p.C) < 0.97) issues.push('middle')
  for (const k of ['TL', 'TR', 'BL', 'BR']) if (cover(p[k]) > 0.97 || cover(p[k]) < 0.15) issues.push(k)
  for (const k of ['ITL', 'ITR', 'IBL', 'IBR']) if (cover(p[k]) < 0.6) issues.push(k)
  return issues
}

export function piecesDefinition(pieces, label = '') {
  return { mode: 'pieces13', label, pieces: Object.fromEntries(Object.entries(pieces).map(([k, v]) => [k, bytesToBase64(v)])), artSource: 'generated' }
}

export function tilesFromPieces13(def, size, resize) {
  const pieces = Object.fromEntries(Object.entries(def.pieces).map(([k, b64]) => [k, resize(b64, size)]))
  return composeBlobFromPieces(pieces, size)
}

export async function generatePieces13WithAI({ subject, tileSize, reference, signal }) {
  if (!subject?.trim()) throw Error('Describe the ground material.')
  const prompt = pieces13Prompt(subject, { reference: !!reference })
  const image = await generateImage({ prompt, signal, quality: 'low', ...(reference ? { image: reference } : {}) })
  const pieces = sheetToPieces(image, tileSize)
  return { definition: piecesDefinition(pieces, subject.trim().slice(0, 40)), sheet: { data: image.data, width: image.width, height: image.height }, issues: piecesIssues(pieces, tileSize), prompt }
}
