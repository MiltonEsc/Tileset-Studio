import { palettes } from '../../core/palette.js'

export function RetroPanel({es,profile,draft,preview,apply,disabled}) {
  const colors=draft || profile.palette
  return <fieldset className="motifs" disabled={disabled}>
    <b>{es?'Paleta retro':'Retro palette'} · {colors.length}</b>
    <div className="retro-colors">
      {colors.map((hex,i)=><input key={i} type="color" title={hex} value={hex} onChange={e=>
        preview(colors.map((c,j)=>j===i?e.target.value:c))}/>)}
    </div>
    <div className="gen-mini-row">
      {Object.entries(palettes).map(([key,p],i)=><button key={key} className="gen-mini-btn" onClick={()=>preview(p)}>
        {(es?['Huerto','Ocaso','Bolsillo']:['Orchard','Dusk','Pocket'])[i]}</button>)}
    </div>
    {draft && <>
      <small>{es?'Vista previa sin guardar':'Unsaved preview'}</small>
      <div className="gen-mini-row">
        <button className="gen-mini-btn" onClick={()=>preview(null)}>{es?'Cancelar':'Cancel'}</button>
        <button className="gen-mini-btn" onClick={()=>apply({...profile,palette:draft})}>{es?'Aplicar paleta':'Apply palette'}</button>
      </div>
    </>}
  </fieldset>
}
