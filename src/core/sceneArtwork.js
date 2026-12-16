import {validColors,harmonize} from './referenceTones.js'
import {base64ToBytes,bytesToBase64} from '../lib/serialize.js'
// Only replace pixels. IDs, anchors, dimensions, collisions and placement come from the plan.
export function sheetSlots(bundle){
  const used=new Set(bundle.level.placed_props.map(p=>p.assetId))
  return bundle.assets.map((a,index)=>({index,area:a.cols*a.rows,design:a.design}))
    .filter(s=>used.has(s.index)&&!['portal','cascade'].includes(s.design))
    .sort((a,b)=>b.area-a.area).slice(0,4).map(s=>s.index)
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
  if(!Array.isArray(artwork)||artwork.length>4)throw Error('Invalid artwork')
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
      definition.proceduralParams.referenceColors=colors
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
