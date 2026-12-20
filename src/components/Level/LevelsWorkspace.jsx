import {nativeBounds} from '../../core/imageLevel.js'
import {BackgroundPanel} from './BackgroundPanel.jsx'
import {SceneGenerator} from './SceneGenerator.jsx'
import { BackControls } from '../ui/BackControls.jsx'
import { BACK_DEFAULT, backAtlas } from '../../core/backLayer.js'
import { LightControls } from './SceneLight.jsx'
import { colorAtlas, recolor } from '../../core/palette.js'
import { RetroPanel } from './RetroPanel.jsx'
import { MaterialPanel, swatches } from './MaterialPanel.jsx'
import { bakeMaterials } from '../../core/materialArt.js'
import { memo, useCallback, useEffect, useMemo, useRef, useState, lazy, Suspense } from 'react'
import { Segmented } from '../ui/Segmented.jsx'
import { TileInspector } from './TileInspector.jsx'
import { MotifPanel } from './MotifPanel.jsx'
import { Section } from '../ui/Section.jsx'
import { Btn } from '../ui/Btn.jsx'
import { LevelCanvas } from './LevelCanvas.jsx'
import { autotileModeForDefinition, computeIndexMap } from '../../core/autotile.js'
import { composeNativeSheet } from '../../core/composeSheet.js'
import { ExportMenu } from './ExportMenu.jsx'
import { variantAtlas, visualIndex } from '../../core/tileVariants.js'
import { GeneratePanel } from './GeneratePanel.jsx'
import { Icon } from '../ui/Icon.jsx'
import { useMenuDismiss } from '../ui/AccountMenu.jsx'
import { useI18n } from '../../i18n.jsx'
import { pointInRegion, transformRegionPayload } from '../../core/levelSelection.js'

// The AI idea assistant pulls in the text-generation code; load it only when the
// (collapsed-by-default) "AI ideas" section is opened.
const LevelIdeaPanel = lazy(() => import('./LevelIdeaPanel.jsx').then(m => ({ default: m.LevelIdeaPanel })))

const SIZE_PRESETS = [
  { label: 'S', w: 24, h: 16 },
  { label: 'M', w: 32, h: 20 },
  { label: 'L', w: 48, h: 28 },
  { label: 'XL', w: 64, h: 40 },
]

const TERRAIN_TOOLS = [
  { id: 'brush', icon: 'brush', label: 'Brush' },
  { id: 'fill', icon: 'bucket', label: 'Fill' },
  { id: 'eraser', icon: 'eraser', label: 'Eraser' },
  { id: 'picker', icon: 'picker', label: 'Picker' },
  { id: 'rect', icon: 'rect', label: 'Rect' },
]

const BRUSH_SIZE_OPTIONS = [
  { value: 1, label: '1' },
  { value: 2, label: '3' },
  { value: 3, label: '5' },
]

const propCanvasCache = new WeakMap()

function getAssetCanvas(asset) {
  if (!asset) return null
  const cached = propCanvasCache.get(asset)
  if (cached) return cached
  const width = asset.cols * asset.tileSize
  const height = asset.rows * asset.tileSize
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingEnabled = false
  const pixels = asset.pixels instanceof Uint8ClampedArray ? asset.pixels : new Uint8ClampedArray(asset.pixels)
  const expected = width * height * 4; const data = pixels.length === expected ? pixels : new Uint8ClampedArray(expected); data.set(pixels.subarray(0, Math.min(pixels.length, expected))); ctx.putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0)
  propCanvasCache.set(asset, canvas)
  return canvas
}

const PropMini = memo(function PropMini({ asset }) {
  const ref = useRef(null)
  const pxW = asset.cols * asset.tileSize
  const pxH = asset.rows * asset.tileSize

  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const box = 52
    cv.width = box
    cv.height = box
    const ctx = cv.getContext('2d')
    ctx.imageSmoothingEnabled = false
    ctx.clearRect(0, 0, box, box)
    const assetCanvas = getAssetCanvas(asset)
    if (!assetCanvas) return
    const s = Math.min(box / pxW, box / pxH)
    ctx.drawImage(assetCanvas, (box - pxW * s) / 2, (box - pxH * s) / 2, pxW * s, pxH * s)
  }, [asset, pxW, pxH])

  return <canvas ref={ref} />
})

// Default layer names are stored in English; a renamed layer shows as written.
const layerLabel = (name, tr) => name?.replace(/^(?:Layer|Autotile) (\d+)$/, (_, n) => tr(`Capa ${n}`, `Layer ${n}`))

function LayerRow({
  layer, layerTile, tileSize, isActive,
  canMoveUp, canMoveDown,
  onSelect, onToggleVisible, onMoveUp, onMoveDown, onRename, onRemove,
  onToggleLock, onDuplicate, onSolo, onDragStart, onDrop,
}) {
  const { t, tr } = useI18n()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(layer.name)
  const thumbRef = useRef(null)

  useEffect(() => { setName(layer.name) }, [layer.name])

  useEffect(() => {
    const cv = thumbRef.current
    if (!cv) return
    const box = 28
    cv.width = box
    cv.height = box
    const ctx = cv.getContext('2d')
    ctx.imageSmoothingEnabled = false
    ctx.clearRect(0, 0, box, box)
    if (!layerTile?.tiles?.length) return
    const tilePx = layerTile.tileSize || tileSize
    const native = composeNativeSheet(layerTile.tiles, tilePx)
    const scale = Math.min(box / native.width, box / native.height)
    const dW = native.width * scale
    const dH = native.height * scale
    ctx.drawImage(native, (box - dW) / 2, (box - dH) / 2, dW, dH)
  }, [layerTile, tileSize])

  const commit = () => {
    const next = name.trim() || layer.name
    setEditing(false)
    if (next !== layer.name) onRename(next)
  }

  return (
    <div className={`sf-layer-row ${isActive ? 'active' : ''} ${layer.locked ? 'locked' : ''} ${layer.collision ? 'collision' : ''}`}
      draggable onDragStart={onDragStart} onDragOver={e => e.preventDefault()} onDrop={onDrop} onClick={onSelect}>
      <span className="sf-layer-drag" title={tr('Arrastra para reordenar', 'Drag to reorder')}><Icon name="grip" size={14} /></span>
      <button className={`sf-layer-eye ${layer.visible ? '' : 'off'}`} onClick={(e) => { e.stopPropagation(); onToggleVisible() }} title={layer.visible ? t('hideLayer') : t('showLayer')}>
        <Icon name={layer.visible ? 'eye' : 'eyeOff'} size={16} />
      </button>
      <canvas ref={thumbRef} className="sf-layer-thumb" />
      <div className="sf-layer-main">
        {editing ? (
          <input
            className="text-input sf-layer-input"
            value={name}
            autoFocus
            onClick={e => e.stopPropagation()}
            onChange={e => setName(e.target.value)}
            onBlur={commit}
            onKeyDown={e => {
              if (e.key === 'Enter') commit()
              if (e.key === 'Escape') { setEditing(false); setName(layer.name) }
            }}
          />
        ) : (
          <span className="sf-layer-name">{layerLabel(layer.name, tr)}</span>
        )}
        <span className="sf-layer-detail" title={layer.tileset?.name || ''}>
          {[layer.back ? t('background') : layer.collision ? t('collision') : layer.kind === 'manual' ? t('manual') : t('autotile'),
            layer.collision ? null : layer.tileset?.name, layer.group].filter(Boolean).join(' · ')}
        </span>
      </div>
      <button className={`sf-layer-icon ${layer.locked ? 'on' : ''}`} onClick={(e) => { e.stopPropagation(); onToggleLock() }} title={layer.locked ? t('unlockLayer') : t('lockLayer')}><Icon name={layer.locked ? 'lock' : 'unlock'} size={15} /></button>
      <button className="sf-layer-icon" onClick={(e) => { e.stopPropagation(); onSolo() }} title={t('soloLayer')}><Icon name="isolate" size={15} /></button>
      <button className="sf-layer-icon" onClick={(e) => { e.stopPropagation(); setEditing(true) }} title={t('renameLayer')}>
        <Icon name="pencil" size={15} />
      </button>
      <button className="sf-layer-icon destructive" onClick={(e) => { e.stopPropagation(); onRemove() }} title={t('delete')}>
        <Icon name="trash" size={15} />
      </button>
    </div>
  )
}

function SafetyConfirm({ request, onCancel, onAccept }) {
  const { t, tr } = useI18n()
  const [snapshotFirst, setSnapshotFirst] = useState(true)
  if (!request) return null
  return (
    <div className="safety-modal-backdrop" role="presentation" onMouseDown={onCancel}>
      <div className="safety-modal" role="alertdialog" aria-modal="true" aria-labelledby="safety-title" onMouseDown={e => e.stopPropagation()}>
        <h3 id="safety-title">{request.title}</h3>
        <p>{request.message}</p>
        <label className="safety-snapshot-option">
          <input type="checkbox" checked={snapshotFirst} onChange={e => setSnapshotFirst(e.target.checked)} />
          {tr('Guardar antes una copia de recuperación', 'Save a recovery copy first')}
        </label>
        <div className="safety-modal-actions">
          <Btn variant="outline" onClick={onCancel}>{t('cancel')}</Btn>
          <Btn variant={request.danger ? 'danger' : 'primary'} onClick={() => onAccept(snapshotFirst)}>{request.confirmLabel || tr('Continuar', 'Continue')}</Btn>
        </div>
      </div>
    </div>
  )
}

function LevelMinimap({ layers, placedProps, width, height, cellPx, containerRef, bookmarks }) {
  const canvasRef = useRef(null)
  const baseRef = useRef(null)
  const dragging = useRef(false)
  const miniWidth = 190
  const miniHeight = Math.max(62, Math.min(132, Math.round(miniWidth * height / Math.max(1, width))))

  const drawViewport = useCallback(() => {
    const canvas = canvasRef.current
    const base = baseRef.current
    const container = containerRef.current
    const wrapper = container?.querySelector('.level-canvas-wrapper')
    if (!canvas || !base || !container || !wrapper) return
    const ctx = canvas.getContext('2d')
    ctx.clearRect(0, 0, miniWidth, miniHeight)
    ctx.drawImage(base, 0, 0)
    const worldX = Math.max(0, (container.scrollLeft - wrapper.offsetLeft) / cellPx)
    const worldY = Math.max(0, (container.scrollTop - wrapper.offsetTop) / cellPx)
    const worldW = Math.min(width, container.clientWidth / cellPx)
    const worldH = Math.min(height, container.clientHeight / cellPx)
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 1.5
    ctx.fillStyle = 'rgba(255,255,255,.08)'
    const x = worldX / width * miniWidth
    const y = worldY / height * miniHeight
    const w = Math.max(3, worldW / width * miniWidth)
    const h = Math.max(3, worldH / height * miniHeight)
    ctx.fillRect(x, y, w, h)
    ctx.strokeRect(x + .75, y + .75, Math.max(1, w - 1.5), Math.max(1, h - 1.5))
  }, [containerRef, cellPx, width, height, miniHeight])

  useEffect(() => {
    const base = document.createElement('canvas')
    base.width = miniWidth; base.height = miniHeight
    const ctx = base.getContext('2d')
    ctx.fillStyle = '#080d13'; ctx.fillRect(0, 0, miniWidth, miniHeight)
    const colors = ['#2fd6a6', '#6ea8fe', '#e8b84a', '#c084fc', '#fb7185']
    layers.forEach((layer, layerIndex) => {
      if (layer.visible === false) return
      ctx.fillStyle = colors[layerIndex % colors.length]
      ctx.globalAlpha = .68
      if(width*height>=4096){
        // One batched upload, independent of the number of occupied cells.
        const mask=document.createElement('canvas')
        mask.width=width
        mask.height=height
        const target=mask.getContext('2d')
        const image=target.createImageData(width,height)
        const rgb=hex=>parseInt(hex.slice(1),16)
        const fallback=rgb(colors[layerIndex%colors.length])
        const palette=layer.grid instanceof Uint16Array ? swatches.map(rgb) : []
        for(let i=0;i<width*height;i++){
          const id=layer.grid[i]
          if(!id && layer.manualTiles[i]<0) continue
          const color=palette[id-1]??fallback
          const p=i*4
          image.data[p]=color>>16
          image.data[p+1]=(color>>8)&255
          image.data[p+2]=color&255
          image.data[p+3]=255
        }
        target.putImageData(image,0,0)
        ctx.drawImage(mask,0,0,miniWidth,miniHeight)
        return
      }
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const i = y * width + x
        if (layer.grid?.[i] || layer.manualTiles?.[i] >= 0) {
          if (layer.grid instanceof Uint16Array) ctx.fillStyle = swatches[layer.grid[i]-1] || colors[layerIndex % colors.length]
          ctx.fillRect(x / width * miniWidth, y / height * miniHeight,
            Math.max(1, miniWidth / width), Math.max(1, miniHeight / height))
        }
      }
    })
    ctx.globalAlpha = 1
    ctx.fillStyle = '#fff'
    placedProps.forEach(prop => ctx.fillRect(prop.x / width * miniWidth - 1, prop.y / height * miniHeight - 1, 3, 3))
    bookmarks.forEach((bookmark, index) => {
      ctx.fillStyle = '#ffcf4a'
      ctx.beginPath(); ctx.arc(bookmark.x / width * miniWidth, bookmark.y / height * miniHeight, 2.5, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = '#111'; ctx.font = '700 5px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      ctx.fillText(String(index + 1), bookmark.x / width * miniWidth, bookmark.y / height * miniHeight)
    })
    baseRef.current = base
    const canvas = canvasRef.current
    if (canvas) { canvas.width = miniWidth; canvas.height = miniHeight }
    drawViewport()
  }, [layers, placedProps, width, height, bookmarks, miniHeight, drawViewport])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return undefined
    const resize = new ResizeObserver(drawViewport)
    resize.observe(container)
    container.addEventListener('scroll', drawViewport, { passive: true })
    drawViewport()
    return () => { resize.disconnect(); container.removeEventListener('scroll', drawViewport) }
  }, [containerRef, drawViewport])

  const navigate = useCallback((event) => {
    const canvas = canvasRef.current
    const container = containerRef.current
    const wrapper = container?.querySelector('.level-canvas-wrapper')
    if (!canvas || !container || !wrapper) return
    const rect = canvas.getBoundingClientRect()
    const x = Math.max(0, Math.min(width, (event.clientX - rect.left) / rect.width * width))
    const y = Math.max(0, Math.min(height, (event.clientY - rect.top) / rect.height * height))
    container.scrollLeft = wrapper.offsetLeft + x * cellPx - container.clientWidth / 2
    container.scrollTop = wrapper.offsetTop + y * cellPx - container.clientHeight / 2
  }, [containerRef, width, height, cellPx])

  return (
    <div className="level-minimap" title="Click or drag to navigate">
      <canvas ref={canvasRef}
        onPointerDown={event => { dragging.current = true; event.currentTarget.setPointerCapture(event.pointerId); navigate(event) }}
        onPointerMove={event => { if (dragging.current) navigate(event) }}
        onPointerUp={() => { dragging.current = false }} onPointerCancel={() => { dragging.current = false }} />
    </div>
  )
}

export function LevelsWorkspace({
  levelMode, level, tiles, tileSize,
  cellPx, setCellPx:setZoom, showGrid, setShowGrid, onFit, levelCanvasAreaRef,
  levelTool, setLevelTool, assets, assetsById: originalAssets, selectedAssetId, onSelectAsset,
  terrainTool, setTerrainTool, terrainBrushSize, setTerrainBrushSize,
  manualSelectedTile, setManualSelectedTile,
  propTransform, setPropTransform,
  selectedProp = null, onSelectPropAt, onMoveProp,
  onUpdateSelectedProp, onMoveSelectedPropZ, onDeleteSelectedProp,
  layerTiles,
  onTerrainStart, onTerrainContinue, onTerrainFill, onTerrainRect, onTerrainPick,
  onFillActiveLayer, onClearActiveLayer,
  onPlaceProp, onRemovePropAt, onSurprise,
  levels, onSceneSaved, onSaveLevel, onLoadLevel, onRemoveLevel, levelsLoading = false, levelsError = '',
  onExportLevel, onImportLevel,
  onTileSizeChange, levelNotice = '',
  tileVariation = false, setTileVariation,
  active = true, smooth = false,
  fallbackTileset = null, onNotice,
  pendingStamp = null, onStampConsumed, onSaveStamp,
  levelIdentity = null,
  activeLevelId = null, projectName = 'Untitled', isDirty = false, lastSavedAt = null,
  recoveryDraft = null, onRestoreRecovery, onDiscardRecovery,
  snapshots = [], onEnableMaterials, onCreateSnapshot, onRestoreSnapshot, onRemoveSnapshot,
}) {
  const { t, tr, language } = useI18n()
  const levelToolOptions = [
    { value: 'terrain', label: t('terrain') },
    { value: 'props', label: t('props') },
    { value: 'select', label: t('select') },
  ]
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [playtestMode, setPlaytestMode] = useState(false)
  const [saveName, setSaveName] = useState('')
  const [selectMode, setSelectMode] = useState('object')
  const [areaRect, setAreaRect] = useState(null)
  const [areaLayerIds, setAreaLayerIds] = useState([])
  const [includeAreaProps, setIncludeAreaProps] = useState(true)
  const [areaClipboard, setAreaClipboard] = useState(null)
  const [placement, setPlacement] = useState(null)
  const [lastAreaCell, setLastAreaCell] = useState(null)
  const [stampName, setStampName] = useState('')
  const [safetyRequest, setSafetyRequest] = useState(null)
  const [pasteMode, setPasteMode] = useState(() => {
    try { return sessionStorage.getItem('ts.areaPasteMode') || 'overlay' } catch { return 'overlay' }
  })
  const paletteRef = useRef(null)
  const nativeSheetCache = useRef(new WeakMap())
  const indexMapCache = useRef(new WeakMap())
  const localLevelIdentity = useRef(globalThis.crypto?.randomUUID?.() || `level-session-${Date.now()}`)
  const currentLevelIdentity = levelIdentity || localLevelIdentity.current
  const [cursorCell, setCursorCell] = useState({ x: 0, y: 0 })
  const [bookmarks, setBookmarks] = useState([])
  const isolationBackup = useRef(null)
  const saveMenuRef = useRef(null)
  useMenuDismiss(saveMenuRef)
  const draggedLayerIdx = useRef(null)
  const bookmarkKey = `ts.levelBookmarks.v1.${currentLevelIdentity}`

  const profileIndex=level.layers.findIndex(l=>l.tileset?.profile)
  const carrier=level.layers[profileIndex]
  const profile=carrier?.tileset.profile
  const [preview,setPreview]=useState(null)
  const draft=preview?.profile===profile ? preview?.palette : null
  const palette=draft || profile?.palette
  const setCellPx=useCallback(value=>setZoom(prev=>{
    const next=typeof value==='function'?value(prev):value
    if(!palette || next===prev) return next
    return Math.max(1,next>prev?Math.ceil(next/tileSize):Math.floor(next/tileSize))*tileSize
  }),[setZoom,palette,tileSize])
  const assetsById=useMemo(()=> {
    if (!palette) return originalAssets
    const used=new Set(level.placedProps.map(p=>p.assetId))
    used.add(selectedAssetId)
    const out={...originalAssets}
    for(const id of used) {
      const asset=out[id]
      if(asset) out[id]={...asset,pixels:recolor(asset.pixels,palette),paletteId:palette.join('')}
    }
    return out
  },[originalAssets,palette,level.placedProps,selectedAssetId])
  const applyProfile=next=>{
    setPreview(null)
    level.setLayerProp(profileIndex,{tileset:{...carrier.tileset,profile:next}})
  }
  const renderTiles = useMemo(() => layerTiles.map((source, i) => colorAtlas(backAtlas(
    level.layers[i].kind === 'manual' || autotileModeForDefinition(level.layers[i].tileset?.definition) !== 'blob47'
      ? source : variantAtlas(source, tileVariation), level.layers[i].back),palette)
  ), [layerTiles, level.layers, tileVariation,palette])
  const activeLayer = level.layers[level.activeLayerIdx] || null
  const activeLayerTile = layerTiles[level.activeLayerIdx] || null
  const validAssetIds = useMemo(() => new Set(assets.map(a => a.id)), [assets])
  const effectiveTilesets = useMemo(() => Object.fromEntries(level.layers.map(layer => [
    layer.id, layer.tileset || fallbackTileset,
  ])), [level.layers, fallbackTileset])
  const maxMapCells = Math.floor(16384 / Math.max(1, tileSize))

  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(bookmarkKey))
      setBookmarks(Array.isArray(stored) ? stored : [])
    } catch { setBookmarks([]) }
    isolationBackup.current = null
  }, [bookmarkKey])

  const updateBookmarks = useCallback((update) => {
    setBookmarks(prev => {
      const next = typeof update === 'function' ? update(prev) : update
      try { localStorage.setItem(bookmarkKey, JSON.stringify(next)) } catch { /* optional */ }
      return next
    })
  }, [bookmarkKey])

  const navigateToCell = useCallback((x, y) => {
    const container = levelCanvasAreaRef.current
    const wrapper = container?.querySelector('.level-canvas-wrapper')
    if (!container || !wrapper) return
    container.scrollLeft = wrapper.offsetLeft + (x + .5) * cellPx - container.clientWidth / 2
    container.scrollTop = wrapper.offsetTop + (y + .5) * cellPx - container.clientHeight / 2
  }, [levelCanvasAreaRef, cellPx])

  const addBookmark = useCallback(() => {
    updateBookmarks(prev => [...prev, {
      id: globalThis.crypto?.randomUUID?.() || `bookmark-${Date.now()}`,
      name: `Marker ${prev.length + 1}`,
      x: Math.max(0, Math.min(level.width - 1, cursorCell.x)),
      y: Math.max(0, Math.min(level.height - 1, cursorCell.y)),
    }].slice(-9))
  }, [updateBookmarks, cursorCell, level.width, level.height])

  const zoomToSelection = useCallback(() => {
    if (!areaRect) return
    const container = levelCanvasAreaRef.current
    if (!container) return
    const target = Math.max(4, Math.min(512, Math.floor(Math.min(
      (container.clientWidth - 96) / areaRect.width,
      (container.clientHeight - 96) / areaRect.height,
    ))))
    setCellPx(target)
    requestAnimationFrame(() => {
      const wrapper = container.querySelector('.level-canvas-wrapper')
      if (!wrapper) return
      container.scrollLeft = wrapper.offsetLeft + (areaRect.x + areaRect.width / 2) * target - container.clientWidth / 2
      container.scrollTop = wrapper.offsetTop + (areaRect.y + areaRect.height / 2) * target - container.clientHeight / 2
    })
  }, [areaRect, levelCanvasAreaRef, setCellPx])

  const toggleIsolateActiveLayer = useCallback(() => {
    if (isolationBackup.current) {
      level.setLayerVisibility(isolationBackup.current, false)
      isolationBackup.current = null
      return
    }
    isolationBackup.current = level.layers.map(layer => layer.visible !== false)
    level.setLayerVisibility(level.layers.map((_, idx) => idx === level.activeLayerIdx), false)
  }, [level])

  const toggleSoloLayer = useCallback((idx) => {
    if (isolationBackup.current) {
      level.setLayerVisibility(isolationBackup.current, false)
      isolationBackup.current = null
      return
    }
    isolationBackup.current = level.layers.map(layer => layer.visible !== false)
    level.setActiveLayerIdx(idx)
    level.setLayerVisibility(level.layers.map((_, layerIdx) => layerIdx === idx), false)
  }, [level])

  const askSafety = useCallback((request, action) => {
    setSafetyRequest({ ...request, id: Date.now(), action })
  }, [])

  const acceptSafety = useCallback((snapshotFirst) => {
    const request = safetyRequest
    setSafetyRequest(null)
    if (!request) return
    if (snapshotFirst) onCreateSnapshot?.(`Before: ${request.title}`, request.snapshotPayload || null)
    request.action?.()
  }, [safetyRequest, onCreateSnapshot])

  const saveCurrentLevel = useCallback(() => {
    if (activeLevelId) {
      if (!isDirty) return
      askSafety({
        title: tr(`Guardar sobre “${projectName}”`, `Overwrite “${projectName}”`),
        message: tr('Los cambios sustituyen a la versión guardada.', 'The changes replace the saved version.'),
        confirmLabel: tr('Guardar', 'Save'),
        snapshotPayload: levels.find(row => row.id === activeLevelId) || null,
      }, () => onSaveLevel(saveName.trim() || projectName, 'overwrite'))
      return
    }
    onSaveLevel(saveName.trim() || projectName || 'Level', 'new')
  }, [activeLevelId, isDirty, askSafety, projectName, levels, onSaveLevel, saveName])

  useEffect(() => {
    if (!safetyRequest) return undefined
    const close = (event) => { if (event.key === 'Escape') { event.preventDefault(); setSafetyRequest(null) } }
    window.addEventListener('keydown', close, true)
    return () => window.removeEventListener('keydown', close, true)
  }, [safetyRequest])

  useEffect(() => {
    if (selectMode !== 'area' || !activeLayer) return
    setAreaLayerIds(prev => prev.some(id => level.layers.some(l => l.id === id))
      ? prev.filter(id => level.layers.some(l => l.id === id))
      : [activeLayer.id])
  }, [selectMode, activeLayer?.id, level.layers])

  useEffect(() => {
    try { sessionStorage.setItem('ts.areaPasteMode', pasteMode) } catch { /* optional */ }
  }, [pasteMode])

  const captureArea = useCallback(() => {
    if (!areaRect || !areaLayerIds.length) return null
    return level.captureRegion(areaRect, areaLayerIds, includeAreaProps, tileSize, effectiveTilesets, assetsById, currentLevelIdentity)
  }, [areaRect, areaLayerIds, includeAreaProps, level, tileSize, effectiveTilesets, assetsById, currentLevelIdentity])

  const copyArea = useCallback(() => {
    const payload = captureArea()
    if (payload) setAreaClipboard(payload)
    return payload
  }, [captureArea])

  const cutArea = useCallback(() => {
    if (!areaRect || !areaLayerIds.length) return
    const payload = level.cutRegion(areaRect, areaLayerIds, includeAreaProps, tileSize, effectiveTilesets, assetsById, currentLevelIdentity)
    setAreaClipboard(payload)
    setAreaRect(null)
  }, [areaRect, areaLayerIds, includeAreaProps, level, tileSize, effectiveTilesets, assetsById, currentLevelIdentity])

  const deleteArea = useCallback(() => {
    if (!areaRect || !areaLayerIds.length) return
    level.deleteRegion(areaRect, areaLayerIds, includeAreaProps)
    setAreaRect(null)
  }, [areaRect, areaLayerIds, includeAreaProps, level])

  const beginPlacement = useCallback((payload, kind = 'paste', position = null) => {
    if (!payload) return
    const fallback = areaRect ? { x: areaRect.x + 1, y: areaRect.y + 1 } : { x: 0, y: 0 }
    setPlacement({ payload, kind, ...(position || lastAreaCell || fallback) })
    setSelectMode('area')
    setLevelTool('select')
  }, [areaRect, lastAreaCell, setLevelTool])

  const pasteArea = useCallback(() => beginPlacement(areaClipboard, 'paste'), [areaClipboard, beginPlacement])
  const duplicateArea = useCallback(() => {
    const payload = copyArea()
    if (payload) beginPlacement(payload, 'duplicate', { x: areaRect.x + 1, y: areaRect.y + 1 })
  }, [copyArea, beginPlacement, areaRect])

  const adjustScrollAfterExpansion = useCallback((result) => {
    if (!result?.shiftX && !result?.shiftY) return
    requestAnimationFrame(() => {
      if (!levelCanvasAreaRef.current) return
      levelCanvasAreaRef.current.scrollLeft += result.shiftX * cellPx
      levelCanvasAreaRef.current.scrollTop += result.shiftY * cellPx
    })
  }, [cellPx, levelCanvasAreaRef])

  const commitPayload = useCallback((payload, x, y, clearSource = null) => {
    const result = level.applyRegion(payload, {
      x, y, mode: pasteMode, clearSource, includeProps: includeAreaProps,
      validAssetIds, destinationTilesets: effectiveTilesets,
      currentLevelId: currentLevelIdentity,
      maxWidth: maxMapCells, maxHeight: maxMapCells,
    })
    if (result?.error) { onNotice?.(result.error); return null }
    if (result?.missingAssetIds?.length) onNotice?.(tr(`Se omitieron ${result.missingAssetIds.length} objetos que ya no existen.`, `${result.missingAssetIds.length} missing props were skipped.`))
    adjustScrollAfterExpansion(result)
    setAreaRect(result.selectionRect)
    setAreaLayerIds(result.selectedLayerIds || areaLayerIds)
    setPlacement(null)
    return result
  }, [level, pasteMode, includeAreaProps, validAssetIds, effectiveTilesets, currentLevelIdentity, maxMapCells, onNotice, adjustScrollAfterExpansion, areaLayerIds])

  const moveArea = useCallback((x, y) => {
    const payload = captureArea()
    if (!payload || !areaRect) return
    commitPayload(payload, x, y, { rect: areaRect, layerIds: areaLayerIds, includeProps: includeAreaProps })
  }, [captureArea, areaRect, areaLayerIds, includeAreaProps, commitPayload])

  const transformArea = useCallback((operation) => {
    if (placement) {
      setPlacement(prev => ({ ...prev, payload: transformRegionPayload(prev.payload, operation) }))
      return
    }
    if (!areaRect) return
    const result = level.transformRegion(areaRect, areaLayerIds, includeAreaProps, operation, {
      tileSize, effectiveTilesets, assetsById, validAssetIds, mode: pasteMode, sourceLevelId: currentLevelIdentity,
      maxWidth: maxMapCells, maxHeight: maxMapCells,
    })
    if (result?.error) { onNotice?.(result.error); return }
    adjustScrollAfterExpansion(result)
    setAreaRect(result.selectionRect)
  }, [placement, areaRect, level, areaLayerIds, includeAreaProps, tileSize, effectiveTilesets, assetsById, validAssetIds, pasteMode, currentLevelIdentity, maxMapCells, onNotice, adjustScrollAfterExpansion])

  const saveAreaStamp = useCallback(async () => {
    const payload = captureArea()
    if (!payload) return
    const row = await onSaveStamp?.(stampName.trim() || 'Stamp', payload)
    if (row) { setStampName(''); onNotice?.(tr(`Sello “${row.name}” guardado.`, `Stamp “${row.name}” saved.`)) }
  }, [captureArea, onSaveStamp, stampName, onNotice])

  useEffect(() => {
    if (!pendingStamp?.stamp?.payload) return
    beginPlacement(pendingStamp.stamp.payload, 'stamp')
    onStampConsumed?.()
  }, [pendingStamp?.nonce, beginPlacement, onStampConsumed])

  // Global level undo/redo (Ctrl+Z / Ctrl+Y) + Delete for the selected prop,
  // ignored while typing in a field. Only while the Levels view is active — the
  // workspace stays mounted (hidden) when in the editor, and a live listener
  // there would hijack Ctrl+Z / Delete from the tileset editor.
  useEffect(() => {
    if (!active) return
    const handleKey = (e) => {
      const tag = e.target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return
      const key = e.key.toLowerCase()
      const mod = e.ctrlKey || e.metaKey
      if (mod && key === 's') {
        e.preventDefault()
        saveCurrentLevel()
        return
      }
      if (e.altKey && /^[1-9]$/.test(key)) {
        const bookmark = bookmarks[Number(key) - 1]
        if (bookmark) { e.preventDefault(); navigateToCell(bookmark.x, bookmark.y) }
        return
      }
      if (playtestMode) {
        if (e.key === 'Escape') { e.preventDefault(); setPlaytestMode(false) }
        return
      }
      if (e.key === 'Escape' && levelTool === 'select' && selectMode === 'area') {
        e.preventDefault()
        if (placement) setPlacement(null)
        else setAreaRect(null)
        return
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && levelTool === 'select' && selectMode === 'area' && areaRect) {
        e.preventDefault(); deleteArea(); return
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && levelTool === 'select' && selectMode === 'object' && selectedProp) {
        e.preventDefault()
        onDeleteSelectedProp?.()
        return
      }
      if (mod && key === 'z' && !e.shiftKey) { e.preventDefault(); level.undo(); return }
      if (mod && (key === 'y' || (key === 'z' && e.shiftKey))) { e.preventDefault(); level.redo(); return }
      if (levelTool !== 'select' || selectMode !== 'area') return
      if (mod && key === 'c') { e.preventDefault(); copyArea(); return }
      if (mod && key === 'x') { e.preventDefault(); cutArea(); return }
      if (mod && key === 'v') { e.preventDefault(); pasteArea(); return }
      if (mod && key === 'd') { e.preventDefault(); duplicateArea(); return }
      if (mod) return
      if (key === 'r') { e.preventDefault(); transformArea('rotate'); return }
      if (key === 'h') { e.preventDefault(); transformArea('flipX'); return }
      if (key === 'v') { e.preventDefault(); transformArea('flipY'); return }
      if (areaRect && key.startsWith('arrow')) {
        e.preventDefault()
        const step = e.shiftKey ? 5 : 1
        const dx = key === 'arrowleft' ? -step : key === 'arrowright' ? step : 0
        const dy = key === 'arrowup' ? -step : key === 'arrowdown' ? step : 0
        moveArea(areaRect.x + dx, areaRect.y + dy)
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [active, level, levelTool, selectMode, selectedProp, onDeleteSelectedProp, placement, areaRect,
    deleteArea, copyArea, cutArea, pasteArea, duplicateArea, transformArea, moveArea,
    activeLevelId, isDirty, projectName, saveName, askSafety, onSaveLevel, levels, bookmarks, navigateToCell, saveCurrentLevel, playtestMode])

  const getCachedNativeSheet = useCallback((layerTile) => {
    if (!layerTile?.tiles?.length) return null
    const sheetTileSize = layerTile.tileSize || tileSize
    const cached = nativeSheetCache.current.get(layerTile)
    if (cached?.tileSize === sheetTileSize) return cached.sheet
    const sheet = composeNativeSheet(layerTile.tiles, sheetTileSize)
    nativeSheetCache.current.set(layerTile, { tileSize: sheetTileSize, sheet })
    return sheet
  }, [tileSize])

  const getCachedIndexMap = useCallback((grid, width, height, seamlessEdges, mode = 'blob47') => {
    if (!grid) return null
    const seamless = seamlessEdges ? 1 : 0
    const cacheKey = `${width}:${height}:${seamless}:${mode}`
    let gridCache = indexMapCache.current.get(grid)
    if (!gridCache) {
      gridCache = new Map()
      indexMapCache.current.set(grid, gridCache)
    }
    if (gridCache.has(cacheKey)) return gridCache.get(cacheKey)
    const map = computeIndexMap(grid, width, height, seamless, mode)
    gridCache.set(cacheKey, map)
    return map
  }, [])

  const activeNative = useMemo(
    () => getCachedNativeSheet(activeLayerTile),
    [activeLayerTile, getCachedNativeSheet]
  )

  const gridStyle = useMemo(() => ({
    // Two columns: control panel + canvas. When the sidebar is hidden the panel
    // is `display:none` (see leftPanelStyle), which REMOVES it from the grid — so
    // we must collapse to a SINGLE column, otherwise the canvas auto-places into
    // the leftover 0-width first column and the map disappears.
    gridTemplateColumns: playtestMode
      ? 'minmax(0,1fr)'
      : sidebarOpen
        ? '92px minmax(0,1fr) 318px'
        : '92px minmax(0,1fr)',
  }), [sidebarOpen, playtestMode])

  const leftPanelStyle = useMemo(() => ({
    display: sidebarOpen && !playtestMode ? 'flex' : 'none',
  }), [sidebarOpen, playtestMode])

  const exportLevelPNG = useCallback(() => {
    const out = document.createElement('canvas')
    const [w,h]=nativeBounds(profile,level.width,level.height,tileSize)
    out.width=w
    out.height=h
    const ctx = out.getContext('2d')
    ctx.imageSmoothingEnabled = false

    for (let li = 0; li < level.layers.length; li++) {
      const layer = level.layers[li]
      const source = renderTiles[li]
      if (!layer?.visible || !source?.tiles) continue
      const ltSize = source.tileSize || tileSize
      const autotileMode = autotileModeForDefinition(layer.tileset?.definition)
      const usesNegativeEmpty = autotileMode === 'dual-grid-15' || autotileMode === 'cardinal-17'
      const logical = getCachedIndexMap(layer.grid, level.width, level.height, level.seamlessEdges, autotileMode)
      const {atlas:layerTile,indices:exportIndexMap} = bakeMaterials(source,logical)
      const sheet = getCachedNativeSheet(layerTile)
      if (!sheet) continue
      ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity ?? 1))
      for (let y = 0; y < level.height; y++) {
        for (let x = 0; x < level.width; x++) {
          const cell = y * level.width + x
          const manualIdx = layer.manualTiles[cell]
          const idx = layer.kind === 'manual'
            ? manualIdx
            : (manualIdx >= 0 ? manualIdx : (exportIndexMap?.[cell] ?? 0))
          const isEmpty = layer.kind === 'manual' || usesNegativeEmpty ? idx < 0 : !idx
          if (isEmpty) continue
          const visual = visualIndex(layerTile, idx, manualIdx, x, y)
          const sx = (visual % 8) * ltSize
          const sy = Math.floor(visual / 8) * ltSize
          ctx.drawImage(sheet, sx, sy, ltSize, ltSize, x * tileSize, y * tileSize, tileSize, tileSize)
        }
      }
    }
    ctx.globalAlpha = 1

    for (const p of level.placedProps) {
      const asset = assetsById[p.assetId]
      const assetCanvas = getAssetCanvas(asset)
      if (!assetCanvas) continue
      // Mirror LevelCanvas's applyPropTransform: flip/rotate around the
      // footprint centre so the baked PNG matches the live view.
      const w = asset.cols * tileSize
      const h = asset.rows * tileSize
      ctx.save()
      ctx.translate(p.x * tileSize + w / 2, p.y * tileSize + h / 2)
      ctx.rotate(((p.rotation || 0) * Math.PI) / 180)
      ctx.scale(p.flipX ? -1 : 1, p.flipY ? -1 : 1)
      ctx.drawImage(assetCanvas, -w / 2, -h / 2, w, h)
      ctx.restore()
    }

    const link = document.createElement('a')
    link.href = out.toDataURL('image/png')
    link.download = `level_${level.width}x${level.height}.png`
    link.click()
  }, [assetsById, getCachedIndexMap, getCachedNativeSheet, level, renderTiles, tileSize, profile])

  // Context passed to the engine-format exporters (Tiled / Godot / Unity).
  const exportCtx = useMemo(
    () => ({ level, layerTiles: renderTiles, tileSize, assetsById }),
    [level, renderTiles, tileSize, assetsById]
  )

  useEffect(() => {
    if (levelMode !== 'manual') return
    const cv = paletteRef.current
    if (!cv || !activeNative) return
    const pc = 28
    cv.width = 8 * pc
    cv.height = 6 * pc
    const ctx = cv.getContext('2d')
    ctx.imageSmoothingEnabled = false
    ctx.clearRect(0, 0, cv.width, cv.height)
    ctx.drawImage(activeNative, 0, 0, activeNative.width, activeNative.height, 0, 0, cv.width, cv.height)
    ctx.strokeStyle = 'rgba(255,255,255,0.08)'
    for (let x = 0; x <= 8; x++) { ctx.beginPath(); ctx.moveTo(x * pc + 0.5, 0); ctx.lineTo(x * pc + 0.5, cv.height); ctx.stroke() }
    for (let y = 0; y <= 6; y++) { ctx.beginPath(); ctx.moveTo(0, y * pc + 0.5); ctx.lineTo(cv.width, y * pc + 0.5); ctx.stroke() }
    const sx = (manualSelectedTile % 8) * pc
    const sy = Math.floor(manualSelectedTile / 8) * pc
    ctx.strokeStyle = '#2fd6a6'
    ctx.lineWidth = 3
    ctx.strokeRect(sx + 1.5, sy + 1.5, pc - 3, pc - 3)
  }, [levelMode, activeNative, manualSelectedTile])

  const pickFromPalette = useCallback((e) => {
    const cv = paletteRef.current
    if (!cv) return
    const r = cv.getBoundingClientRect()
    const pc = r.width / 8
    const cx = Math.floor((e.clientX - r.left) / pc)
    const cy = Math.floor((e.clientY - r.top) / pc)
    if (cx >= 0 && cy >= 0 && cx < 8 && cy < 6) setManualSelectedTile(cy * 8 + cx)
  }, [setManualSelectedTile])

  return (
    <>
    <div className={`level-workspace ${playtestMode ? 'is-playtesting' : ''}`}>
    <div className="level-workspace-toolbar">
      <div className="level-toolbar-group">
        <button type="button" className="icon-btn" onClick={level.undo} disabled={!level.canUndo} title={`${t('undo')} (Ctrl+Z)`} aria-label={t('undo')}><Icon name="undo" size={17} /></button>
        <button type="button" className="icon-btn" onClick={level.redo} disabled={!level.canRedo} title={`${t('redo')} (Ctrl+Y)`} aria-label={t('redo')}><Icon name="redo" size={17} /></button>
      </div>
      <div className="level-toolbar-project" title={projectName}>
        <b>{projectName === 'Untitled' ? tr('Sin título', 'Untitled') : projectName}</b>
        <span>{level.width} × {level.height} · {tileSize} px · {activeLayer ? layerLabel(activeLayer.name, tr) : t('noLayer')}</span>
      </div>
      {levelNotice && <span className="level-status-notice" role="status">{levelNotice}</span>}
      <span className="level-readout" title={tr('Celda bajo el cursor y zoom', 'Cell under the cursor and zoom')}>X {cursorCell.x} · Y {cursorCell.y} · {Math.round(cellPx / Math.max(1, tileSize) * 100)}%</span>
      <span className={`level-save-note ${isDirty ? 'dirty' : ''}`}
        title={lastSavedAt ? `${t('lastSave')}: ${new Date(lastSavedAt).toLocaleString()}` : undefined}>
        {isDirty ? t('unsavedChanges') : t('saved')}
      </span>
      <div className="level-toolbar-group level-toolbar-primary">
        <SceneGenerator levels={levels} es={language==='es'} tileSize={tileSize} disabled={playtestMode}
          onSaved={onSceneSaved} onOpen={row=>{
            const open=()=>onLoadLevel(row)
            if(!level.isDirty)return open()
            askSafety({
              title:language==='es'?'Abrir nivel generado':'Open generated level',
              message:language==='es'?'Hay cambios sin guardar. Al abrir la escena se sustituye el lienzo actual.':'Opening the scene will replace the current canvas with unsaved changes.',
              confirmLabel:language==='es'?'Abrir nivel':'Open level',
            },open)
          }}/>
        <Btn size="sm" variant="primary" icon="save" onClick={saveCurrentLevel} disabled={!!activeLevelId && !isDirty}>
          {activeLevelId ? t('save') : t('saveLevel')}
        </Btn>
        <details className="level-toolbar-menu save-menu" ref={saveMenuRef}>
          <summary title={t('moreSaveOptions')} aria-label={t('moreSaveOptions')}><Icon name="chevron" size={14} /></summary>
          <div className="level-toolbar-popover save-popover">
            <label htmlFor="level-save-name">{tr('Nombre del nivel', 'Level name')}</label>
            <input id="level-save-name" className="text-input" value={saveName} onChange={e => setSaveName(e.target.value)} placeholder={projectName || tr('Nombre del nivel', 'Level name')} />
            <Btn size="sm" variant="outline" disabled={!saveName.trim()} onClick={async () => {
              const row = await onSaveLevel(saveName.trim(), 'saveAs'); if (row) setSaveName('')
            }}>{t('saveAsNew')}</Btn>
            <Btn size="sm" variant="outline" onClick={() => onCreateSnapshot?.(tr('Copia manual', 'Manual copy'))}>{tr('Crear copia de recuperación', 'Create recovery copy')}</Btn>
            <small>{lastSavedAt ? `${t('lastSave')}: ${new Date(lastSavedAt).toLocaleString()}` : tr('Aún no se ha guardado', 'Not saved yet')}</small>
          </div>
        </details>
        <Btn size="sm" variant={playtestMode ? 'primary' : 'outline'}
          icon="play" onClick={() => setPlaytestMode(value => !value)}>{playtestMode ? t('exitPlaytest') : t('playtest')}</Btn>
        <ExportMenu {...{exportCtx,onExportLevel,onImportLevel,exportLevelPNG,askSafety}} />
      </div>
    </div>
    <div className="editor-grid" style={gridStyle}>
      <aside className="panel level-tool-rail" style={{ display: playtestMode ? 'none' : 'flex' }} aria-label={t('tools')}>
        <div className="level-tool-rail-main">
          {levelToolOptions.map(tool => (
            <button key={tool.value} className={`level-tool-rail-btn ${levelTool === tool.value ? 'on' : ''}`}
              onClick={() => setLevelTool(tool.value)} title={tool.label}>
              <Icon name={tool.value === 'terrain' ? 'brush' : tool.value === 'props' ? 'image' : 'select'} size={22} /><span>{tool.label}</span>
            </button>
          ))}
        </div>
        {levelTool === 'terrain' && <>
          <div className="level-tool-rail-sub">
            {TERRAIN_TOOLS.map(tool => <button key={tool.id} className={`level-tool-sub-btn ${terrainTool === tool.id ? 'on' : ''}`}
              onClick={() => setTerrainTool(tool.id)} title={t(tool.id === 'rect' ? 'rectangle' : tool.id)} aria-label={t(tool.id === 'rect' ? 'rectangle' : tool.id)}>
              <Icon name={tool.id === 'fill' ? 'bucket' : tool.id} size={18} />
            </button>)}
          </div>
          <div className="level-brush-picker">
            <span>{t('brush')}</span>
            <div>{BRUSH_SIZE_OPTIONS.map(size => <button key={size.value} className={`level-brush-size ${terrainBrushSize === size.value ? 'on' : ''}`}
              onClick={() => setTerrainBrushSize(size.value)} title={`${t('brush')} ${size.label} × ${size.label}`}>{size.label}</button>)}</div>
          </div>
        </>}
      </aside>

      <aside className="panel level-inspector-panel" style={leftPanelStyle}>
        <div className="panel-scroll">
          {profile && <div className="profile-panel"><LightControls profile={profile} es={language==='es'}
            apply={applyProfile} disabled={carrier.locked}/></div>}
          {profile?.palette && <div className="profile-panel"><RetroPanel es={language==='es'}
            profile={profile} draft={draft} preview={palette=>setPreview({profile,palette})}
            apply={applyProfile} disabled={carrier.locked}/></div>}
          {(profile?.profileId==='ai'||level.layers.some(l=>l.tileset?.profile?.perspective==='topdown')) && <Section title={language==='es'?'Escena':'Scene'} icon="image">
            {profile?.profileId==='ai'&&profile.backdrop&&
              <BackgroundPanel levels={levels} profile={profile} apply={applyProfile} es={language==='es'}
                width={level.width} height={level.height} size={tileSize} locked={carrier.locked||playtestMode}/>}
            {profile?.particles?.length>0&&<Btn size="sm" variant="outline" disabled={carrier.locked||playtestMode}
              onClick={()=>applyProfile({...profile,motion:profile.motion===false})}>
              {profile.motion===false?(language==='es'?'Animar part\u00edculas':'Animate particles'):(language==='es'?'Pausar part\u00edculas':'Pause particles')}
            </Btn>}
            <div className="scene-picks">
              {assets.filter(a=>profile?.profileId==='ai'?profile.assetIds?.includes(a.id):String(a.id).startsWith('studio.v1.')).map(a=>
                <button key={a.id} title={a.name} className={'project-size-btn'+(levelTool==='props' && selectedAssetId===a.id?' on':'')}
                  onClick={()=>{onSelectAsset(a.id);setLevelTool('props');setPropTransform({flipX:false,flipY:false,rotation:0})}}>
                  <PropMini asset={a}/>{a.name}
                </button>)}
            </div>
          </Section>}
          <Section title={t('layers')} icon="layers">
            <div className="layer-quick-nav" hidden={level.layers.length < 5 && !isolationBackup.current}>
              <select className="text-input" value={level.activeLayerIdx}
                onChange={e => level.setActiveLayerIdx(Number(e.target.value))} aria-label={tr('Capa activa', 'Active layer')}>
                {level.layers.map((layer, idx) => <option value={idx} key={layer.id}>{layerLabel(layer.name, tr)}</option>)}
              </select>
              <button className={`gen-mini-btn ${isolationBackup.current ? 'on' : ''}`} onClick={toggleIsolateActiveLayer}
                title={tr('Oculta por un momento las demás capas', 'Temporarily hides the other layers')}>
                {isolationBackup.current ? tr('Ver todas', 'Show all') : tr('Aislar', 'Isolate')}
              </button>
            </div>
            <div className="sf-layer-board">
              <div className="sf-layer-list">
                {level.layers.map((layer, idx) => (
                  <LayerRow
                    key={layer.id}
                    layer={layer}
                    layerTile={layerTiles[idx]}
                    tileSize={tileSize}
                    isActive={idx === level.activeLayerIdx}
                    canMoveUp={idx < level.layers.length - 1}
                    canMoveDown={idx > 0}
                    onSelect={() => level.setActiveLayerIdx(idx)}
                    onToggleVisible={() => level.setLayerProp(idx, { visible: !layer.visible })}
                    onMoveUp={() => level.moveLayer(idx, 1)}
                    onMoveDown={() => level.moveLayer(idx, -1)}
                    onRename={(name) => level.setLayerName(idx, name)}
                    onToggleLock={() => level.setLayerProp(idx, { locked: !layer.locked })}
                    onDuplicate={() => level.duplicateLayer(idx)}
                    onSolo={() => toggleSoloLayer(idx)}
                    onDragStart={e => { draggedLayerIdx.current = idx; e.dataTransfer.effectAllowed = 'move' }}
                    onDrop={e => { e.preventDefault(); if (draggedLayerIdx.current != null) level.reorderLayer(draggedLayerIdx.current, idx); draggedLayerIdx.current = null }}
                    onRemove={() => askSafety({
                      title: tr(`Eliminar la capa “${layerLabel(layer.name, tr)}”`, `Delete layer “${layerLabel(layer.name, tr)}”`),
                      message: tr('Se borra todo lo pintado en ella. Puedes deshacerlo durante esta sesión.', 'Everything painted on it is removed. You can undo it during this session.'),
                      confirmLabel: tr('Eliminar capa', 'Delete layer'), danger: true,
                    }, () => level.removeLayer(idx))}
                  />
                )).reverse()}
              </div>
              <div className="sf-layer-actions" role="group" aria-label={tr('Añadir capa', 'Add layer')}>
                <button className="sf-layer-add" onClick={() => level.addLayer(activeLayer?.tileset || null, 'autotile')}
                  title={tr('Pinta terreno y los bordes se ponen solos', 'Paint terrain and the edges place themselves')}>
                  <Icon name="plus" size={14} /> {tr('Automática', 'Auto')}
                </button>
                <button className="sf-layer-add" onClick={() => level.addLayer(activeLayer?.tileset || null, 'manual')}
                  title={tr('Coloca tiles uno a uno', 'Place tiles one by one')}>
                  <Icon name="plus" size={14} /> {tr('Manual', 'Manual')}
                </button>
                <button className="sf-layer-add" disabled={!activeLayer || activeLayer.kind === 'manual'}
                  title={tr('Fondo con el tileset de la capa activa, detrás de todo y sin colisión', 'Background with the active layer tileset, behind everything and without collision')}
                  onClick={() => level.addBackLayer(tr('Fondo', 'Background'))}>
                  <Icon name="plus" size={14} /> {tr('Fondo', 'Background')}
                </button>
                <button className="sf-layer-add" onClick={() => level.addLayer(activeLayer?.tileset || null, 'manual', { collision: true })}
                  title={tr('Marca por dónde no se puede pasar', 'Marks where the player cannot pass')}>
                  <Icon name="plus" size={14} /> {t('collision')}
                </button>
              </div>
            </div>
            {activeLayer && <div className="layer-properties">
              <div className="layer-material-card">
                <span>{tr('Tileset de la capa', 'Layer tileset')}</span><b>{activeLayer.tileset?.name || tr('El del editor', 'From the editor')}</b>
              </div>
              <label className="layer-opacity-control">
                <span>{tr('Opacidad', 'Opacity')} <b>{Math.round((activeLayer.opacity ?? 1) * 100)}%</b></span>
                <input type="range" min="0" max="1" step="0.05" value={activeLayer.opacity ?? 1}
                  onChange={e => level.setLayerProp(level.activeLayerIdx, { opacity: Number(e.target.value) })} />
              </label>
              {!activeLayer.collision && <label className="layer-back-toggle">
                <input type="checkbox" checked={!!activeLayer.back}
                  onChange={e => level.setLayerProp(level.activeLayerIdx, { back: e.target.checked ? { ...BACK_DEFAULT } : null })} />
                {language === 'es' ? 'Capa de fondo (sin colisión)' : 'Background layer (no collision)'}
              </label>}
              {activeLayer.back && <BackControls es={language === 'es'} back={activeLayer.back}
                onChange={(back, first) => level.setLayerProp(level.activeLayerIdx, { back }, first)} />}
              <label className="layer-group-control">
                <span>{tr('Grupo', 'Group')}</span>
                <input className="text-input" value={activeLayer.group || ''} placeholder={tr('Sin grupo', 'No group')}
                  onChange={e => level.setLayerProp(level.activeLayerIdx, { group: e.target.value })} />
              </label>
              <div className="layer-property-actions">
                <button className="gen-mini-btn" onClick={() => level.duplicateLayer(level.activeLayerIdx)}>{tr('Duplicar', 'Duplicate')}</button>
                <button className="gen-mini-btn" disabled={activeLayer.kind !== 'manual' || level.activeLayerIdx === 0 || level.layers[level.activeLayerIdx - 1]?.kind !== 'manual'}
                  onClick={() => level.mergeManualLayerDown(level.activeLayerIdx)}>{tr('Unir con la de abajo', 'Merge down')}</button>
              </div>
            </div>}
          </Section>
          {activeLayer?.kind === 'autotile' && <Section title={language === 'es' ? 'Materiales' : 'Materials'} icon="grid">
            <MaterialPanel es={language === 'es'} layer={activeLayer} level={level} enable={onEnableMaterials}
              askSafety={askSafety} select={id=>{
                level.setMaterial(id)
                setLevelTool('terrain')
                if (terrainTool === 'eraser' || terrainTool === 'picker') setTerrainTool('brush')
              }} />
          </Section>}

          {activeLayer && activeLayer.kind !== 'manual' && activeLayerTile?.tiles && !activeLayerTile.smooth &&
            autotileModeForDefinition(activeLayer.tileset?.definition) === 'blob47' &&
            <Section title={language === 'es' ? 'Motivos e inspector' : 'Motifs & inspector'} icon="spark" defaultOpen={false}>
              {['draw', 'manual-sheet'].includes((activeLayer.tileset || fallbackTileset)?.definition?.mode)
                ? <small>{language === 'es' ? 'Arte manual protegido.' : 'Manual art protected.'}</small>
                : <MotifPanel key={activeLayer.id + JSON.stringify(activeLayer.tileset?.variation)}
                layer={activeLayer} tileset={activeLayer.tileset || fallbackTileset}
                onApply={tileset => level.setLayerProp(level.activeLayerIdx, { tileset })} />}
              <TileInspector atlas={renderTiles[level.activeLayerIdx]} source={colorAtlas(activeLayerTile,palette)} />
            </Section>}
          <Section title={t('activeTool')} icon="brush">
            <p className="hint">
              {levelTool === 'terrain'
                ? (levelMode === 'manual'
                  ? tr('Clic para pintar, clic derecho para borrar. Elige el tile en Opciones de terreno.', 'Click to paint, right-click to erase. Pick the tile in Terrain options.')
                  : tr('Clic para pintar, clic derecho para borrar. Los bordes se ponen solos.', 'Click to paint, right-click to erase. Edges place themselves.'))
                : levelTool === 'props'
                  ? tr('Elige un objeto, clic para colocarlo y clic derecho para quitarlo.', 'Pick a prop, click to place it, right-click to remove it.')
                  : selectMode === 'area'
                    ? tr('Arrastra para seleccionar en las capas marcadas. Arrastra por dentro para mover.', 'Drag to select on the checked layers. Drag inside to move.')
                    : tr('Clic en un objeto para seleccionarlo. Arrástralo para moverlo, Supr para quitarlo.', 'Click a prop to select it. Drag to move it, Delete to remove it.')}
            </p>
          </Section>

          {(levelTool !== 'terrain' || levelMode === 'manual') && <Section
            title={levelTool === 'terrain' ? t('terrainOptions') : levelTool === 'props' ? t('props') : t('selection')}
            icon={levelTool === 'props' ? 'image' : levelTool === 'select' ? 'layers' : 'brush'}
          >
            {levelTool === 'terrain' && levelMode === 'manual' && (
              <>
                <label className="field-label" style={{ marginTop: 10 }}>Tiles</label>
                <div className="palette-wrap">
                  <canvas ref={paletteRef} className="palette-canvas" onClick={pickFromPalette} />
                </div>
                <p className="hint">Tile {manualSelectedTile}</p>
              </>
            )}

            {levelTool === 'props' && (
              <div className="prop-picker" style={{ marginTop: 10 }}>
                <div className="context-asset-summary">
                  {selectedAssetId && assetsById[selectedAssetId]
                    ? <><PropMini asset={assetsById[selectedAssetId]} /><span><b>{assetsById[selectedAssetId].name}</b><small>{tr('Cámbialo en la biblioteca de abajo.', 'Change it in the library below.')}</small></span></>
                    : <span><b>{tr('Ningún objeto elegido', 'No prop selected')}</b><small>{tr('Elige uno en la biblioteca de abajo.', 'Pick one in the library below.')}</small></span>}
                </div>
                <div className="sidebar-inline-label" style={{ marginTop: 8 }}>
                  <span className="brush-label">{tr('Transformar', 'Transform')}</span>
                  <span className="tool-meta">{propTransform.rotation}°{propTransform.flipX ? ' H' : ''}{propTransform.flipY ? ' V' : ''}</span>
                </div>
                <div className="gen-mini-row">
                  <button className={`gen-mini-btn ${propTransform.flipX ? 'on' : ''}`} title={tr('Voltear en horizontal', 'Flip horizontally')}
                    onClick={() => setPropTransform(t => ({ ...t, flipX: !t.flipX }))}>{tr('Voltear H', 'Flip H')}</button>
                  <button className={`gen-mini-btn ${propTransform.flipY ? 'on' : ''}`} title={tr('Voltear en vertical', 'Flip vertically')}
                    onClick={() => setPropTransform(t => ({ ...t, flipY: !t.flipY }))}>{tr('Voltear V', 'Flip V')}</button>
                  <button className="gen-mini-btn" title={tr('Girar 90 grados', 'Rotate 90 degrees')}
                    onClick={() => setPropTransform(t => ({ ...t, rotation: (t.rotation + 90) % 360 }))}>{tr('Girar', 'Rotate')}</button>
                  <button className="gen-mini-btn" title={t('reset')}
                    onClick={() => setPropTransform({ flipX: false, flipY: false, rotation: 0 })}>{tr('Original', 'Reset')}</button>
                </div>
                <Btn size="sm" variant="outline" icon="trash" full style={{ marginTop: 8 }}
                  onClick={() => askSafety({
                    title: tr('Quitar todos los objetos', 'Remove all props'), message: tr(`Se quitarán ${level.placedProps.length} objetos del nivel.`, `${level.placedProps.length} props will be removed from the level.`), confirmLabel: tr('Quitar objetos', 'Remove props'), danger: true,
                  }, level.clearProps)} disabled={!level.placedProps.length}>
                  {tr('Quitar todos', 'Remove all')} ({level.placedProps.length})
                </Btn>
              </div>
            )}

            {levelTool === 'select' && (
              <div style={{ marginTop: 8 }}>
                <Segmented full size="sm" value={selectMode} onChange={mode => {
                  setSelectMode(mode)
                  if (mode === 'area' && activeLayer) setAreaLayerIds(prev => prev.length ? prev : [activeLayer.id])
                }} options={[{ value: 'object', label: t('object') }, { value: 'area', label: t('area') }]} />

                {selectMode === 'object' ? (
                  selectedProp ? (
                    <div style={{ marginTop: 10 }}>
                      <div className="sidebar-inline-label">
                        <span className="brush-label">{assetsById[selectedProp.assetId]?.name || tr('Objeto', 'Prop')} · ({selectedProp.x}, {selectedProp.y})</span>
                        <span className="tool-meta">{selectedProp.rotation || 0}°{selectedProp.flipX ? ' H' : ''}{selectedProp.flipY ? ' V' : ''}</span>
                      </div>
                      <div className="gen-mini-row">
                        <button className={`gen-mini-btn ${selectedProp.flipX ? 'on' : ''}`} onClick={() => onUpdateSelectedProp?.({ flipX: !selectedProp.flipX })}>{tr('Voltear H', 'Flip H')}</button>
                        <button className={`gen-mini-btn ${selectedProp.flipY ? 'on' : ''}`} onClick={() => onUpdateSelectedProp?.({ flipY: !selectedProp.flipY })}>{tr('Voltear V', 'Flip V')}</button>
                        <button className="gen-mini-btn" onClick={() => onUpdateSelectedProp?.({ rotation: ((selectedProp.rotation || 0) + 90) % 360 })}>{tr('Girar', 'Rotate')}</button>
                        <button className="gen-mini-btn" onClick={() => onUpdateSelectedProp?.({ flipX: false, flipY: false, rotation: 0 })}>{tr('Original', 'Reset')}</button>
                      </div>
                      <div className="gen-mini-row">
                        <button className="gen-mini-btn" onClick={() => onMoveSelectedPropZ?.(1)}>{tr('Adelante', 'Forward')}</button>
                        <button className="gen-mini-btn" onClick={() => onMoveSelectedPropZ?.(-1)}>{tr('Atrás', 'Backward')}</button>
                      </div>
                      <Btn size="sm" variant="danger" icon="trash" full style={{ marginTop: 8 }} onClick={onDeleteSelectedProp}>{tr('Quitar objeto', 'Remove prop')}</Btn>
                    </div>
                  ) : <p className="hint">{tr('Ningún objeto seleccionado.', 'No prop selected.')}</p>
                ) : (
                  <div className="area-inspector">
                    <div className="sidebar-inline-label">
                      <span className="brush-label">{t('layers')}</span>
                      <span className="tool-meta">{areaLayerIds.length} / {level.layers.length}</span>
                    </div>
                    <div className="area-layer-actions">
                      <button className="gen-mini-btn" onClick={() => setAreaLayerIds(level.layers.filter(l => l.visible !== false).map(l => l.id))}>{t('allVisible')}</button>
                      <button className="gen-mini-btn" onClick={() => setAreaLayerIds([])}>{t('none')}</button>
                    </div>
                    <div className="area-layer-list">
                      {level.layers.map(layer => (
                        <label key={layer.id} className="area-layer-check">
                          <input type="checkbox" checked={areaLayerIds.includes(layer.id)} onChange={e => setAreaLayerIds(prev => e.target.checked ? [...new Set([...prev, layer.id])] : prev.filter(id => id !== layer.id))} />
                          <span>{layerLabel(layer.name, tr)}</span><small>{layer.kind === 'manual' ? t('manual') : t('autotile')}</small>
                        </label>
                      ))}
                    </div>
                    <label className="area-layer-check area-props-check">
                      <input type="checkbox" checked={includeAreaProps} onChange={e => setIncludeAreaProps(e.target.checked)} />
                      <span>{t('includeProps')}</span>
                    </label>
                    <Segmented full size="sm" value={pasteMode} onChange={setPasteMode}
                      options={[{ value: 'overlay', label: t('overlay') }, { value: 'replace', label: t('replace') }]} />

                    {areaRect ? (
                      <div className="area-summary">
                        <b>{areaRect.width}×{areaRect.height}</b>
                        <span>({areaRect.x}, {areaRect.y})</span>
                      </div>
                    ) : <p className="hint">{tr('Arrastra en el mapa para seleccionar un área.', 'Drag on the map to select an area.')}</p>}

                    <p className="area-shortcuts">
                      {tr('Arrastra por dentro para mover y el asa para girar.', 'Drag inside to move, the handle to rotate.')}<br />
                      <kbd>Ctrl C/X/V/D</kbd> · <kbd>R</kbd> {tr('girar', 'rotate')} · <kbd>H/V</kbd> {tr('voltear', 'flip')} · <kbd>{tr('Supr', 'Del')}</kbd>
                    </p>
                    {placement && <p className="hint area-placement-hint">{tr('Clic para colocar, clic derecho o Esc para cancelar. El mapa crece si hace falta.', 'Click to place, right-click or Esc to cancel. The map grows if needed.')}</p>}
                    <form className="area-stamp-save" onSubmit={e => { e.preventDefault(); if (areaRect) saveAreaStamp() }}>
                      <input className="text-input" value={stampName} onChange={e => setStampName(e.target.value)}
                        disabled={!areaRect} placeholder={tr('Guardar como sello: nombre y Enter', 'Save as stamp: name and Enter')} />
                    </form>
                  </div>
                )}
              </div>
            )}
          </Section>}

          <Section title={t('mapSettings')} icon="settings" defaultOpen={false}>
            <div className="sidebar-inline-label">
              <span className="brush-label">{tr('Tamaño de tile (px)', 'Tile size (px)')}</span>
            </div>
            <Segmented full size="sm" value={tileSize} onChange={nextSize => {
              if (nextSize === tileSize) return
              askSafety({
                title: tr(`Cambiar a tiles de ${nextSize} px`, `Change tile size to ${nextSize}px`),
                message: tr('Los tilesets se vuelven a generar y cambia el tamaño de lo que exportas.', 'Tilesets are rebuilt and the export size changes.'),
                confirmLabel: tr('Cambiar tamaño', 'Change size'),
              }, () => onTileSizeChange(nextSize))
            }}
              options={[{ value: 8, label: '8' }, { value: 16, label: '16' }, { value: 32, label: '32' }, { value: 64, label: '64' }]} />
            <div className="sidebar-inline-label">
              <span className="brush-label">{tr('Tamaño del mapa (celdas)', 'Map size (cells)')}</span>
              <span className="tool-meta">{level.width} × {level.height}</span>
            </div>
            <div className="size-presets">
              {SIZE_PRESETS.map(p => (
                <button key={p.label} title={`${p.w} × ${p.h}`}
                  className={`size-cell-btn ${level.width === p.w && level.height === p.h ? 'active' : ''}`}
                  onClick={() => {
                    if (level.width === p.w && level.height === p.h) return
                    askSafety({
                      title: tr(`Cambiar el mapa a ${p.w}×${p.h}`, `Resize map to ${p.w}×${p.h}`),
                      message: p.w < level.width || p.h < level.height
                        ? tr('Lo que quede fuera del mapa nuevo se recorta.', 'Anything outside the new map is cropped.')
                        : tr('El cambio se aplica a todas las capas.', 'The change applies to every layer.'),
                      confirmLabel: tr('Cambiar tamaño', 'Resize map'),
                    }, () => level.resize(p.w, p.h))
                  }}>
                  {p.label}
                </button>
              ))}
            </div>
            <label className="check"><input type="checkbox" checked={showGrid} onChange={e => setShowGrid(e.target.checked)} /> {tr('Mostrar cuadrícula', 'Show grid')}</label>
            <label className="check"><input type="checkbox" checked={level.seamlessEdges} onChange={e => level.setSeamlessEdges(e.target.checked)} /> {tr('Bordes continuos', 'Seamless edges')}</label>
            <label className="check"><input type="checkbox" checked={tileVariation} onChange={e => setTileVariation(e.target.checked)} /> {tr('Variar tiles repetidos', 'Tile variation')}</label>
          </Section>

          {levelMode === 'autotile' ? (
            <>
              <Section title={t('generate')} icon="spark" defaultOpen={false}>
                <GeneratePanel level={level} onSurprise={onSurprise} />
              </Section>
              <Section title={t('aiIdeas')} icon="spark" defaultOpen={false}>
                <Suspense fallback={<p className="hint">{tr('Cargando…', 'Loading…')}</p>}>
                  <LevelIdeaPanel level={level} />
                </Suspense>
              </Section>
            </>
          ) : (
            <Section title={t('manualActions')} icon="layers">
              <div className="row-btns">
                <Btn size="sm" variant="outline" icon="grid" full onClick={onFillActiveLayer} disabled={!!activeLayer?.locked}>{t('fill')}</Btn>
                <Btn size="sm" variant="danger" icon="trash" full onClick={() => askSafety({
                  title: tr(`Vaciar “${activeLayer?.name || ''}”`, `Clear “${activeLayer?.name || ''}”`),
                  message: tr('Se borra todo lo pintado en la capa activa.', 'Everything painted on the active layer is removed.'), confirmLabel: tr('Vaciar capa', 'Clear layer'), danger: true,
                }, onClearActiveLayer)} disabled={!!activeLayer?.locked}>{t('clear')}</Btn>
              </div>
            </Section>
          )}

          <Section title={t('recovery')} icon="folder" defaultOpen={false}>

            {recoveryDraft && (
              <div className="level-recovery-card">
                <b>{tr('Hay un borrador sin guardar', 'There is an unsaved draft')}</b>
                <span>{new Date(recoveryDraft.savedAt).toLocaleString()}</span>
                <div className="row-btns">
                  <Btn size="sm" variant="primary" onClick={() => askSafety({
                    title: tr('Recuperar el borrador', 'Restore the draft'), message: tr('Sustituye al nivel que tienes abierto.', 'It replaces the level you have open.'), confirmLabel: tr('Recuperar', 'Restore'),
                  }, onRestoreRecovery)}>{tr('Recuperar', 'Restore')}</Btn>
                  <Btn size="sm" variant="outline" onClick={onDiscardRecovery}>{tr('Descartar', 'Discard')}</Btn>
                </div>
              </div>
            )}

            {levelsError ? (
              <p className="hint lib-error">{tr('No se pudieron cargar los niveles', 'Could not load the levels')}: {levelsError}</p>
            ) : levelsLoading ? (
              <p className="hint">{tr('Cargando niveles…', 'Loading levels…')}</p>
            ) : levels.length === 0 ? (
              <p className="hint">{tr('Aún no hay niveles guardados.', 'No saved levels yet.')}</p>
            ) : (
              <div style={{ marginBottom: 16 }}>
                {levels.map(row => (
                  <div key={row.id} className={`layer-row ${row.id === activeLevelId ? 'on' : ''}`} onClick={() => askSafety({
                    title: tr(`Abrir “${row.name}”`, `Open “${row.name}”`),
                    message: isDirty ? tr('El nivel abierto tiene cambios sin guardar y se sustituirá.', 'The open level has unsaved changes and will be replaced.') : tr('Sustituye al nivel que tienes abierto.', 'It replaces the level you have open.'),
                    confirmLabel: tr('Abrir nivel', 'Open level'),
                  }, () => onLoadLevel(row))}>
                    <span className="layer-name">{row.name}</span>
                    <span className="tool-meta">{row.width} × {row.height}</span>
                    <button className="lib-card-del" onClick={e => {
                      e.stopPropagation()
                      askSafety({
                        title: tr(`Eliminar “${row.name}”`, `Delete “${row.name}”`), message: tr('El nivel guardado se borra y no se puede deshacer.', 'The saved level is removed and this cannot be undone.'),
                        confirmLabel: tr('Eliminar nivel', 'Delete level'), danger: true, snapshotPayload: row.id === activeLevelId ? null : row,
                      }, () => onRemoveLevel(row.id))
                    }} title={t('delete')} aria-label={t('delete')}><Icon name="trash" size={14} /></button>
                  </div>
                ))}
              </div>
            )}

            <div className="sidebar-inline-label">
              <span className="brush-label">{tr('Copias de recuperación', 'Recovery copies')}</span>
              <button className="gen-mini-btn" onClick={() => onCreateSnapshot?.(tr('Copia manual', 'Manual copy'))}>{tr('Crear copia', 'Create copy')}</button>
            </div>
            {snapshots.length === 0 ? <p className="hint">{tr('Aún no hay copias en este navegador.', 'No copies in this browser yet.')}</p> : (
              <div className="level-snapshot-list">
                {snapshots.map(entry => (
                  <div className="level-snapshot-row" key={entry.id}>
                    <button onClick={() => askSafety({ title: tr(`Recuperar “${entry.label}”`, `Restore “${entry.label}”`), message: tr('Sustituye al nivel que tienes abierto.', 'It replaces the level you have open.'), confirmLabel: tr('Recuperar', 'Restore') }, () => onRestoreSnapshot?.(entry))}>
                      <b>{entry.label}</b><small>{new Date(entry.createdAt).toLocaleString()}</small>
                    </button>
                    <button className="lib-card-del" title={t('delete')} aria-label={t('delete')} onClick={() => onRemoveSnapshot?.(entry.id)}><Icon name="trash" size={14} /></button>
                  </div>
                ))}
              </div>
            )}

          </Section>
        </div>
      </aside>

      <section className="level-canvas-shell">
        <div className="level-navigation-panel">
          <div className="level-navigation-actions" title={t('panHint')}>
            <button onClick={onFit} title={t('fit')}><Icon name="fit" size={13} />{t('fit')}</button>
            <button onClick={zoomToSelection} disabled={!areaRect} title={t('zoomSelection')}><Icon name="select" size={13} />{t('zoomSelection')}</button>
            <button onClick={addBookmark} title={`${t('addMarker')} ${cursorCell.x}, ${cursorCell.y}`}><Icon name="plus" size={13} />{t('addMarker')}</button>
            <button className="sidebar-toggle" onClick={() => setSidebarOpen(o => !o)} aria-expanded={sidebarOpen}
              title={sidebarOpen ? tr('Ocultar panel', 'Hide panel') : tr('Mostrar panel', 'Show panel')} aria-label={sidebarOpen ? tr('Ocultar panel', 'Hide panel') : tr('Mostrar panel', 'Show panel')}>
              <Icon name={sidebarOpen ? 'chevron' : 'back'} size={14} /></button>
          </div>
          {bookmarks.length > 0 && <div className="level-bookmark-strip">
            {bookmarks.map((bookmark, index) => (
              <span key={bookmark.id}>
                <button onClick={() => navigateToCell(bookmark.x, bookmark.y)} title={`${bookmark.name} · Alt+${index + 1}`}>{index + 1}</button>
                <button className="remove" onClick={() => updateBookmarks(prev => prev.filter(item => item.id !== bookmark.id))} title={t('delete')} aria-label={t('delete')}><Icon name="trash" size={12} /></button>
              </span>
            ))}
          </div>}
        </div>
        <LevelMinimap layers={level.layers} placedProps={level.placedProps} width={level.width} height={level.height}
          cellPx={cellPx} containerRef={levelCanvasAreaRef} bookmarks={bookmarks} />
        <div className="level-canvas-area" ref={levelCanvasAreaRef}>
        {tiles ? (
          <LevelCanvas
            layers={level.layers}
            layerTiles={renderTiles}
            width={level.width}
            height={level.height}
            tileSize={tileSize}
            cellPx={cellPx}
            setCellPx={setCellPx}
            seamlessEdges={level.seamlessEdges}
            showGrid={showGrid}
            onStartPaint={onTerrainStart}
            onContinuePaint={onTerrainContinue}
            onEndPaint={level.endStroke}
            terrainTool={terrainTool}
            terrainBrushSize={terrainBrushSize}
            onFillTerrain={onTerrainFill}
            onRectTerrain={onTerrainRect}
            onPickTerrain={onTerrainPick}
            levelTool={levelTool}
            placedProps={level.placedProps}
            assetsById={assetsById}
            selectedAssetId={selectedAssetId}
            propTransform={propTransform}

            onPlaceProp={onPlaceProp}
            onRemovePropAt={onRemovePropAt}
            selectedProp={selectedProp}
            onSelectPropAt={onSelectPropAt}
            onMoveProp={onMoveProp}
            selectMode={selectMode}
            areaSelection={areaRect}
            areaLayerCount={areaLayerIds.length}
            areaPropCount={areaRect && includeAreaProps ? level.placedProps.filter(p => pointInRegion(p.x, p.y, areaRect)).length : 0}
            placement={placement}
            pasteMode={pasteMode}
            onAreaSelect={(rect) => {
              if (!areaLayerIds.length && activeLayer) setAreaLayerIds([activeLayer.id])
              setAreaRect(rect)
            }}
            onAreaMove={moveArea}
            onAreaTransform={transformArea}
            onAreaHover={(x, y) => setLastAreaCell(prev => prev?.x === x && prev?.y === y ? prev : { x, y })}
            onPlacementCommit={(x, y) => commitPayload(placement.payload, x, y)}
            onCancelPlacement={() => setPlacement(null)}
            onCursorCell={(x, y) => setCursorCell(prev => prev.x === x && prev.y === y ? prev : { x, y })}
            effects={profile?.effects} readOnly={playtestMode}
            terrainLocked={!!activeLayer?.locked}
            active={active}
            smooth={smooth}
          />
        ) : (
          <div className="level-empty">{tr('Crea antes un tileset en la pestaña Tileset.', 'Create a tileset first in the Tileset tab.')}</div>
        )}
        </div>
      </section>
    </div>
    </div>
    <SafetyConfirm key={safetyRequest?.id || 'closed'} request={safetyRequest}
      onCancel={() => setSafetyRequest(null)} onAccept={acceptSafety} />
    </>
  )
}
