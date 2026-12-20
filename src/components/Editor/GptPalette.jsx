import {useMemo,useState} from 'react'
import {useAIModel} from '../../hooks/useAIModel.js'
import {generateText} from '../../core/aiText.js'
import {parsePlatformSpec} from '../../core/artSpec.js'
import {sheetFromSpec,specFromSheet,sheetIssues,applyLocks,COLOR_KEYS,DECORATIONS} from '../../core/platformSheet.js'
import {BODY_MATERIALS} from '../../constants/platformMaterials.js'
import {tilesFromDefinition} from '../../core/tilesetDefinition.js'
import {computeIndexMap} from '../../core/autotile.js'
import {variantAtlas,visualIndex} from '../../core/tileVariants.js'
import {ColorRow} from '../ui/ColorRow.jsx'
import {Btn} from '../ui/Btn.jsx'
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

const BODY_ES={dirt:'Tierra',stone:'Roca',cobble:'Adoquín',brick:'Ladrillo',sand:'Arena',sandpebble:'Arena con guijarros',
  snow:'Nieve',ice:'Hielo',lava:'Roca volcánica',mud:'Barro',ash:'Ceniza',gravel:'Grava'}
const DECO_ES={none:'Ninguna',flowers:'Flores',mushrooms:'Setas',crystals:'Cristales'}
const COLOR_ES={primary:'Principal',secondary:'Secundario',border:'Borde',highlight:'Luz',shadow:'Sombra'}

// One sheet row: a label, its control, and a lock that keeps the value when GPT proposes again.
function Field({label,locked,onLock,es,children}){
  return <div className="sheet-field">
    <div className="sheet-head">
      <span className="field-label">{label}</span>
      {onLock&&<button type="button" className={`sheet-lock${locked?' on':''}`} aria-pressed={!!locked} onClick={onLock} aria-label={(es?'Fijar ':'Lock ')+label}
        title={es?'Un campo fijo no cambia al pedir otra propuesta':'A locked field keeps its value on new proposals'}>
        {locked?(es?'Fijo':'Locked'):(es?'Fijar':'Lock')}</button>}
    </div>
    {children}
  </div>
}

export function GptPalette({onApply,locked,size}){
  const es=useI18n().language==='es'
  const [prompt,setPrompt]=useState('')
  const [sheet,setSheet]=useState(null)
  const [locks,setLocks]=useState({})
  const {run,loading,error,cancel}=useAIModel()
  async function propose(){
    const next=await run(async signal=>sheetFromSpec(parsePlatformSpec(await generateText({prompt,signal,platform:true}))))
    if(next)setSheet(cur=>applyLocks(next,cur,locks))
  }
  const set=(k,v)=>setSheet(s=>({...s,[k]:v}))
  const setColor=(k,c,v)=>setSheet(s=>({...s,[k]:{...s[k],[c]:v}}))
  const lock=k=>()=>setLocks(l=>({...l,[k]:!l[k]}))
  const issues=sheet?sheetIssues(sheet):[]
  // Rendering is local and deterministic: the same sheet always draws the same tiles.
  const url=useMemo(()=>{
    if(!sheet||sheetIssues(sheet).length)return null
    return preview(tilesFromDefinition({mode:'procedural',...specFromSheet(sheet)},size),size)
  },[sheet,size])
  const palette=(k,label)=><Field label={label} locked={locks[k]} onLock={lock(k)} es={es}>
    {COLOR_KEYS.map(c=><ColorRow key={c} label={es?COLOR_ES[c]:c} value={sheet[k][c]} onChange={v=>setColor(k,c,v)}/>)}
  </Field>
  return <div className="ai-panel">
    <textarea className="ai-prompt" rows={4} aria-label={es?'Descripción del tileset':'Tileset description'} value={prompt} disabled={loading} maxLength={1200}
      placeholder={es?'Ej. Césped verde con flores amarillas sobre tierra con ladrillos':'Green grass with yellow flowers over brick earth'}
      onChange={e=>setPrompt(e.target.value)} />
    <Btn full variant={loading?'outline':sheet?'outline':'primary'} onClick={loading?cancel:propose} disabled={!prompt.trim()}>
      {loading?(es?'Cancelar':'Cancel'):sheet?(es?'Proponer otra vez · 1 unidad':'Propose again · 1 unit'):(es?'Proponer diseño · 1 unidad':'Propose design · 1 unit')}
    </Btn>
    {loading&&<p className="hint" role="status">{es?'GPT está preparando la propuesta…':'GPT is working on the proposal…'}</p>}
    {!sheet&&!loading&&<p className="hint">{es?'Verás la propuesta y podrás cambiarla antes de aplicarla.':'You will see the proposal and can change it before applying.'}</p>}
    {error&&<small role="alert">{error==='Invalid GPT palette'?(es?'La propuesta no es válida. Vuelve a intentarlo.':'Invalid proposal. Please try again.'):error}</small>}
    {sheet&&<div className="platform-sheet">
      {url&&<img style={{width:'100%',imageRendering:'pixelated'}} src={url} alt={sheet.name}/>}
      {issues.length>0&&<small role="alert">{es?'Revisa: ':'Check: '}{issues.join(', ')}</small>}
      <Field label={es?'Nombre':'Name'} es={es}>
        <input className="text-input" value={sheet.name} maxLength={40} onChange={e=>set('name',e.target.value)}/>
      </Field>
      <Field label={es?'Material del cuerpo':'Body material'} locked={locks.body} onLock={lock('body')} es={es}>
        <select className="text-input" value={sheet.body} onChange={e=>set('body',e.target.value)}>
          {BODY_MATERIALS.map(m=><option key={m} value={m}>{es?BODY_ES[m]:m}</option>)}
        </select>
      </Field>
      <Field label={es?'Cubierta superior':'Top cover'} locked={locks.cover} onLock={lock('cover')} es={es}>
        <label className="ai-check"><input type="checkbox" checked={sheet.cover} onChange={e=>set('cover',e.target.checked)}/>
          {es?'Con cubierta (césped, nieve, arena…)':'With cover (grass, snow, sand…)'}</label>
      </Field>
      {sheet.cover&&palette('coverColors',es?'Colores de la cubierta':'Cover colours')}
      {palette('bodyColors',es?'Colores del cuerpo':'Body colours')}
      {sheet.cover&&<>
        <Field label={`${es?'Vegetación':'Vegetation'} · ${sheet.vegetation}`} locked={locks.vegetation} onLock={lock('vegetation')} es={es}>
          <input type="range" className="slider" min="0" max="100" value={sheet.vegetation} onChange={e=>set('vegetation',+e.target.value)}/>
        </Field>
        <Field label={`${es?'Grosor de la cubierta':'Cover thickness'} · ${sheet.height}`} locked={locks.height} onLock={lock('height')} es={es}>
          <input type="range" className="slider" min="0" max="100" value={sheet.height} onChange={e=>set('height',+e.target.value)}/>
        </Field>
        <Field label={es?'Decoración':'Decoration'} locked={locks.decoration} onLock={lock('decoration')} es={es}>
          <select className="text-input" value={sheet.decoration} onChange={e=>set('decoration',e.target.value)}>
            {DECORATIONS.map(d=><option key={d} value={d}>{es?DECO_ES[d]:d}</option>)}
          </select>
          {sheet.decoration!=='none'&&<ColorRow label={es?'Color':'Colour'} value={sheet.accent} onChange={v=>set('accent',v)}/>}
        </Field>
      </>}
      <Field label={es?'Semilla':'Seed'} locked={locks.seed} onLock={lock('seed')} es={es}>
        <div className="sheet-seed">
          <input className="text-input" type="number" value={sheet.seed} onChange={e=>set('seed',Number(e.target.value)>>>0)}/>
          <button type="button" className="filter-chip" onClick={()=>set('seed',(Math.random()*4294967296)>>>0)}>{es?'Otra':'Reroll'}</button>
        </div>
      </Field>
      {locked&&<small>{es?'Hay ediciones manuales protegidas.':'Manual edits protected.'}</small>}
      <Btn full variant="primary" disabled={locked||issues.length>0} onClick={()=>{
        if(window.confirm(es?'¿Reemplazar el diseño actual por esta ficha?':'Replace the current design with this sheet?'))onApply(specFromSheet(sheet))
      }}>{es?'Usar este diseño':'Use this design'}</Btn>
    </div>}
  </div>
}
