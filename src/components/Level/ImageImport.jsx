import {separateObject} from '../../core/objectMask.js'
import {useRef,useState} from 'react'
import {Btn} from '../ui/Btn.jsx'
import {bytesToBase64} from '../../lib/serialize.js'
import {imageLevel} from '../../core/imageLevel.js'

export function ImageImport({reference,es,save}){
  const {originalWidth:w,originalHeight:h,file}=reference
  const [name,setName]=useState(file.name.replace(/\.[^.]+$/,'').slice(0,80))
  const [size,setSize]=useState(64)
  const [surfaces,setSurfaces]=useState(true)
  const [regions,setRegions]=useState([])
  const [pending,setPending]=useState(null)
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const origin=useRef(null)
  const cols=Math.ceil(w/size),rows=Math.ceil(h/size)
  const fits=s=>w*h<=4194304&&Math.max(w,h)<=4096&&Math.ceil(w/s)*Math.ceil(h/s)<=1728
  const [view,setView]=useState('original')
  const [segmented,setSegmented]=useState(true)
  const preview=useRef(null)
  const point=e=>{
    const r=e.currentTarget.getBoundingClientRect()
    return [Math.min(w-1,Math.max(0,Math.floor((e.clientX-r.left)*w/r.width))),
      Math.min(h-1,Math.max(0,Math.floor((e.clientY-r.top)*h/r.height)))]
  }
  const rect=e=>{
    const [a,b]=origin.current,[u,v]=point(e)
    const left=Math.min(a,u),top=Math.min(b,v)
    const x=Math.floor(left/size),y=Math.floor(top/size)
    const cols=1+Math.floor(Math.max(a,u)/size)-x,rows=1+Math.floor(Math.max(b,v)/size)-y
    const box=segmented?[left-x*size,top-y*size,1+Math.abs(u-a),1+Math.abs(v-b)]:undefined
    return {x,y,cols,rows,box}
  }
  const finish=e=>{
    if(!origin.current)return
    const area=rect(e)
    origin.current=null
    setPending(null)
    const {x,y,cols:c,rows:r}=area
    if(area.box?.slice(2).some(v=>v<3))return
    if(regions.length>=16||c*r>100||regions.some(q=>q.x<x+c&&q.x+q.cols>x&&q.y<y+r&&q.y+q.rows>y)){
      setError(es?'Selecciona hasta 16 zonas sin solapar, de 100 celdas como máximo.':'Select up to 16 non-overlapping areas of up to 100 cells each.')
      return
    }
    setError('')
    setRegions([...regions,{...area,label:'Prop '+(regions.length+1)}])
  }
  const submit=async(mode)=>{
    if(!fits(size))return
    setError('')
    setBusy(true)
    try{
      const image=await createImageBitmap(file)
      const canvas=document.createElement('canvas')
      canvas.width=w;canvas.height=h
      const ctx=canvas.getContext('2d')
      ctx.drawImage(image,0,0)
      image.close()
      const frame=ctx.getImageData(0,0,w,h)
      if(mode){
        const target=preview.current.getContext('2d')
        target.clearRect(0,0,w,h)
        for(const r of regions){
          const sprite=separateObject(frame.data,w,h,r,size)
          target.putImageData(new ImageData(new Uint8ClampedArray(sprite.buffer),r.cols*size),r.x*size,r.y*size)
        }
        if(mode==='background')target.putImageData(frame,0,0)
        setView(mode)
        setBusy(false)
        return
      }
      const pixels=bytesToBase64(frame.data)
      const source={name:name.trim(),width:w,height:h,pixels,regions,surfaces,segmented}
      const bundle=imageLevel(source,size)
      await save({bundle,request:{source,size,requestId:crypto.randomUUID()}})
    }catch(err){
      setView('original')
      if(err.message==='NO_OUTLINE')setError(es?'Sin contorno claro. Ampl\u00eda la zona o ajusta el contraste.':'No clear outline. Expand the area or adjust contrast.')
      else setError(es?'No se pudo dividir la imagen. Deja parte del mapa sin seleccionar.':'Unable to slice the image. Leave part of the map unselected.')
      setBusy(false)
    }
  }
  return <>
    <div className="scene-actions">
      <input className="text-input" aria-label={es?'Nombre del nivel':'Level name'} maxLength={80} value={name} onChange={e=>setName(e.target.value)}/>
      <span>{w} × {h} px</span>
      <select className="text-input" aria-label={es?'Tamaño de celda':'Cell size'} value={size}
        onChange={e=>{setSize(+e.target.value);setRegions([]);setError('')}} disabled={!!regions.length}>
        {[32,64].map(s=><option key={s} disabled={!fits(s)} value={s}>{s} px</option>)}
      </select>
    </div>
    <div className="image-cut" style={{aspectRatio:w+'/'+h}}
      onPointerDown={e=>{
        if(view!=='original'||busy||e.button!==0||!e.isPrimary)return
        e.currentTarget.setPointerCapture(e.pointerId)
        origin.current=point(e);setPending(rect(e))
      }}
      onPointerMove={e=>{if(origin.current)setPending(rect(e))}}
      onPointerUp={finish} onPointerCancel={()=>{origin.current=null;setPending(null)}}>
      <img alt="" draggable={false} src={'data:image/png;base64,'+reference.png}/>
      {regions.length>0&&<canvas data-view={view} width={w} height={h} ref={preview} hidden={view==='original'}
        style={{position:'absolute',inset:0,width:'100%',height:'100%',background:'#212432',cursor:'default'}}/>}
      {view==='original'&&[...regions,pending].map((r,i)=>r&&<span key={i} style={{
        left:100*(r.x*size+(r.box?.[0]??0))/w+'%',top:100*(r.y*size+(r.box?.[1]??0))/h+'%',
        width:100*(r.box?.[2]??r.cols*size)/w+'%',height:100*(r.box?.[3]??r.rows*size)/h+'%'}}>{i+1}</span>)}
    </div>
    <label className="scene-originals"><input type="checkbox" checked={segmented} disabled={busy||!!regions.length}
      onChange={e=>setSegmented(e.target.checked)}/>
      {es?'Separar siluetas y reconstruir el fondo':'Separate silhouettes and rebuild background'}</label>
    <small>{segmented
      ?(es?'Arrastra alrededor de cada objeto dejando un margen. El fondo oculto se estima con los colores cercanos.':'Drag around each object with a margin. Hidden background is estimated from nearby colors.')
      :(es?'El recorte rectangular deja un hueco al moverlo.':'Moving a rectangular cutout leaves a gap.')}</small>
    {segmented&&regions.length>0&&<div className="scene-actions">
      {['original','objects','background'].map((key,i)=><button key={key} className="gen-mini-btn"
        disabled={busy||!fits(size)||view===key} onClick={()=>key==='original'?setView(key):submit(key)}>
        {(es?['Original','Solo objetos','Fondo reconstruido']:['Original','Objects only','Rebuilt background'])[i]}
      </button>)}
    </div>}
    {regions.map((r,i)=><div key={i} className="scene-actions">
      <input className="text-input" aria-label={'Prop '+(i+1)} value={r.label} maxLength={64}
        onChange={e=>setRegions(regions.map((q,j)=>i===j?{...q,label:e.target.value}:q))}/>
      {segmented&&<label>{es?'Contraste':'Contrast'} <input type="range" min="4" max="96" value={r.threshold??16}
        disabled={busy} onChange={e=>{
          setView('original')
          setRegions(regions.map((q,j)=>i===j?{...q,threshold:+e.target.value}:q))
        }}/>{r.threshold??16}</label>}
      <span>{r.cols} × {r.rows}</span>
      <button className="gen-mini-btn" disabled={busy} onClick={()=>{setView('original');setRegions(regions.filter((_,j)=>j!==i))}}>{es?'Quitar zona':'Remove area'}</button>
    </div>)}
    <label className="scene-originals"><input type="checkbox" checked={surfaces} onChange={e=>setSurfaces(e.target.checked)}/>
      {es?'Detectar plataformas en una capa de colisiones editable':'Estimate platforms on an editable collision layer'}</label>
    {!fits(size)&&<p role="alert">{es?'Imagen demasiado grande. Máximo 4 megapíxeles, 4096 px por lado y 1728 celdas.':'Image too large. Up to 4 megapixels, 4096 px per side and 1728 cells.'}</p>}
    {error&&<p role="alert">{error}</p>}
    <Btn variant="primary" full disabled={busy||!name.trim()||!fits(size)} onClick={()=>submit()}>
      {es?'Importar y guardar':'Import and save'} · {cols} × {rows}
    </Btn>
  </>
}
