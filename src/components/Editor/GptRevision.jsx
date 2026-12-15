import {useEffect,useMemo,useState} from 'react'
import {useAIModel} from '../../hooks/useAIModel.js'
import {generateText} from '../../core/aiText.js'
import {revisionPrompt,revisionDiff,revise} from '../../core/artRevision.js'
import {tilesFromDefinition,applyTileOverrides} from '../../core/tilesetDefinition.js'
import {ScenePreview} from './ScenePreview.jsx'
import {Btn} from '../ui/Btn.jsx'

const labels={
  primary:'Principal',secondary:'Secundario',shadow:'Sombra',highlight:'Luz',border:'Borde',
  vegetation:'Vegetación',height:'Altura',roots:'Raíces',stones:'Piedras',rockSize:'Tamaño de roca',
  intensity:'Contraste',density:'Densidad',variation:'Variación',light:'Dirección',accent:'Acento',
  budget:'Colores',decoration:'Detalle',flowers:'Flores',mushrooms:'Hongos',crystals:'Cristales',
  left:'Izquierda',right:'Derecha',none:'Ninguno',
}
const empty={past:[],future:[],turns:[],draft:null}

export function useRevisions(base,apply,es){
  const [open,setOpen]=useState(false)
  const [prompt,setPrompt]=useState('')
  const [onlyColors,setOnlyColors]=useState(false)
  const [state,setState]=useState({...empty,owner:base})
  const [message,setMessage]=useState('')
  const {run,loading,cancel,error,clearError}=useAIModel()
  const current=state.owner===base?state:empty
  const {past,future,turns,draft}=current
  const changes=draft?revisionDiff(base,draft):[]
  // A different template or manual parameter edit invalidates the chain.
  // Guard the render as well as cancelling any in-flight response.
  useEffect(()=>{
    if(state.owner===base)return
    cancel()
    clearError()
    setState({...empty,owner:base})
    setMessage('')
    setPrompt('')
  },[base,state.owner])

  async function propose(){
    const text=prompt.trim()
    if(!text||loading)return
    setMessage('')
    const target=draft||base
    const previous=[...past.flatMap(e=>e.turns),...turns]
    const next=await run(async signal=>revise(target,await generateText({
      prompt:revisionPrompt(target,text,previous,onlyColors),revision:true,signal,
    }),onlyColors))
    if(!next)return
    if(next===target){
      setMessage(es?'Sin cambios compatibles. Prueba otra indicación.':'No applicable changes. Try another request.')
      return
    }
    const changed=revisionDiff(base,next).length>0
    setState({...current,owner:base,draft:changed?next:null,turns:changed?[...turns,text].slice(-3):[]})
    setPrompt('')
    if(!changed)setMessage(es?'La propuesta coincide con el original.':'The proposal matches the original.')
  }

  function commit(){
    if(!draft||loading)return
    clearError()
    const entry={before:base,after:draft,turns}
    setState({...empty,owner:draft,past:[...past.slice(-9),entry]})
    apply(base,draft)
    setMessage(es?'Cambios aplicados.':'Changes applied.')
    setPrompt('')
  }
  function travel(redo){
    const entry=(redo?future:past).at(-1)
    if(!entry||loading||draft)return
    clearError()
    const next=redo?entry.after:entry.before
    setState({...empty,owner:next,past:redo?[...past,entry]:past.slice(0,-1),
      future:redo?future.slice(0,-1):[...future,entry]})
    apply(base,next)
    setMessage('')
  }
  function discard(){
    cancel()
    clearError()
    setState({...current,owner:base,draft:null,turns:[]})
    setMessage('')
    setPrompt('')
  }
  return {open,setOpen,loading,error,message,prompt,setPrompt,onlyColors,setOnlyColors,
    draft,changes,turns,past,future,propose,cancel,commit,discard,travel}
}

export function RevisionPanel({edit,es,base}){
  const {draft,changes,turns,past,future,loading,error,message}=edit
  const label=value=>es&&Object.hasOwn(labels,value)?labels[value]:value
  const last=turns.at(-1)||past.at(-1)?.turns.at(-1)
  return <div className="revision-panel">
    {last&&<small className="revision-last">{last}</small>}
    <textarea className="ai-prompt" disabled={loading} maxLength={1200} rows={3}
      aria-label={es?'Cambio solicitado':'Requested change'}
      placeholder={es?'Ej. Usa tonos de noche y añade cristales azules':'Use night colors and add blue crystals'}
      value={edit.prompt} onChange={e=>edit.setPrompt(e.target.value)}/>
    <label><input type="checkbox" checked={edit.onlyColors} disabled={loading}
      onChange={e=>edit.setOnlyColors(e.target.checked)}/> {es?'Solo paleta en esta petición':'Palette only for this request'}</label>
    <Btn variant="accentSoft" icon="spark" disabled={!loading&&!edit.prompt.trim()} onClick={loading?edit.cancel:edit.propose}>
      {loading?(es?'Cancelar':'Cancel'):draft?(es?'Refinar propuesta':'Refine proposal'):(es?'Proponer cambios':'Suggest changes')}
    </Btn>
    <small>{es?'1 unidad por petición. Se envían los ajustes y hasta 3 instrucciones anteriores.':'1 unit per request. Sends settings and up to 3 previous instructions.'}</small>
    {error&&<small role="alert">{error==='Invalid revision'?(es?'Respuesta inválida. Vuelve a intentarlo.':'Invalid response. Please retry.'):error}</small>}
    {message&&<small role="status">{message}</small>}
    {draft&&<div className="revision-diff">
      {!base.proceduralParams.art&&draft.proceduralParams.art&&<small>{es?'Activa los ajustes 2.1':'Enables 2.1 settings'}</small>}
      {changes.map(([key,a,b])=><div key={key}><span>{label(key)}</span>
        {String(b).startsWith('#')&&<span className="revision-swatches" aria-hidden="true">
          <i style={{background:a}}/><i style={{background:b}}/>
        </span>}
        <b>{label(a)} → {label(b)}</b></div>)}
    </div>}
    {!draft&&(past.length>0||future.length>0)&&<div className="row-btns">
      <Btn icon="undo" variant="outline" size="sm" disabled={loading||!past.length} onClick={()=>edit.travel(false)}>{es?'Revertir GPT':'Undo GPT'}</Btn>
      <Btn icon="redo" variant="outline" size="sm" disabled={loading||!future.length} onClick={()=>edit.travel(true)}>{es?'Rehacer GPT':'Redo GPT'}</Btn>
    </div>}
  </div>
}

export function RevisionPreview({edit,source,scene,es,active}){
  const {draft}=edit
  const original=useMemo(()=>({...source,frames:null}),[source])
  const proposed=useMemo(()=>{
    if(!draft)return null
    const tiles=tilesFromDefinition({...draft,mode:'procedural'},source.tileSize)
    return {...original,tiles:applyTileOverrides(tiles,source.overrides,source.tileSize)}
  },[original,draft,source])
  const sample=scene.grid.some(Boolean)?scene:{...scene,grid:new Uint8Array(scene.grid.length).fill(1)}
  return <div className="revision-preview">
    {[original,proposed].map((atlas,i)=>atlas&&<figure key={i}>
      <figcaption>{i?(es?'Propuesta':'Proposal'):(es?'Actual':'Current')}</figcaption>
      <ScenePreview source={atlas} scene={sample} interactive={false} active={active} es={es}/>
    </figure>)}
  </div>
}
