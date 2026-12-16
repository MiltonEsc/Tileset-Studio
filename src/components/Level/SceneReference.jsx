import {useRef} from 'react'

export function SceneReference({es,value,mode,setMode,read,busy,disabled,error}){
  const file=useRef(null)
  return <div className="scene-reference">
    <input ref={file} type="file" hidden accept="image/png,image/jpeg,image/webp"
      disabled={busy||disabled} onChange={e=>{
        const f=e.currentTarget.files?.[0]
        e.currentTarget.value=''
        if(f)read(f)
      }}/>
    {value?<div className="reference-card">
      <img alt={es?'Referencia':'Reference'} src={'data:image/png;base64,'+value.png}/>
      <div>
        <label>{es?'Usar referencia para':'Reference mode'}
          <select className="text-input" disabled={disabled} value={mode} onChange={e=>setMode(e.target.value)}>
            <option value="layout">{es?'Composición y estilo':'Layout and style'}</option>
            <option value="palette">{es?'Solo paleta':'Palette only'}</option>
          </select>
        </label>
        <div className="reference-swatches">{value.colors.map(c=><span key={c} title={c} style={{background:c}}/>)}</div>
      </div>
      <button className="gen-mini-btn" disabled={disabled} onClick={()=>read(null)}>{es?'Quitar':'Remove'}</button>
    </div>:<div className="scene-actions">
      <button className="gen-mini-btn" disabled={busy||disabled} onClick={()=>file.current.click()}>
        {busy?'…':es?'+ Imagen de referencia':'+ Reference image'}
      </button>
      <small>PNG, JPG, WebP · 12 MB</small>
    </div>}
    {value&&<small>{mode==='layout'?
      (es?'Al generar se envían a OpenAI la imagen reducida, la paleta y el texto.':'Generation sends the resized image, palette and text to OpenAI.'):
      (es?'Solo se envían a OpenAI los colores y el texto. La imagen se queda en tu navegador.':'Only colors and text go to OpenAI. The image stays in your browser.')}</small>}
    {error&&<p role="alert">{es?'Usa una imagen PNG, JPG o WebP válida de hasta 12 MB.':'Choose a valid PNG, JPG or WebP up to 12 MB.'}</p>}
  </div>
}
