import {BLOCK_PRESETS,FIGURES,RELIEFS,CORNERS,TEXTURES,JOINS,MAX_FRAME,blockSpec} from '../../core/blockTiles.js'
import {Segmented} from '../ui/Segmented.jsx'

const NAMES={
  diamond:['Rombo','Diamond'],circle:['Círculo','Circle'],triangle:['Pirámide','Pyramid'],cross:['Cruz','Cross'],
  spiral:['Espiral','Spiral'],rivets:['Remaches','Rivets'],none:['Ninguna','None'],
  out:['Saliente','Raised'],in:['Hundido','Sunk'],flat:['Plano','Flat'],
  square:['Rectas','Square'],cut:['Cortadas','Cut'],round:['Redondas','Round'],
  plain:['Lisa','Plain'],grain:['Granulada','Grain'],cracked:['Agrietada','Cracked'],
  separate:['Separados','Separate'],joined:['Un solo marco','Single frame'],
}

// Ready-made starting points. Applying one replaces the current design.
export function BlockPresets({es,active,onApply}){
  return <div className="ai-kind" style={{flexWrap:'wrap'}}>
    {BLOCK_PRESETS.map(p=><button key={p.id} type="button" className={'filter-chip'+(active===(es?p.es:p.en)?' active':'')}
      onClick={()=>onApply({biomeId:'g-stonebrick',label:es?p.es:p.en,colors:p.colors,proceduralParams:{seed:4242,blocks:blockSpec(p.blocks)}})}>
      {es?p.es:p.en}</button>)}
  </div>
}

// Every control redraws the blocks at once: no image generation, no cost.
export function BlockControls({params,onChange,es}){
  const spec=blockSpec(params.blocks),seed=params.seed??4242
  const set=(key,value)=>onChange('blocks',{...spec,[key]:value})
  const choice=(key,label,list)=><>
    <label className="field-label" style={{marginTop:10}}>{label}</label>
    <Segmented full size="sm" value={spec[key]} onChange={v=>set(key,v)} options={list.map(v=>({value:v,label:NAMES[v][es?0:1]}))}/>
  </>
  return <div className="block-controls">
    <label className="field-label" htmlFor="block-figure">{es?'Figura':'Figure'}</label>
    <select id="block-figure" className="text-input" value={spec.figure} onChange={e=>set('figure',e.target.value)}>
      {FIGURES.map(f=><option key={f} value={f}>{NAMES[f][es?0:1]}</option>)}
    </select>
    {spec.figure!=='none'&&<>
      <label className="field-label" style={{marginTop:10}} htmlFor="block-size">{es?'Tamaño de la figura':'Figure size'} · {spec.figureSize}%</label>
      <input id="block-size" type="range" className="slider" min="20" max="100" step="5" value={spec.figureSize} onChange={e=>set('figureSize',+e.target.value)}/>
    </>}
    {choice('join',es?'Unión':'Joining',JOINS)}
    <label className="field-label" style={{marginTop:10}} htmlFor="block-frame">{es?'Grosor del marco':'Frame width'} · {spec.frame}</label>
    <input id="block-frame" type="range" className="slider" min="0" max={MAX_FRAME} value={spec.frame} onChange={e=>set('frame',+e.target.value)}/>
    {choice('relief',es?'Relieve':'Relief',RELIEFS)}
    {choice('corner',es?'Esquinas':'Corners',CORNERS)}
    {choice('texture',es?'Textura':'Texture',TEXTURES)}
    <label className="field-label" style={{marginTop:10}} htmlFor="block-seed">{es?'Semilla':'Seed'}</label>
    <div className="sheet-seed">
      <input id="block-seed" className="text-input" type="number" value={seed} onChange={e=>onChange('seed',Number(e.target.value)>>>0)}/>
      <button type="button" className="filter-chip" onClick={()=>onChange('seed',(Math.random()*4294967296)>>>0)}>{es?'Otra':'Reroll'}</button>
    </div>
  </div>
}
