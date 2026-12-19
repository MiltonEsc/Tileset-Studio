import {useRef} from 'react'

// Depth and tint of a background layer. onChange(back, first): `first` is true
// once per drag, so a whole drag is a single undo step.
export function BackControls({back,onChange,es}){
  const dragging=useRef(false)
  const set=patch=>{onChange({...back,...patch},!dragging.current);dragging.current=true}
  const end=()=>{dragging.current=false}
  return <div className="back-controls" onPointerUp={end} onKeyUp={end} onBlur={end}>
    <label><span>{es?'Profundidad':'Depth'} <b>{Math.round(back.depth*100)}%</b></span>
      <input type="range" min="0" max="1" step="0.05" value={back.depth} onChange={e=>set({depth:Number(e.target.value)})}/></label>
    <label><span>{es?'Tinte':'Tint'}</span>
      <input type="color" value={back.tint} onChange={e=>set({tint:e.target.value})}/></label>
    {back.opacity!==undefined&&<label><span>{es?'Opacidad':'Opacity'} <b>{Math.round(back.opacity*100)}%</b></span>
      <input type="range" min="0" max="1" step="0.05" value={back.opacity} onChange={e=>set({opacity:Number(e.target.value)})}/></label>}
  </div>
}
