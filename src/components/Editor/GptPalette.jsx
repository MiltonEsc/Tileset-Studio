import {useState} from 'react'
import {useAIModel} from '../../hooks/useAIModel.js'
import {generateText} from '../../core/aiText.js'
import {parseSpec,instructions} from '../../core/artSpec.js'
import {tilesFromDefinition} from '../../core/tilesetDefinition.js'
import {composeNativeSheet} from '../../core/composeSheet.js'
import {BIOME_MAP} from '../../constants/biomes.js'
import {useI18n} from '../../i18n.jsx'

export function GptPalette({onApply,locked,size}){
  const es=useI18n().language==='es'
  const [prompt,setPrompt]=useState('')
  const [draft,setDraft]=useState()
  const {run,loading,error,cancel}=useAIModel()
  async function propose(){
    const next=await run(async signal=>{
      const spec=parseSpec(await generateText({prompt,system:instructions,signal,palette:true}))
      const tiles=tilesFromDefinition({mode:'procedural',...spec},size)
      return {spec,url:composeNativeSheet(tiles,size).toDataURL()}
    })
    if(next)setDraft(next)
  }
  return <div className="ai-panel">
    <textarea className="ai-prompt" value={prompt} disabled={loading} maxLength={1200}
      placeholder={es?'Ej. Bosque esmeralda con sombras frías':'Emerald forest with cool shadows'}
      onChange={e=>{setPrompt(e.target.value);setDraft(null)}} />
    <small>{es?'Solo se envía tu descripción · 1 unidad':'Only your description is sent · 1 unit'}</small>
    <button className="filter-chip on" onClick={loading?cancel:propose} disabled={!prompt.trim()}>
      {loading?(es?'Cancelar':'Cancel'):(es?'Proponer diseño':'Preview design')}
    </button>
    {error&&<small role="alert">{error==='Invalid GPT palette'?(es?'La propuesta no es v\u00e1lida. Vuelve a intentarlo.':'Invalid palette. Please try again.'):error}</small>}
    {draft&&<>
      <img style={{width:'100%',imageRendering:'pixelated'}} src={draft.url} alt={BIOME_MAP[draft.spec.biomeId].label}/>
      <small>{BIOME_MAP[draft.spec.biomeId].label} · {draft.spec.proceduralParams.seed}</small>
      {locked&&<small>{es?'Hay ediciones manuales protegidas.':'Manual edits protected.'}</small>}
      <button className="filter-chip" disabled={locked} onClick={()=>{
        if(window.confirm(es?'¿Reemplazar el diseño actual por esta propuesta?':'Replace current design with this proposal?'))onApply(draft.spec)
      }}>{es?'Aplicar propuesta':'Apply design'}</button>
    </>}
  </div>
}
