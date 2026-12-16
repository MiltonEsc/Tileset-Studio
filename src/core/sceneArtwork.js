import {validColors,harmonize} from './referenceTones.js'
import {base64ToBytes,bytesToBase64} from '../lib/serialize.js'
// Only replace pixels. IDs, anchors, dimensions, collisions and placement come from the plan.
export function sheetSlots(bundle){
  const used=new Set(bundle.level.placed_props.map(p=>p.assetId))
  return bundle.assets.map((a,index)=>({index,area:a.cols*a.rows,design:a.design}))
    .filter(s=>used.has(s.index)&&!['portal','cascade'].includes(s.design))
    .sort((a,b)=>b.area-a.area).slice(0,MAX_PROPS).map(s=>s.index)
}
// Two sheets of four props.
export const MAX_PROPS=8

// Terrain layers that can take AI side-view textures (not water).
export function terrainSlots(bundle){
  return bundle.level.layers.map((l,i)=>l.tileset?.liquid||l.tileset?.definition?.biomeId==='ocean'?-1:i).filter(i=>i>=0)
}

// Body textures are opaque; a cap may be a shaped grass edge (hard 0/255 alpha
// with something drawn).
function texture(b64,size,shaped=false){
  if(typeof b64!=='string'||b64.length!==Math.ceil(size*size*4/3)*4)return false
  const bytes=base64ToBytes(b64)
  let drawn=0
  for(let i=3;i<bytes.length;i+=4){
    if(bytes[i]===255)drawn++
    else if(!shaped||bytes[i]!==0)return false
  }
  return drawn>=size
}
const opaqueTexture=(b64,size)=>texture(b64,size)

// Replace a terrain layer's look with AI textures (body + optional surface cap).
// Grid, collisions and autotiling are untouched: only the tileset changes.
export function applyTerrainArt(bundle,terrain=[]){
  if(!Array.isArray(terrain)||terrain.length>5)throw Error('Invalid terrain art')
  const allowed=new Set(terrainSlots(bundle)),size=bundle.level.tile_size,seen=new Set()
  for(const row of terrain){
    const i=row?.layer
    if(!allowed.has(i)||seen.has(i)||!opaqueTexture(row.bodyPixels,size)||(row.capPixels!==undefined&&!texture(row.capPixels,size,true)))
      throw Error('Invalid terrain art')
    seen.add(i)
    const old=bundle.tilesets[i].definition
    const definition={mode:'platform',label:old.label,colors:old.colors,bodyPixels:row.bodyPixels,
      ...(row.capPixels?{capPixels:row.capPixels}:{}),artSource:'generated'}
    bundle.tilesets[i].definition=definition
    bundle.level.layers[i].tileset={...bundle.level.layers[i].tileset,definition}
  }
  return bundle
}

export function readableProp(bytes,w,h){
  if(bytes.length!==w*h*4)return false
  let occupied=0,bottom=0
  const inks=new Set()
  for(let p=0;p<bytes.length;p+=4){
    if(bytes[p+3]===0)continue
    if(bytes[p+3]!==255)return false
    occupied++
    if(p>=4*w*(h-2))bottom++
    inks.add(bytes[p]*65536+bytes[p+1]*256+bytes[p+2])
  }
  return bottom>0&&occupied>=Math.max(6,w*h*.025)&&occupied<w*h*.89&&inks.size>=3
}

export function applyArtwork(bundle,artwork=[],colors){
  if(!Array.isArray(artwork)||artwork.length>MAX_PROPS)throw Error('Invalid artwork')
  const allowed=new Set(sheetSlots(bundle))
  const seen=new Set()
  for(const row of artwork){
    if(!allowed.delete(row?.index)||typeof row.pixels!=='string'||seen.has(row.pixels))throw Error('Invalid artwork')
    const a=bundle.assets[row.index],w=a.cols*a.tile_size,h=a.rows*a.tile_size
    if(row.pixels.length!==Math.ceil(w*h*4/3)*4)throw Error('Invalid artwork')
    const bytes=Uint8Array.from(atob(row.pixels),c=>c.charCodeAt(0))
    if(!readableProp(bytes,w,h))throw Error('Invalid artwork')
    seen.add(row.pixels)
    a.pixels=row.pixels
    a.artSource='generated'
  }
  if(colors!==undefined){
    if(!validColors(colors))throw Error('Invalid reference palette')
    bundle.level.layers[0].tileset.profile.referenceColors=colors
    for(const {definition} of bundle.tilesets){
      if(definition.proceduralParams)definition.proceduralParams.referenceColors=colors
    }
    for(const a of bundle.assets){
      if(['portal','cascade'].includes(a.design))continue
      const pixels=base64ToBytes(a.pixels)
      harmonize(pixels,colors,.72)
      a.pixels=bytesToBase64(pixels)
    }
  }
  return bundle
}
