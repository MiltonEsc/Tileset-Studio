import {loadSky} from '../../core/sceneSky.js'
import {Btn} from '../ui/Btn.jsx'

export function BackgroundPanel({levels,profile,apply,es,width,height,size,locked}){
  const options=levels.flatMap(l=>{
    const sky=l.layers?.find(layer=>layer.tileset?.profile?.backgroundPng)?.tileset.profile
    return sky?[{id:l.id,name:l.name,sky}]:[]
  })
  async function download(){
    const c=await loadSky(profile,width,height,size)
    if(!c)return
    c.toBlob(blob=>{
      const a=document.createElement('a')
      a.href=URL.createObjectURL(blob)
      a.download='background.png'
      a.click()
      setTimeout(()=>URL.revokeObjectURL(a.href),1000)
    })
  }
  return <div className="sky-controls">
    <label>{es?'Fondo':'Background'}
      <select className="text-input" disabled={locked} value="" onChange={e=>{
        const sky=options.find(o=>o.id===e.target.value)?.sky
        if(sky)apply({...profile,backgroundPng:sky.backgroundPng,backdrop:sky.backdrop})
      }}>
        <option value="">{es?'Elegir fondo guardado':'Choose saved sky'}</option>
        {options.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
    </label>
    <div>
      <Btn variant="solid" size="sm" onClick={download}>{es?'Fondo PNG':'Sky PNG'}</Btn>
      <Btn variant="outline" size="sm" disabled={locked} onClick={()=>apply({...profile,motion:profile.motion===false})}>
        {profile.motion===false?(es?'Animar':'Animate'):(es?'Pausar':'Pause')}
      </Btn>
    </div>
  </div>
}
