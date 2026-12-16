import {ImageImport} from './ImageImport.jsx'
import {nativeBounds} from '../../core/imageLevel.js'
import {SceneReference} from './SceneReference.jsx'
import {readReference} from '../../core/sceneReference.js'
import {applyArtwork,sheetSlots} from '../../core/sceneArtwork.js'
import {SceneMotion} from './SceneMotion.jsx'
import {platformExample} from '../../core/platformExample.js'
import {sceneSky,snapshotSky,loadSky} from '../../core/sceneSky.js'
import {useEffect,useRef,useState} from 'react'
import {useAIModel} from '../../hooks/useAIModel.js'
import {generateText} from '../../core/aiText.js'
import {parseScene} from '../../core/sceneSpec.js'
import {buildScene} from '../../core/sceneBundle.js'
import {readLevelLayers} from '../../core/materialGrid.js'
import {computeIndexMap} from '../../core/autotile.js'
import {tilesFromDefinition} from '../../core/tilesetDefinition.js'
import {variantAtlas,visualIndex} from '../../core/tileVariants.js'
import {composeNativeSheet} from '../../core/composeSheet.js'
import {base64ToBytes} from '../../lib/serialize.js'
import {saveScene} from '../../lib/db.js'
import {Btn} from '../ui/Btn.jsx'
import {drawBundle} from '../../core/renderBundle.js'
import {RECONSTRUCT_STEPS,STEP_LABELS,DESCRIBE_STEPS,DESCRIBE_LABELS} from '../../core/stepLabels.js'

// The model's inventory in the docs/eval predictions format (save it as
// docs/eval/scenes/<id>/predictions/openai.json and run scripts/eval.mjs).
function downloadPrediction({inventory,width,height,name}){
  const data={...inventory,meta:{source:name,width,height,recordedAt:new Date().toISOString()}}
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
  a.download='openai.json'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}

function StepList({ids,labels,steps,es}){
  if(!Object.keys(steps).length)return null
  return <ol className="harness-steps" role="status" aria-label={es?'Pasos':'Steps'}>
    {ids.map(id=><li key={id} data-state={steps[id]||'pending'}>
      <span className="harness-mark">{{done:'OK',cached:'OK',review:'!',failed:'X',running:'..'}[steps[id]]||'--'}</span>
      {labels[es?'es':'en'][id]}
    </li>)}
  </ol>
}

function ReviewBox({review,es,saving,onApprove}){
  return <div className="harness-review">
    <p>{es?'El nivel se construyó, pero necesita tu revisión antes de guardarse:':'The level was built but needs your review before saving:'}</p>
    <ul>{review.harness.report.flatMap(r=>r.issues).slice(0,8).map((i,k)=><li key={k}>{i.message}</li>)}</ul>
    <Btn variant="primary" full disabled={saving} onClick={onApprove}>{es?'Aprobar y guardar':'Approve and save'}</Btn>
  </div>
}

function SceneImage({bundle}){
  const ref=useRef(null)
  useEffect(()=>{
    let live=true
    const profile=bundle.level.layers[0].tileset.profile
    drawBundle(ref.current,bundle)
    // Redraw over the generated backdrop once it is decoded.
    if(profile.backgroundPng)loadSky(profile,bundle.level.width,bundle.level.height).then(sky=>{if(live&&sky)drawBundle(ref.current,bundle,sky)})
    return()=>{live=false}
  },[bundle])
  const {level,assets}=bundle
  return <div className="scene-stack">
    <canvas className="scene-image" ref={ref} aria-label={level.name}/>
    {level.layers[0].tileset.profile.perspective==='platforms'&&<SceneMotion width={level.width} height={level.height} placed={level.placed_props}
      assets={assets} profile={level.layers[0].tileset.profile}/> }
  </div>
}

export function SceneGenerator({levels,es,tileSize,onSaved,onOpen,disabled}){
  const dialog=useRef(null)
  const [prompt,setPrompt]=useState('')
  const [reference,setReference]=useState(null)
  const [mode,setMode]=useState('auto')
  const [steps,setSteps]=useState({})
  const checkpoints=useRef({})
  const describeCheckpoints=useRef({})
  const [review,setReview]=useState(null)
  const auto=!!reference&&mode==='auto'
  const exact=!!reference&&mode==='exact'
  const [reading,setReading]=useState(false)
  const [badFile,setBadFile]=useState(false)
  const version=useRef(0)
  const read=async file=>{
    const id=++version.current
    setReference(null)
    checkpoints.current={}
    describeCheckpoints.current={}
    setSteps({})
    setReview(null)
    setBadFile(false)
    setReading(!!file)
    if(!file)return
    try{
      const value=await readReference(file)
      if(id===version.current)setReference(value)
    }catch{if(id===version.current)setBadFile(true)}
    finally{if(id===version.current)setReading(false)}
  }
  const [originals,setOriginals]=useState(false)
  const [drawing,setDrawing]=useState(false)
  const [size,setSize]=useState(tileSize)
  const [draft,setDraft]=useState(null)
  const [saved,setSaved]=useState(null)
  const [saving,setSaving]=useState(false)
  const [failed,setFailed]=useState(false)
  const {run,loading,error,cancel,clearError}=useAIModel()
  const example=es?'Bosque de plataformas al atardecer: empieza en una pradera, cruza dos lagos saltando por plataformas flotantes, sube por escalones de piedra y termina en un portal antiguo arriba a la derecha. Pinos, farolas, rocas y flores.':'Sunset forest platformer: start in a meadow, cross two lakes on floating platforms, climb stone steps and finish at an ancient portal high on the right. Pines, lamps, rocks and flowers.'
  const persist=async data=>{
    setSaving(true)
    setFailed(false)
    try{
      const background=data.background||snapshotSky(data.bundle.level)
      const result=await saveScene({...data.request,background})
      onSaved(result)
      setSaved(result.level)
    }catch{setFailed(true)}
    finally{setSaving(false)}
  }
  const createExample=async()=>{
    const plan=platformExample
    const data={bundle:buildScene(plan,size),request:{requestId:crypto.randomUUID(),plan,size}}
    setDraft(data)
    setSaved(null)
    await persist(data)
  }
  const rebuild=async()=>{
    setReview(null)
    setSteps(Object.fromEntries(Object.keys(checkpoints.current).map(id=>[id,'cached'])))
    const data=await run(async signal=>{
      const {reconstruct}=await import('../../core/reconstruct.js')
      return reconstruct(reference,signal,(id,state)=>setSteps(s=>({...s,[id]:state})),es,checkpoints.current)
    })
    if(!data)return
    if(data.harness.status==='needs_review'){
      setReview(data)
      return
    }
    setDraft(data)
    setSaved(null)
    await persist(data)
  }
  const approve=async()=>{
    const data=review;setReview(null);setDraft(data);setSaved(null);await persist(data)
  }
  const generate=async()=>{
    if(reading||saving||loading||(!prompt.trim()&&(!reference||mode==='palette')))return
    // One confirmation for every image of the level instead of one per image.
    if(originals&&!window.confirm(es?'Se generarán hasta 4 imágenes con OpenAI (terreno, dos hojas de props y el fondo): hasta 20 unidades de la cuota diaria, más el plano. Puede generar cargos. ¿Continuar?':
      'Up to 4 OpenAI images will be generated (terrain, two prop sheets and the backdrop): up to 20 daily quota units, plus the plan. API charges may apply. Continue?'))return
    clearError()
    setReview(null)
    setSteps(Object.fromEntries(Object.keys(describeCheckpoints.current).map(id=>[id,'cached'])))
    const data=await run(async signal=>{
      const {describeLevel}=await import('../../core/describe.js')
      const hint=reference?{mode,colors:reference.colors,...(mode==='layout'?{png:reference.png}:{})}:undefined
      const description=prompt.trim()||(es?'Crea un nivel editable inspirado en la referencia.':'Design an editable level inspired by the reference.')
      // Block 3: AI terrain + props, styled after the reference image when there is one.
      const styled=reference?.png
      const art={
        terrain:async(plan,bundle,s)=>{
          setDrawing(true)
          try{const {drawTerrainSheet}=await import('../../core/platformArt.js');return await drawTerrainSheet(plan,bundle,{signal:s,reference:styled,confirmed:true})}
          finally{setDrawing(false)}
        },
        props:async(plan,bundle,s,sheet)=>{
          setDrawing(true)
          try{
            const {drawPropSheet}=await import('../../core/platformArt.js')
            return await drawPropSheet(plan,bundle,sheet,{signal:s,reference:styled,confirmed:true})
          }finally{setDrawing(false)}
        },
        backdrop:async(plan,bundle,s)=>{
          setDrawing(true)
          try{const {drawBackdrop}=await import('../../core/platformArt.js');return await drawBackdrop(plan,bundle,description,{signal:s,reference:styled,confirmed:true})}
          finally{setDrawing(false)}
        },
      }
      const {bundlePng}=await import('../../core/renderBundle.js')
      return describeLevel({description,size,hint,originals,signal,es,art,render:bundlePng},(id,state)=>setSteps(st=>({...st,[id]:state})),describeCheckpoints.current)
    })
    if(!data)return
    describeCheckpoints.current={}
    if(data.harness.status==='needs_review'){
      setReview(data)
      return
    }
    setDraft(data)
    setSaved(null)
    await persist(data)
  }
  const close=()=>{
    if(saving)return
    cancel()
    read(null)
    dialog.current.close()
  }
  const reset=()=>{
    read(null)
    setReview(null)
    setOriginals(false)
    setDraft(null)
    setSaved(null)
    setFailed(false)
    clearError()
  }
  const useTemplate=row=>{
    close()
    onOpen({...row,id:null,sceneId:undefined,created_at:null,updated_at:null,
      name:(es?'Copia de ':'Copy of ')+row.name})
  }
  const recent=levels.filter(row=>row.layers?.some(l=>l.tileset?.profile?.profileId==='ai')).slice().reverse()
  const bundle=draft?.bundle
  return <>
    <Btn size="sm" icon="spark" variant="accentSoft" disabled={disabled}
      onClick={()=>{if(!draft)setSize(tileSize);dialog.current.showModal()}}>
      {es?'Crear con IA':'Create with AI'}
    </Btn>
    <dialog className="scene-generator" ref={dialog} aria-labelledby="scene-title"
      onKeyDown={e=>e.stopPropagation()} onCancel={e=>{e.preventDefault();close()}}>
      <div className="scene-heading">
        <h2 id="scene-title">{bundle?bundle.level.name:es?'Crear un nivel con IA':'Generate a level with AI'}</h2>
        <button className="gen-mini-btn" disabled={saving} onClick={close}>{es?'Cerrar':'Close'}</button>
      </div>
      {!bundle?<div className="scene-input">
        <SceneReference es={es} value={reference} mode={mode} setMode={setMode} read={read} busy={reading}
          disabled={loading} error={badFile}/>
        {auto?<>
          <p>{es?'Se crear\u00e1 un nivel nuevo con fondo, tilesets, props y posibles part\u00edculas. Los elementos peque\u00f1os o superpuestos pueden quedar unidos.':'Creates a new level with background, tilesets, props and applicable particles. Small or overlapping objects may remain grouped.'}</p>
          <StepList ids={RECONSTRUCT_STEPS} labels={STEP_LABELS} steps={steps} es={es}/>
          {error&&<p role="alert">{error}</p>}
          {review&&<ReviewBox review={review} es={es} saving={saving} onApprove={approve}/>}
          {!review&&<Btn variant="primary" full disabled={reading||saving} onClick={loading?cancel:rebuild}>
            {loading?(es?'Cancelar':'Cancel'):error&&Object.keys(checkpoints.current).length
              ?(es?'Reintentar desde el paso fallido':'Retry from the failed step')
              :(es?'Reconstruir y guardar (6 unidades)':'Reconstruct and save (6 units)')}
          </Btn>}
        </>:exact?<ImageImport es={es} reference={reference} save={async data=>{
          setDraft(data);setSaved(null);await persist(data)
        }}/>:<>
        <label htmlFor="scene-description">{es?'Describe tu nivel de plataformas: el recorrido, los obstáculos, la meta y los objetos.':'Describe your platformer level: the route, obstacles, goal and props.'}</label>
        <textarea id="scene-description" className="ai-prompt" rows={5} maxLength={8000} value={prompt}
          onChange={e=>{setPrompt(e.target.value);describeCheckpoints.current={};setSteps({});setReview(null)}} disabled={loading} placeholder={reference&&mode==='layout'?(es?'Opcional: explica qué deseas cambiar':'Optional: describe what to change'):example}/>
        <div className="scene-actions">
          <button className="gen-mini-btn" disabled={loading} onClick={()=>setPrompt(example)}>{es?'Usar ejemplo':'Use example'}</button>
          <span>48 × 24 / 27</span>
          <select className="text-input" aria-label={es?'Tamaño de pieza':'Tile size'} value={size} disabled={loading} onChange={e=>setSize(Number(e.target.value))}>
            {[8,16,32,64].map(n=><option key={n} value={n}>{n} px</option>)}
          </select>
        </div>
        <p>{es?'GPT diseña el mapa y el motor dibuja las piezas. Se guardarán un nivel nuevo, sus tilesets y los objetos en Assets. El nivel actual seguirá abierto.':'GPT designs the map and the engine draws the tiles. A new level, its tilesets and props will be saved to your library. The current level stays open.'}</p>
        <label className="scene-originals">
          <input type="checkbox" checked={originals} disabled={loading} onChange={e=>setOriginals(e.target.checked)}/>
          {es?'Arte con IA: terreno, hasta 8 props y fondo':'AI art: terrain, up to 8 props and backdrop'}
        </label>
        {originals?<small>{es?'Hasta 4 imágenes (20 unidades): terreno, dos de props y el fondo'+(reference?', con el estilo de tu imagen de referencia':'')+'. Si alguna falla, esa parte queda con el arte del motor.':'Up to 4 images (20 units): terrain, two prop sheets and the backdrop'+(reference?', styled after your reference image':'')+'. If one fails, that part keeps the engine art.'}</small>:
        reference?<small>{es?'Plano con referencia - 1 unidad':'Reference plan - 1 unit'}</small>:
        <small>{es?'Solo se envía la descripción · 1 unidad':'Only the description is sent · 1 unit'}</small>}
        <small>{es?'Una segunda llamada comprueba que el nivel cumpla la descripción (+1 unidad). Si no se puede recorrer, faltan objetos o falta algo pedido, se pide un plano corregido (hasta 2 veces más). Máximo 6 unidades.':'A second call checks the level against the description (+1 unit). If it cannot be crossed, props are missing or something requested is absent, a corrected plan is requested (up to 2 more times). At most 6 units.'}</small>
        <StepList ids={DESCRIBE_STEPS} labels={DESCRIBE_LABELS} steps={steps} es={es}/>
        {review&&<ReviewBox review={review} es={es} saving={saving} onApprove={approve}/>}
        {loading&&drawing&&<small role="status">{es?'Dibujando objetos...':'Drawing props...'}</small>}
        {error&&<p role="alert">{error==='Invalid scene'?(es?'La escena no tiene un diseño válido o un punto de inicio libre. Prueba otra descripción.':'Invalid scene or no open spawn. Try another description.'):error}</p>}
        {!review&&<Btn variant="primary" icon="spark" full disabled={!loading&&(reading||(!prompt.trim()&&(!reference||mode==='palette')))} onClick={loading?cancel:generate}>
          {loading?(es?'Cancelar generación':'Cancel generation'):error&&Object.keys(describeCheckpoints.current).length
            ?(es?'Reintentar desde el paso fallido':'Retry from the failed step'):(es?'Generar y guardar':'Generate and save')}
        </Btn>}
        <Btn variant="solid" disabled={loading||saving} onClick={createExample}>
          {es?'Crear bosque de plataformas (gratis)':'Create platform forest (free)'}
        </Btn>
        </>}
        {recent.length>0&&<div className="scene-recent">
          <b>{es?'Mis escenas con IA':'My AI scenes'}</b>
          {recent.map(row=><div className="scene-actions" key={row.id}><button disabled={loading} onClick={()=>{close();onOpen(row)}}>
            <span>{row.name}</span><small>{row.tile_size}px &middot; {row.layers.length} {es?'capas':'layers'}</small>
          </button>
            {row.layers.some(l=>l.tileset?.profile?.sourceImage)&&<button disabled={loading} onClick={()=>useTemplate(row)}>
              {es?'Usar como base':'Use as template'}
            </button>}
          </div>)}
        </div>}
      </div>:<>
        <SceneImage bundle={bundle}/>
        {draft.requested>0&&<p className="scene-result">{draft.warning} {es?'Props de la hoja de IA':'AI sheet props'} {draft.request.artwork.length}/{draft.requested}
          {draft.request.artwork.length<draft.requested&&(es?' - Se conservaron los diseños locales restantes.':' - Remaining local designs retained.')}
        </p>}
        {draft.request.source?.inventory&&<p className="scene-result">
          {es?'Objetos separados':'Extracted objects'} {bundle.assets.length}
          {' / '}{draft.request.source.inventory.particles.length} {es?'part\u00edculas':'particles'}
        </p>}
        <div className="scene-inventory">
          <div><b>{bundle.tilesets.length} tilesets</b><small>{draft.request.source?bundle.level.width+' x '+bundle.level.height:bundle.tilesets.map(a=>a.name).join(' · ')}</small></div>
          <div><b>{bundle.assets.length} assets · {bundle.level.placed_props.length} props</b><small>{bundle.assets.map(a=>a.name).join(' · ')}</small></div>
        </div>
        <div className="scene-actions">
          {saving&&<span role="status">{es?'Guardando…':'Saving…'}</span>}
          {failed&&<>
            <span role="alert">{es?'No se confirmó el guardado.':'Save not confirmed.'}</span>
            <Btn variant="primary" onClick={()=>persist(draft)}>{es?'Reintentar guardado':'Retry save'}</Btn>
          </>}
          {saved&&<span role="status">{es?'Guardado en tu biblioteca':'Saved to your library'}</span>}
          {draft.request.source?.inventory&&<Btn variant="ghost" size="sm" onClick={()=>downloadPrediction(draft.request.source)}>
            {es?'Inventario para evaluación':'Inventory for evaluation'}
          </Btn>}
          {!saving&&<Btn variant="outline" onClick={reset}>{es?'Otra escena':'Another scene'}</Btn>}
          {saved&&draft.request.source&&<Btn variant="outline" onClick={()=>useTemplate(saved)}>
            {es?'Usar como base':'Use as template'}
          </Btn>}
          {saved&&<Btn icon="layers" variant="primary" onClick={()=>{close();onOpen(saved)}}>{es?'Abrir nivel':'Open level'}</Btn>}
        </div>
      </>}
    </dialog>
  </>
}
