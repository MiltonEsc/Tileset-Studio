import {useRevisions,RevisionPanel,RevisionPreview} from './GptRevision.jsx'
import {SceneDownload,SceneOptions,ScenePreview,OutputPreview,useScene} from './ScenePreview.jsx'
import {ArtDirection} from './ArtDirection.jsx'
import {GptPalette} from './GptPalette.jsx'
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
import { ANIM_FRAME_MS } from '../../core/tilesetDefinition.js'
import { spriteCookDefaultPadding } from '../../core/spritecookGen.js'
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
  { id: 'pencil',     icon: 'brush',  label: 'Pencil' },
  { id: 'eraser',     icon: 'eraser', label: 'Eraser' },
  { id: 'fill',       icon: 'bucket', label: 'Fill' },
  { id: 'line',       icon: 'rect',   label: 'Line' },
  { id: 'rect',       icon: 'rect',   label: 'Rect' },
  { id: 'rectFill',   icon: 'rect',   label: 'RectF' },
  { id: 'eyedropper', icon: 'picker', label: 'Pick' },
]


// Zoom bounds — shared by the Manual draw canvas and the Procedural sheet
// (wheel + −/+/Fit), matching the Assets view.
const MIN_ZOOM = 1
const MAX_ZOOM = 32
// Fit a single tile (draw canvas) vs. the full 8×6 sheet (procedural) to the stage.
const fitTileZoom  = (size) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.floor(360 / size)))
const fitSheetZoom = (size) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM,
  Math.floor(Math.min(540 / (8 * size), 430 / (6 * size)))))

function SheetCanvas({ tiles, tileSize, scale, className, onZoomChange, onSelectTile, markedTiles, frames, active = true, smooth = false }) {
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
      title={onSelectTile ? 'Click a tile to edit it' : undefined}
    />
  )
}

const OVERRIDE_TOOLS = [
  ['pencil', 'Pencil'],
  ['eraser', 'Eraser'],
  ['fill', 'Fill'],
  ['eyedropper', 'Pick'],
]

export function EditorWorkspace({
  mode, setMode, tileSize, setTileSize, biome, onColorChange, onProceduralParamChange, onResetColors, onShuffleColors,
  onLoadPreset,onBrowseTemplates,
  drawing, tiles, source, canRevise, onRevise, onGenerate, onAITile, onAIProcedural, onAIPlatform, onAIRecolor, biomeId, savedCount,
  editingTile = null, overrideDraw, overriddenTiles = [],
  onEditTile, onApplyTileEdit, onCancelTileEdit, onResetTileOverride,
  animFrameCount = 1, setAnimFrameCount, canAnimate = false, animFrames = null,
  onUseInLevel = null,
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
  const canEditGPT=editing&&mode==='procedural'&&canRevise&&editingTile==null&&biome.proceduralParams?.engine!=='spritecook'
  const revising=canEditGPT&&revision.open
  const inScene=testing||(creating&&mode==='procedural')
  const steps=[
    ['create','spark',es?'Crear':'Create'],['edit','brush',es?'Editar':'Edit'],
    ['test','play',es?'Probar':'Test'],['export','download',es?'Exportar':'Export'],
  ]
  const navigate=next=>{
    if(next===step||editingTile!=null)return
    if(mode==='draw'&&(creating||editing)&&(next==='test'||next==='export'))onGenerate()
    setStep(next)
  }
  useEffect(()=>{panel.current.scrollTop=0},[step])
  const [create,setCreate]=useState("")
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
  const history=revising?{undo:()=>revision.travel(false),redo:()=>revision.travel(true)}:testing?scene:exporting?null:isEditingTile?overrideDraw:mode==='draw'?drawing:null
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

  const [exportFormat, setExportFormat] = useState('48')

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
        <span className="flow-meta">{tileSize}px &middot; {cols*rows} tiles &middot; {savedCount} {es?'guardados':'saved'}</span>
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
              options={[{ value: '48', label: '48 tiles' }, { value: '16', label: '16 tiles' }]}
            />
            <label className="field-label" style={{ marginTop: 12 }}>{es?'Escala':'Scale'}</label>
            <Segmented
              full
              size="sm"
              value={exportScale}
              onChange={setExportScale}
              options={[{ value: 1, label: '1×' }, { value: 2, label: '2×' }, { value: 4, label: '4×' }]}
            />
            <div className="export-info">
              <span>{es?'Salida':'Output'}</span>
              <b>{(exportFormat === '16' ? 4 : cols) * tileSize * exportScale} × {(exportFormat === '16' ? 4 : rows) * tileSize * exportScale * (1+(animFrames?.length||0))}px</b>
            </div>
            <Btn variant="primary" icon="download" full style={{ marginTop: 10 }} disabled={!tiles} onClick={handleExport}>{t('export')} PNG</Btn>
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
          <Section title={t('mode')} icon="layers">
            <Segmented
              full
              size="sm"
              value={mode}
              onChange={value=>{setMode(value);if(value==='draw')navigate('edit')}}
              options={[{ value: 'procedural', label: t('procedural') }, { value: 'draw', label: t('draw') }]}
            />
          </Section>

          {mode === 'procedural' && (
            <>
              <div hidden={!creating}>
              <Section title={es?'Crear':'Create'} icon="spark">
                <div className="art-create">
                  <button aria-expanded={create==='gpt'} onClick={()=>setCreate(create==='gpt'?'':'gpt')}>{es?'Crear con GPT':'Create with GPT'}</button>
                  <button onClick={()=>{setCreate('');onBrowseTemplates()}}>{es?'Explorar plantillas':'Browse templates'}</button>
                  <button aria-expanded={create==='import'} onClick={()=>setCreate(create==='import'?'':'import')}>{es?'Importar imagen':'Import image'}</button>
                </div>
                {create==='gpt'&&<GptPalette key={tileSize} size={tileSize} onApply={spec=>{onLoadPreset(spec);navigate('edit')}} locked={!!overriddenTiles.length||editingTile!=null}/>}
                {create==='import'&&<Suspense fallback="..."><AIProceduralPanel importOnly tileSize={tileSize} paletteHint={biome.colors} onGenerated={onAIProcedural} onRecolor={onAIRecolor} canRecolor={!!biomeId}/></Suspense>}
              </Section>
              </div>
              <div hidden={!editing}>
              <Section
                title={`${es?"Paleta":"Palette"} · ${biome.label || biome.name || 'Custom'}`}
                icon="brush"
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  {PAL_KEYS.map(([k, label]) => (
                    <ColorRow key={k} label={es?({primary:"Principal",secondary:"Secundario",border:"Borde",highlight:"Luz",shadow:"Sombra"})[k]:label} value={biome.colors[k]} onChange={(v) => onColorChange(k, v)} />
                  ))}
                </div>
                <div className="row-btns">
                  <Btn size="sm" variant="accentSoft" icon="dice" full onClick={onShuffleColors}>{t('shuffle')}</Btn>
                  <Btn size="sm" variant="outline" icon="reset" full onClick={onResetColors}>{t('reset')}</Btn>
                </div>
              </Section>
              {biome.proceduralParams?.engine!=='spritecook'&&
                <Section title={es?'Direcci\u00f3n de arte 2.1':'Art direction 2.1'} defaultOpen={false} icon="grid">
                  <ArtDirection biome={biome} onChange={onProceduralParamChange} es={es} size={tileSize}/>
                </Section>}
              <Section title={t('generatorSettings')} defaultOpen={false} icon="grid">
                <label className="field-label">{es?'Acabado':'Finish'}</label>
                <Segmented
                  full
                  size="sm"
                  value={biome.proceduralParams?.engine ?? 'default'}
                  onChange={v => onProceduralParamChange?.('engine', v)}
                  options={[{ value: 'default', label: 'Pixel Art' }, { value: 'spritecook', label: 'SpriteCook' }]}
                />
                
                {biome.proceduralParams?.engine === 'spritecook' ? (
                  <>
                    <label className="field-label" style={{ marginTop: 12 }}>Transparent edge padding</label>
                    <input type="range" min="0" max={Math.floor(tileSize / 3)} value={biome.proceduralParams?.padding ?? spriteCookDefaultPadding(tileSize)} onChange={e => onProceduralParamChange?.('padding', parseInt(e.target.value, 10))} className="slider" />
                    
                    <label className="field-label" style={{ marginTop: 12 }}>Corner Radius</label>
                    <input type="range" min="0" max={Math.floor(tileSize / 2)} value={biome.proceduralParams?.cornerRadius ?? Math.floor(tileSize * 0.2)} onChange={e => onProceduralParamChange?.('cornerRadius', parseInt(e.target.value, 10))} className="slider" />
                    
                    <label className="field-label" style={{ marginTop: 12 }}>Edge Noise</label>
                    <input type="range" min="0" max="100" value={Math.round((biome.proceduralParams?.edgeNoise ?? 2.0) * 20)} onChange={e => onProceduralParamChange?.('edgeNoise', parseInt(e.target.value, 10) / 20)} className="slider" />
                    
                    <label className="field-label" style={{ marginTop: 12 }}>Texture Noise</label>
                    <input type="range" min="0" max="100" value={Math.round((biome.proceduralParams?.textureNoise ?? 0.1) * 200)} onChange={e => onProceduralParamChange?.('textureNoise', parseInt(e.target.value, 10) / 200)} className="slider" />
                    
                    <label className="field-label" style={{ marginTop: 12 }}>Flecks</label>
                    <input type="range" min="0" max="100" value={Math.round((biome.proceduralParams?.flecks ?? 0.05) * 400)} onChange={e => onProceduralParamChange?.('flecks', parseInt(e.target.value, 10) / 400)} className="slider" />
                  </>
                ) : (
                  <>
                    <label className="field-label" style={{ marginTop: 12 }}>{es?'Grosor del borde':'Edge thickness'}</label>
                    <input type="range" min="1" max={Math.max(4, Math.floor(tileSize / 2))} value={biome.proceduralParams?.edgeWidth ?? Math.max(2, Math.round(tileSize / 6))} onChange={e => onProceduralParamChange?.('edgeWidth', parseInt(e.target.value, 10))} className="slider" />
                    
                    <label className="field-label">{language==='es'?'Semilla':'Seed'}</label>
                    <input className="text-input" type="number" value={biome.proceduralParams?.seed??4242}
                      onChange={e=>onProceduralParamChange?.('seed',Number(e.target.value)>>>0)} />
                  </>
                )}
              </Section>
              {canAnimate&&<Section title={es?'Fotogramas':'Frames'} icon="image" defaultOpen={false}>
                <Segmented full size="sm" value={animFrameCount} onChange={setAnimFrameCount}
                  options={[1,2,3,4].map(n=>({value:n,label:String(n)}))}/>
              </Section>}
            <Section title={t('presetLibrary')} defaultOpen={false} icon="folder">
              <div style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
                <Btn size="sm" variant="outline" full onClick={() => {
                  const name = prompt('Preset name:')
                  if (name) {
                    savePreset({ name, biomeId: biome.biomeId || biomeId || biome.id, colors: biome.colors, proceduralParams: biome.proceduralParams })
                  }
                }}>Save Current</Btn>
                <Btn size="sm" variant="outline" full onClick={() => {
                  const data = prompt('Paste preset JSON:')
                  if (data) {
                    try {
                      const p = JSON.parse(data)
                      if (p.colors) importPreset(p)
                    } catch (e) {
                      alert('Invalid preset data')
                    }
                  }
                }}>Import</Btn>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 150, overflowY: 'auto' }}>
                {presets.map(p => (
                  <div key={p.id} style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                    <Btn size="sm" variant="outline" style={{ flex: 1, justifyContent: 'flex-start', textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis' }} onClick={() => onLoadPreset && onLoadPreset(p)}>
                      {p.name || 'Untitled'}
                    </Btn>
                    <Btn size="sm" variant="outline" onClick={() => {
                      const data = JSON.stringify(p)
                      if (navigator.clipboard) {
                        navigator.clipboard.writeText(data).then(() => alert('Copied to clipboard!'))
                      } else {
                        prompt('Copy this JSON to share:', data)
                      }
                    }} title="Copy JSON">Share</Btn>
                    <Btn size="sm" variant="outline" onClick={() => {
                      if (confirm('Delete preset?')) removePreset(p.id)
                    }} title="Delete" aria-label="Delete"><Icon name="trash" size={14} /></Btn>
                  </div>
                ))}
                {presets.length === 0 && <div className="hint" style={{ textAlign: 'center' }}>No presets saved.</div>}
              </div>
            </Section>
              </div>
            </>
          )}

          {mode === 'draw' && (
            <>
              <Section title={t('drawTools')} icon="brush">
                <div className="tool-grid">
                  {DRAW_TOOLS.map((t) => (
                    <button
                      key={t.id}
                      className={`tool-btn ${drawing.tool === t.id ? 'on' : ''}`}
                      onClick={() => drawing.setTool(t.id)}
                      title={t.label}
                    >
                      <Icon name={t.icon} size={19} />
                      <span>{t.label}</span>
                    </button>
                  ))}
                </div>
                
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 12 }}>
                  <label className="field-label" style={{ margin: 0 }}>Size</label>
                  <div style={{ flex: 1 }}>
                    <Segmented
                      full
                      size="sm"
                      value={drawing.brush}
                      onChange={drawing.setBrush}
                      options={[{ value: 1, label: '1px' }, { value: 2, label: '2px' }, { value: 3, label: '3px' }]}
                    />
                  </div>
                </div>

                <div className="row-btns">
                  <Btn size="sm" variant="outline" icon="undo" full onClick={drawing.undo} disabled={!drawing.canUndo}>{t('undo')}</Btn>
                  <Btn size="sm" variant="outline" icon="redo" full onClick={drawing.redo} disabled={!drawing.canRedo}>{t('redo')}</Btn>
                  <Btn size="sm" variant="outline" icon="trash" full onClick={drawing.clear}>{t('clear')}</Btn>
                </div>
              </Section>

              <Section title={t('color')} icon="picker">
                <ColorRow label="Active" value={drawing.activeColor} onChange={drawing.setActiveColor} />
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
                  <li>Make opposite edges match.</li>
                  <li>Keep features away from borders.</li>
                  <li>Avoid big centered shapes.</li>
                  <li>Check the <b>Tiled preview 3×3</b>.</li>
                </ul>
              </Section>
              
              <JsonImportExport drawing={drawing} tileSize={tileSize} setTileSize={setTileSize} />
            </>
          )}

          <div hidden={!creating}>
          <Section title={es?'Imagen con OpenAI':'OpenAI image'} icon="spark" defaultOpen={false}>
            <Suspense fallback={<div className="ai-hint">Loading AI…</div>}>
              {mode === 'draw'
                ? <AITilePanel tileSize={tileSize} paletteHint={biome.colors} onGenerated={onAITile} />
                : <AIProceduralPanel tileSize={tileSize} paletteHint={biome.colors}
                    onGenerated={onAIProcedural} onPlatform={onAIPlatform} onRecolor={onAIRecolor} canRecolor={!!biomeId} />}
            </Suspense>
          </Section>
          </div>
          </div>
          {isEditingTile&&<div className="flow-options">
            <strong>{es?'Pieza':'Tile'} #{editingTile}</strong>
            <small>{es?'Aplica o cancela los cambios para volver al atlas.':'Apply or cancel changes to return to the atlas.'}</small>
          </div>}
        </div>
      </aside>

      <main className="stage">
        <div className="stage-toolbar">
          <div className="biome-pill"><span className="dot" style={{ background: biome.colors.primary }} /> {biome.label||biome.name}</div>
          <div className="spacer" />
          {revising?<span className="tool-meta">{es?'Semilla':'Seed'} {biome.proceduralParams?.seed??4242} &middot; {overriddenTiles.length} {es?(overriddenTiles.length===1?'retoque protegido':'retoques protegidos'):(overriddenTiles.length===1?'protected tile':'protected tiles')}</span>:
          inScene||exporting?<span className="tool-meta">
            {exporting?'PNG '+exportFormat+' tiles':testing?(es?'Arrastra para pintar':'Drag to paint'):(es?'Vista de terreno':'Terrain preview')}
          </span>:<>
          <span className="tool-meta">
            {isEditingTile ? `${es?'Pieza':'Editing tile'} #${editingTile}` : `${cols} × ${rows} · ${tileSize}px`}
          </span>
          <div className="zoom-ctrl">
            {isEditingTile ? (
              <>
                <button onClick={() => changeOverrideZoom(-1)} disabled={overrideDraw.zoom <= MIN_ZOOM} title="Zoom out">−</button>
                <span>{overrideDraw.zoom}×</span>
                <button onClick={() => changeOverrideZoom(1)} disabled={overrideDraw.zoom >= MAX_ZOOM} title="Zoom in">+</button>
                <button onClick={() => overrideDraw.setZoom(fitTileZoom(tileSize))} title="Fit to stage" style={{ fontSize: 10, padding: '0 6px' }}>{t('fit')}</button>
              </>
            ) : mode === 'draw' ? (
              <>
                <button onClick={() => changeZoom(-1)} disabled={drawing.zoom <= MIN_ZOOM} title="Zoom out">−</button>
                <span>{drawing.zoom}×</span>
                <button onClick={() => changeZoom(1)} disabled={drawing.zoom >= MAX_ZOOM} title="Zoom in">+</button>
                <button onClick={() => drawing.setZoom(fitTileZoom(tileSize))} title="Fit to stage" style={{ fontSize: 10, padding: '0 6px' }}>{t('fit')}</button>
              </>
            ) : (
              <>
                <button onClick={() => changeSheetZoom(-1)} disabled={zoom <= MIN_ZOOM} title="Zoom out">−</button>
                <span>{autoFit?'Auto':zoom+'\u00d7'}</span>
                <button onClick={() => changeSheetZoom(1)} disabled={zoom >= MAX_ZOOM} title="Zoom in">+</button>
                <button onClick={() => {setAutoFit(true);setZoom(fitSheetZoom(tileSize))}} title="Fit to stage" style={{ fontSize: 10, padding: '0 6px' }}>{t('fit')}</button>
              </>
            )}
          </div>
          </>}
        </div>

        <div className="stage-canvas">
          {revising?<RevisionPreview edit={revision} source={source} scene={scene} es={es} active={active}/>:
          inScene?<ScenePreview source={source} scene={scene} interactive={testing} active={active} es={es}/>:
          exporting?<OutputPreview source={source} format={exportFormat}/>:
          isEditingTile ? (
            <div style={{ display: 'flex', gap: 18, alignItems: 'flex-start', flexWrap: 'wrap', justifyContent: 'center' }}>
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
              <div style={{ width: 170, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div className="gen-mini-row">
                  {OVERRIDE_TOOLS.map(([id, label]) => (
                    <button key={id} className={`gen-mini-btn ${overrideDraw.tool === id ? 'on' : ''}`}
                      onClick={() => overrideDraw.setTool(id)} title={label}>{label}</button>
                  ))}
                </div>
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
            <div style={{ display: 'flex', gap: 18, alignItems: 'flex-start', flexWrap: 'wrap', justifyContent: 'center' }}>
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
                <small className="hint">{es?'Atlas generado':'Generated sheet'}</small>
                <SheetCanvas tiles={tiles} tileSize={tileSize} scale={1} className="preview-canvas"
                  onSelectTile={onEditTile} markedTiles={overriddenTiles} active={active}/>
              </div>
            </div>
          ) : (
            <div className={autoFit?'canvas-frame sheet-fit':'canvas-frame'}>
              <SheetCanvas tiles={tiles} tileSize={tileSize} scale={zoom} className="main-canvas"
                onZoomChange={changeSheetZoom} onSelectTile={onEditTile} markedTiles={overriddenTiles}
                frames={animFrames} active={active} smooth={biome.smooth || false} />
            </div>
          )}
        </div>

        <div className="stage-actions">
          {revising?(revision.draft?<>
            <Btn variant="outline" onClick={revision.discard}>{es?'Descartar':'Discard'}</Btn>
            <Btn variant="primary" icon="brush" disabled={revision.loading} onClick={revision.commit}>{es?'Aplicar cambios':'Apply changes'}</Btn>
          </>:<span className="hint">{es?'Pide cambios y revisa la propuesta antes de aplicarla.':'Request changes and review before applying.'}</span>):
          isEditingTile ? (
            <>
              <Btn variant="outline" icon="reset" onClick={onCancelTileEdit}>{es?'Cancelar':'Cancel'}</Btn>
              <Btn variant="danger" icon="trash" onClick={onResetTileOverride}
                disabled={!overriddenTiles.includes(editingTile)}>
                {es?'Quitar retoque':'Remove override'}
              </Btn>
              <Btn variant="primary" size="lg" icon="save" onClick={onApplyTileEdit}>{es?'Aplicar pieza':'Apply tile'}</Btn>
            </>
          ) : exporting ? <span className="hint">{es?'La escala y el formato solo se aplican al PNG.':'Scale and format apply only to PNG.'}</span> :
          testing ? <>
            <Btn icon="layers" variant="outline" onClick={onUseInLevel}>{es?'Agregar tileset al nivel':'Add tileset to level'}</Btn>
            <Btn icon="download" variant="primary" onClick={()=>navigate('export')}>{es?'Exportar':'Export'}</Btn>
          </> : creating&&mode==='procedural'?<>
            <Btn icon="brush" variant="primary" onClick={()=>navigate('edit')}>{es?'Editar tileset':'Edit tileset'}</Btn>
            <Btn icon="play" variant="outline" onClick={()=>navigate('test')}>{es?'Probar escena':'Test scene'}</Btn>
          </> : (
            <>
              {mode==='procedural'&&<small className="flow-tip">{es?'Elige una pieza para editarla.':'Select a tile to edit it.'}</small>}
              <Btn variant="primary" size="lg" icon="grid" onClick={onGenerate}>
                {es?(mode==='draw'?'Generar desde dibujo':'Generar tileset'):(mode==='draw'?'Generate from drawing':'Generate tileset')}
              </Btn>
              {onUseInLevel && (
                <Btn variant="outline" size="lg" icon="play" onClick={()=>navigate('test')}>
                  {es?'Probar escena':'Test scene'}
                </Btn>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  )
}
