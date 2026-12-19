import { bytesToBase64, base64ToBytes } from '../lib/serialize.js'
import { readBack } from './backLayer.js'

// Version 1 IDs are fixed independently of presentation order. 5 delegates
// to the layer's original atlas, including animation and hand edits.
export const ORIGINAL = 5
export const STONE = 6
export const migrateGrid = grid => Uint16Array.from(grid, value => value ? ORIGINAL : 0)

export function encodeGrid(grid) {
  if (!(grid instanceof Uint16Array)) return { gridB64: bytesToBase64(grid) }
  const bytes = new Uint8Array(grid.length * 2)
  const view = new DataView(bytes.buffer)
  grid.forEach((id,i) => view.setUint16(i*2,id,true))
  return {
    gridB64: bytesToBase64(Uint8Array.from(grid, id => Number(id !== 0))),
    materialGrid: { version:grid.includes(STONE)?2:1, encoding:'u16le', data:bytesToBase64(bytes) },
  }
}

export function decodeGrid(layer,length) {
  const binary = base64ToBytes(layer.gridB64 || '')
  if (binary.length !== length || binary.some(v=>v>1)) throw Error('Invalid binary grid')
  const m = layer.materialGrid
  if (m === undefined) return new Uint8Array(binary)
  if (![1,2].includes(m?.version) || m.encoding !== 'u16le' || layer.kind === 'manual')
    throw Error('Unsupported material grid')
  const bytes = base64ToBytes(m.data)
  if (bytes.length !== 2*length) throw Error('Invalid material dimensions')
  const view = new DataView(bytes.buffer)
  const grid=Uint16Array.from(binary,(occupied,i)=>{
    const id = view.getUint16(i*2,true)
    if (id > (m.version===2?STONE:ORIGINAL) || !!id !== !!occupied) throw Error('Invalid material reference')
    return id
  })
  if(m.version===2&&!grid.includes(STONE))throw Error("Missing stone reference")
  return grid
}

export function readLevelLayers(row) {
  const {width,height,layers} = row
  const length = width*height
  const size = row.tile_size ?? 8
  if (![width,height,size].every(n=>Number.isSafeInteger(n) && n>0) ||
      width*size>16384 || height*size>16384) throw Error('Invalid dimensions')
  for (const version of [row.version,row.schemaVersion,row.formatVersion]) {
    if (version !== undefined && version !== 1) throw Error('Unsupported project version')
  }
  if (layers != null && !Array.isArray(layers)) throw Error('Invalid layers')
  const planes = layers?.length ? layers : [{
    id:'legacy', name:'Layer 1', kind:'autotile',
    tileset:row.tileset ? {name:'Base', tileSize:size, definition:row.tileset} : null,
    gridB64:row.grid || bytesToBase64(new Uint8Array(length)), manualTilesB64:row.manual_tiles,
  }]
  const ids = new Set()
  return planes.map(l=>{
    const profile = l.tileset?.profile
    const effects=profile?.effects
    if(effects && (!Number.isInteger(effects.hour) || effects.hour<0 || effects.hour>23 ||
      ['lighting','water','economy'].some(k=>typeof effects[k]!=='boolean'))) throw Error('Invalid effects')
    const palette=profile?.palette
    if (palette !== undefined && (!Array.isArray(palette) || palette.length<2 || palette.length>64 ||
      palette.some(hex=>!/^#[0-9A-Fa-f]{6}$/.test(hex)))) throw Error('Invalid palette')
    for (const version of [l.version,profile?.profileVersion,profile?.generatorVersion,l.tileset?.variation?.version]) {
      if (version !== undefined && version !== 1) throw Error('Unsupported layer version')
    }
    if (!l.id || ids.has(l.id) || !['autotile','manual'].includes(l.kind ?? 'autotile'))
      throw Error('Invalid layer reference')
    ids.add(l.id)
    const ts = l.tileset?.tileSize
    if (ts !== undefined && (!Number.isInteger(ts) || ts < 1 || ts > 256)) throw Error('Invalid atlas')
    const manual = l.manualTilesB64 ? base64ToBytes(l.manualTilesB64) : new Uint8Array(length)
    if (manual.length !== length || manual.some(v=>v>48)) throw Error('Invalid tile reference')
    return {
      id:l.id, name:l.name, visible:l.visible !== false, locked:!!l.locked,
      opacity:l.opacity ?? 1, collision:!!l.collision && !l.back, back:readBack(l.back), group:l.group || '', tileset:l.tileset || null,
      kind:l.kind || 'autotile', grid:decodeGrid(l,length),
      manualTiles:Int16Array.from(manual,v=>v-1),
    }
  })
}
