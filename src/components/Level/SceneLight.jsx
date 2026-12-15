import { useEffect, useRef } from 'react'
import { ANIM_FRAME_MS } from '../../core/tilesetDefinition.js'
import { pickVariant } from '../../core/tileVariants.js'

export const defaultEffects = {lighting:false,hour:21,water:true,economy:false}

export function LightControls({profile,apply,es,disabled}) {
  const options={...defaultEffects,...profile.effects}
  const update=patch=>apply({...profile,effects:{...options,...patch}})
  return <fieldset className="motifs light-options" disabled={disabled}>
    <label>{es?'Iluminación':'Lighting'}
      <input type="checkbox" checked={options.lighting} onChange={e=>update({lighting:e.target.checked})}/>
    </label>
    {options.lighting && <>
      <label>{es?'Hora':'Hour'}
        <input type="range" min="0" max="23" value={options.hour} onChange={e=>update({hour:+e.target.value})}/>
        <output>{options.hour}h</output>
      </label>
      <label>{es?'Reflejos':'Ripples'}
        <input type="checkbox" checked={options.water} onChange={e=>update({water:e.target.checked})}/>
      </label>
      <label>{es?'Económico':'Economy'}
        <input type="checkbox" checked={options.economy} onChange={e=>update({economy:e.target.checked})}/>
      </label>
      <small>{es?'Luz y reflejos solo en editor y prueba. El JSON guarda los ajustes. PNG y motores usan la imagen base.':
        'Light and ripples appear in editor and playtest only. JSON stores settings. PNG and engines use base art.'}</small>
    </>}
  </fieldset>
}

export function SceneLight({effects,layers,placedProps,width,height}) {
  const ref=useRef(null)
  useEffect(()=>{
    const canvas=ref.current
    const s=Math.min(12,2048/Math.max(width,height))
    canvas.width=Math.round(width*s)
    canvas.height=Math.round(height*s)
    const ctx=canvas.getContext('2d')
    const darkness=(1+Math.cos(effects.hour*Math.PI/12))/2
    ctx.fillStyle='rgba(10,17,66,'+(darkness*.77)+')'
    ctx.fillRect(0,0,canvas.width,canvas.height)
    const lamps=placedProps.filter(p=>p.assetId==='studio.v1.lamp')
    const lights=lamps.map(p=>[p.x+.5,p.y+.55])
    if(!lights.length) lights.push([width*.25,height*.44],[width*.73,height*.52])
    for (const [x,y] of lights) {
      const glow=ctx.createRadialGradient(x*s,y*s,0,x*s,y*s,s*5.6)
      glow.addColorStop(0,'rgba(255,218,96,'+darkness+')')
      glow.addColorStop(.5,'rgba(255,175,61,'+darkness*.5+')')
      glow.addColorStop(1,'rgba(255,162,39,0)')
      ctx.globalCompositeOperation='destination-out'
      ctx.fillStyle=glow
      ctx.fillRect((x-6)*s,(y-6)*s,12*s,12*s)
      ctx.globalCompositeOperation='source-over'
      ctx.globalAlpha=.48
      ctx.fillRect((x-6)*s,(y-6)*s,12*s,12*s)
      ctx.globalAlpha=1
      if(lamps.length) {
        ctx.fillStyle='#ffedab'
        ctx.fillRect(Math.round((x-.12)*s),Math.round((y-.14)*s),Math.ceil(.24*s),Math.ceil(.3*s))
      }
    }
    if(!effects.water) return
    const water=[]
    layers.forEach(l=>{
      if(l.visible===false || !(l.grid instanceof Uint16Array)) return
      l.grid.forEach((id,i)=>{
        if(id===4 && pickVariant(i,7,4)===0) water.push(i)
      })
    })
    if(!water.length) return
    const still=document.createElement('canvas')
    still.width=canvas.width; still.height=canvas.height
    still.getContext('2d').drawImage(canvas,0,0)
    let frame=0
    function ripple(){
      ctx.clearRect(0,0,canvas.width,canvas.height)
      ctx.drawImage(still,0,0)
      ctx.fillStyle='#aef8ff99'
      for(const i of water) {
        const phase=(frame+pickVariant(i,14,8))%8
        if(phase>4) continue
        const x=i%width,y=Math.floor(i/width)
        ctx.fillRect(Math.round(s*(x+.18+phase*.06)),Math.round(s*(y+.5)),1+Math.min(phase,4-phase)*2,1)
      }
      canvas.dataset.frame=String(frame)
      frame=(frame+1)%8
    }
    ripple()
    const timer=setInterval(ripple,ANIM_FRAME_MS)
    return ()=>clearInterval(timer)
  },[effects,layers,placedProps,width,height])
  return <canvas ref={ref} className="scene-light" aria-hidden="true"/>
}
