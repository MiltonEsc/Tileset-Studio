import {sceneSky} from '../../core/sceneSky.js'
﻿import { useEffect, useRef } from 'react'
import { playWorld, spawn, advance, STEP } from '../../core/playtest.js'
import { useI18n } from '../../i18n.jsx'

const hero = [
  '....11111...', '...1222221..','..123333321.', '..122222221.',
  '.1111111111.', '..14444441..','..14544541..','...144441...',
  '..16666661..','.1617777611.','.1417777141.','..11888811..',
  '...199991...', '...19..91...', '..111..111..',
]
const inks=['','#241e38','#dd493b','#ff9c54','#ffda96','#38283f','#ffc644','#3280a0','#713c3c','#364261']

// Paint scenery behind the existing transparent Pixi terrain. Ceiling and
// lateral shadow bands live inside the air cells and never alter tile data.
function backdrop(canvas,world) {
  const {width:w,height:h,blocked}=world
  const s=12
  canvas.width=w*s
  canvas.height=h*s
  const ctx=canvas.getContext('2d')
  const sky=ctx.createLinearGradient(0,0,0,h*s*.62)
  sky.addColorStop(0,'#397bb3')
  sky.addColorStop(1,'#ffdda1')
  ctx.fillStyle=sky
  ctx.fillRect(0,0,w*s,h*s)
  for(let i=0;i<3;i++) {
    ctx.fillStyle=['#83acb8','#517f91','#315564'][i]
    for(let x=0;x<w*s;x+=2) {
      const y=Math.floor(h*s*(.29+.088*i+.044*Math.sin(x/29+i)+.03*Math.cos(x/12+i*2)))
      ctx.fillRect(x,y,2,h*s-y)
    }
  }
  // Flood outside air from the map perimeter. A short tunnel roof and
  // several stacked floating platforms cannot be classified by thickness.
  const outside=new Uint8Array(w*h)
  const queue=[]
  function visit(x,y) {
    if(blocked(x,y) || outside[y*w+x]) return
    outside[y*w+x]=1
    queue.push(y*w+x)
  }
  for(let x=0;x<w;x++) {visit(x,0);visit(x,h-1)}
  for(let y=0;y<h;y++) {visit(0,y);visit(w-1,y)}
  while(queue.length){
    const i=queue.pop(), x=i%w, y=Math.floor(i/w)
    visit(x+1,y);visit(x-1,y);visit(x,y+1);visit(x,y-1)
  }
  for(let x=0;x<w;x++) {
    for(let y=0;y<h;y++) {
      if(blocked(x,y)) continue
      const cave=!outside[y*w+x]
      if(cave) {
        ctx.fillStyle='#302642'
        ctx.fillRect(x*s,y*s,s,s)
        ctx.fillStyle='#443250'
        ctx.fillRect(x*s+2,y*s+3,4+(x*y)%5,3)
      }
      ctx.fillStyle=cave?'#18152c':'#25314866'
      if(y && blocked(x,y-1)) {
        ctx.fillRect(x*s,y*s,s,2)
        if(cave) ctx.fillRect(x*s+3,y*s+2,3,1+x%4)
      }
      if(x && blocked(x-1,y)) ctx.fillRect(x*s,y*s,2,s)
      if(x+1<w && blocked(x+1,y)) ctx.fillRect(x*s+s-1,y*s,1,s)
    }
  }
}

export function Playtest({layers,width,height,placedProps,assetsById,cellPx}) {
  const es=useI18n().language==='es'
  const sky=useRef(null), actor=useRef(null), hint=useRef(null)
  const top=layers.find(l=>l.tileset?.profile)?.tileset.profile.perspective==='topdown'
  useEffect(()=>{
    const world=playWorld({layers,width,height,placedProps},assetsById)
    if (!world.top && !world.profile?.backdrop) backdrop(sky.current,world)
    const canvas=actor.current, ctx=canvas.getContext('2d')
    let player=spawn(world), jump=false, frame, last=performance.now(), elapsed=0
    if(!player) { hint.current.textContent=es?'No hay espacio libre':'No free space'; return }
    const keys=new Set()
    const down=e=>{
      if (e.target.matches('input,textarea,select')) return
      if(!['ArrowRight','ArrowLeft','ArrowDown','ArrowUp','KeyA','KeyD','KeyW','KeyS','KeyR','KeyC','Space'].includes(e.code)) return
      e.preventDefault()
      keys.add(e.code)
      if (!e.repeat && ['Space','ArrowUp','KeyW'].includes(e.code)) jump=true
      if(e.code==='KeyR' || (e.code==='KeyC' && world.profile?.profileId==='meadow')) player=spawn(world,e.code==='KeyC')
    }
    const up=e=>keys.delete(e.code)
    const reset=()=>{keys.clear();jump=false}
    const standing=placedProps.flatMap(prop=>{
      const asset=assetsById[prop.assetId]
      if (!asset?.base) return []
      const image=document.createElement('canvas')
      image.width=asset.cols*asset.tileSize
      image.height=asset.rows*asset.tileSize
      image.getContext('2d').putImageData(new ImageData(asset.pixels,image.width,image.height),0,0)
      return [{prop,asset,image}]
    })
    const area=canvas.closest('.level-canvas-area')
    let previous=''
    const loop=now=>{
      elapsed+=Math.min(.1,(now-last)/1000)
      last=now
      const dx=Number(keys.has('ArrowRight')||keys.has('KeyD'))-Number(keys.has('ArrowLeft')||keys.has('KeyA'))
      const dy=Number(keys.has('ArrowDown')||keys.has('KeyS'))-Number(keys.has('ArrowUp')||keys.has('KeyW'))
      while(elapsed>=STEP){advance(world,player,dx,dy,jump);jump=false;elapsed-=STEP}
      const {x,y}=player
      const position=x.toFixed(2)+','+y.toFixed(2)
      if(position===previous) { frame=requestAnimationFrame(loop);return }
      previous=position
      const left=Math.round((x-.5)*cellPx), topPx=Math.round((y-1)*cellPx)
      canvas.style.transform='translate('+left+'px,'+topPx+'px)'
      canvas.dataset.position=position
      ctx.clearRect(0,0,16,16)
      hero.forEach((line,row)=>[...line].forEach((c,i)=>{
        if(c==='.') return
        ctx.fillStyle=inks[c]
        ctx.fillRect(2+i,row+1,1,1)
      }))
      ctx.imageSmoothingEnabled=false
      for(const {prop,asset,image} of standing) {
        if (y>prop.y+asset.rows || y<prop.y || x<prop.x-.5 || x>prop.x+asset.cols+.5) continue
        ctx.save()
        ctx.translate(Math.round(((prop.x+asset.cols/2)*cellPx-left)*16/cellPx),Math.round(((prop.y+asset.rows/2)*cellPx-topPx)*16/cellPx))
        ctx.rotate((prop.rotation||0)*Math.PI/180)
        ctx.scale(prop.flipX?-1:1,prop.flipY?-1:1)
        ctx.drawImage(image,-asset.cols*8,-asset.rows*8,asset.cols*16,asset.rows*16)
        ctx.restore()
      }
      if(area && (area.scrollWidth>area.clientWidth || area.scrollHeight>area.clientHeight)) {
        area.scrollLeft=left+24-area.clientWidth/2
        area.scrollTop=topPx+24-area.clientHeight/2
      }
      frame=requestAnimationFrame(loop)
    }
    window.addEventListener('keydown',down,true)
    window.addEventListener('keyup',up)
    window.addEventListener('blur',reset)
    frame=requestAnimationFrame(loop)
    return ()=>{
      cancelAnimationFrame(frame)
      window.removeEventListener('keydown',down,true)
      window.removeEventListener('keyup',up)
      window.removeEventListener('blur',reset)
    }
  },[layers,width,height,placedProps,assetsById,cellPx,es])
  return <>
    {!top && !layers.some(l=>l.tileset?.profile?.backdrop) && <canvas className="play-back" ref={sky} />}
    <canvas className="play-actor" ref={actor} width="16" height="16" style={{width:cellPx,height:cellPx}}/>
    <div className="play-hint" ref={hint}>WASD · ↑ ↓ ← → {top?'':es?' · Espacio para saltar · C cueva':' · Space to jump · C cave'} · R {es?'reiniciar':'reset'} · Esc</div>
  </>
}
