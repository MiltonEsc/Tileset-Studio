import {contactProfile,stoneSurface} from '../engine/contacts.js'
import { colorTile } from './palette.js'
import { detail } from '../engine/directed.js'
import { directionDefaults } from './direction.js'
import { MATERIAL_KEY, DUAL_KEY, GRAIN_STEP, priority } from './materialRules.js'
import { ORIGINAL, STONE } from './materialGrid.js'
import { fadeTile } from './backLayer.js'
import { pickVariant } from './tileVariants.js'

const palette = [null, [52,108,43], [105,63,37], [190,135,61], [28,115,162],null,[52,47,67]]
const foam=[233,255,236], shallow=[92,214,201], shelf=[43,180,190], wet=[204,156,89]
const contactShade=[null,[65,117,52],[131,76,48],[209,150,83],[25,111,157],null,[66,60,80]]
const pools=[null,[92,155,63],[154,96,60],[227,180,102],[31,137,178]]
const cache = new WeakMap()
const surfaces = new Map()
const pigments = [null,
  [[104,168,65],[89,151,59],[138,192,72],[60,127,59],[184,217,87]],
  [[166,108,66],[151,92,56],[193,133,75],[118,73,48],[220,168,100]],
  [[235,192,114],[223,172,95],[250,211,133],[194,137,77],[255,230,161]],
  [[34,145,182],[29,134,177],[45,161,190],[24,124,167],[108,208,210]],
]

// Small, clustered marks with an inset keep repeated tiles from forming
// straight bands. The two land textures retain grain from the biome engine.
function surface(id,s,grain) {
  const key = [id,s,grain].join('/')
  if (surfaces.has(key)) return surfaces.get(key)
  if(id===STONE){
    const pixels=stoneSurface(s,grain)
    surfaces.set(key,pixels)
    return pixels
  }
  const colors = pigments[id]
  const pixels = new Uint8ClampedArray(s*s*4)
  const dot = (x,y,tone) => {
    if (x<1 || x>=s-1 || y<1 || y>=s-1) return
    pixels.set(colors[tone],(y*s+x)*4)
  }
  for (let p=0;p<pixels.length;p+=4) {
    pixels.set(colors[0],p)
    pixels[p+3]=255
  }
  const unit=Math.max(1,Math.floor(s/24))
  // Irregular clusters are kept away from the common perimeter.
  const patches=id===2?0:1+pickVariant(grain,id,3)
  for(let n=0;n<patches;n++){
    const width=Math.round(s*(.18+pickVariant(n+123,grain,28)/100))
    const height=Math.round(width*(id===4?.23:.47))
    const cx=pickVariant(grain+id,200+n,s-width)+Math.floor(width/2)
    const cy=pickVariant(grain,370+n,s-height)+Math.floor(height/2)
    for(let row=0;row<height;row++){
      const inset=Math.floor(Math.abs(row-height/2)*.9)
      const shift=pickVariant(row>>1,grain,3)-1
      for(let col=inset;col<width-inset;col++){
        const x=cx+col-Math.floor(width/2)+shift,y=cy+row-Math.floor(height/2)
        if(x>0&&y>0&&x<s-1&&y<s-1)pixels.set(pools[id],(y*s+x)*4)
      }
    }
  }
  const count=Math.max(1,Math.ceil(s*s/((id===4 ? 175 : 113)*unit*unit)))
  for(let i=0;i<count;i++) {
    const hash = n=>pickVariant(351*grain+i+23,id*31+n,65536)
    const x=1+hash(1)%(s-3), y=1+hash(2)%(s-3)
    const tone=1+hash(3)%2
    if (id===4) {
      const length=3+hash(4)%8
      for(let k=0;k<length;k++) {
        dot(x+k,y,tone)
        if (k>1 && k<length-2) dot(x+k,y-1,hash(5)%6===0 ? 4 : tone)
      }
      dot(x-2,y+1,tone)
    } else {
      dot(x,y,tone)
      dot(x+1,y,tone)
      if (id===1 && i%4===0) {
        dot(x-1,y-1,2); dot(x+2,y-1,2); dot(x,y+1,3); dot(x+1,y+1,3)
        if (hash(5)%7===0) dot(x,y-1,4)
      } else if (i%7===0) {
        dot(x,y+1,3); dot(x+1,y+1,1); dot(x,y,4)
      }
    }
  }
  if(id===1||id===2){
    const [mid,low,high,shade,light]=colors
    const ramp=[shade,low,mid,high,light]
    const roll=(n,max)=>pickVariant(n*137+4242,grain+31,max)
    detail(pixels,s,255,id===1?'meadow':'dirt',
      {...directionDefaults,height:42,vegetation:44,stones:38,rockSize:35},
      {main:ramp,ground:ramp},roll,null)
  }
  surfaces.set(key,pixels)
  return pixels
}

function cornersAt(ids,u,v) {
  const weights = [0,0,0,0,0,0,0]
  weights[ids[0]] += (1-u)*(1-v)
  weights[ids[1]] += u*(1-v)
  weights[ids[2]] += (1-u)*v
  weights[ids[3]] += u*v
  let first=0, second=1
  if (weights[second]>weights[first]) [first,second]=[second,first]
  for (let i=2;i<7;i++) {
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
  if (atlas.back) {
    const tile=colorTile(fadeTile(materialTile(atlas.front,key),atlas.back),atlas.palette)
    if (bank.size>=512) bank.delete(bank.keys().next().value)
    bank.set(key,tile)
    return tile
  }
  const s=atlas.tileSize
  const grain=Math.floor(key/GRAIN_STEP)
  const local=key%GRAIN_STEP
  const dual=local>=DUAL_KEY
  let n=local-(dual ? DUAL_KEY : MATERIAL_KEY)
  const ids=Array.from({length:dual?4:9},()=>{ const id=n%7; n=Math.floor(n/7); return id })
  const textures = [null, ...[1,2,3,4].map(id=>ids.includes(id) ? surface(id,s,grain) : null)]
  textures[ORIGINAL] = atlas.tiles[47]?.data
  if(ids.includes(STONE))textures[STONE]=surface(STONE,s,grain)
  const band=contactProfile(s,grain)
  const data = new Uint8ClampedArray(s*s*4)
  const unit = Math.max(1,s/16)
  for (let y=0;y<s;y++) for (let x=0;x<s;x++) {
    const p = (y*s+x)*4
    let center=ids[0], neighbor=center, distance=Infinity, side=-1
    if (dual) {
      const u=x/Math.max(1,s-1),v=y/Math.max(1,s-1)
      const bend=4*u*(1-u)*4*v*(1-v)/s
      const [a,b,d] = cornersAt(ids,Math.max(0,Math.min(1,u+band[y]*bend)),Math.max(0,Math.min(1,v+band[x]*bend)))
      if (!a) continue
      center=a
      if (priority(a,b)) { neighbor=b; distance=d*s/2 }
    } else {
      const r=s-1-x, b=s-1-y
      const distances=[y-band[x],r-band[y],b-band[x],x-band[y],
        y+r+unit,r+b+unit,b+x+unit,x+y+unit]
      let rank=-1
      for (let i=0;i<8;i++) {
        const id=ids[i+1]
        if (id===center) continue
        const d=!id&&i<4 ? distances[i]+band[i%2?y:x] : distances[i]
        const score=priority(center,id)*8+id
        if (d < distance || (d===distance && score>rank)) {
          neighbor=id; distance=d; rank=score; side=i
        }
      }
    }
    const depth=distance/unit
    let color
    if (neighbor===0 && depth<1) color=palette[center]
    else if (neighbor!==center && neighbor && depth<5) {
      const shaded=side===0||side===3||side===7
      const along=side===0||side===2?x:y
      const broken=x>0&&x<s-1&&y>0&&y<s-1&&pickVariant(Math.floor(along/(2*unit)),grain,6)===0
      if(center===4){
        if(depth<.15)color=textures[neighbor]?.subarray(p,p+3)
        else if(depth<.75&&neighbor===3)color=wet
        else if(depth<1.55)color=broken?shallow:foam
        else if(depth<2.8)color=shallow
        else if(depth<4.3)color=broken&&depth<3.35?shallow:shelf
      }else if(depth<1.45){
        color=textures[neighbor]?.subarray(p,p+3)
        if(neighbor===1&&depth>.65&&!broken)color=pigments[1][1]
      }else if(depth<2.2)color=palette[neighbor]
      else if(depth<(shaded?3.65:2.75)){
        color=center===STONE&&depth<2.85?palette[STONE]:contactShade[center]
      }
    }
    const tex=textures[center]
    if(!tex&&!color)continue
    data.set(color || tex.subarray(p,p+3),p)
    data[p+3]=255
  }
  const tile=colorTile(new ImageData(data,s,s),atlas.palette)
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
