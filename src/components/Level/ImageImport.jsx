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
  const cell=e=>{
    const r=e.currentTarget.getBoundingClientRect()
    return [Math.min(cols-1,Math.max(0,Math.floor((e.clientX-r.left)*w/r.width/size))),
      Math.min(rows-1,Math.max(0,Math.floor((e.clientY-r.top)*h/r.height/size)))]
  }
  const rect=e=>{
    const [a,b]=origin.current,[u,v]=cell(e)
    return {x:Math.min(a,u),y:Math.min(b,v),cols:1+Math.abs(a-u),rows:1+Math.abs(b-v)}
  }
  const finish=e=>{
    if(!origin.current)return
    const area=rect(e)
    origin.current=null
    setPending(null)
    const {x,y,cols:c,rows:r}=area
    if(regions.length>=16||c*r>100||regions.some(q=>q.x<x+c&&q.x+q.cols>x&&q.y<y+r&&q.y+q.rows>y)){
      setError(es?'Selecciona hasta 16 zonas sin solapar, de 100 celdas como máximo.':'Select up to 16 non-overlapping areas of up to 100 cells each.')
      return
    }
    setError('')
    setRegions([...regions,{...area,label:'Prop '+(regions.length+1)}])
  }
  const submit=async()=>{
    setBusy(true)
    try{
      const image=await createImageBitmap(file)
      const canvas=document.createElement('canvas')
      canvas.width=w;canvas.height=h
      const ctx=canvas.getContext('2d')
      ctx.drawImage(image,0,0)
      image.close()
      const pixels=bytesToBase64(ctx.getImageData(0,0,w,h).data)
      const source={name:name.trim(),width:w,height:h,pixels,regions,surfaces}
      const bundle=imageLevel(source,size)
      await save({bundle,request:{source,size,requestId:crypto.randomUUID()}})
    }catch{
      setError(es?'No se pudo dividir la imagen. Deja parte del mapa sin seleccionar.':'Unable to slice the image. Leave part of the map unselected.')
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
        if(e.button!==0||!e.isPrimary)return
        e.currentTarget.setPointerCapture(e.pointerId)
        origin.current=cell(e);setPending(rect(e))
      }}
      onPointerMove={e=>{if(origin.current)setPending(rect(e))}}
      onPointerUp={finish} onPointerCancel={()=>{origin.current=null;setPending(null)}}>
      <img alt="" draggable={false} src={'data:image/png;base64,'+reference.png}/>
      {[...regions,pending].map((r,i)=>r&&<span key={i} style={{
        left:100*r.x*size/w+'%',top:100*r.y*size/h+'%',
        width:100*r.cols*size/w+'%',height:100*r.rows*size/h+'%'}}>{i+1}</span>)}
    </div>
    <small>{es?'Arrastra para separar props opcionales. Cada recorte incluye el fondo de su rectángulo. Al moverlo queda un hueco.':'Drag to separate optional props. Each rectangle includes its background. Moving it leaves a gap.'}</small>
    {regions.map((r,i)=><div key={i} className="scene-actions">
      <input className="text-input" aria-label={'Prop '+(i+1)} value={r.label} maxLength={64}
        onChange={e=>setRegions(regions.map((q,j)=>i===j?{...q,label:e.target.value}:q))}/>
      <span>{r.cols} × {r.rows}</span>
      <button className="gen-mini-btn" onClick={()=>setRegions(regions.filter((_,j)=>j!==i))}>{es?'Quitar zona':'Remove area'}</button>
    </div>)}
    <label className="scene-originals"><input type="checkbox" checked={surfaces} onChange={e=>setSurfaces(e.target.checked)}/>
      {es?'Detectar plataformas en una capa de colisiones editable':'Estimate platforms on an editable collision layer'}</label>
    {!fits(size)&&<p role="alert">{es?'Imagen demasiado grande. Máximo 4 megapíxeles, 4096 px por lado y 1728 celdas.':'Image too large. Up to 4 megapixels, 4096 px per side and 1728 cells.'}</p>}
    {error&&<p role="alert">{error}</p>}
    <Btn variant="primary" full disabled={busy||!name.trim()||!fits(size)} onClick={submit}>
      {es?'Importar y guardar':'Import and save'} · {cols} × {rows}
    </Btn>
  </>
}
