import {useRevisions,RevisionPanel,RevisionPreview} from './GptRevision.jsx'
import {SceneDownload,SceneOptions,ScenePreview,OutputPreview,useScene} from './ScenePreview.jsx'
import {GptPalette} from './GptPalette.jsx'
import {BlockControls,BlockPresets} from './BlockControls.jsx'
import {TilesetStyle} from '../Generator/StyleSheetEditor.jsx'
import { usePresets } from "../../hooks/usePresets.js"
import { useState, useEffect, useRef, useCallback, lazy, Suspense } from 'react'
import { Segmented } from '../ui/Segmented.jsx'
import { Section } from '../ui/Section.jsx'
import { Btn } from '../ui/Btn.jsx'
import { ColorRow } from '../ui/ColorRow.jsx'
import { Icon } from '../ui/Icon.jsx'
import { PixelCanvas } from './PixelCanvas.jsx'
import { TilePreviewMosaic } from './TilePreviewMosaic.jsx'
import { JsonImportExport } from './JsonImportExport.jsx'
import { composeNativeSheet } from '../../core/composeSheet.js'
import { exportTilesheet } from '../../core/exportSheet.js'
import { materialSpan } from '../../core/materialTiles.js'
import { ANIM_FRAME_MS } from '../../core/tilesetDefinition.js'
import { useI18n } from '../../i18n.jsx'

// AI panels pull in the OpenAI request code; load them only when the
// (collapsed-by-default) "AI textures" section is opened.
const AITilePanel = lazy(() => import('../Generator/AITilePanel.jsx').then(m => ({ default: m.AITilePanel })))
const AIProceduralPanel = lazy(() => import('../Generator/AIProceduralPanel.jsx').then(m => ({ default: m.AIProceduralPanel })))

const PAL_KEYS = [
  ['primary', 'Primary'],
  ['secondary', 'Secondary'],
  ['border', 'Border'],
  ['highlight', 'Highlight'],
  ['shadow', 'Shadow'],
]

const QUICK_SWATCHES = ['#ef6f6f', '#e84d4d', '#e8902f', '#f2c94c', '#5fc96a', '#3fd6a0', '#3fc7d6', '#4d8de8', '#a06be0', '#9aa0a8', '#3a3f47', '#f4f6f8']

// Hand-draw tools for the Draw mode sidebar (same set the drawing hook supports).
const DRAW_TOOLS = [
  { id: 'pencil',     icon: 'pencil',   label: ['Lápiz', 'Pencil'] },
  { id: 'eraser',     icon: 'eraser',   label: ['Borrador', 'Eraser'] },
  { id: 'fill',       icon: 'bucket',   label: ['Rellenar', 'Fill'] },
  { id: 'line',       icon: 'line',     label: ['Línea', 'Line'] },
  { id: 'rect',       icon: 'rect',     label: ['Marco', 'Frame'] },
  { id: 'rectFill',   icon: 'rectFill', label: ['Bloque', 'Block'] },
  { id: 'eyedropper', icon: 'picker',   label: ['Color', 'Pick'] },
]

// Zoom bounds — shared by the Manual draw canvas and the Procedural sheet
// (wheel + −/+/Fit), matching the Assets view.
const MIN_ZOOM = 1
const MAX_ZOOM = 32
// Fit a single tile (draw canvas) vs. the full 8×6 sheet (procedural) to the stage.
const fitTileZoom  = (size) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.floor(360 / size)))
const fitSheetZoom = (size) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM,
  Math.floor(Math.min(540 / (8 * size), 430 / (6 * size)))))

function SheetCanvas({ tiles, tileSize, scale, className, onZoomChange, onSelectTile, markedTiles, frames, active = true, smooth = false, hint }) {
  const ref = useRef(null)
  const nativesRef = useRef([])
  const [frameIdx, setFrameIdx] = useState(0)

  // Compose the native 8×6 sheet(s) only when tiles/frames/tileSize change (the
  // expensive part). Zoom just rescales the cached sheets, so wheel-zoom stays
  // smooth; animation just cycles which cached sheet is drawn.
  useEffect(() => {
    nativesRef.current = tiles
      ? [tiles, ...(frames || [])].map(t => composeNativeSheet(t, tileSize))
      : []
    setFrameIdx(0)
  }, [tiles, frames, tileSize])

  // Cycle animation frames while the sheet has them and the view is active (the
  // tileset editor stays mounted but hidden when in Assets/Levels — no point
  // animating an off-screen canvas).
  useEffect(() => {
    if (!frames?.length || !active) return
    const id = setInterval(() => setFrameIdx(i => i + 1), ANIM_FRAME_MS)
    return () => clearInterval(id)
  }, [frames, active])

  useEffect(() => {
    const cv = ref.current
    const natives = nativesRef.current
    const native = natives.length ? natives[frameIdx % natives.length] : null
    if (!cv || !native) return
    cv.width = native.width * scale
    cv.height = native.height * scale
    const ctx = cv.getContext('2d')
    ctx.imageSmoothingEnabled = smooth
    ctx.drawImage(native, 0, 0, native.width, native.height, 0, 0, cv.width, cv.height)
    // Corner markers on hand-edited (overridden) tiles.
    if (markedTiles?.length) {
      ctx.fillStyle = '#2fd6a6'
      const cellW = cv.width / 8
      const cellH = cv.height / 6
      for (const idx of markedTiles) {
        ctx.fillRect((idx % 8) * cellW + 1, Math.floor(idx / 8) * cellH + 1, 5, 5)
      }
    }
  }, [tiles, tileSize, scale, markedTiles, frames, frameIdx, smooth])

  // Non-passive wheel zoom (only when interactive — the preview sheet omits it).
  const handleWheel = useCallback((e) => {
    if (!onZoomChange) return
    e.preventDefault()
    onZoomChange(e.deltaY < 0 ? 1 : -1)
  }, [onZoomChange])

  useEffect(() => {
    const el = ref.current
    if (!el || !onZoomChange) return
    el.addEventListener('wheel', handleWheel, { passive: false })
    return () => el.removeEventListener('wheel', handleWheel)
  }, [handleWheel, onZoomChange])

  // Click → sheet index (8×6 grid), for the per-tile override editor.
  const handleClick = useCallback((e) => {
    if (!onSelectTile) return
    const rect = ref.current.getBoundingClientRect()
    const col = Math.floor(((e.clientX - rect.left) / rect.width) * 8)
    const row = Math.floor(((e.clientY - rect.top) / rect.height) * 6)
    if (col >= 0 && col < 8 && row >= 0 && row < 6) onSelectTile(row * 8 + col)
  }, [onSelectTile])

  return (
    <canvas
      ref={ref}
      className={className}
      onClick={handleClick}
      style={{ imageRendering: smooth ? 'auto' : 'pixelated', ...(onSelectTile ? { cursor: 'pointer' } : {}) }}
      title={onSelectTile ? hint : undefined}
    />
  )
}

const OVERRIDE_TOOLS = DRAW_TOOLS.filter(tool => ['pencil', 'eraser', 'fill', 'eyedropper'].includes(tool.id))

function ToolGrid({ tools, value, onChange, es }) {
  return (
    <div className="tool-grid">
      {tools.map(({ id, icon, label }) => (
        <button key={id} type="button" className={`tool-btn ${value === id ? 'on' : ''}`} aria-pressed={value === id} onClick={() => onChange(id)}>
          <Icon name={icon} size={18} /><span>{label[es ? 0 : 1]}</span>
        </button>
      ))}
    </div>
  )
}

function ZoomControl({ value, onStep, onFit, min, max, es }) {
  return (
    <div className="zoom-ctrl">
      <button type="button" onClick={() => onStep(-1)} disabled={min} aria-label={es ? 'Alejar' : 'Zoom out'} title={es ? 'Alejar' : 'Zoom out'}><Icon name="minus" size={14} /></button>
      <span>{value}</span>
      <button type="button" onClick={() => onStep(1)} disabled={max} aria-label={es ? 'Acercar' : 'Zoom in'} title={es ? 'Acercar' : 'Zoom in'}><Icon name="plus" size={14} /></button>
      <button type="button" onClick={onFit} aria-label={es ? 'Ajustar a la vista' : 'Fit to view'} title={es ? 'Ajustar a la vista' : 'Fit to view'}><Icon name="fit" size={14} /></button>
    </div>
  )
}

// Every way to start a tileset, with what it does and what it costs.
const METHODS = [
  ['gpt', 'text', ['Describir con GPT', 'Describe with GPT'], ['GPT elige materiales y colores; se dibuja por código', 'GPT picks materials and colours; drawn by code'], ['1 unidad', '1 unit']],
  ['image', 'spark', ['Imagen con OpenAI', 'OpenAI image'], ['Material ilustrado, con tu estilo si quieres', 'Illustrated material, in your own style'], ['5 unidades', '5 units']],
  ['blocks', 'grid', ['Bloques geométricos', 'Geometric blocks'], ['Marcos, figuras y relieve a tu medida', 'Frames, figures and relief to your taste'], null],
  ['templates', 'folder', ['Plantillas', 'Templates'], ['Biomas y terrenos listos para editar', 'Ready-made biomes and grounds'], null],
  ['import', 'upload', ['Importar imagen', 'Import image'], ['Convierte un PNG o JPG en tileset', 'Turn a PNG or JPG into a tileset'], null],
  ['draw', 'pencil', ['Dibujar a mano', 'Draw by hand'], ['Pinta un tile y se generan los demás', 'Paint one tile and get the rest'], null],
]

function CreateMethods({ es, onPick }) {
  const lang = es ? 0 : 1
  return (
    <div className="create-methods">
      <h2 className="panel-title">{es ? 'Crear un tileset' : 'Create a tileset'}</h2>
      {METHODS.map(([id, icon, title, copy, cost]) => (
        <button key={id} type="button" className="method" data-method={id} onClick={() => onPick(id)}>
          <Icon name={icon} size={18} />
          <span className="method-text"><b>{title[lang]}</b><small>{copy[lang]}</small></span>
          {cost && <span className="method-cost">{cost[lang]}</span>}
        </button>
      ))}
    </div>
  )
}

// Name and save, next to the steps so they are reachable from all of them.
function SaveTileset({ defaultName, onSave, disabled, primary, es }) {
  const [name, setName] = useState(defaultName)
  const [state, setState] = useState('')
  useEffect(() => { setName(defaultName) }, [defaultName])
  useEffect(() => {
    if (state !== 'done') return
    const timer = setTimeout(() => setState(''), 2000)
    return () => clearTimeout(timer)
  }, [state])
  const submit = async e => {
    e.preventDefault()
    if (state === 'busy') return
    setState('busy')
    setState(await onSave(name.trim() || defaultName) ? 'done' : 'error')
  }
  return (
    <form className="save-tileset" onSubmit={submit}>
      <input className="text-input" value={name} maxLength={60} onChange={e => setName(e.target.value)}
        placeholder={defaultName} aria-label={es ? 'Nombre del tileset' : 'Tileset name'} />
      <Btn size="sm" variant={primary ? 'primary' : 'solid'} icon="save" disabled={disabled || state === 'busy'}>
        {state === 'busy' ? (es ? 'Guardando…' : 'Saving…') : state === 'done' ? (es ? 'Guardado' : 'Saved') : (es ? 'Guardar' : 'Save')}
      </Btn>
      <span className={state === 'error' ? 'save-error' : 'sr-only'} role="status">
        {state === 'error' ? (es ? 'No se guardó' : 'Not saved') : state === 'done' ? (es ? 'Tileset guardado' : 'Tileset saved') : ''}</span>
    </form>
  )
}

// Saved palettes and generator settings; shared as text.
function PresetList({ presets, onLoad, onSave, onRemove, onImport, es }) {
  const [name, setName] = useState('')
  const [note, setNote] = useState('')
  const copy = async preset => {
    const data = JSON.stringify(preset)
    try { await navigator.clipboard.writeText(data); setNote(es ? 'Copiado. Pégalo donde quieras compartirlo.' : 'Copied. Paste it wherever you want to share it.') }
    catch { window.prompt(es ? 'Copia este texto para compartirlo:' : 'Copy this text to share it:', data) }
  }
  const load = () => {
    const data = window.prompt(es ? 'Pega el texto de los ajustes:' : 'Paste the settings text:')
    if (!data) return
    try {
      const preset = JSON.parse(data)
      if (!preset.colors) throw new Error('colors')
      onImport(preset); setNote('')
    } catch { setNote(es ? 'Ese texto no contiene ajustes válidos.' : 'That text has no valid settings.') }
  }
  return (
    <div className="preset-list">
      <form className="field-inline" onSubmit={e => { e.preventDefault(); if (name.trim()) { onSave(name.trim()); setName('') } }}>
        <input className="text-input" value={name} maxLength={40} onChange={e => setName(e.target.value)} placeholder={es ? 'Nombre de estos ajustes' : 'Name for these settings'} aria-label={es ? 'Nombre de los ajustes' : 'Settings name'} />
        <Btn size="sm" variant="outline" disabled={!name.trim()}>{es ? 'Guardar' : 'Save'}</Btn>
      </form>
      {presets.map(p => (
        <div key={p.id} className="preset-row">
          <button type="button" className="preset-name" onClick={() => onLoad?.(p)}>{p.name || (es ? 'Sin nombre' : 'Untitled')}</button>
          <button type="button" className="icon-btn" onClick={() => copy(p)} title={es ? 'Copiar para compartir' : 'Copy to share'} aria-label={es ? 'Copiar para compartir' : 'Copy to share'}><Icon name="copy" size={15} /></button>
          <button type="button" className="icon-btn danger" title={es ? 'Eliminar' : 'Delete'} aria-label={es ? 'Eliminar' : 'Delete'}
            onClick={() => { if (window.confirm(es ? `¿Eliminar “${p.name}”?` : `Delete “${p.name}”?`)) onRemove(p.id) }}><Icon name="trash" size={15} /></button>
        </div>
      ))}
      {!presets.length && <p className="hint">{es ? 'Guarda la paleta y los ajustes actuales para reutilizarlos en otro tileset.' : 'Save the current palette and settings to reuse them in another tileset.'}</p>}
      <button type="button" className="text-btn" onClick={load}>{es ? 'Importar desde texto' : 'Import from text'}</button>
      {note && <p className="hint" role="status">{note}</p>}
    </div>
  )
}

export function EditorWorkspace({
  mode, setMode, tileSize, setTileSize, biome, onColorChange, onProceduralParamChange, onResetColors, onShuffleColors,
  onLoadPreset,onBrowseTemplates,
  drawing, tiles, source, canRevise, onRevise, onGenerate, onAITile, onAIProcedural, onAIPlatform, platform, onRestyle, onAIRecolor, biomeId,
  editingTile = null, overrideDraw, overriddenTiles = [],
  onEditTile, onApplyTileEdit, onCancelTileEdit, onResetTileOverride,
  animFrameCount = 1, setAnimFrameCount, canAnimate = false, animFrames = null,
  onUseInLevel = null, defaultName, onSave,
  active = true,
}) {
  const { t,language } = useI18n()
  const es=language==="es"
  const scene=useScene()
  const [step,setStep]=useState(mode==='draw'?'edit':'create')
  const panel=useRef(null)
  const testing=step==='test', exporting=step==='export'
  const editing=step==='edit', creating=step==='create'
  const revision=useRevisions(biome,onRevise,es)
  const canEditGPT=editing&&mode==='procedural'&&canRevise&&editingTile==null
  const revising=canEditGPT&&revision.open
  const inScene=testing||creating
  const steps=[
    ['create','spark',es?'Crear':'Create'],['edit','brush',es?'Editar':'Edit'],
    ['test','play',es?'Probar':'Test'],['export','download',es?'Exportar':'Export'],
  ]
  const navigate=next=>{
    if(next===step||editingTile!=null)return
    if(mode==='draw'&&editing&&next!=='create')onGenerate()
    setStep(next)
  }
  useEffect(()=>{panel.current.scrollTop=0},[step])
  // Chosen creation method ('' = the list). AI panels stay mounted once opened,
  // so going back to the list never cancels a request already paid for.
  const [create,setCreate]=useState('')
  const [opened,setOpened]=useState({})
  const pickMethod=id=>{
    if(id==='draw'){setMode('draw');setCreate('');setStep('edit');return}
    if(mode==='draw')setMode('procedural')
    if(id==='templates'){onBrowseTemplates();return}
    setOpened(o=>({...o,[id]:true}))
    setCreate(id)
  }
  const method=METHODS.find(([id])=>id===create)
  const blocks=biome.proceduralParams?.blocks
  const applyBlocks=preset=>{
    if(overriddenTiles.length&&!window.confirm(es?'Se perderán los retoques hechos a mano en este tileset. ¿Continuar?':'Hand edits in this tileset will be lost. Continue?'))return
    onLoadPreset(preset)
  }
  const { presets, savePreset, removePreset, importPreset } = usePresets()
  const [autoFit,setAutoFit]=useState(true)
  const [zoom, setZoom] = useState(() => fitSheetZoom(tileSize))
  const [exportScale, setExportScale] = useState(1)
  const cols = 8
  const rows = 6
  const isEditingTile = editingTile != null && overrideDraw

  // Keep the procedural sheet fitted when the tile size changes.
  useEffect(() => { setAutoFit(true); setZoom(fitSheetZoom(tileSize)) }, [tileSize])

  const changeZoom = (delta) =>
    drawing.setZoom((z) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z + delta)))
  const changeSheetZoom = delta => {
    setAutoFit(false)
    setZoom(z=>Math.max(MIN_ZOOM,Math.min(MAX_ZOOM,z+delta)))
  }
  const changeOverrideZoom = (delta) =>
    overrideDraw?.setZoom((z) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z + delta)))

  // Shortcuts belong to the visible canvas. A hidden drawing must never
  // consume a scene undo, or a native text field's undo.
  const history=revising?{undo:()=>revision.travel(false),redo:()=>revision.travel(true)}:testing?scene:exporting?null:isEditingTile?overrideDraw:mode==='draw'&&editing?drawing:null
  useEffect(()=>{
    if(!active||!history)return
    const keydown=e=>{
      if(e.defaultPrevented||(!e.ctrlKey&&!e.metaKey)||e.altKey)return
      if(e.target?.matches?.('input,textarea,select')||e.target?.isContentEditable)return
      const key=e.key.toLowerCase()
      if(key!=='z'&&key!=='y')return
      e.preventDefault()
      if(key==='y'||e.shiftKey)history.redo()
      else history.undo()
    }
    window.addEventListener('keydown',keydown)
    return ()=>window.removeEventListener('keydown',keydown)
  },[active,history])

  const [pickedFormat, setExportFormat] = useState(null)
  const span = materialSpan(tiles), continuous = span > 0
  const exportFormat = pickedFormat === '192' && !continuous ? '48' : pickedFormat || (continuous ? '192' : '48')
  const exportBlocks = exportFormat === '192' ? span * span : 1 + (animFrames?.length || 0)

  const handleExport = () => {
    if (!tiles) return
    exportTilesheet(tiles, tileSize, `tileset_${biomeId || 'custom'}_${tileSize}px.png`, exportScale, animFrames, exportFormat)
  }

  return (
    <div className="editor-grid tileset-flow">
      <nav className="flow-nav" aria-label={es?'Herramientas del tileset':'Tileset tools'}>
        {steps.map(([id,icon,label])=><button key={id} data-step={id} aria-pressed={step===id}
          disabled={editingTile!=null&&id!==step} onClick={()=>navigate(id)}>
          <Icon name={icon} size={17}/>{label}
        </button>)}
        <span className="spacer"/>
        <SaveTileset defaultName={defaultName} onSave={onSave} disabled={!tiles||isEditingTile||revising} primary={editing||testing} es={es}/>
      </nav>
      <aside className="panel">
        <div className="panel-scroll" ref={panel}>
          {testing&&<SceneOptions scene={scene} es={es}/>}
          <div hidden={!exporting} className="flow-export">
          <Section dense title={es?'Atlas PNG':'PNG sheet'} icon="download">
            <label className="field-label">{es?'Formato':'Format'}</label>
            <Segmented
              full
              size="sm"
              value={exportFormat}
              onChange={setExportFormat}
              options={[...(continuous ? [{ value: '192', label: `${span * span} × 48` }] : []), { value: '48', label: '48 tiles' }, { value: '16', label: '16 tiles' }]}
            />
            {exportFormat === '192' && <small className="hint">{es
              ? `${span * span} bloques de 48 para que el dibujo continúe entre tiles. Bloque para la celda x, y: (y % ${span}) × ${span} + x % ${span}. El ZIP de escena ya lo aplica.`
              : `${span * span} blocks of 48 so the drawing continues across tiles. Block for cell x, y: (y % ${span}) × ${span} + x % ${span}. The scene ZIP already applies it.`}</small>}
            <label className="field-label">{es?'Escala':'Scale'}</label>
            <Segmented
              full
              size="sm"
              value={exportScale}
              onChange={setExportScale}
              options={[{ value: 1, label: '1×' }, { value: 2, label: '2×' }, { value: 4, label: '4×' }]}
            />
            <div className="export-info">
              <span>{es?'Salida':'Output'}</span>
              <b>{(exportFormat === '16' ? 4 : cols) * tileSize * exportScale} × {(exportFormat === '16' ? 4 : rows) * tileSize * exportScale * exportBlocks}px</b>
            </div>
            <Btn variant="primary" icon="download" full style={{ marginTop: 10 }} disabled={!tiles} onClick={handleExport}>{es?'Descargar PNG':'Download PNG'}</Btn>
          </Section>
            <SceneDownload source={source} scene={scene} es={es}/>
          </div>
          {canEditGPT&&<div className="revision-tools">
            <Btn icon="spark" full variant={revising?'outline':'accentSoft'} onClick={()=>revision.setOpen(!revision.open)}>
              {revising?(es?'Volver a ajustes':'Back to settings'):(es?'Editar con GPT':'Edit with GPT')}
            </Btn>
            {revising&&<RevisionPanel edit={revision} es={es} base={biome}/>}
          </div>}
          <div hidden={testing||exporting||!!isEditingTile||revising}>
          <div hidden={!creating}>
            {!create&&<CreateMethods es={es} onPick={pickMethod}/>}
            {method&&<button type="button" className="method-back" onClick={()=>setCreate('')}>
              <Icon name="back" size={16}/><span>{es?'Otras formas de crear':'Other ways to create'}</span></button>}
            {method&&<h2 className="panel-title method-title">{method[2][es?0:1]}</h2>}
            <div className="method-body">
              {opened.gpt&&<div hidden={create!=='gpt'}><GptPalette key={tileSize} size={tileSize} onApply={spec=>{onLoadPreset(spec);setCreate('');navigate('edit')}} locked={!!overriddenTiles.length||editingTile!=null}/></div>}
              {opened.image&&<div hidden={create!=='image'}><Suspense fallback={<p className="hint">{es?'Cargando…':'Loading…'}</p>}>
                <AIProceduralPanel tileSize={tileSize} paletteHint={biome.colors}
                  onGenerated={onAIProcedural} onPlatform={onAIPlatform} onRecolor={onAIRecolor} canRecolor={!!biomeId} />
              </Suspense></div>}
              {create==='blocks'&&<>
                <p className="hint">{es?'Elige un punto de partida y ajústalo. Los colores se cambian en Editar.':'Pick a starting point and adjust it. Change the colours in Edit.'}</p>
                <BlockPresets es={es} active={blocks?(biome.label||biome.name):null} onApply={applyBlocks}/>
                {blocks&&<BlockControls params={biome.proceduralParams} onChange={onProceduralParamChange} es={es}/>}
              </>}
              {create==='import'&&<Suspense fallback={<p className="hint">{es?'Cargando…':'Loading…'}</p>}><AIProceduralPanel importOnly tileSize={tileSize} paletteHint={biome.colors} onGenerated={onAIProcedural} onRecolor={onAIRecolor} canRecolor={!!biomeId}/></Suspense>}
            </div>
          </div>

          {mode === 'procedural' && (
            <>
              <div hidden={!editing}>
              {platform&&<Section title={es?'Estilo de dibujo':'Drawing style'} icon="brush">
                <TilesetStyle definition={platform} edited={!!overriddenTiles.length} onApply={onRestyle} es={es}/>
              </Section>}
              <Section
                title={es?"Paleta":"Palette"}
                icon="brush"
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  {PAL_KEYS.map(([k, label]) => (
                    <ColorRow key={k} label={es?({primary:"Principal",secondary:"Secundario",border:"Borde",highlight:"Luz",shadow:"Sombra"})[k]:label} value={biome.colors[k]} onChange={(v) => onColorChange(k, v)} />
                  ))}
                </div>
                <div className="row-btns">
                  <Btn size="sm" variant="outline" icon="dice" full onClick={onShuffleColors}>{t('shuffle')}</Btn>
                  <Btn size="sm" variant="outline" icon="reset" full onClick={onResetColors}>{t('reset')}</Btn>
                </div>
              </Section>
              {blocks?<Section key="blocks" title={es?'Bloques geométricos':'Geometric blocks'} icon="grid">
                <BlockControls params={biome.proceduralParams} onChange={onProceduralParamChange} es={es}/>
              </Section>:<Section title={t('generatorSettings')} defaultOpen={false} icon="grid">
                <label className="field-label">{es?'Grosor del borde':'Edge thickness'}</label>
                <input type="range" min="1" max={Math.max(4, Math.floor(tileSize / 2))} value={biome.proceduralParams?.edgeWidth ?? Math.max(2, Math.round(tileSize / 6))} onChange={e => onProceduralParamChange?.('edgeWidth', parseInt(e.target.value, 10))} className="slider" />
                <label className="field-label">{language==='es'?'Semilla':'Seed'}</label>
                <input className="text-input" type="number" value={biome.proceduralParams?.seed??4242}
                  onChange={e=>onProceduralParamChange?.('seed',Number(e.target.value)>>>0)} />
              </Section>}
              {canAnimate&&<Section title={es?'Fotogramas':'Frames'} icon="image" defaultOpen={false}>
                <Segmented full size="sm" value={animFrameCount} onChange={setAnimFrameCount}
                  options={[1,2,3,4].map(n=>({value:n,label:String(n)}))}/>
              </Section>}
            <Section title={t('presetLibrary')} defaultOpen={false} icon="folder">
              <PresetList presets={presets} es={es} onLoad={onLoadPreset} onRemove={removePreset} onImport={importPreset}
                onSave={name=>savePreset({ name, biomeId: biome.biomeId || biomeId || biome.id, colors: biome.colors, proceduralParams: biome.proceduralParams })}/>
            </Section>
              </div>
            </>
          )}

          {mode === 'draw' && (
            <div hidden={!editing}>
              <Section title={t('drawTools')} icon="brush">
                <ToolGrid tools={DRAW_TOOLS} value={drawing.tool} onChange={drawing.setTool} es={es} />
                <div className="field-row">
                  <span className="field-label">{es?'Grosor':'Size'}</span>
                  <Segmented full size="sm" value={drawing.brush} onChange={drawing.setBrush} label={es?'Grosor del pincel':'Brush size'}
                    options={[{ value: 1, label: '1 px' }, { value: 2, label: '2 px' }, { value: 3, label: '3 px' }]} />
                </div>

                <div className="row-btns">
                  <Btn size="sm" variant="outline" icon="undo" full onClick={drawing.undo} disabled={!drawing.canUndo}>{t('undo')}</Btn>
                  <Btn size="sm" variant="outline" icon="redo" full onClick={drawing.redo} disabled={!drawing.canRedo}>{t('redo')}</Btn>
                  <Btn size="sm" variant="outline" icon="trash" full onClick={drawing.clear}>{t('clear')}</Btn>
                </div>
              </Section>

              <Section title={t('color')} icon="picker">
                <ColorRow label={es?"Color activo":"Active colour"} value={drawing.activeColor} onChange={drawing.setActiveColor} />
                <div className="swatch-grid" style={{ marginTop: 8 }}>
                  {QUICK_SWATCHES.map((c) => (
                    <button
                      key={c}
                      className={`swatch ${drawing.activeColor === c ? 'active' : ''}`}
                      style={{ background: c }}
                      title={c}
                      onClick={() => drawing.setActiveColor(c)}
                    />
                  ))}
                </div>
              </Section>

              <Section title={t('tilingGuide')} icon="grid" defaultOpen={false}>
                <ul className="tiling-tips" style={{ marginTop: 0 }}>
                  <li>{es?'Haz que los bordes opuestos coincidan.':'Make opposite edges match.'}</li>
                  <li>{es?'Aleja los detalles de los bordes.':'Keep features away from the edges.'}</li>
                  <li>{es?'Evita formas grandes en el centro.':'Avoid big centred shapes.'}</li>
                  <li>{es?'Comprueba la vista repetida 3×3.':'Check the 3×3 repeated preview.'}</li>
                </ul>
              </Section>
              
              <Section title={es?'Generar pieza con OpenAI':'Generate tile with OpenAI'} icon="spark" defaultOpen={false}>
                <Suspense fallback={<p className="hint">{es?'Cargando…':'Loading…'}</p>}>
                  <AITilePanel tileSize={tileSize} paletteHint={biome.colors} onGenerated={onAITile} />
                </Suspense>
              </Section>
              <JsonImportExport drawing={drawing} tileSize={tileSize} setTileSize={setTileSize} />
            </div>
          )}

          </div>
          {isEditingTile&&<div className="flow-options">
            <strong>{es?'Pieza':'Tile'} #{editingTile}</strong>
            <small>{es?'Aplica o cancela los cambios para volver al atlas.':'Apply or cancel changes to return to the atlas.'}</small>
          </div>}
        </div>
      </aside>

      <main className="stage">
        <div className="stage-toolbar">
          <div className="biome-pill"><span className="dot" style={{ background: biome.colors.primary }} /> {defaultName}</div>
          <div className="spacer" />
          {revising?<span className="tool-meta">{es?'Semilla':'Seed'} {biome.proceduralParams?.seed??4242} &middot; {overriddenTiles.length} {es?(overriddenTiles.length===1?'retoque protegido':'retoques protegidos'):(overriddenTiles.length===1?'protected tile':'protected tiles')}</span>:
          inScene||exporting?<span className="tool-meta">
            {exporting?'PNG · '+exportFormat+' tiles':testing?(es?'Arrastra para pintar, clic derecho para borrar':'Drag to paint, right-click to erase'):(es?'Vista previa en terreno':'Terrain preview')}
          </span>:<>
          <span className="tool-meta">
            {isEditingTile ? `${es?'Pieza':'Tile'} ${editingTile}` : mode==='draw' ? `${tileSize} × ${tileSize} px` : (es?'Elige una pieza para retocarla':'Pick a tile to touch it up')}
          </span>
          {isEditingTile?<ZoomControl es={es} value={overrideDraw.zoom+'×'} onStep={changeOverrideZoom} onFit={()=>overrideDraw.setZoom(fitTileZoom(tileSize))} min={overrideDraw.zoom<=MIN_ZOOM} max={overrideDraw.zoom>=MAX_ZOOM}/>:
          mode==='draw'?<ZoomControl es={es} value={drawing.zoom+'×'} onStep={changeZoom} onFit={()=>drawing.setZoom(fitTileZoom(tileSize))} min={drawing.zoom<=MIN_ZOOM} max={drawing.zoom>=MAX_ZOOM}/>:
          <ZoomControl es={es} value={autoFit?(es?'Ajustado':'Fit'):zoom+'×'} onStep={changeSheetZoom} onFit={()=>{setAutoFit(true);setZoom(fitSheetZoom(tileSize))}} min={zoom<=MIN_ZOOM} max={zoom>=MAX_ZOOM}/>}
          </>}
        </div>

        <div className="stage-canvas">
          {revising?<RevisionPreview edit={revision} source={source} scene={scene} es={es} active={active}/>:
          inScene?<ScenePreview source={source} scene={scene} interactive={testing} active={active} es={es}/>:
          exporting?<OutputPreview source={source} format={exportFormat}/>:
          isEditingTile ? (
            <div className="draw-stage">
              <div className="canvas-frame">
                <PixelCanvas
                  pixels={overrideDraw.pixels}
                  tileSize={tileSize}
                  zoom={overrideDraw.zoom}
                  onStartStroke={overrideDraw.startStroke}
                  onContinueStroke={overrideDraw.continueStroke}
                  onEndStroke={overrideDraw.endStroke}
                  onZoomChange={changeOverrideZoom}
                />
              </div>
              <div className="tile-tools">
                <ToolGrid tools={OVERRIDE_TOOLS} value={overrideDraw.tool} onChange={overrideDraw.setTool} es={es} />
                <ColorRow label="Color" value={overrideDraw.activeColor} onChange={overrideDraw.setActiveColor} />
                <div className="swatch-grid">
                  {QUICK_SWATCHES.map((c) => (
                    <button key={c} className={`swatch ${overrideDraw.activeColor === c ? 'active' : ''}`}
                      style={{ background: c }} title={c} onClick={() => overrideDraw.setActiveColor(c)} />
                  ))}
                </div>
                <div className="row-btns">
                  <Btn size="sm" variant="outline" icon="undo" full onClick={overrideDraw.undo} disabled={!overrideDraw.canUndo}>{t('undo')}</Btn>
                  <Btn size="sm" variant="outline" icon="redo" full onClick={overrideDraw.redo} disabled={!overrideDraw.canRedo}>{t('redo')}</Btn>
                </div>
                <p className="hint">{es?'Aplica la pieza para conservar el retoque.':'Apply the tile to keep this edit.'}</p>
              </div>
            </div>
          ) : mode === 'draw' ? (
            <div className="draw-stage">
              <div className="canvas-frame">
                <PixelCanvas
                  pixels={drawing.pixels}
                  tileSize={tileSize}
                  zoom={drawing.zoom}
                  onStartStroke={drawing.startStroke}
                  onContinueStroke={drawing.continueStroke}
                  onEndStroke={drawing.endStroke}
                  onZoomChange={changeZoom}
                />
              </div>
              <div className="draw-previews">
                <TilePreviewMosaic pixels={drawing.committedPixels} tileSize={tileSize} />
                <span className="tool-meta">{es?'Tileset generado':'Generated sheet'}</span>
                <SheetCanvas tiles={tiles} tileSize={tileSize} scale={1} className="preview-canvas"
                  onSelectTile={onEditTile} hint={es?'Clic en una pieza para retocarla':'Click a tile to touch it up'} markedTiles={overriddenTiles} active={active}/>
              </div>
            </div>
          ) : (
            <div className={autoFit?'canvas-frame sheet-fit':'canvas-frame'}>
              <SheetCanvas tiles={tiles} tileSize={tileSize} scale={zoom} className="main-canvas"
                onZoomChange={changeSheetZoom} onSelectTile={onEditTile} hint={es?'Clic en una pieza para retocarla':'Click a tile to touch it up'} markedTiles={overriddenTiles}
                frames={animFrames} active={active} smooth={biome.smooth || false} />
            </div>
          )}
        </div>

        {(revising||isEditingTile||testing||(editing&&mode==='draw'))&&<div className="stage-actions">
          {revising?(revision.draft?<>
            <Btn variant="outline" onClick={revision.discard}>{es?'Descartar':'Discard'}</Btn>
            <Btn variant="primary" disabled={revision.loading} onClick={revision.commit}>{es?'Aplicar cambios':'Apply changes'}</Btn>
          </>:<span className="hint">{es?'Pide cambios y revisa la propuesta antes de aplicarla.':'Request changes and review before applying.'}</span>):
          isEditingTile?<>
            {overriddenTiles.includes(editingTile)&&<Btn variant="danger" icon="reset" onClick={onResetTileOverride}>{es?'Quitar retoque':'Remove touch-up'}</Btn>}
            <Btn variant="outline" onClick={onCancelTileEdit}>{es?'Cancelar':'Cancel'}</Btn>
            <Btn variant="primary" onClick={onApplyTileEdit}>{es?'Aplicar pieza':'Apply tile'}</Btn>
          </>:
          testing?<Btn icon="layers" variant="outline" onClick={onUseInLevel}>{es?'Agregar tileset al nivel':'Add tileset to level'}</Btn>:
          <Btn variant="outline" icon="grid" onClick={onGenerate}>{es?'Generar desde dibujo':'Generate from drawing'}</Btn>}
        </div>}
      </main>
    </div>
  )
}
