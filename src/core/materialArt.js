import { tilesFromDefinition } from './tilesetDefinition.js'
import { MATERIAL_KEY, DUAL_KEY, priority } from './materialRules.js'
import { ORIGINAL } from './materialGrid.js'
import { pickVariant } from './tileVariants.js'

const definitions = [null, { biomeId:'g-grass' }, { biomeId:'g-dirt' }, { biomeId:'g-sand' },
  { biomeId:'ocean', colors:{primary:'#238bc1', secondary:'#1975a9', shadow:'#164479', highlight:'#70d9df', border:'#103d65'} }]
const palette = [null, [52,108,43], [105,63,37], [190,135,61], [28,115,162]]
const foam = [213,252,234], shallow = [81,199,200]
const cache = new WeakMap()

function cornersAt(ids,u,v) {
  const weights = [0,0,0,0,0,0]
  weights[ids[0]] += (1-u)*(1-v)
  weights[ids[1]] += u*(1-v)
  weights[ids[2]] += (1-u)*v
  weights[ids[3]] += u*v
  let first=0, second=1
  if (weights[second]>weights[first]) [first,second]=[second,first]
  for (let i=2;i<6;i++) {
    if (weights[i]>weights[first]) { second=first; first=i }
    else if (weights[i]>weights[second]) second=i
  }
  return [first,second,weights[first]-weights[second]]
}

// A material key describes only the neighbourhood. Vary grain in seamless
// interiors without introducing coordinate-dependent changes at the joins.
export function materialTile(atlas,key) {
  let bank = cache.get(atlas)
  if (!bank) { bank=new Map(); cache.set(atlas,bank) }
  if (bank.has(key)) return bank.get(key)
  const s=atlas.tileSize
  const dual=key>=DUAL_KEY
  let n=key-(dual ? DUAL_KEY : MATERIAL_KEY)
  const ids=Array.from({length:dual?4:9},()=>{ const id=n%6; n=Math.floor(n/6); return id })
  const textures = definitions.map((def,i)=>def && ids.includes(i) ? tilesFromDefinition(def,s)[47].data : null)
  textures[ORIGINAL] = atlas.tiles[47]?.data
  const data = new Uint8ClampedArray(s*s*4)
  const unit = Math.max(1,Math.round(s/16))
  for (let y=0;y<s;y++) for (let x=0;x<s;x++) {
    const p = (y*s+x)*4
    let center=ids[0], neighbor=center, distance=Infinity
    if (dual) {
      const [a,b,d] = cornersAt(ids,(x+0.5)/s,(y+0.5)/s)
      if (!a) continue
      center=a
      if (priority(a,b)) { neighbor=b; distance=d*s/2 }
    } else {
      const r=s-1-x, b=s-1-y
      const distances=[y,r,b,x,y+r+unit,r+b+unit,b+x+unit,x+y+unit]
      let rank=-1
      for (let i=0;i<8;i++) {
        const id=ids[i+1]
        if (id===center) continue
        const d=distances[i]
        const score=priority(center,id)*8+id
        if (d < distance || (d===distance && score>rank)) {
          neighbor=id; distance=d; rank=score
        }
      }
    }
    const noise=pickVariant(Math.floor(x/unit),Math.floor(y/unit),5)
    const depth=distance/unit - (noise===0 ? 1 : 0)
    let color
    if (neighbor===0 && depth<1) color=palette[center]
    else if (neighbor!==center && neighbor && depth<2.5) {
      if (center===4) color=depth<0.75 ? foam : depth<2 ? shallow : palette[4]
      else if (depth<0.75) color=textures[neighbor].subarray(p,p+3)
      else if (depth<1.55) color=palette[neighbor]
    }
    const tex=textures[center]
    data.set(color || tex.subarray(p,p+3),p)
    data[p+3]=255
  }
  const tile=new ImageData(data,s,s)
  if (bank.size>=512) bank.delete(bank.keys().next().value)
  bank.set(key,tile)
  return tile
}

// Compact the used signatures in row order only when exporting. Never persist
// these transient atlas positions in the logical material grid.
export function bakeMaterials(atlas,indices) {
  if (!(indices instanceof Int32Array)) return { atlas, indices }
  const slots=new Map()
  const tiles=atlas.tiles.slice()
  const frames=atlas.frames?.map(frame=>frame.slice())
  const mapped=indices.map(key=>{
    if (key<MATERIAL_KEY) return key
    if (!slots.has(key)) {
      slots.set(key,tiles.length)
      const tile=materialTile(atlas,key)
      tiles.push(tile)
      frames?.forEach(frame=>frame.push(tile))
    }
    return slots.get(key)
  })
  return { atlas:{...atlas,tiles,frames}, indices:mapped }
}
