import { useEffect, useMemo, useRef, useState } from 'react'
import { inspectAtlas } from '../../core/tileInspector.js'
import { useI18n } from '../../i18n.jsx'

const labels = {
  es:{ index:'Índice inválido', missing:'Pieza ausente', palette:'Fuera de paleta', seam:'Franja alterada', outline:'Revisar silueta' },
  en:{ index:'Invalid index', missing:'Missing tile', palette:'Outside palette', seam:'Protected pixels changed', outline:'Check silhouette' },
}

function Report({ atlas, source, close, es }) {
  const dialog = useRef(null)
  const canvas = useRef(null)
  const detail = useRef(null)
  const [simulate,setSimulate] = useState(false)
  const [selected,setSelected] = useState(0)
  const sample = useMemo(() => {
    if (!simulate) return atlas
    // Damage a private copy only. Never write into the shared ImageData cache.
    const tiles = atlas.tiles.slice()
    const { data,width,height } = tiles[47]
    const copy = data.slice()
    copy.fill(0,0,width*4)
    tiles[47] = new ImageData(copy,width,height)
    return { ...atlas, tiles }
  }, [atlas,simulate])
  const report = useMemo(() => inspectAtlas(sample,source),[sample,source])
  const { issues,width,height,visuals } = report
  const errors = issues.filter(item => !item.warning).length
  const focus = issues[selected]
  const size = source.tileSize
  useEffect(() => {
    const el = dialog.current
    el.showModal()
    return () => el.close()
  }, [])
  useEffect(() => {
    const ctx = canvas.current.getContext('2d')
    const zoom = detail.current.getContext('2d')
    const tiles = focus?.frame ? sample.frames?.[focus.frame-1] || [] : sample.tiles
    ctx.clearRect(0,0,width*size,height*size)
    zoom.clearRect(0,0,size*3,size*3)
    visuals.forEach((slot,i) => {
      if (!slot || !tiles[slot]?.data) return
      ctx.putImageData(tiles[slot],(i%width)*size,Math.floor(i/width)*size)
    })
    if (!focus) return
    const { x,y,slot } = focus
    zoom.drawImage(canvas.current,(1-x)*size,(1-y)*size)
    zoom.clearRect(size,size,size,size)
    if (tiles[slot]?.data) zoom.putImageData(tiles[slot],size,size)
    ctx.strokeStyle = zoom.strokeStyle = focus.warning ? '#f6c451' : '#ff5167'
    ctx.lineWidth = Math.max(1,size/8)
    ctx.strokeRect(x*size,y*size,size,size)
    zoom.strokeRect(size-1,size-1,size+2,size+2)
  },[focus,sample,size,width,height,visuals])
  return <dialog ref={dialog} className="tile-report" onCancel={close} aria-label="Inspector">
    <header><strong>Inspector · Blob 47</strong>
      <button className="project-size-btn" onClick={close}>{es ? 'Cerrar' : 'Close'}</button>
    </header>
    <div className="tile-report-body">
      <canvas ref={canvas} width={width*size} height={height*size} />
      <section>
        <b>{errors} {es ? (errors === 1 ? 'error' : 'errores') : (errors === 1 ? 'error' : 'errors')} · {issues.length-errors} {es ? 'avisos' : 'warnings'}</b>
        <p>{es ? '47 máscaras y sus variantes. La paleta incluye los tonos generados y declarados.' :
          '47 masks and their variants. Palette includes generated and declared colors.'}</p>
        <label><input type="checkbox" checked={simulate} disabled={!atlas.tiles[47]?.data}
          onChange={e=>{ setSelected(0); setSimulate(e.target.checked) }} />
          {es ? 'Simular fallo en una copia' : 'Simulate damage on a copy'}
        </label>
        <canvas ref={detail} width={size*3} height={size*3} hidden={!focus} />
        <div className="tile-findings">
          {issues.map(({code,x,y,frame,slot},i) =>
            <button key={i} className={'project-size-btn' + (i === selected ? ' on' : '')}
              aria-pressed={i === selected} onClick={()=>setSelected(i)}>
              {labels[es ? 'es':'en'][code]} · ({x}, {y}) · #{slot} · F{frame}
            </button>)}
        </div>
      </section>
    </div>
  </dialog>
}

export function TileInspector({ atlas, source }) {
  const [open,setOpen] = useState(false)
  const es = useI18n().language === 'es'
  return <>
    <button className="project-size-btn tile-inspect" onClick={()=>setOpen(true)}>
      {es ? 'Inspeccionar uniones' : 'Inspect joins'}
    </button>
    {open && <Report atlas={atlas} source={source} es={es} close={()=>setOpen(false)} />}
  </>
}
