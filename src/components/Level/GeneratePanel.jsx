import { useI18n } from '../../i18n.jsx'
import { useEffect, useRef, useState } from 'react'
import { Btn } from '../ui/Btn.jsx'
import { GridThumb } from './GridThumb.jsx'
import {
  GENERATORS, GENERATOR_PARAMS, defaultParams, sanitizeParams, randomSeed,
} from '../../core/levelGenerator.js'

const VARIATION_COUNT = 6
const ES = { caves: 'Cuevas', islands: 'Islas', platforms: 'Plataformas', rooms: 'Mazmorra', random: 'Aleatorio', Density: 'Densidad', Smoothing: 'Suavizado',
  Coverage: 'Cobertura', Scale: 'Escala', Rows: 'Filas', 'Min width': 'Ancho mínimo', 'Max width': 'Ancho máximo', Thickness: 'Grosor', Rooms: 'Salas',
  'Min size': 'Tamaño mínimo', 'Max size': 'Tamaño máximo' }

export function GeneratePanel({ level, onSurprise }) {
  const [genType, setGenType] = useState('caves')
  const [params, setParams] = useState(() => defaultParams('caves'))
  const [seed, setSeed] = useState(() => randomSeed())
  const [seedLocked, setSeedLocked] = useState(false)
  const [variations, setVariations] = useState(null)

  const es=useI18n().language==='es'
  const worker=useRef(null)
  const [status,setStatus]=useState('')
  const cancel=()=>{
    worker.current?.terminate()
    worker.current=null
  }
  useEffect(()=>{
    setStatus('')
    setVariations(null)
    return cancel
  },[params,genType,seed,level.width,level.height,level.activeLayerIdx])

  const specs = GENERATOR_PARAMS[genType] || []

  // Each apply is one level.generate call → one undo entry. Sliders only stage
  // params; nothing regenerates until an explicit action.
  const apply = (type, p, s) => {
    cancel()
    setStatus('')
    level.generate(type, { ...sanitizeParams(type, p), seed: s })
    setVariations(null)
  }

  const nextSeed = () => (seedLocked ? seed : randomSeed())

  const selectGenerator = (key) => {
    const p = defaultParams(key)
    const s = nextSeed()
    setGenType(key)
    setParams(p)
    setSeed(s)
    apply(key, p, s)
  }

  const regenerate = () => {
    const s = nextSeed()
    setSeed(s)
    apply(genType, params, s)
  }

  const setParam = (key, value) => setParams(prev => ({ ...prev, [key]: value }))

  const showVariations = () => {
    const w = level.width, h = level.height
    const base = sanitizeParams(genType, params)
    if(w*h>=65536 && typeof Worker!=='undefined'){
      cancel()
      setVariations(null)
      setStatus('busy')
      try{
        const job=new Worker(new URL('../../core/variations.worker.js',import.meta.url),{type:'module'})
        worker.current=job
        job.onmessage=({data})=>{
          if(worker.current!==job) return
          cancel()
          setVariations(data)
          setStatus('')
        }
        job.onerror=()=>{
          if(worker.current!==job) return
          cancel()
          setStatus('error')
        }
        job.postMessage({type:genType,w,h,base,seeds:Array.from({length:VARIATION_COUNT},()=>randomSeed())})
      }catch{
        cancel()
        setStatus('error')
      }
      return
    }
    setVariations(Array.from({ length: VARIATION_COUNT }, () => {
      const s = randomSeed()
      return { seed: s, w, h, grid: GENERATORS[genType].fn(w, h, { ...base, seed: s }) }
    }))
  }

  const applyVariation = (v) => {
    setSeed(v.seed)
    apply(genType, params, v.seed)
  }

  return (
    <div className="gen-panel">
      <div className="tool-grid">
        {Object.entries(GENERATORS).map(([key, g]) => (
          <button
            key={key}
            className={`tool-btn ${genType === key ? 'on' : ''}`}
            onClick={() => selectGenerator(key)}
          >
            <span>{es ? ES[key] || g.label : g.label}</span>
          </button>
        ))}
      </div>

      {specs.length > 0 && (
        <div className="gen-params">
          {specs.map(s => (
            <label key={s.key} className="gen-param">
              <span className="gen-param-head">
                <span className="brush-label">{es ? ES[s.label] || s.label : s.label}</span>
                <span className="tool-meta">{s.step < 1 ? params[s.key].toFixed(2) : params[s.key]}</span>
              </span>
              <input
                type="range"
                min={s.min} max={s.max} step={s.step}
                value={params[s.key]}
                onChange={e => setParam(s.key, Number(e.target.value))}
              />
            </label>
          ))}
        </div>
      )}

      <div className="gen-seed">
        <span className="brush-label">{es?'Semilla':'Seed'}</span>
        <input
          className="text-input gen-seed-input"
          type="number"
          value={seed}
          onChange={e => setSeed(Number(e.target.value) >>> 0)}
        />
        <button className="gen-mini-btn" title={es?'Otra semilla al azar':'New random seed'} onClick={() => setSeed(randomSeed())}>{es?'Otra':'New'}</button>
        <button
          className={`gen-mini-btn ${seedLocked ? 'on' : ''}`}
          title={es?'Conserva la semilla al generar':'Keeps the seed when generating'}
          onClick={() => setSeedLocked(v => !v)}
        >
          {seedLocked ? (es?'Fija':'Locked') : (es?'Fijar':'Lock')}
        </button>
      </div>

      <div className="row-btns">
        <Btn size="sm" variant="solid" icon="spark" full onClick={regenerate}>{es?'Generar':'Generate'}</Btn>
        <Btn size="sm" variant="outline" icon="grid" full onClick={showVariations}>{es?'Variaciones':'Variations'}</Btn>
      </div>

      {status==='busy' && <button className="gen-mini-btn" onClick={()=>{cancel();setStatus('')}}>
        {es?'Cancelar variaciones':'Cancel variations'}
      </button>}
      {status==='error' && <small role="alert">{es?'Error al generar variaciones':'Variation generation failed'}</small>}
      {variations && (
        <div className="gen-variations">
          {variations.map((v, i) => (
            <button key={i} className="gen-variation" title={`${es?'Semilla':'Seed'} ${v.seed}`} onClick={() => applyVariation(v)}>
              <GridThumb grid={v.grid} width={v.w} height={v.h} />
            </button>
          ))}
        </div>
      )}

      <div className="row-btns">
        <Btn size="sm" variant="outline" icon="dice" full onClick={onSurprise}>{es?'Sorpréndeme':'Surprise me'}</Btn>
      </div>
      <div className="row-btns">
        <Btn size="sm" variant="outline" icon="grid" full onClick={level.fillAll}>{es?'Rellenar':'Fill'}</Btn>
        <Btn size="sm" variant="danger" icon="trash" full onClick={level.clear}>{es?'Vaciar':'Clear'}</Btn>
      </div>
    </div>
  )
}
