import {useEffect,useMemo,useRef,useState} from 'react'
import {computeIndexMap} from '../../core/autotile.js'
import {variantAtlas,visualIndex} from '../../core/tileVariants.js'
import {ANIM_FRAME_MS} from '../../core/tilesetDefinition.js'
import {composeExportSheet} from '../../core/exportSheet.js'
import {BACK_DEFAULT,backAtlas,backGrid} from '../../core/backLayer.js'
import {BackControls} from '../ui/BackControls.jsx'
import {Btn} from '../ui/Btn.jsx'
import {Segmented} from '../ui/Segmented.jsx'

const width=20,height=8
const layouts=[
  ['....................','..####........###...','..####..###...###...','.................###',
   '###.........########','#######..######..###','###########.......##','####...####.......##'],
  ['####################','##....###...###...##','##....###...###...##','###...............##',
   '#####...####....####','##......####......##','##......####......##','####################'],
  Array(height).fill('#'.repeat(width)),
]
const sample=id=>Uint8Array.from(layouts[id].join(''),v=>Number(v==='#'))

export function useScene(){
  const [layout,setLayout]=useState(0)
  const [maps,setMaps]=useState(()=>layouts.map((_,i)=>({grid:sample(i),past:[],future:[]})))
  const [erase,setErase]=useState(false)
  const [lines,setLines]=useState(false)
  const [back,setBack]=useState(null)
  // Follows the layout, not the strokes, so it stays still while painting.
  const behind=useMemo(()=>backGrid(sample(layout),width,height),[layout])
  const replace=next=>setMaps(prev=>prev.map((map,i)=>i===layout?next(map):map))
  const current=maps[layout]
  function record(state,grid,stroke){
    if(state.grid.every((v,i)=>v===grid[i]))return state
    const past=stroke&&state.stroke===stroke?state.past:[...state.past.slice(-49),state.grid]
    return {grid,past,future:[],stroke}
  }
  const reset=()=>replace(state=>record(state,sample(layout)))
  const undo=()=>replace(({past,grid,future,...rest})=>past.length?
    {past:past.slice(0,-1),grid:past.at(-1),future:[...future,grid]}:{past,grid,future,...rest})
  const redo=()=>replace(({past,grid,future,...rest})=>future.length?
    {past:[...past,grid],grid:future.at(-1),future:future.slice(0,-1)}:{past,grid,future,...rest})
  function paint(from,to,value,stroke){
    replace(state=>{
      const result=state.grid.slice()
      const steps=Math.max(1,Math.abs(to.x-from.x),Math.abs(to.y-from.y))
      for(let i=0;i<=steps;i++){
        const x=Math.round(from.x+(to.x-from.x)*i/steps)
        const y=Math.round(from.y+(to.y-from.y)*i/steps)
        result[y*width+x]=value
      }
      return record(state,result,stroke)
    })
  }
  return {back,setBack,behind,grid:current.grid,undo,redo,canUndo:!!current.past.length,canRedo:!!current.future.length,layout,setLayout,erase,setErase,lines,setLines,reset,paint}
}

export function SceneOptions({scene,es}){
  const names=es?['Plataformas','Cavernas','Superficie continua']:['Platforms','Caves','Solid surface']
  return <div className="flow-options">
    <h2 className="panel-title">{es?'Escena de prueba':'Test scene'}</h2>
    <div className="choice-list" role="group" aria-label={es?'Escena':'Scene'}>
      {names.map((name,i)=><button key={name} type="button" aria-pressed={scene.layout===i} onClick={()=>scene.setLayout(i)}>{name}</button>)}
    </div>
    <Segmented full size="sm" value={scene.erase} onChange={scene.setErase} label={es?'Herramienta':'Tool'}
      options={[{value:false,label:es?'Pintar':'Paint',icon:'brush'},{value:true,label:es?'Borrar':'Erase',icon:'eraser'}]}/>
    <div className="row-btns scene-history">
      <Btn size="sm" full icon="undo" variant="outline" disabled={!scene.canUndo} onClick={scene.undo}>{es?'Deshacer':'Undo'}</Btn>
      <Btn size="sm" full icon="redo" variant="outline" disabled={!scene.canRedo} onClick={scene.redo}>{es?'Rehacer':'Redo'}</Btn>
    </div>
    <label className="check"><input type="checkbox" checked={scene.lines} onChange={e=>scene.setLines(e.target.checked)}/> {es?'Mostrar cuadrícula':'Show grid'}</label>
    <label className="check"><input type="checkbox" checked={!!scene.back} onChange={e=>scene.setBack(e.target.checked?{...BACK_DEFAULT,opacity:1}:null)}/> {es?'Ver con fondo':'Show background'}</label>
    {scene.back&&<BackControls back={scene.back} onChange={scene.setBack} es={es}/>}
    <p className="hint">{es?'Los cambios son temporales y se incluyen en el ZIP de la escena.':'Changes are temporary and go into the scene ZIP.'}</p>
    <button type="button" className="text-btn" onClick={scene.reset}>{es?'Restablecer escena':'Reset scene'}</button>
  </div>
}

export function ScenePreview({source,scene,interactive,active,es}){
  const canvas=useRef(null),stroke=useRef(null)
  const atlas=useMemo(()=>variantAtlas(source),[source])
  const planes=useMemo(()=>[
    ...(scene.back?[[backAtlas(atlas,scene.back),computeIndexMap(scene.behind,width,height),scene.back.opacity]]:[]),
    [atlas,computeIndexMap(scene.grid,width,height),1],
  ],[atlas,scene.back,scene.behind,scene.grid])
  useEffect(()=>{
    if(!active||!atlas?.tiles)return
    const ctx=canvas.current.getContext('2d')
    const count=1+(atlas.frames?.length||0)
    const s=atlas.tileSize
    // putImageData overwrites transparency, so each plane is composed apart.
    const plane=document.createElement('canvas')
    plane.width=width*s
    plane.height=height*s
    const paint=plane.getContext('2d')
    let frame=0
    const draw=()=>{
      const n=frame++%count
      ctx.clearRect(0,0,width*s,height*s)
      for(const [art,indices,opacity] of planes){
        const tiles=n?art.frames[n-1]:art.tiles
        paint.clearRect(0,0,width*s,height*s)
        indices.forEach((id,i)=>{
          if(!id)return
          const x=i%width,y=Math.floor(i/width)
          const tile=tiles[visualIndex(art,id,-1,x,y)]
          if(tile)paint.putImageData(tile,x*s,y*s)
        })
        ctx.globalAlpha=opacity
        ctx.drawImage(plane,0,0)
        ctx.globalAlpha=1
      }
      if(interactive&&scene.lines){
        ctx.strokeStyle='#93cef55c'
        for(let x=0;x<width;x++)for(let y=0;y<height;y++)ctx.strokeRect(x*s+.5,y*s+.5,s,s)
      }
    }
    draw()
    if(count>1){
      const timer=setInterval(draw,ANIM_FRAME_MS)
      return ()=>clearInterval(timer)
    }
  },[active,atlas,planes,interactive,scene.lines])
  const point=e=>{
    const rect=e.currentTarget.getBoundingClientRect()
    const cell=(v,n)=>Math.max(0,Math.min(n-1,Math.floor(v*n)))
    return {x:cell((e.clientX-rect.left)/rect.width,width),y:cell((e.clientY-rect.top)/rect.height,height)}
  }
  return <canvas className="flow-scene" ref={canvas} width={width*source.tileSize} height={height*source.tileSize}
    aria-label={es?'Escena de terreno':'Terrain scene'} data-interactive={interactive}
    onContextMenu={e=>interactive&&e.preventDefault()}
    onPointerDown={e=>{
      if(!interactive||!e.isPrimary||![0,2].includes(e.button))return
      e.currentTarget.setPointerCapture(e.pointerId)
      const p=point(e),value=Number(!(scene.erase||e.button===2))
      stroke.current={p,value}
      scene.paint(p,p,value,stroke.current)
    }}
    onPointerMove={e=>{
      if(!interactive||!stroke.current||!e.currentTarget.hasPointerCapture(e.pointerId))return
      const p=point(e),prev=stroke.current.p
      if(p.x===prev.x&&p.y===prev.y)return
      scene.paint(prev,p,stroke.current.value,stroke.current)
      stroke.current.p=p
    }}
    onLostPointerCapture={()=>{stroke.current=null}}/>
}

export function OutputPreview({source,format}){
  const ref=useRef(null)
  useEffect(()=>{
    if(!source.tiles)return
    const sheet=composeExportSheet(source.tiles,source.tileSize,1,source.frames,format)
    ref.current.width=sheet.width
    ref.current.height=sheet.height
    ref.current.getContext('2d').drawImage(sheet,0,0)
  },[source,format])
  return <canvas className="flow-output" ref={ref}/>
}

export function SceneDownload({source,scene,es}){
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState(false)
  const download=async()=>{
    setBusy(true)
    setError(false)
    try{
      const {createPackage}=await import('../../core/levelPackage.js')
      const layer={name:'Terrain',kind:'autotile',visible:true,opacity:1,collision:true,
        grid:scene.grid,manualTiles:new Int16Array(width*height).fill(-1)}
      const atlas=variantAtlas(source)
      const layers=scene.back?[{...layer,name:'Background',collision:false,back:scene.back,opacity:scene.back.opacity,grid:scene.behind},layer]:[layer]
      const level={width,height,layers,placedProps:[]}
      const bytes=await createPackage({level,tileSize:source.tileSize,layerTiles:layers.map(l=>backAtlas(atlas,l.back)),assetsById:{}})
      const a=document.createElement('a')
      a.href=URL.createObjectURL(new Blob([bytes],{type:'application/zip'}))
      a.download='tileset-scene.zip'
      a.click()
      setTimeout(()=>URL.revokeObjectURL(a.href),30000)
    }catch{setError(true)}finally{setBusy(false)}
  }
  return <div className="flow-options">
    <h2 className="panel-title">{es?'Escena de prueba':'Test scene'} · 20 × 8</h2>
    <p className="hint">{es?'Terreno, atlas e importadores para Godot, Unity y Tiled, a escala 1×.':'Terrain, atlas and importers for Godot, Unity and Tiled, at 1×.'}</p>
    <Btn icon="download" variant="outline" full disabled={busy||!source.tiles} onClick={download}>
      {busy?(es?'Preparando…':'Preparing…'):es?'Descargar escena ZIP':'Download scene ZIP'}
    </Btn>
    {error&&<small role="alert">{es?'No se pudo generar el ZIP.':'Could not create ZIP.'}</small>}
  </div>
}
