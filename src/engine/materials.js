import {harmonize} from '../core/referenceTones.js'
import {platformRelief} from './platformRelief.js'
import {turfProfile} from './relief.js'
import {readDirection} from '../core/direction.js'
import {inks,rockField,detail} from './directed.js'
import {shapes} from './structural.js'
﻿import {INDEX_TO_BITMASK,BITS} from '../constants/bitmaskTable.js'
import {pickVariant} from '../core/tileVariants.js'

// Ramps run from cool occlusion to sunlit upper faces.
const ramp=values=>values.split(' ').map(hex=>[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16)))
const earth=ramp('301e30 48283a 623344 834336 a75a39 c87b49 e9ad66')
const leaf=ramp('173037 1d4d40 28704a 489743 81bf42 b7df52 f8ef87')
const slate=ramp('202137 313149 42405a 565573 717492 98a1b0 c6d2cd')

function palette(c){
  if(!c) return null
  const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16))
  const [edge,dark,mid,base,light]=[c.border,c.shadow,c.secondary,c.primary,c.highlight].map(rgb)
  const mix=(a,b)=>a.map((v,i)=>Math.round((v+b[i])/2))
  return [edge,dark,mid,base,mix(base,light),light,mix(light,[255,244,196])]
}

function paint(mask,material,s,variant,custom,params,random,canopy){
  const data=new Uint8ClampedArray(s*s*4)
  const stone=['stone','cobble','ice'].includes(material)
  const grass=custom||leaf
  const depth=Math.floor(s*(params.depth??.28))
  const meadow=params.meadow && material==='grass'
  const turf=!meadow && material==='grass' && !(mask&BITS.T)
  const colors=meadow?grass:material==='grass'?(params.soil||earth):custom||(stone?slate:earth)
  const u=Math.max(1,Math.floor(s/24))
  const dot=(x,y,c,p=colors)=>{
    if(x<0||x>=s||y<0||y>=s)return
    const i=(y*s+x)*4
    data.set(p[c],i)
    data[i+3]=255
  }
  // A chipped slab with a bevel, a broken side plane and a flat shadow.
  function slab(x,y,w,h,c,bevel){
    const cut=Math.max(1,Math.floor(h/4))
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
      const a=Math.min(i,w-i-1),b=Math.min(j,h-j-1)
      if(a+b<cut)continue
      const shade=j===h-1||i===w-1?-2:j<u||i<u?1:
        j>h*.58+i*.13||i>w*.76+j*.2?-1:0
      dot(x+i,y+j,bevel?c+shade:c)
    }
  }
  for(let y=0;y<s;y++)for(let x=0;x<s;x++)dot(x,y,stone?1:3)
  if(meadow){
    for(let i=0;!params.directed&&i<Math.max(1,Math.floor(s/5));i++){
      const x=2+random(22+i,s-4),y=3+random(32+i,s-4)
      for(let k=0;k<3*u;k++){
        dot(x,y-k,4)
        dot(x-1-Math.floor(k/2),y-k,2)
        dot(x+1+Math.floor(k/2),y-k,4)
      }
      dot(x,y+1,2)
    }
  }else if(material==='lava'||material==='ice'){
    for(let y=0;y<s;y++)for(let x=0;x<s;x++){
      const a=Math.abs(y-s*.46-u*Math.round(2*Math.sin(x*6.283/s+random(33,6))))
      const b=Math.abs(x-s*.6-u*Math.round(2*Math.sin(y*6.283/s+random(61,6))))
      const d=Math.min(a,b)
      if(material==='lava')dot(x,y,d<u?6:d<2*u?5:d<3*u?3:d<4*u?2:0)
      else dot(x,y,d<1?1:d<2?5:x+y<s*.48?4:3)
    }
  }else if(['sand','sandpebble','snow','water','swamp'].includes(material)){
    const liquid=['water','swamp'].includes(material)
    const bands=liquid?3:2
    for(let n=0;n<bands;n++){
      const start=random(n+18+mask,s)
      const y=Math.floor((n+.5)*s/bands)
      for(let j=0;j<s*(n%2?.38:.76);j++){
        const x=(start+j)%s
        const py=y+Math.round(Math.sin(j*7/s)*u)
        if(liquid)for(let k=1;k<=2*u;k++)dot(x,py+k,2)
        dot(x,py,liquid?4:2)
        if(j<s*.28)dot(x,py-1,5)
      }
      if(material==='sandpebble')slab(random(n+51,s-4),y,4,3,4,true)
    }
  }else if(material==='brick'){
    const rows=s>=32?4:2
    for(let y=0;y<s;y++)for(let x=0;x<s;x++){
      const row=Math.floor(y*rows/s)
      const a=(x+row*Math.floor(s/4))%Math.floor(s/2),b=y%Math.floor(s/rows)
      dot(x,y,!a||!b?0:b===1?5:a===1?4:random(row+Math.floor((x+row*s/4)/(s/2)),2)+2)
    }
  }else if(stone&&params.directed){
    // Facets are shaded in the periodic field pass.
  }else if(stone){
    const rows=s<=16?2:s<=32?(variant%4===2?1:2):3
    for(let r=0;r<rows;r++){
      const y=Math.floor(r*s/rows),h=Math.floor((r+1)*s/rows)-y
      const split=Math.floor(s*(r%2?.19:.48))+random(r,Math.ceil(s/3))
      for(const [x,w] of [[0,split],[split,s-split]]){
        const c=3+random(17+x+y,2)
        // Tilt the fracture and vary the width of the sunlit plane.
        const slope=random(x+65+r,2)?1:-1
        for(let j=0;j<h;j++){
          const shift=Math.round(slope*(j-h/2)*.24)
          const a=x?x+shift:0,b=x?s-1:w-1+shift
          for(let i=a;i<b;i++){
            const edge=Math.min(i-a,b-1-i)
            const cap=Math.min(j,h-1-j)
            if(edge+cap<Math.floor(h*.18))continue
            const face=j<h*.28+(i-a)*.13?c+1:
              j>h*.66+(i-a)*.12 || b-i<3*u?c-1:c
            dot(i,y+j,j===h-1?1:j===0?5:face)
          }
        }
        if(w>10 && random(12+x+y,3)){
          const start=x+Math.floor(w*.55)
          for(let j=0;j<h*.42;j++){
            const px=start-Math.floor(j/2)+(j>h*.2?2:0)
            dot(px,y+j,1)
            if(j>1)dot(px+1,y+j,c+1)
          }
        }
      }
    }
  }else{
    // Keep a quiet perimeter. Only silhouettes and occlusion touch the seam.
    const count=params.directed&&['grass','dirt','mud','gravel','ash'].includes(material)?0:Math.max(2,Math.floor(s/8))
    for(let n=0;n<count;n++){
      const w=4+random(n+41,Math.floor(s*.36)),h=3+random(n+21,4*u)
      const x=2+random(n+1,s-w-3),y=2+random(n+12,s-h-3)
      slab(x,y,w,h,n%2?4:2,false)
      if(!params.directed&&(n===1 || (n===3 && variant%3===1))){
        const size=Math.min(w,4+random(20,5*u))
        slab(x,y,size,Math.min(h,5*u),4,true)
      }
    }
    // Buried stones break the larger flat masses without scattering noise.
    if(!params.directed&&!turf && variant%3!==2){
      const w=Math.floor(s*.28),h=Math.floor(s*.16)
      const x=2+random(351,s-w-4),y=2+random(490,s-h-4)
      slab(x,y,w,h,4,true)
      for(let k=1;k<w-1;k++)dot(x+k,y+h-1,2)
      if(s>=32)slab(Math.max(1,x-4*u),y+u,3*u,2*u,5,false)
    }
    if(turf&&!canopy){

      for(let i=0;i<1+variant%3;i++){
        let x=3+random(i+70,s-7)
        const len=Math.floor(s*.41)+random(i+77,Math.floor(s*.25))
        for(let j=0;j<len;j++){
          if(j%3===0)x=Math.max(2,Math.min(s-3,x+random(j+i,3)-1))
          const y=depth+j
          dot(x,y,1)
          if(j<len*.65)dot(x-1,y,5)
          if(j===5 || j===10)for(let k=1;k<=3;k++)dot(Math.min(s-2,x+k),Math.min(s-2,y+k),2)
        }
      }
      for(let x=0;x<s;x++){
        const phase=x*Math.PI/(s-1)
        const wave=Math.round(u*(Math.sin(phase*(4+variant%4))+Math.sin(phase*(7+variant%5))))
        const d=depth+wave
        for(let y=0;y<d+4*u;y++){
          if(y>=d+2*u)dot(x,y,1)
          else dot(x,y,y<u?6:y<3*u?5:y<d*.65?4:y<d?3:y<d+u?2:1,grass)
        }
      }
      for(let i=0;i<Math.floor(s/5);i++){
        const x=2+random(80+i,s-5),y=3+random(91+i,Math.max(1,depth-2))
        for(let k=0;k<3*u;k++){
          dot(x,y-k,5,grass)
          dot(x-1-Math.floor(k/2),y+1-k,4,grass)
          dot(x+1+Math.floor(k/2),y+1-k,5,grass)
        }
      }
    }
  }
  const {T,B,L,R,TL,TR,BL,BR}=BITS
  const inner=(a,b,d)=>mask&a && mask&b && !(mask&d)
  // External faces and concave contacts are derived from the same pruned mask.
  for(let y=0;y<s;y++)for(let x=0;x<s;x++){
    const right=s-1-x,bottom=s-1-y
    const dx=Math.min(mask&L?s:x,mask&R?s:right)
    const dy=Math.min(mask&T?s:y,mask&B?s:bottom)

    const corner=Math.min(inner(T,L,TL)?x+y:s,inner(T,R,TR)?right+y:s,
      inner(B,L,BL)?x+bottom:s,inner(B,R,BR)?right+bottom:s)
    const lip=canopy?canopy.tips[x]:turf?Math.min(x+1,right+1,Math.round(u*(1.5+Math.sin(x*Math.PI*(3+variant%5)/(s-1))+.7*Math.sin(x*Math.PI*11/(s-1))))):0
    if(params.platform && (dx+dy<2*u || (turf && y<Math.max(1,lip)))){
      data.fill(0,(y*s+x)*4,(y*s+x+1)*4)
      continue
    }
    // Common rim for all structural variants. Rock joints meet in shadow.
    if((!x||!right||!y||!bottom)&&!['lava','ice'].includes(material))dot(x,y,stone?1:3)
    if(turf && (x===0||right===0) && y<depth+4*u){
      const d=depth
      if(y>=d+2*u)dot(x,y,1)
      else dot(x,y,y<3*u?5:y<d*.65?4:y<d?3:y<d+u?2:1,grass)
    }
    const green=turf&&y<depth
    if(dx===0||bottom===dy&&dy===0||corner<2*u)dot(x,y,0,green?grass:colors)
    else if(bottom===dy&&dy<3*u||dx===(params.directed?.light==="right"?x:right)&&dx<2*u||corner<3*u)dot(x,y,1,green?grass:colors)
    else if(dy===y&&!turf&&y<(params.edgeWidth||2*u))dot(x,y,5)
    else if(dx===(params.directed?.light==="right"?right:x)&&dx<2*u)dot(x,y,4,green?grass:colors)
  }
  return new ImageData(data,s,s)
}

export function artTiles(material,size,seed=4242,variant=0,params={platform:true}){
  if(!Number.isInteger(size)||size<8||size>512)throw RangeError('Unsupported size')
  let custom=palette(params.colors)
  const art=readDirection(params.art)
  const fields=new Map()
  const rock=['stone','cobble'].includes(material)
  const forest=material==='grass'&&!params.meadow
  let tones
  if(art){
    tones=inks(custom||(rock?slate:material==='grass'?leaf:earth),art,forest)
    const seven=p=>Array.from({length:7},(_,i)=>p[Math.round(i*(p.length-1)/6)])
    custom=seven(tones.main)
    params={...params,directed:art,soil:seven(tones.ground),depth:.18+.23*art.height/100}
  }
  // Layered platforms paint the soil in a marker ramp that is later replaced by
  // another material (core/platformProcedural.js).
  if(params.soilOverride)params={...params,soil:params.soilOverride}
  function render(mask,v,base){
    const roll=(n,max)=>pickVariant(seed+n*137,v+31,max)
    if(params.sideArt){
      const tile=platformRelief(mask,size,params.sideArt,roll,variant,params.colors,params.moonlit)
      if(params.referenceColors)harmonize(tile.data,params.referenceColors)
      return tile
    }
    const canopy=art&&forest&&!(mask&BITS.T)?turfProfile(size,roll,art.height):null
    const tile=paint(mask,material,size,v,custom,params,roll,canopy)
    if(!art)return tile
    const stable=(n,max)=>pickVariant(seed+n*137,31,max)
    if(rock&&!fields.has(v))fields.set(v,rockField(size,art,roll,stable))
    detail(tile.data,size,mask,params.meadow?'meadow':material,art,tones,roll,fields.get(v),canopy)
    if(params.referenceColors)harmonize(tile.data,params.referenceColors)
    if(base){
      const a=new Uint32Array(tile.data.buffer),b=new Uint32Array(base.data.buffer)
      for(let i=0;i<size;i++)for(const k of [i,a.length-1-i,i*size,(i+1)*size-1])a[k]=b[k]
    }
    return tile
  }
  return INDEX_TO_BITMASK.map((mask,i)=>{
    if(!i)return new ImageData(new Uint8ClampedArray(size*size*4),size,size)
    const base=render(mask,variant)
    if(art&&size<=64)shapes.set(base,{amount:art.variation,seed:params.seed??seed,render:n=>render(mask,variant+n,base)})
    return base
  })
}
