import {directionDefaults,readDirection} from '../../core/direction.js'
import {BIOME_MAP} from '../../constants/biomes.js'

export function ArtDirection({biome,es,onChange,size}){
  const params=biome.proceduralParams
  const art=readDirection(params?.art)
  if(!art)return <button className="filter-chip" onClick={()=>onChange('art',{...directionDefaults})}>
    {es?'Activar ajustes 2.1':'Enable 2.1 controls'}
  </button>
  const type=params?.patternFn||BIOME_MAP[biome.biomeId]?.proceduralParams?.patternFn
  const soil=['dirt','mud','gravel','ash'].includes(type)||biome.biomeId==='forest'
  const set=(key,value)=>onChange('art',{...art,[key]:value})
  const slider=(key,label,en)=><label className="field-label">{es?label:en} · {art[key]}%
    <input className="slider" type="range" min="0" max="100" value={art[key]}
      onChange={e=>set(key,Number(e.target.value))}/>
  </label>
  const select=(key,label,en,items)=><label className="field-label">{es?label:en}
    <select className="text-input" value={art[key]} onChange={e=>set(key,key==='budget'?Number(e.target.value):e.target.value)}>
      {items.map(([id,name])=><option key={id} value={id}>{es?name:id}</option>)}
    </select>
  </label>
  return <div className="ai-panel">
    {select('budget','Máximo de colores','Color limit',[8,16,24,32].map(n=>[n,n]))}
    {select('light','Luz desde','Light from',[['left','Izquierda'],['right','Derecha']])}
    {slider('intensity','Contraste','Contrast')}
    {size<=64&&slider('variation','Variación en el nivel','Level variation')}
    {type==='grass'&&<>
      {slider('vegetation','Vegetación','Vegetation')}
      {slider('height','Altura','Height')}
    </>}
    {(type==='dirt'||biome.biomeId==='forest')&&slider('roots','Raíces','Roots')}
    {soil&&slider('stones','Piedras','Stones')}
    {(soil||['stone','cobble'].includes(type))&&slider('rockSize','Tamaño de roca','Rock size')}
    {select('decoration','Detalle','Detail',[['none','Ninguno'],['flowers','Flores'],['mushrooms','Hongos'],['crystals','Cristales']])}
    {art.decoration!=='none'&&<>
      {slider('density','Densidad','Density')}
      <label className="field-label">{es?'Acento':'Accent'} <input type="color" value={art.accent} onChange={e=>set('accent',e.target.value)}/></label>
    </>}
    <button className="filter-chip" onClick={()=>onChange('art',undefined)}>{es?'Quitar ajustes 2.1':'Remove 2.1 settings'}</button>
  </div>
}
