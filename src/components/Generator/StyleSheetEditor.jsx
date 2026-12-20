import {useRef,useState} from 'react'
import {Icon} from '../ui/Icon.jsx'
import {STYLE_FIELDS,readStyle} from '../../core/styleSheet.js'

const KEY='tileset_styles'
const load=()=>{try{const v=JSON.parse(localStorage.getItem(KEY));return Array.isArray(v)?v.filter(s=>typeof s?.name==='string'):[]}catch{return []}}

const LABELS={
  pixels:['Píxeles por tile','Pixels per tile'],outline:['Contorno','Outline'],corners:['Esquinas','Corners'],edge:['Lados','Sides'],
  colors:['Colores por material','Colours per material'],shading:['Sombreado','Shading'],shapes:['Formas','Shapes'],
  saturation:['Color','Colour'],cover:['Capa superior','Top cover'],coverEdge:['Borde de la capa','Cover edge'],
}
const VALUES={
  none:['Sin contorno','None'],thin:['Fino','Thin'],thick:['Grueso','Thick'],square:['Rectas','Square'],rounded:['Redondeadas','Rounded'],
  straight:['Recto','Straight'],rough:['Irregular','Rough'],flat:['Plano, sin luz','Flat'],cel:['Cartoon, 2 o 3 tonos','Cel, 2 or 3 tones'],
  soft:['Suave, con degradado','Soft ramps'],large:['Pocas y grandes','Few and large'],mixed:['Mezcladas','Mixed'],small:['Muchas y pequeñas','Many and small'],
  muted:['Apagado','Muted'],natural:['Natural','Natural'],vivid:['Vivo','Vivid'],wavy:['Ondulado','Wavy'],
  dripping:['Goterones','Dripping'],tufted:['Con mechones','Tufted'],
  16:['16 (grueso)','16 (chunky)'],32:['32 (fino)','32 (fine)'],
}

// Styles the user kept, as chips. Picking one needs no image and no analysis.
export function SavedStyles({es,onPick,version,disabled}){
  const [,refresh]=useState(0)
  const styles=load(version)
  if(!styles.length)return null
  const remove=name=>{
    if(!window.confirm(es?`¿Borrar el estilo "${name}"?`:`Delete style "${name}"?`))return
    localStorage.setItem(KEY,JSON.stringify(load().filter(s=>s.name!==name)))
    refresh(n=>n+1)
  }
  return <div className="style-saved">
    <span className="field-label">{es?'Mis estilos':'My styles'}</span>
    {styles.map(s=><span key={s.name} className="style-chip">
      <button type="button" className="filter-chip" disabled={disabled} onClick={()=>onPick(readStyle(s.sheet),s.name)}>{s.name}</button>
      <button type="button" className="icon-btn danger" disabled={disabled} aria-label={(es?'Borrar ':'Delete ')+s.name} title={es?'Borrar':'Delete'} onClick={()=>remove(s.name)}><Icon name="trash" size={14}/></button>
    </span>)}
  </div>
}

const ROWS=Object.entries(STYLE_FIELDS)
function StyleRows({sheet,onSet,disabled,es,rows=ROWS}){
  const t=pair=>pair[es?0:1]
  return rows.map(([k,list])=><label key={k} className="style-row">
    <span>{t(LABELS[k])}</span>
    <select className="text-input" value={sheet[k]} disabled={disabled} onChange={e=>onSet(k,typeof list[0]==='number'?+e.target.value:e.target.value)}>
      {list.map(v=><option key={v} value={v}>{k==='colors'?v:t(VALUES[v])}</option>)}
    </select>
  </label>)
}

// Drawing style of the open AI platform tileset. Nothing is generated: the
// drawing it already has is composed again, so every change is instant and free.
export function TilesetStyle({definition,edited,onApply,es}){
  const origin=useRef(null),{overrides:_,...own}=definition
  const sheet=readStyle(definition.styleSheet||{})
  const apply=async next=>{
    if(edited&&!window.confirm(es?'Se perderán los retoques hechos a mano. ¿Continuar?':'Hand edits will be lost. Continue?'))return
    const {restyle}=await import('../../core/aiPlatformTileset.js')
    // Always from the first drawing, so going from 32 to 16 pixels and back loses nothing.
    const from=origin.current?.sheet===definition.styleSheet&&origin.current?.def.bodyPixels===definition.bodyPixels?origin.current.def:own
    origin.current={def:from,sheet:next}
    onApply(restyle(from,next))
  }
  return <div className="style-sheet">
    <small className="hint">{es?'Cambia cómo se dibuja este tileset. Es al momento y no gasta unidades.':'Change how this tileset is drawn. Instant, no units used.'}</small>
    <SavedStyles es={es} onPick={apply}/>
    <StyleRows es={es} sheet={sheet} rows={ROWS.filter(([k])=>k!=='saturation')} onSet={(k,v)=>apply({...sheet,[k]:v})}/>
  </div>
}

export function StyleSheetEditor({sheet,name='',onChange,onSaved,onRemove,disabled,es}){
  const [title,setTitle]=useState(name)
  const set=(k,v)=>onChange({...sheet,[k]:v})
  const save=()=>{
    const next={name:title.trim().slice(0,40),sheet}
    try{localStorage.setItem(KEY,JSON.stringify([...load().filter(s=>s.name!==next.name),next]));onSaved(next.name)}catch{/* storage is optional */}
  }
  return <div className="platform-sheet style-sheet">
    <div className="sheet-head"><span className="field-label">{es?'Ficha de estilo':'Style sheet'}{name&&' · '+name}</span>
      <button type="button" className="sheet-lock" disabled={disabled} onClick={onRemove}>{es?'Quitar':'Remove'}</button></div>
    <small className="hint">{es?'Corrige lo que no te convenza antes de generar. Tu texto decide el material; la ficha, cómo se dibuja.':'Correct anything before generating. Your text sets the material; the sheet sets how it is drawn.'}</small>
    <StyleRows es={es} sheet={sheet} disabled={disabled} onSet={set}/>
    <label className="field-label" htmlFor="style-notes">{es?'Notas para GPT':'Notes for GPT'}</label>
    <textarea id="style-notes" className="ai-prompt" rows={3} maxLength={400} value={sheet.notes} disabled={disabled} onChange={e=>set('notes',e.target.value)}/>
    <div className="sheet-seed">
      <input className="text-input" value={title} maxLength={40} placeholder={es?'Nombre del estilo':'Style name'} onChange={e=>setTitle(e.target.value)}/>
      <button type="button" className="filter-chip" disabled={disabled||!title.trim()} onClick={save}>{es?'Guardar estilo':'Save style'}</button>
    </div>
  </div>
}
