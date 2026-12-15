import { useState } from 'react'
import { missingTransitions } from '../../core/materialRules.js'
import { beachGrid } from '../../core/levelGenerator.js'

export const swatches = ['#74b444','#ac6941','#e8c974','#249cc4','#8692a3','#656279']

export function MaterialPanel({ es, level, layer, enable, select, askSafety }) {
  const [inspection,setInspection] = useState(null)
  const names = es ? ['Césped','Tierra','Arena','Agua','Original','Piedra'] : ['Grass','Dirt','Sand','Water','Original','Stone']
  if (!(layer.grid instanceof Uint16Array)) return <button className="gen-mini-btn"
    disabled={layer.locked} onClick={enable}>
    {es ? 'Activar materiales y crear copia' : 'Enable materials and back up'}
  </button>
  const demo = () => askSafety({
    title: es ? 'Playa de prueba' : 'Beach example',
    message: es ? 'Sustituye el terreno de esta capa. Puedes deshacerlo.' : 'Replace terrain on this layer. You can undo this.',
    confirmLabel:es ? 'Crear playa' : 'Create beach',
  }, () => level.setLayerProp(level.activeLayerIdx, {
    grid:beachGrid(level.width,level.height), manualTiles:new Int16Array(layer.grid.length).fill(-1),
    _dirtyTerrain:null, _dirtyManual:null,
  }))
  return <div className="material-panel">
    <div className="material-picks">
      {names.map((name,i)=><button key={name} className={'project-size-btn'+(level.material===i+1?' on':'')}
        disabled={layer.locked} aria-pressed={level.material===i+1} onClick={()=>select(i+1)}>
        <i style={{ background:swatches[i] }} />{name}
      </button>)}
    </div>
    <button className="gen-mini-btn" disabled={layer.locked} onClick={demo}>{es ? 'Playa de prueba' : 'Beach example'}</button>
    <button className="gen-mini-btn" onClick={()=>setInspection({grid:layer.grid, pairs:missingTransitions(layer.grid,level.width)})}>
      {es ? 'Inspeccionar materiales' : 'Inspect materials'}
    </button>
    {inspection?.grid===layer.grid && <div role="status">
      {!inspection.pairs.length && (es ? 'Sin pares pendientes' : 'All pairs covered')}
      {inspection.pairs.map(({a,b,x,y})=><div key={a+'-'+b}>
        {es ? 'Aviso · límite simple' : 'Warning · simple edge'} · {names[a-1]} / {names[b-1]} ({x}, {y})
      </div>)}
    </div>}
  </div>
}
