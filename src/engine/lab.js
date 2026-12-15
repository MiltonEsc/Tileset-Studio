import {artTiles} from './materials.js'
﻿import {generateBiomeTiles} from '../core/proceduralGen.js'
import {BIOME_MAP} from '../constants/biomes.js'
import {computeIndexMap} from '../core/autotile.js'
import {composeNativeSheet} from '../core/composeSheet.js'
import {pickVariant,makeFillVariants,FILL_INDEX} from '../core/tileVariants.js'
import {BITMASK_TO_INDEX} from '../constants/bitmaskTable.js'

const seed=4242,w=64,h=32,s=32
const materials=['grass','dirt','stone']
const grid=new Uint8Array(w*h)
function scene(){
  grid.fill(0)
  for(let x=0;x<w;x++){
    const top=x<8?12:x<14?14:x<22?16:x<29?18:x<37?16:x<45?13:x<54?15:Math.max(9,15-Math.floor((x-54)/2))
    for(let y=top;y<h;y++){
      const cave=((x-14)/9)**2+((y-24)/4.8)**2<1 || ((x-41)/13)**2+((y-23)/5.4)**2<1
      if(!cave && !(y>=23&&y<=25&&x>14&&x<42))grid[y*w+x]=1
    }
  }
  for(const [x,y,width,height] of [[3,6,6,2],[12,9,9,3],[21,5,6,1],[29,10,8,2],[38,6,11,3],[51,4,8,2],[34,23,5,1],[6,18,1,4]]){
    for(let j=y;j<y+height;j++)grid.fill(1,j*w+x,j*w+x+width)
  }
}
scene()
const el=id=>document.getElementById(id)
const canvas=document.querySelector('canvas')
const cache=new Map()
function sheet(material,variant){
  const key=[el('version').value,material,variant].join('/')
  if(!cache.has(key)){
    const tiles=el('version').value==='old'?generateBiomeTiles(BIOME_MAP['g-'+material],s):artTiles(material,s,seed,variant)
    if(el('version').value==='old' && variant){
      const old=tiles.slice()
      old[FILL_INDEX]=makeFillVariants(tiles[FILL_INDEX],s)[variant-1]
      cache.set(key,composeNativeSheet(old,s))
    }else cache.set(key,composeNativeSheet(tiles,s))
  }
  return cache.get(key)
}
function render(){
  const view=el('view').value,z=Number(el('zoom').value)
  canvas.width=(view==='scene'?w:view==='atlas'?24:3)*s
  canvas.height=(view==='scene'?h:view==='atlas'?6:1)*s
  canvas.style.width=canvas.width*z+'px'
  const ctx=canvas.getContext('2d')
  const draw=(m,idx,x,y,v)=>ctx.drawImage(sheet(m,v),idx%8*s,Math.floor(idx/8)*s,s,s,x*s,y*s,s,s)
  if(view==='scene'){
    const ids=computeIndexMap(grid,w,h)
    ids.forEach((idx,i)=>{
      if(!grid[i])return
      const x=i%w,y=Math.floor(i/w)
      const stone=y>=19+Math.round(Math.sin(x*.4)*2) || (x>=39&&x<47&&y>6&&y<9)
      const m=stone?'stone':!grid[i-w]?'grass':'dirt'
      draw(m,idx,x,y,pickVariant(x+seed,y,8))
    })
  }else materials.forEach((m,i)=>{
    if(view==='atlas')ctx.drawImage(sheet(m,0),i*8*s,0)
    else draw(m,BITMASK_TO_INDEX.get(i?255:248),i,0,0)
  })
  el('save').href=canvas.toDataURL()
}
canvas.onclick=e=>{
  if(el('view').value!=='scene')return
  const p=s*Number(el('zoom').value)
  grid[Math.floor(e.offsetY/p)*w+Math.floor(e.offsetX/p)]^=1
  render()
}
el('reset').onclick=()=>{scene();render()}
document.querySelectorAll('select').forEach(node=>node.onchange=render)
render()
