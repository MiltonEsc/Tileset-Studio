// Level document v3: the versioned source of truth a generation pipeline
// produces and the editor consumes. Layers/props keep the exact storage
// encoding the levels table already uses (materialGrid.js), so conversion is
// lossless; the newer sections are optional and default to empty.
import { bytesToBase64 } from '../lib/serialize.js'
import { encodeGrid, readLevelLayers } from './materialGrid.js'

export const DOCUMENT_VERSION = 3
const SECTIONS = ['backgrounds', 'materials', 'tilesets', 'assets', 'instances', 'particles', 'lights', 'collisions']

function encodeLayer(l) {
  const out = { id: l.id, name: l.name, kind: l.kind || 'autotile', visible: l.visible !== false,
    tileset: l.tileset || null, ...encodeGrid(l.grid) }
  if (l.manualTiles) out.manualTilesB64 = bytesToBase64(Uint8Array.from(l.manualTiles, v => v + 1))
  for (const k of ['locked', 'collision', 'group', 'back']) if (l[k]) out[k] = l[k]
  if (l.opacity !== undefined && l.opacity !== 1) out.opacity = l.opacity
  return out
}

export function toDocument({ name = 'Level', width, height, tileSize, layers, placedProps = [], seamless = false, ...extra }) {
  const doc = { version: DOCUMENT_VERSION, name, width, height, tileSize, seamless,
    layers: layers.map(encodeLayer), placedProps: placedProps.map(p => ({ ...p })),
    gameplay: extra.gameplay || {}, validation: extra.validation || null }
  for (const s of SECTIONS) doc[s] = extra[s] || []
  return doc
}

export function fromDocument(doc) {
  if (doc?.version !== DOCUMENT_VERSION) throw Error('Unsupported document version')
  const { width, height, tileSize } = doc
  const layers = readLevelLayers({ width, height, tile_size: tileSize, layers: doc.layers })
  const rest = Object.fromEntries(SECTIONS.map(s => [s, doc[s] || []]))
  return { name: doc.name, width, height, tileSize, seamless: !!doc.seamless, layers,
    placedProps: (doc.placedProps || []).map(p => ({ ...p })), gameplay: doc.gameplay || {},
    validation: doc.validation || null, ...rest }
}

// Lift a saved levels-table row (layered or legacy) into a v3 document.
export function migrateRow(row) {
  const layers = readLevelLayers(row)
  return toDocument({ name: row.name, width: row.width, height: row.height, tileSize: row.tile_size ?? 8,
    layers, placedProps: row.placed_props || [], seamless: !!row.seamless_edges })
}
