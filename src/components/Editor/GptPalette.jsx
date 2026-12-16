import {useState} from 'react'
import {useAIModel} from '../../hooks/useAIModel.js'
import {generateText} from '../../core/aiText.js'
import {parsePlatformSpec} from '../../core/artSpec.js'
import {tilesFromDefinition} from '../../core/tilesetDefinition.js'
import {computeIndexMap} from '../../core/autotile.js'
import {variantAtlas,visualIndex} from '../../core/tileVariants.js'
import {BIOME_MAP} from '../../constants/biomes.js'
import {useI18n} from '../../i18n.jsx'

function preview(tiles,size){
  const atlas=variantAtlas({tiles,tileSize:size})
  const grid=Uint8Array.from('01110011011111111111111111000111',Number)
  const canvas=document.createElement('canvas')
  canvas.width=8*size
  canvas.height=4*size
  const ctx=canvas.getContext('2d')
  computeIndexMap(grid,8,4).forEach((id,i)=>{
    const x=i%8,y=Math.floor(i/8)
    ctx.putImageData(atlas.tiles[visualIndex(atlas,id,-1,x,y)],x*size,y*size)
  })
  return canvas.toDataURL()
}

export function GptPalette({onApply,locked,size}){
  const es=useI18n().language==='es'
  const [prompt,setPrompt]=useState('')
  const [draft,setDraft]=useState()
  const {run,loading,error,cancel}=useAIModel()
  async function propose(){
    const next=await run(async signal=>{
      // Side-view platform design: the model only chooses colours, materials and
      // art direction; the procedural engine draws every tile.
      const spec=parsePlatformSpec(await generateText({prompt,signal,platform:true}))
      const tiles=tilesFromDefinition({mode:'procedural',...spec},size)
      return {spec,url:preview(tiles,size)}
    })
    if(next)setDraft(next)
  }
  return <div className="ai-panel">
    <textarea className="ai-prompt" value={prompt} disabled={loading} maxLength={1200}
      placeholder={es?'Ej. Césped verde con flores amarillas sobre tierra con ladrillos':'Green grass with yellow flowers over brick earth'}
      onChange={e=>{setPrompt(e.target.value);setDraft(null)}} />
    <small>{es?'Solo se envía tu descripción · 1 unidad':'Only your description is sent · 1 unit'}</small>
    <button className="filter-chip on" onClick={loading?cancel:propose} disabled={!prompt.trim()}>
      {loading?(es?'Cancelar':'Cancel'):(es?'Proponer diseño':'Preview design')}
    </button>
    {error&&<small role="alert">{error==='Invalid GPT palette'?(es?'La propuesta no es v\u00e1lida. Vuelve a intentarlo.':'Invalid palette. Please try again.'):error}</small>}
    {draft&&<>
      <img style={{width:'100%',imageRendering:'pixelated'}} src={draft.url} alt={BIOME_MAP[draft.spec.biomeId].label}/>
      <small>{draft.spec.label||BIOME_MAP[draft.spec.biomeId].label} · {draft.spec.proceduralParams.layered?.body||''} · {draft.spec.proceduralParams.seed}</small>
      {draft.spec.proceduralParams.art&&<small>
        {es?'Hasta':'Up to'} {draft.spec.proceduralParams.art.budget} {es?'colores':'colors'} &middot;
        {es?' Variación':' Variation'} {draft.spec.proceduralParams.art.variation}%
      </small>}
      {locked&&<small>{es?'Hay ediciones manuales protegidas.':'Manual edits protected.'}</small>}
      <button className="filter-chip" disabled={locked} onClick={()=>{
        if(window.confirm(es?'¿Reemplazar el diseño actual por esta propuesta?':'Replace current design with this proposal?'))onApply(draft.spec)
      }}>{es?'Aplicar propuesta':'Apply design'}</button>
    </>}
  </div>
}
