import { sceneProps } from './core/profileArt.js'
import { encodeGrid, migrateGrid, readLevelLayers } from './core/materialGrid.js'
/* @refresh reset */
import { useState, useEffect, useCallback, useRef, useMemo, lazy, Suspense } from 'react'
import { Segmented } from './components/ui/Segmented.jsx'
import { ProjectModal } from './components/ui/ProjectModal.jsx'
import { Icon }      from './components/ui/Icon.jsx'
import { AccountMenu } from './components/ui/AccountMenu.jsx'
import { useI18n }   from './i18n.jsx'
import { EditorWorkspace } from './components/Editor/EditorWorkspace.jsx'
import { GalleryDock }     from './components/BiomeGallery/GalleryDock.jsx'

// Editor is the landing view (eager). The Levels view drags in pixi.js (the
// bulk of the bundle) and Assets is secondary — load both on demand.
const LevelsWorkspace = lazy(() => import('./components/Level/LevelsWorkspace.jsx').then(m => ({ default: m.LevelsWorkspace })))
const AssetsView = lazy(() => import('./components/Assets/AssetsView.jsx').then(m => ({ default: m.AssetsView })))
import { useDrawingCanvas } from './hooks/useDrawingCanvas.js'
import { useTilesheet }     from './hooks/useTilesheet.js'
import { useLevelMap }      from './hooks/useLevelMap.js'
import { useAssets }        from './hooks/useAssets.js'
import { useTilesets }      from './hooks/useTilesets.js'
import { useLevels }        from './hooks/useLevels.js'
import { useStamps }        from './hooks/useStamps.js'
import { BIOMES, BIOME_MAP, DEFAULT_BIOME, GROUND_TEMPLATES, displayName } from './constants/biomes.js'
import { GENERATORS }       from './core/levelGenerator.js'
import { clampCellPx }      from './components/Level/zoomConfig.js'
import { bytesToBase64, base64ToBytes } from './lib/serialize.js'
import {
  tilesFromDefinition, applyTileOverrides, decodeDefinitionOverrides,
  framesFromDefinition, MAX_ANIM_FRAMES,
} from './core/tilesetDefinition.js'
import { generateBiomeTiles } from './core/proceduralGen.js'
import { isAutotileDefinition } from './core/autotile.js'

function cloneColors(colors) {
  return {
    primary: colors?.primary || '#4a7c2f',
    secondary: colors?.secondary || '#3d6626',
    border: colors?.border || '#1e3a0f',
    highlight: colors?.highlight || '#6db84a',
    shadow: colors?.shadow || '#2a4a1a',
  }
}

// Resample a square RGBA texture (stored at its own native size) to size×size.
// AI textures are captured at the tile size they were generated for; when the
// global tile size changes, the bytes no longer match size*size*4, so we must
// rescale them (nearest-neighbour) before composing the 48 tiles.
function textureToImageData(bytes, size) {
  const data = bytes instanceof Uint8ClampedArray ? bytes : new Uint8ClampedArray(bytes)
  const native = Math.round(Math.sqrt(data.length / 4))
  if (native === size) return new ImageData(new Uint8ClampedArray(data), size, size)
  const src = document.createElement('canvas')
  src.width = native; src.height = native
  src.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data), native, native), 0, 0)
  const dst = document.createElement('canvas')
  dst.width = size; dst.height = size
  const ctx = dst.getContext('2d')
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(src, 0, 0, native, native, 0, 0, size, size)
  return ctx.getImageData(0, 0, size, size)
}

function inferColorsFromTiles(tiles) {
  const counts = new Map()
  const luminance = (r, g, b) => (r * 299 + g * 587 + b * 114) / 1000

  for (const tile of tiles || []) {
    const data = tile?.data
    if (!data) continue
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] === 0) continue
      const key = `${data[i]},${data[i + 1]},${data[i + 2]}`
      counts.set(key, (counts.get(key) || 0) + 1)
    }
  }

  const ranked = [...counts.entries()]
    .map(([key, count]) => {
      const [r, g, b] = key.split(',').map(Number)
      return { hex: `#${[r, g, b].map(v => v.toString(16).padStart(2, '0')).join('')}`, count, lum: luminance(r, g, b) }
    })
    .sort((a, b) => b.count - a.count)

  if (!ranked.length) return null

  const unique = []
  for (const color of ranked) {
    if (!unique.find(c => c.hex === color.hex)) unique.push(color)
    if (unique.length >= 12) break
  }

  const byLum = [...unique].sort((a, b) => a.lum - b.lum)
  const primary = unique[0] || byLum[Math.floor(byLum.length / 2)] || null
  const secondary = unique[1] || primary
  const border = byLum[0] || primary
  const highlight = byLum[byLum.length - 1] || primary
  const shadow = byLum[Math.max(0, byLum.length - 2)] || border

  return {
    primary: primary?.hex || '#4a7c2f',
    secondary: secondary?.hex || primary?.hex || '#3d6626',
    border: border?.hex || '#1e3a0f',
    highlight: highlight?.hex || primary?.hex || '#6db84a',
    shadow: shadow?.hex || border?.hex || '#2a4a1a',
  }
}

function createEditorTilesetDescriptor({
  name,
  biomeId = null,
  colors,
  baseColors = null,
  savedId = null,
  isCustom = false,
  smooth = false,
  proceduralParams = {},
}) {
  const resolvedColors = cloneColors(colors)
  return {
    name: name || 'Custom',
    biomeId,
    colors: resolvedColors,
    baseColors: cloneColors(baseColors || resolvedColors),
    savedId,
    isCustom,
    smooth,
    proceduralParams: { ...proceduralParams },
  }
}

function distanceSq(a, b) {
  const dr = a[0] - b[0]
  const dg = a[1] - b[1]
  const db = a[2] - b[2]
  return dr * dr + dg * dg + db * db
}

function remapBaseTilePixels(bytes, fromColors, toColors) {
  const src = new Uint8ClampedArray(bytes)
  const fromPalette = [
    cloneColors(fromColors).primary,
    cloneColors(fromColors).secondary,
    cloneColors(fromColors).border,
    cloneColors(fromColors).highlight,
    cloneColors(fromColors).shadow,
  ].map(hex => {
    const clean = hex.replace('#', '')
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ]
  })
  const toPalette = [
    cloneColors(toColors).primary,
    cloneColors(toColors).secondary,
    cloneColors(toColors).border,
    cloneColors(toColors).highlight,
    cloneColors(toColors).shadow,
  ].map(hex => {
    const clean = hex.replace('#', '')
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ]
  })

  for (let i = 0; i < src.length; i += 4) {
    if (src[i + 3] === 0) continue
    const rgb = [src[i], src[i + 1], src[i + 2]]
    let nearest = 0
    let best = Number.POSITIVE_INFINITY
    for (let p = 0; p < fromPalette.length; p++) {
      const dist = distanceSq(rgb, fromPalette[p])
      if (dist < best) {
        best = dist
        nearest = p
      }
    }
    src[i] = toPalette[nearest][0]
    src[i + 1] = toPalette[nearest][1]
    src[i + 2] = toPalette[nearest][2]
  }

  return src
}

const PALETTE_KEYS = ['primary', 'secondary', 'border', 'highlight', 'shadow']
// Value-compare two palette objects (the 5 named swatches), case-insensitively.
function colorsEqual(a, b) {
  if (!a || !b) return false
  return PALETTE_KEYS.every(k => String(a[k]).toLowerCase() === String(b[k]).toLowerCase())
}

function descriptorFromBiome(biome) {
  return createEditorTilesetDescriptor({
    name: biome.label,
    biomeId: biome.id,
    colors: biome.colors,
    baseColors: biome.colors,
    savedId: null,
    isCustom: false,
    proceduralParams: biome.proceduralParams || {},
  })
}

// Lightweight persistence for navigation context (which view/mode the user left on).
const readUI = (key, fallback) => {
  try { return localStorage.getItem(`ts.ui.${key}`) || fallback } catch { return fallback }
}

const readLocalJson = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback } catch { return fallback }
}

export default function App({ auth = null }) {
  const { t, tr, language } = useI18n()
  // Theme state: 'dark' (noche) or 'light' (día)
  const [theme, setTheme] = useState(() => readUI('theme', 'dark'))
  const toggleTheme = useCallback(() => setTheme(prev => (prev === 'dark' ? 'light' : 'dark')), [])

  // Restore the last navigation context so a reload doesn't always dump the user
  // back on Editor ▸ Tileset (persisted in the effect below).
  const [templateRequest,setTemplateRequest]=useState(0)
  const [activeView, setActiveView] = useState(() => readUI('activeView', 'editor') === 'level' ? 'level' : 'editor') // 'editor' | 'level'
  const [editorKind, setEditorKind] = useState(() => readUI('editorKind', 'tileset')) // 'tileset' | 'prop'
  const [tileSize, setTileSize]     = useState(32)
  const [regenerating, setRegenerating] = useState(false) // overlay while high-res tiles rebuild
  const [projectName, setProjectName] = useState('Untitled')
  const [activeLevelId, setActiveLevelId] = useState(null)
  const [projectModalOpen, setProjectModalOpen] = useState(true) // startup grid picker
  const [mode, setMode]             = useState(() => readUI('mode', 'procedural')) // 'procedural' | 'draw'
  const [levelMode, setLevelMode]   = useState('autotile')   // 'autotile' | 'manual'
  const [manualSelectedTile, setManualSelectedTile] = useState(1)
  const [editorTileset, setEditorTileset] = useState(() => descriptorFromBiome(DEFAULT_BIOME))
  const [editorSourceDef, setEditorSourceDef] = useState(() => ({
    mode: 'procedural',
    biomeId: DEFAULT_BIOME.id,
    label: DEFAULT_BIOME.label,
    colors: cloneColors(DEFAULT_BIOME.colors),
  }))

  const drawing   = useDrawingCanvas(tileSize)
  const tilesheet = useTilesheet()
  const level     = useLevelMap(32, 20)
  const assets    = useAssets()
  const tilesets  = useTilesets()
  const levels    = useLevels()
  const stamps    = useStamps()
  const [pendingStamp, setPendingStamp] = useState(null)
  const localOwner = auth?.user?.id || 'local'
  const recoveryKey = `ts.levelRecovery.v1.${localOwner}`
  const snapshotsKey = `ts.levelSnapshots.v1.${localOwner}`
  const [recoveryDraft, setRecoveryDraft] = useState(() => readLocalJson(recoveryKey, null))
  const [levelSnapshots, setLevelSnapshots] = useState(() => readLocalJson(snapshotsKey, []))
  const [lastLevelSavedAt, setLastLevelSavedAt] = useState(null)

  // Per-tile overrides: hand-edited pixels for individual sheet tiles, applied
  // over whatever the generators produce. `overrideDraw` is a second drawing
  // canvas used only while editing one tile (editingTile = its sheet index).
  const [tileOverrides, setTileOverrides] = useState({})
  const [editingTile, setEditingTile] = useState(null)
  const overrideDraw = useDrawingCanvas(tileSize)
  // Animated tiles (procedural mode): total frame count, 1 = off.
  const [animFrameCount, setAnimFrameCount] = useState(1)
  // AI texture state (procedural textures mode) — declared before the memos
  // below that read it.
  const [aiTextures, setAiTextures] = useState(null)
  const [drawAiMeta, setDrawAiMeta] = useState(null)

  // "Latest ref" pattern: effects that call into these hooks read .current so
  // they don't have to list the (unstable, recreated-every-render) hook objects
  // as dependencies — which would cause infinite re-render loops.
  const drawingRef   = useRef(drawing);   drawingRef.current = drawing
  const tilesheetRef = useRef(tilesheet); tilesheetRef.current = tilesheet
  const overrideDrawRef = useRef(overrideDraw); overrideDrawRef.current = overrideDraw

  const [cellPx, setCellPxRaw]        = useState(18)
  const [showLevelGrid, setShowLevelGrid] = useState(true)
  const [tileVariation, setTileVariation] = useState(false) // fill-tile anti-repetition
  const [levelTool, setLevelTool]     = useState('terrain') // 'terrain' | 'props'
  const [terrainTool, setTerrainTool] = useState('brush')
  const [terrainBrushSize, setTerrainBrushSize] = useState(1)
  // Transform applied to newly placed props (and previewed by the placement ghost).
  const [propTransform, setPropTransform] = useState({ flipX: false, flipY: false, rotation: 0 })
  // Transient notice shown in the level view (e.g. tileset size mismatch).
  const [levelNotice, setLevelNotice] = useState('')
  const levelNoticeTimer = useRef(null)
  const showLevelNotice = useCallback((msg) => {
    setLevelNotice(msg)
    clearTimeout(levelNoticeTimer.current)
    levelNoticeTimer.current = setTimeout(() => setLevelNotice(''), 5000)
  }, [])
  const levelCanvasAreaRef = useRef(null)

  const profile = level.layers.find(l=>l.tileset?.profile)?.tileset.profile
  const levelAssets = useMemo(()=>profile?.perspective==='topdown' || level.placedProps.some(p=>String(p.assetId).startsWith('studio.v1.'))
    ? [...assets.assets,...sceneProps] : assets.assets,[assets.assets,profile,level.placedProps])
  const assetsById = useMemo(
    () => Object.fromEntries(levelAssets.map(a => [a.id, a])),
    [levelAssets]
  )
  // Layer tiles: each layer resolves to actual ImageData[48].
  // null tileset = use current editor tileset; otherwise computed from definition.
  // Cached in a WeakMap by the `layer.tileset` object reference: regenerating the
  // 48 tiles is expensive, and during painting `level.layers` is rebuilt every
  // RAF flush while the tileset object stays the same reference, so a reference
  // key is both correct and avoids hashing the (large, base64-laden) definition.
  const layerTilesCache = useRef(new WeakMap())
  // The tiles everything renders: generator output + per-tile overrides on top.
  const displayTiles = useMemo(
    () => applyTileOverrides(tilesheet.tiles, tileOverrides, tileSize),
    [tilesheet.tiles, tileOverrides, tileSize]
  )
  // Animation frames for the editor tileset (procedural biome mode only): the
  // extra seeded sheet variants beyond the static frame, with the same per-tile
  // overrides applied so hand-edited tiles stay static.
  const editorAnimFrames = useMemo(() => {
    if (animFrameCount < 2 || mode !== 'procedural' || aiTextures) return null
    const base = BIOME_MAP[editorTileset.biomeId] || BIOMES[0]
    const biome = { ...base, proceduralParams:{...base.proceduralParams,...editorTileset.proceduralParams}, colors: cloneColors(editorTileset.colors) }
    return Array.from({ length: animFrameCount - 1 }, (_, f) =>
      applyTileOverrides(generateBiomeTiles(biome, tileSize, f + 1), tileOverrides, tileSize))
  }, [animFrameCount, mode, aiTextures, editorTileset.biomeId, editorTileset.colors, editorTileset.proceduralParams, tileSize, tileOverrides])
  const editorLayerTile = useMemo(
    () => ({ tiles: displayTiles, overrides: tileOverrides, tileSize, frames: editorAnimFrames, smooth: editorTileset.smooth || false }),
    [displayTiles, tileOverrides, tileSize, editorAnimFrames, editorTileset.smooth]
  )
  const layerTiles = useMemo(() => (
    level.layers.map(layer => {
      if (!layer.tileset) return editorLayerTile
      const cache = layerTilesCache.current
      if (!cache.has(layer.tileset)) {
        cache.set(layer.tileset, {
          handDrawn: ['draw', 'manual-sheet'].includes(layer.tileset.definition?.mode),
          variation: layer.tileset.variation,
          colors: layer.tileset.definition?.colors,
          salt: layer.tileset.variation?.salt || 0,
          overrides: layer.tileset.definition?.overrides,
          tiles: tilesFromDefinition(layer.tileset.definition, layer.tileset.tileSize),
          tileSize: layer.tileset.tileSize,
          frames: framesFromDefinition(layer.tileset.definition, layer.tileset.tileSize),
          smooth: layer.tileset.definition?.smooth || false,
        })
      }
      return cache.get(layer.tileset)
    })
  ), [level.layers, editorLayerTile])
  const activeLayer = level.layers[level.activeLayerIdx] ?? null

  const handlePlaceProp = useCallback((x, y, record=true) => {
    if (assets.selectedId == null) return
    level.addProp(assets.selectedId, x, y, propTransform, record)
  }, [assets.selectedId, level, propTransform])

  // Topmost placed prop whose VISUAL footprint covers cell (x,y). Props rotate
  // around their footprint centre (see applyPropTransform), so 90°/270° swap
  // the extents; hit-test the cell against that rect. Used by the props tool's
  // right-click remove and by the Select tool.
  const findPropAt = useCallback((x, y) => {
    for (let i = level.placedProps.length - 1; i >= 0; i--) {
      const p = level.placedProps[i]
      const a = assetsById[p.assetId]
      if (!a) continue
      const swap = ((p.rotation || 0) % 180) !== 0
      const cx = p.x + a.cols / 2
      const cy = p.y + a.rows / 2
      const hw = (swap ? a.rows : a.cols) / 2
      const hh = (swap ? a.cols : a.rows) / 2
      if (x + 1 > cx - hw && x < cx + hw && y + 1 > cy - hh && y < cy + hh) return p
    }
    return null
  }, [level.placedProps, assetsById])

  const handleRemovePropAt = useCallback((x, y) => {
    const hit = findPropAt(x, y)
    if (hit) level.removeProp(hit.id)
  }, [findPropAt, level])

  // ── Prop selection (Select tool) ──────────────────────────────────────────
  const [selectedPropId, setSelectedPropId] = useState(null)
  const selectedProp = useMemo(
    () => level.placedProps.find(p => p.id === selectedPropId) || null,
    [level.placedProps, selectedPropId]
  )

  // Click on the map with the Select tool: select the hit prop (or clear).
  // Returns the hit so LevelCanvas can start a drag from it.
  const handleSelectPropAt = useCallback((x, y) => {
    const hit = findPropAt(x, y)
    setSelectedPropId(hit?.id ?? null)
    return hit
  }, [findPropAt])

  // Drag-move of the selected prop; recordHistory is true only for the first
  // cell change of a drag so the whole drag is one undo entry.
  const handleMoveProp = useCallback((id, x, y, recordHistory) => {
    const cx = Math.max(0, Math.min(level.width - 1, x))
    const cy = Math.max(0, Math.min(level.height - 1, y))
    level.updateProp(id, { x: cx, y: cy }, recordHistory)
  }, [level])

  const handleUpdateSelectedProp = useCallback((patch) => {
    if (selectedPropId) level.updateProp(selectedPropId, patch)
  }, [level, selectedPropId])

  const handleMoveSelectedPropZ = useCallback((direction) => {
    if (selectedPropId) level.movePropZ(selectedPropId, direction)
  }, [level, selectedPropId])

  const handleDeleteSelectedProp = useCallback(() => {
    if (!selectedPropId) return
    level.removeProp(selectedPropId)
    setSelectedPropId(null)
  }, [level, selectedPropId])

  const setCellPx = useCallback((next) => {
    setCellPxRaw(prev => clampCellPx(typeof next === 'function' ? next(prev) : next))
  }, [])

  const handleFitLevel = useCallback(() => {
    const area = levelCanvasAreaRef.current
    if (!area) return
    const pad = 48
    const fitW = Math.floor((area.clientWidth  - pad) / level.width)
    const fitH = Math.floor((area.clientHeight - pad) / level.height)
    setCellPx(profile?.palette ? Math.max(1,Math.floor(Math.min(fitW,fitH)/tileSize))*tileSize : Math.min(fitW, fitH))
  }, [level.width, level.height, setCellPx,profile,tileSize])

  useEffect(() => {
    tilesheet.generateFromBiome({ ...DEFAULT_BIOME, colors: cloneColors(DEFAULT_BIOME.colors) }, tileSize)
  }, []) // eslint-disable-line

  // Per-tile overrides are pixel-exact at one tile size; clear them whenever
  // the source they were painted over changes (size, biome, AI result, load).
  const clearTileOverrides = useCallback(() => {
    setTileOverrides({})
    setEditingTile(null)
  }, [])

  const handleEditTile = useCallback((idx) => {
    const tile = displayTiles?.[idx]
    if (!tile) return
    const od = overrideDrawRef.current
    od.resetCanvas(tileSize)
    od.loadPixels(tile.data)
    setEditingTile(idx)
  }, [displayTiles, tileSize])

  const handleApplyTileEdit = useCallback(() => {
    if (editingTile == null) return
    const pixels = new Uint8ClampedArray(overrideDrawRef.current.committedPixels)
    setTileOverrides(prev => ({ ...prev, [editingTile]: pixels }))
    setEditingTile(null)
  }, [editingTile])

  const handleCancelTileEdit = useCallback(() => setEditingTile(null), [])

  const handleResetTileOverride = useCallback(() => {
    if (editingTile == null) return
    setTileOverrides(prev => {
      if (!(editingTile in prev)) return prev
      const next = { ...prev }
      delete next[editingTile]
      return next
    })
    setEditingTile(null)
  }, [editingTile])

  // The heavy part of a tile-size change: reset the draw canvas + recompose the
  // 48 tiles at the new size. Factored out so it can run synchronously (small,
  // fast sizes) or deferred behind a "regenerating" overlay (128/256 px, which
  // would otherwise freeze the UI on the click).
  const regenForSize = (size) => {
    drawing.resetCanvas(size)
    clearTileOverrides()
    if (mode !== 'procedural') return
    const palette = editorTileset.colors
    if (aiTextures?.center) {
      const centerData = textureToImageData(aiTextures.center, size)
      const edgeData = aiTextures.edge ? textureToImageData(aiTextures.edge, size) : null
      tilesheet.generateFromTextures(centerData, edgeData, size, palette, aiTextures.smooth || false)
    } else {
      const base = BIOME_MAP[editorTileset.biomeId] || BIOMES[0]
      tilesheet.generateFromBiome({
        ...base,
        label: editorTileset.name,
        colors: cloneColors(palette),
        proceduralParams: { ...(base.proceduralParams || {}), ...(editorTileset.proceduralParams || {}) },
      }, size)
    }
  }

  const handleTileSizeChange = (newSize) => {
    if (newSize === tileSize) return
    setTileSize(newSize)
    if (activeLevelId || activeView === 'level') level.markDirty()
    // High-res tiles on a big level can blow past the browser/WebGL canvas limit
    // (~16384 px per side). Warn instead of silently failing to render.
    const MAX_CANVAS_PX = 16384
    if (level.width * newSize > MAX_CANVAS_PX || level.height * newSize > MAX_CANVAS_PX) {
      showLevelNotice(tr(`A ${newSize} px, un nivel de ${level.width}×${level.height} supera los 16384 px y puede no verse. Usa un nivel o un tile más pequeño.`, `At ${newSize}px this ${level.width}×${level.height} level exceeds ~16384px and may not render. Use a smaller level or tile size.`))
    }
    regenForSize(newSize)
  }

  // Startup "New Project" dialog: set the chosen grid (regen happens here, once)
  // and name, then close. The header GRID selector stays free to change it later.
  const handleProjectConfirm = ({ name, size, project }) => {
    if (project) {
      handleLoadLevel({ ...project, id: null, name })
      level.markDirty()
      setActiveView('level')
      setLevelTool('terrain')
      setTerrainTool('brush')
      setTerrainBrushSize(1)
      setLevelMode('autotile')
      setTileVariation(false)
      setCellPx(project.layers[0].tileset.profile.palette ? size : 18)
      setProjectModalOpen(false)
      return
    }
    if (name !== projectName && activeLevelId) level.markDirty()
    setProjectName(name)
    handleTileSizeChange(size) // no-ops if size is unchanged
    setProjectModalOpen(false)
  }

  // Back from a drawing, the sheet must show (and save) the active design again.
  const handleModeChange = (next) => {
    setMode(next)
    if (mode === 'draw' && next === 'procedural') handleGenerate(next)
  }

  const handleGenerate = (kind = mode) => {
    if (kind === 'draw') {
      const imageData = drawing.getImageData()
      tilesheet.generateFromBitmap(imageData, tileSize)
      // Reflect the drawing's own colors in the palette swatches (and the reset
      // baseline) instead of leaving the previously active biome's palette.
      const inferred = inferColorsFromTiles([{ data: imageData.data }])
      if (inferred) {
        setEditorTileset(prev => ({ ...prev, colors: cloneColors(inferred), baseColors: cloneColors(inferred) }))
        // If a saved draw tileset is loaded, keep its source in sync with the new
        // drawing + palette so the saved-tileset effect doesn't revert to the old
        // base pixels (colors now match → it would reload basePixels verbatim).
        setEditorSourceDef(prev => (prev?.mode === 'draw'
          ? { ...prev, colors: cloneColors(inferred), basePixels: bytesToBase64(imageData.data) }
          : prev))
      }
    } else if (['platform', 'pieces13'].includes(editorSourceDef?.mode)) {
      tilesheet.generateFromDefinition(editorSourceDef, tileSize)
    } else if (aiTextures?.center) {
      const centerData = textureToImageData(aiTextures.center, tileSize)
      const edgeData = aiTextures.edge
        ? textureToImageData(aiTextures.edge, tileSize)
        : null
      tilesheet.generateFromTextures(centerData, edgeData, tileSize, editorTileset.colors, aiTextures.smooth || false)
    } else {
      const base = BIOME_MAP[editorTileset.biomeId] || BIOMES[0]
      tilesheet.generateFromBiome({
        ...base,
        label: editorTileset.name,
        colors: cloneColors(editorTileset.colors),
        proceduralParams: { ...(base.proceduralParams || {}), ...(editorTileset.proceduralParams || {}) },
      }, tileSize)
    }
  }

  const handleSelectBiome = useCallback((biome) => {
    const fresh = { ...biome, colors: cloneColors(biome.colors) }
    setEditorTileset(descriptorFromBiome(fresh))
    setEditorSourceDef({
      mode: 'procedural',
      biomeId: fresh.id,
      label: fresh.label,
      colors: cloneColors(fresh.colors),
      proceduralParams: fresh.proceduralParams || {},
    })
    setAiTextures(null)
    setDrawAiMeta(null)
    clearTileOverrides()
    tilesheet.generateFromBiome(fresh, tileSize)
  }, [tileSize, tilesheet, clearTileOverrides])

  const handleLoadPreset = useCallback((preset) => {
    const base = BIOME_MAP[preset.biomeId] || BIOMES[0]
    const fresh = { ...base, ...(preset.label ? { label: preset.label } : {}), colors: cloneColors(preset.colors), proceduralParams: preset.proceduralParams || {} }
    setEditorTileset(descriptorFromBiome(fresh))
    setEditorSourceDef({
      mode: 'procedural',
      biomeId: fresh.id,
      label: fresh.label,
      colors: cloneColors(fresh.colors),
      proceduralParams: fresh.proceduralParams || {},
    })
    setAiTextures(null)
    setDrawAiMeta(null)
    clearTileOverrides()
    tilesheet.generateFromBiome(fresh, tileSize)
  }, [tileSize, tilesheet, clearTileOverrides])

  const handleColorChange = (key, value) => {
    setEditorTileset(prev => ({
      ...prev,
      colors: { ...prev.colors, [key]: value },
    }))
  }

  const handleProceduralParamChange = (key, value) => {
    setEditorTileset(prev => ({
      ...prev,
      proceduralParams: { ...prev.proceduralParams, [key]: value },
    }))
  }

  const handleResetBiomeColors = useCallback(() => {
    setEditorTileset(prev => ({
      ...prev,
      colors: cloneColors(prev.baseColors),
    }))
  }, [])

  const handleShuffleBiomeColors = useCallback(() => {
    const vary = (hex, amount) => {
      const value = hex.replace('#', '')
      const clamp = (n) => Math.max(0, Math.min(255, n))
      const next = [0, 2, 4].map((i) => {
        const channel = parseInt(value.slice(i, i + 2), 16)
        const drift = Math.round((Math.random() * 2 - 1) * amount)
        return clamp(channel + drift).toString(16).padStart(2, '0')
      })
      return `#${next.join('')}`
    }
    setEditorTileset(prev => ({
      ...prev,
      colors: {
        primary: vary(prev.colors.primary, 22),
        secondary: vary(prev.colors.secondary, 20),
        border: vary(prev.colors.border, 18),
        highlight: vary(prev.colors.highlight, 24),
        shadow: vary(prev.colors.shadow, 18),
      },
    }))
  }, [])

  const handleAITile = useCallback((pixels, result) => {
    drawing.loadPixels(pixels)
    setDrawAiMeta(result?.meta ? { base: result.meta } : null)
    clearTileOverrides()
    setEditorTileset(prev => ({
      ...prev,
      savedId: null,
      isCustom: true,
    }))
  }, [drawing, clearTileOverrides])

  const handleAIProcedural = useCallback((centerPixels, edgePixels, result) => {
    const center = new Uint8ClampedArray(centerPixels)
    const edge   = edgePixels ? new Uint8ClampedArray(edgePixels) : null
    const centerData = textureToImageData(center, tileSize)
    const edgeData   = edge ? textureToImageData(edge, tileSize) : null
    // A "smooth" (non-pixel) import keeps full colour and renders un-pixelated.
    const smooth = result?.center?.meta?.smooth || false
    // Reflect the AI material in the palette swatches (and the saved colors)
    // instead of keeping the previously active biome's palette — a lava center
    // shouldn't carry grass-green swatches into the gallery thumbnail.
    const inferred = inferColorsFromTiles([{ data: center }]) || editorTileset.colors
    tilesheet.generateFromTextures(centerData, edgeData, tileSize, inferred, smooth, editorTileset.proceduralParams)
    const ai = result ? {
      center: result.center?.meta || null,
      edge: result.edge?.meta || null,
    } : null
    setAiTextures({ center, edge, ai, smooth })
    setDrawAiMeta(null)
    clearTileOverrides()
    setEditorTileset(prev => ({
      ...prev,
      colors: cloneColors(inferred),
      baseColors: cloneColors(inferred),
      savedId: null,
      isCustom: true,
      smooth,
    }))
    setEditorSourceDef({
      mode: 'textures',
      centerPixels: bytesToBase64(center),
      edgePixels: edge ? bytesToBase64(edge) : null,
      biomeId: editorTileset.biomeId,
      label: editorTileset.name,
      colors: cloneColors(inferred),
      smooth,
      ai,
    })
  }, [tileSize, tilesheet, editorTileset, clearTileOverrides])

  // AI platformer tileset (side view): a self-contained 'platform' definition
  // (body + shaped cover/underside + rim) generated from one AI sheet.
  const handleAIPlatform = useCallback((definition) => {
    const tiles = tilesFromDefinition(definition, tileSize)
    const inferred = inferColorsFromTiles(tiles) || editorTileset.colors
    const def = { ...definition, colors: cloneColors(inferred) }
    setMode('procedural')
    setAiTextures(null)
    setDrawAiMeta(null)
    clearTileOverrides()
    tilesheet.generateFromDefinition(def, tileSize)
    setEditorTileset(prev => ({
      ...prev,
      name: def.label || prev.name,
      colors: cloneColors(inferred),
      baseColors: cloneColors(inferred),
      savedId: null,
      isCustom: true,
      smooth: false,
    }))
    setEditorSourceDef(def)
  }, [tileSize, tilesheet, editorTileset.colors, clearTileOverrides])

  // "Recolor the form": extract a 5-colour palette from the AI/imported image and
  // repaint the ACTIVE procedural template with it, KEEPING its shape (patternFn).
  // Unlike handleAIProcedural this stays in 'procedural' mode — it does NOT build a
  // texture tileset from the image, so the cobble / brick / crack form is preserved
  // (this is the "con IA aplicar el color, manteniendo la forma" behaviour).
  const handleAIRecolor = useCallback((centerPixels) => {
    const center = new Uint8ClampedArray(centerPixels)
    const inferred = inferColorsFromTiles([{ data: center }])
    if (!inferred) return
    const base = BIOME_MAP[editorTileset.biomeId] || BIOMES[0]
    setAiTextures(null)
    setDrawAiMeta(null)
    clearTileOverrides()
    setEditorTileset(prev => ({
      ...prev,
      colors: cloneColors(inferred),
      baseColors: cloneColors(inferred),
      savedId: null,
      isCustom: true,
      smooth: false,
    }))
    setEditorSourceDef({
      mode: 'procedural',
      biomeId: editorTileset.biomeId,
      label: editorTileset.name,
      colors: cloneColors(inferred),
      proceduralParams: { ...(base.proceduralParams || {}), ...(editorTileset.proceduralParams || {}) },
    })
    tilesheet.generateFromBiome({
      ...base,
      label: editorTileset.name,
      colors: cloneColors(inferred),
      proceduralParams: { ...(base.proceduralParams || {}), ...(editorTileset.proceduralParams || {}) },
    }, tileSize)
  }, [tileSize, tilesheet, editorTileset, clearTileOverrides])

  const currentTilesetDefinition = useCallback(() => {
    // Hand-edited tiles ride in the definition as { index: base64 }.
    const overrideKeys = Object.keys(tileOverrides)
    const overridesOut = overrideKeys.length
      ? { overrides: Object.fromEntries(overrideKeys.map(k => [k, bytesToBase64(tileOverrides[k])])) }
      : {}
    if (mode === 'draw') {
      // Persist the palette inferred from the drawing's own pixels (so the saved
      // swatches reflect the art), falling back to the current swatches.
      const inferred = inferColorsFromTiles([{ data: drawing.committedPixels }]) || editorTileset.colors
      return {
        mode: 'draw',
        basePixels: bytesToBase64(drawing.committedPixels),
        label: editorTileset.name,
        colors: inferred,
        ...(drawAiMeta ? { ai: drawAiMeta } : {}),
        ...overridesOut,
      }
    }
    if (['platform', 'pieces13'].includes(editorSourceDef?.mode)) return {
      ...editorSourceDef,
      label: editorTileset.name || editorSourceDef.label,
      ...overridesOut,
    }
    if (aiTextures) return {
      mode: 'textures',
      centerPixels: bytesToBase64(aiTextures.center),
      edgePixels: aiTextures.edge ? bytesToBase64(aiTextures.edge) : null,
      biomeId: editorTileset.biomeId,
      label: editorTileset.name,
      colors: editorTileset.colors,
      proceduralParams: editorTileset.proceduralParams,
      ...(aiTextures.smooth ? { smooth: true } : {}),
      ...(aiTextures.ai ? { ai: aiTextures.ai } : {}),
      ...overridesOut,
    }
    return {
      mode: 'procedural',
      biomeId: editorTileset.biomeId,
      label: editorTileset.name,
      colors: editorTileset.colors,
      proceduralParams: editorTileset.proceduralParams,
      ...(animFrameCount > 1 ? { animationFrames: animFrameCount } : {}),
      ...overridesOut,
    }
  }, [mode, drawing.committedPixels, editorTileset, editorSourceDef, aiTextures, drawAiMeta, tileOverrides, animFrameCount])

  const fallbackLevelTileset = useMemo(() => ({
    name: editorTileset.name,
    tileSize,
    definition: currentTilesetDefinition(),
  }), [editorTileset.name, tileSize, currentTilesetDefinition])

  // `generate` controls whether the 48-tile sheet is rendered here. The editor
  // tileset-load path passes false because the saved-tileset effect regenerates
  // once afterwards; the level-load path keeps it true (that effect is inactive
  // in level view). Avoids rendering the sheet 2-3× per selection.
  const applyTilesetDefinition = useCallback((def, size, generate = true) => {
    if (!def) return
    // Restore the definition's hand-edited tiles (or clear stale ones), and its
    // animation frame count (procedural only — other modes can't animate).
    setEditingTile(null)
    setTileOverrides(decodeDefinitionOverrides(def) || {})
    setAnimFrameCount(def.mode === 'procedural' || (!def.mode && def.biomeId)
      ? Math.max(1, Math.min(MAX_ANIM_FRAMES, def.animationFrames | 0)) || 1
      : 1)
    if (def.mode === 'draw') {
      setMode('draw')
      setAiTextures(null)
      const bytes = base64ToBytes(def.basePixels)
      const bmp = textureToImageData(bytes, size)
      if (generate) tilesheet.generateFromBitmap(bmp, size)
      const inferred = def.colors || inferColorsFromTiles(tilesFromDefinition(def, size)) || BIOMES[0].colors
      setEditorTileset(createEditorTilesetDescriptor({
        name: def.label || 'Drawn tileset',
        biomeId: null,
        colors: inferred,
        baseColors: inferred,
        savedId: null,
        isCustom: true,
      }))
      setEditorSourceDef({
        mode: 'draw',
        basePixels: def.basePixels,
        label: def.label || 'Drawn tileset',
        colors: cloneColors(inferred),
        ...(def.ai ? { ai: def.ai } : {}),
      })
      setDrawAiMeta(def.ai || null)
      return bytes
    }
    if (def.mode === 'platform' || def.mode === 'pieces13') {
      setMode('procedural')
      setAiTextures(null)
      setDrawAiMeta(null)
      if (generate) tilesheet.generateFromDefinition(def, size)
      const inferred = def.colors || inferColorsFromTiles(tilesFromDefinition(def, size)) || BIOMES[0].colors
      setEditorTileset(createEditorTilesetDescriptor({
        name: def.label || 'AI platform', biomeId: null, colors: inferred, baseColors: inferred, savedId: null, isCustom: true,
      }))
      setEditorSourceDef({ ...def, label: def.label || 'AI platform', colors: cloneColors(inferred) })
      return null
    }
    if (def.mode === 'textures') {
      setMode('procedural')
      const center = new Uint8ClampedArray(base64ToBytes(def.centerPixels))
      const edge   = def.edgePixels ? new Uint8ClampedArray(base64ToBytes(def.edgePixels)) : null
      const inferred = def.colors || inferColorsFromTiles(tilesFromDefinition(def, size)) || BIOMES[0].colors
      if (generate) {
        const centerData = textureToImageData(center, size)
        const edgeData   = edge ? textureToImageData(edge, size) : null
        tilesheet.generateFromTextures(centerData, edgeData, size, inferred, def.smooth || false, def.proceduralParams)
      }
      const base = def.biomeId ? BIOME_MAP[def.biomeId] : null
      setEditorTileset(createEditorTilesetDescriptor({
        name: def.label || base?.label || 'Custom textured',
        biomeId: base?.id || null,
        colors: inferred,
        baseColors: def.colors || inferred,
        savedId: null,
        isCustom: !base,
        smooth: def.smooth || false,
        proceduralParams: def.proceduralParams || {},
      }))
      setEditorSourceDef({
        ...def,
        label: def.label || base?.label || 'Custom textured',
        colors: cloneColors(def.colors || inferred),
      })
      setAiTextures({ center, edge, ai: def.ai || null, smooth: def.smooth || false })
      setDrawAiMeta(null)
      return null
    }
    setMode('procedural')
    setAiTextures(null)
    setDrawAiMeta(null)
    const base = def.biomeId ? BIOME_MAP[def.biomeId] : null
    const inferred = def.colors || inferColorsFromTiles(tilesFromDefinition(def, size)) || BIOMES[0].colors
    const biome = {
      ...(base || BIOMES[0]),
      label: def.label || base?.label || 'Custom procedural',
      colors: cloneColors(inferred),
      proceduralParams: { ...((base || BIOMES[0]).proceduralParams || {}), ...(def.proceduralParams || {}) },
    }
    setEditorTileset(createEditorTilesetDescriptor({
      name: biome.label,
      biomeId: base?.id || null,
      colors: inferred,
      baseColors: def.colors || inferred,
      savedId: null,
      isCustom: !base,
      proceduralParams: biome.proceduralParams,
    }))
    setEditorSourceDef({
      ...def,
      label: biome.label,
      colors: cloneColors(def.colors || inferred),
    })
    if (generate) tilesheet.generateFromBiome(biome, size)
    return null
  }, [tilesheet])

  const handleSaveTileset = useCallback((name) => {
    return tilesets.save({ name, tileSize, definition: currentTilesetDefinition() })
  }, [tilesets, tileSize, currentTilesetDefinition])

  const handleUseCurrentTilesetInLevel = useCallback(() => {
    const definition = currentTilesetDefinition()
    const name = editorTileset.name || definition.label || 'Procedural tileset'
    level.addLayer({ name, tileSize, definition }, 'autotile')
    setLevelMode('autotile')
    setLevelTool('terrain')
    setActiveView('level')
    showLevelNotice(tr(`“${name}” está listo en una capa nueva del nivel.`, `“${name}” is ready on a new level layer.`))
  }, [currentTilesetDefinition, editorTileset.name, level, tileSize, showLevelNotice, tr])

  const handleUseSheetInLevel = useCallback(({ name, tileSize: sourceTileSize, definition, savedId = null }) => {
    if (sourceTileSize !== tileSize) handleTileSizeChange(sourceTileSize)
    const layerKind = isAutotileDefinition(definition) ? 'autotile' : 'manual'
    level.addLayer({ name, tileSize: sourceTileSize, definition, ...(savedId ? { savedId } : {}) }, layerKind)
    setManualSelectedTile(0)
    setLevelMode(layerKind)
    setLevelTool('terrain')
    setActiveView('level')
    showLevelNotice(layerKind === 'autotile'
      ? tr(`“${name}” está listo en una capa nueva. Pinta terreno con normalidad.`, `“${name}” is ready on a new autotile layer. Paint terrain normally.`)
      : tr(`“${name}” está listo en una capa manual. Elige un tile en Opciones de terreno y pinta.`, `“${name}” is ready on a new manual layer. Choose a tile in Terrain options and paint.`))
  }, [level, tileSize])

  const handleLoadTileset = useCallback((row) => {
    const size = row.tile_size
    if (row.definition?.mode === 'manual-sheet') {
      handleUseSheetInLevel({
        name: row.name,
        tileSize: size,
        definition: row.definition,
        savedId: row.id,
      })
      return
    }
    setTileSize(size)
    drawing.resetCanvas(size)
    // Defer the 48-tile generation to the saved-tileset effect below when we're
    // in the tileset editor: setting savedId triggers it to regenerate once from
    // editorSourceDef + colors, so generating here too would render the sheet
    // 2-3× per selection. Outside that view the effect is inactive, so generate
    // synchronously. Colors are inferred only when the definition didn't store them.
    applyTilesetDefinition(row.definition, size, editorKind !== 'tileset')
    const resolvedColors = row.definition?.colors
      || inferColorsFromTiles(tilesFromDefinition(row.definition, size))
      || BIOMES[0].colors
    if (resolvedColors) {
      const base = row.definition?.biomeId ? BIOME_MAP[row.definition.biomeId] : null
      setEditorTileset(createEditorTilesetDescriptor({
        name: row.name || row.definition?.label || base?.label || 'Saved tileset',
        biomeId: base?.id || null,
        colors: resolvedColors,
        baseColors: row.definition?.colors || resolvedColors,
        savedId: row.id,
        isCustom: !base,
        proceduralParams: row.definition?.proceduralParams || {},
      }))
      setEditorSourceDef({
        ...row.definition,
        label: row.name || row.definition?.label || base?.label || 'Saved tileset',
        colors: cloneColors(row.definition?.colors || resolvedColors),
      })
    }
    // The saved-tileset effect (draw branch) loads the recolored base pixels, so
    // no drawing.loadPixels here — doing both double-loads + double-pushes history.
  }, [drawing, applyTilesetDefinition, editorKind, handleUseSheetInLevel])

  useEffect(() => {
    if (activeView !== 'editor' || editorKind !== 'tileset') return
    if (!editorSourceDef) return

    if (editorSourceDef.mode === 'draw' && editorSourceDef.basePixels) {
      const bytes = base64ToBytes(editorSourceDef.basePixels)
      // A freehand drawing is its own source of truth: load it verbatim (matching
      // the gallery thumbnail). Only remap when the user actually edited a palette
      // swatch — otherwise nearest-color snapping to the 5 swatches corrupts drawn
      // colors that aren't exactly in the palette (the reported "otros colores").
      const pixels = colorsEqual(editorSourceDef.colors, editorTileset.colors)
        ? new Uint8ClampedArray(bytes)
        : remapBaseTilePixels(bytes, editorSourceDef.colors || editorTileset.baseColors, editorTileset.colors)
      drawingRef.current.loadPixels(pixels)
      const side = Math.round(Math.sqrt(pixels.length / 4))
      tilesheetRef.current.generateFromBitmap(new ImageData(pixels, side, side), side)
      return
    }

    if (editorSourceDef.mode === 'platform' || editorSourceDef.mode === 'pieces13') {
      tilesheetRef.current.generateFromDefinition(editorSourceDef, tileSize)
      return
    }

    if (editorSourceDef.mode === 'textures' && editorSourceDef.centerPixels) {
      const needsRecolor = !colorsEqual(editorSourceDef.colors, editorTileset.colors)
      let cBytes = base64ToBytes(editorSourceDef.centerPixels)
      let eBytes = editorSourceDef.edgePixels ? base64ToBytes(editorSourceDef.edgePixels) : null

      if (needsRecolor) {
        cBytes = remapBaseTilePixels(cBytes, editorSourceDef.colors || editorTileset.baseColors, editorTileset.colors)
        if (eBytes) eBytes = remapBaseTilePixels(eBytes, editorSourceDef.colors || editorTileset.baseColors, editorTileset.colors)
      }

      const centerData = textureToImageData(cBytes, tileSize)
      const edgeData = eBytes ? textureToImageData(eBytes, tileSize) : null
      tilesheetRef.current.generateFromTextures(centerData, edgeData, tileSize, editorTileset.colors, editorSourceDef.smooth || false, editorTileset.proceduralParams)
      return
    }

    const base = editorSourceDef.biomeId ? BIOME_MAP[editorSourceDef.biomeId] : BIOMES[0]
    tilesheetRef.current.generateFromBiome({
      ...base,
      label: editorTileset.name,
      colors: cloneColors(editorTileset.colors),
      proceduralParams: { ...(base.proceduralParams || {}), ...(editorTileset.proceduralParams || {}) },
    }, tileSize)
  }, [
    activeView,
    editorKind,
    editorTileset.savedId,
    editorTileset.colors,
    editorTileset.baseColors,
    editorTileset.name,
    editorTileset.proceduralParams,
    editorSourceDef,
    tileSize,
  ])

  const serializeCurrentLevel = useCallback((name = projectName) => ({
      name, width: level.width, height: level.height, tile_size: tileSize,
      layers: level.layers.map(layer => {
        const manualOut = new Uint8ClampedArray(layer.manualTiles.length)
        for (let i = 0; i < layer.manualTiles.length; i++) manualOut[i] = layer.manualTiles[i] + 1
        return {
          id: layer.id,
          name: layer.name,
          kind: layer.kind || 'autotile',
          visible: layer.visible !== false,
          locked: !!layer.locked,
          opacity: layer.opacity ?? 1,
          collision: !!layer.collision,
          ...(layer.back ? { back: layer.back } : {}),
          group: layer.group || '',
          tileset: layer.tileset,
          ...encodeGrid(layer.grid),
          manualTilesB64: bytesToBase64(manualOut),
        }
      }),
      placed_props: level.placedProps,
      seamless_edges: level.seamlessEdges,
    }), [level.width, level.height, level.layers, level.placedProps, level.seamlessEdges, tileSize, projectName])

  const createLevelSnapshot = useCallback((label = 'Manual snapshot', payloadOverride = null) => {
    const snapshotEntry = {
      id: globalThis.crypto?.randomUUID?.() || `snapshot-${Date.now()}`,
      levelId: payloadOverride?.id || activeLevelId,
      label,
      createdAt: new Date().toISOString(),
      payload: payloadOverride || serializeCurrentLevel(projectName),
    }
    setLevelSnapshots(prev => {
      const next = [snapshotEntry, ...prev].slice(0, 12)
      try { localStorage.setItem(snapshotsKey, JSON.stringify(next)) } catch { /* recovery remains best effort */ }
      return next
    })
    return snapshotEntry
  }, [activeLevelId, serializeCurrentLevel, projectName, snapshotsKey])

  const enableMaterials = () => {
    if (!activeLayer || activeLayer.locked || activeLayer.kind === 'manual' || activeLayer.grid instanceof Uint16Array) return
    const backup = { id:crypto.randomUUID(), levelId:activeLevelId, label:'Before materials',
      createdAt:new Date().toISOString(), payload:serializeCurrentLevel() }
    const next = [backup, ...levelSnapshots].slice(0,12)
    try {
      localStorage.setItem(snapshotsKey, JSON.stringify(next))
    } catch {
      alert(language === 'es' ? 'Sin espacio para la copia. No se convirtió la capa.' : 'Backup failed. Layer unchanged.')
      return
    }
    setLevelSnapshots(next)
    level.setLayerProp(level.activeLayerIdx, { grid:migrateGrid(activeLayer.grid), _dirtyTerrain:null,
      tileset:activeLayer.tileset || fallbackLevelTileset })
  }

  const removeLevelSnapshot = useCallback((id) => {
    setLevelSnapshots(prev => {
      const next = prev.filter(item => item.id !== id)
      try { localStorage.setItem(snapshotsKey, JSON.stringify(next)) } catch { /* optional */ }
      return next
    })
  }, [snapshotsKey])

  const handleSaveLevel = useCallback(async (name, mode = 'save') => {
    if (!level.layers.length) return null
    const revisionAtSave = level.revision
    const targetId = mode === 'saveAs' || mode === 'new' ? null : activeLevelId
    const serialized = serializeCurrentLevel(name)
    const row = await levels.save({
      id: targetId,
      name: serialized.name, width: serialized.width, height: serialized.height, tileSize: serialized.tile_size,
      layers: serialized.layers, placedProps: serialized.placed_props, seamlessEdges: serialized.seamless_edges,
    })
    if (row) {
      setActiveLevelId(row.id)
      setProjectName(row.name)
      setLastLevelSavedAt(row.updated_at || new Date().toISOString())
      level.markClean(revisionAtSave)
      try { localStorage.removeItem(recoveryKey) } catch { /* optional */ }
      setRecoveryDraft(null)
    }
    return row
  }, [levels, level, activeLevelId, serializeCurrentLevel, recoveryKey])

  const handleLoadLevel = useCallback((row, original = null) => {
    const size = row.tile_size || tileSize
    let loadedLayers
    try {
      loadedLayers = readLevelLayers(row)
    } catch (error) {
      if (row.id && row.id === activeLevelId) setActiveLevelId(null)
      if (window.confirm(error.message + ' — ' + (language === 'es'
        ? 'Proyecto rechazado. ¿Descargar el original?'
        : 'Project rejected. Download original?'))) {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(original || new Blob([JSON.stringify(row)], {type:'application/json'}))
        a.download = original?.name || 'original.json'
        a.click()
        setTimeout(() => URL.revokeObjectURL(a.href),1000)
      }
      return false
    }
    if (loadedLayers.some(l=>l.tileset?.profile?.palette)) setCellPx(size)
    const mainDef = loadedLayers[0]?.tileset?.definition ?? row.tileset
    if(loadedLayers[0]?.tileset?.profile?.profileId==='ai'){
      if(loadedLayers[0].tileset.profile.sourceImage)setShowLevelGrid(false)
      const area=levelCanvasAreaRef.current
      if(area)setCellPx(Math.floor(Math.min((area.clientWidth-48)/row.width,(area.clientHeight-48)/row.height)))
      setLevelMode('autotile')
      setLevelTool('terrain')
      setTerrainTool('brush')
    }
    setTileSize(size)
    drawing.resetCanvas(size)
    if (mainDef) { const bytes = applyTilesetDefinition(mainDef, size); if (bytes) drawing.loadPixels(bytes) }
    level.loadState({ width: row.width, height: row.height, layers: loadedLayers, placedProps: row.placed_props })
    level.setSeamlessEdges(!!row.seamless_edges, false)
    setSelectedPropId(null)
    setActiveLevelId(row.id)
    setProjectName(row.name)
    setLastLevelSavedAt(row.updated_at || row.created_at || null)
    try { localStorage.removeItem(recoveryKey) } catch { /* optional */ }
    setRecoveryDraft(null)
    return true
  }, [drawing, applyTilesetDefinition, level, tileSize, recoveryKey, language, activeLevelId, setCellPx])

  const restoreLevelSnapshot = useCallback((entry) => {
    if (!entry?.payload) return
    const linkedId = entry.levelId && (levels.loading || levels.levels.some(row => row.id === entry.levelId)) ? entry.levelId : null
    if (!handleLoadLevel({ ...entry.payload, id: linkedId })) return
    level.markDirty()
    showLevelNotice(tr(`Copia del ${new Date(entry.createdAt).toLocaleString()} restaurada.`, `Restored snapshot from ${new Date(entry.createdAt).toLocaleString()}.`))
  }, [handleLoadLevel, level, levels.loading, levels.levels, showLevelNotice, tr])

  const restoreRecoveryDraft = useCallback(() => {
    if (!recoveryDraft?.payload) return
    const linkedId = recoveryDraft.levelId && (levels.loading || levels.levels.some(row => row.id === recoveryDraft.levelId)) ? recoveryDraft.levelId : null
    if (!handleLoadLevel({ ...recoveryDraft.payload, id: linkedId })) return
    level.markDirty()
    setRecoveryDraft(null)
    showLevelNotice(tr('Borrador local recuperado. Guárdalo cuando esté listo.', 'Local recovery restored. Save it when ready.'))
  }, [recoveryDraft, handleLoadLevel, level, levels.loading, levels.levels, showLevelNotice, tr])

  const discardRecoveryDraft = useCallback(() => {
    try { localStorage.removeItem(recoveryKey) } catch { /* optional */ }
    setRecoveryDraft(null)
  }, [recoveryKey])

  useEffect(() => {
    if (!level.isDirty) return undefined
    const timer = window.setTimeout(() => {
      const draft = {
        savedAt: new Date().toISOString(), levelId: activeLevelId,
        revision: level.revision, payload: serializeCurrentLevel(projectName),
      }
      try {
        localStorage.setItem(recoveryKey, JSON.stringify(draft))
      } catch {
        showLevelNotice(tr('No se pudo guardar el borrador local: el almacenamiento del navegador está lleno.', 'Local recovery could not be written: browser storage is full.'))
      }
    }, 900)
    return () => window.clearTimeout(timer)
  }, [level.isDirty, level.revision, activeLevelId, serializeCurrentLevel, projectName, recoveryKey, showLevelNotice])

  useEffect(() => {
    if (!level.isDirty) return undefined
    const warn = (event) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [level.isDirty])

  const handleExportLevel = useCallback(() => {
    if (!level.layers.length) return
    const payload = serializeCurrentLevel()
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${projectName.replace(/\s+/g, '_')}_project.json`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }, [level.layers, serializeCurrentLevel, projectName])

  const handleImportLevel = useCallback((e) => {
    const file = e.target.files[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = (event) => {
      try {
        const row = JSON.parse(event.target.result)
        // Set id to null so it's loaded as a new project
        row.id = null
        handleLoadLevel(row, file)
      } catch (err) {
        alert(tr('El archivo de proyecto no es válido.', 'Invalid project file.'))
      }
    }
    reader.readAsText(file)
    e.target.value = '' // reset input
  }, [handleLoadLevel])

  const handleSurprise = useCallback(() => {
    const keys = Object.keys(GENERATORS)
    level.generate(keys[Math.floor(Math.random() * keys.length)])
  }, [level])

  // The erase decision (right button or eraser tool) is made once at stroke
  // start and held in a ref, so a right-button DRAG keeps erasing — continue
  // events don't carry the mouse button.
  const brushValue = activeLayer?.grid instanceof Uint16Array ? level.material : 1
  const terrainStrokeErase = useRef(false)
  const handleTerrainStart = useCallback((x, y, erase, brushSize = 1) => {
    const shouldErase = erase || terrainTool === 'eraser'
    terrainStrokeErase.current = shouldErase
    const targetManual = activeLayer?.kind === 'manual'
    if (targetManual) {
      level.paintManualArea(x, y, shouldErase ? -1 : manualSelectedTile, brushSize)
      return
    }
    level.paintArea(x, y, shouldErase ? 0 : brushValue, brushSize)
    level.clearManualArea(x, y, brushSize)
  }, [level, activeLayer, brushValue, manualSelectedTile, terrainTool])

  const handleTerrainContinue = useCallback((x, y, brushSize = 1) => {
    const shouldErase = terrainStrokeErase.current
    const targetManual = activeLayer?.kind === 'manual'
    if (targetManual) {
      level.paintManualArea(x, y, shouldErase ? -1 : manualSelectedTile, brushSize)
      return
    }
    level.paintArea(x, y, shouldErase ? 0 : brushValue, brushSize)
    level.clearManualArea(x, y, brushSize)
  }, [level, activeLayer, brushValue, manualSelectedTile])

  const handleTerrainFill = useCallback((x, y, erase) => {
    const shouldErase = erase || terrainTool === 'eraser'
    if (activeLayer?.kind === 'manual') {
      level.fillManualAt(x, y, shouldErase ? -1 : manualSelectedTile)
      return
    }
    level.fillAt(x, y, shouldErase ? 0 : brushValue)
  }, [level, activeLayer, brushValue, manualSelectedTile, terrainTool])

  const handleTerrainRect = useCallback((a, b, erase) => {
    const shouldErase = erase || terrainTool === 'eraser'
    if (activeLayer?.kind === 'manual') {
      level.fillManualRect(a, b, shouldErase ? -1 : manualSelectedTile)
      return
    }
    level.fillRect(a, b, shouldErase ? 0 : brushValue)
  }, [level, activeLayer, brushValue, manualSelectedTile, terrainTool])

  const handleTerrainPick = useCallback((x, y) => {
    if (activeLayer?.kind === 'manual') {
      const manual = level.getManualTile(x, y)
      if (manual >= 0) { setManualSelectedTile(manual); return }
      return
    }
    const value = level.getCell(x, y)
    if (value && activeLayer?.grid instanceof Uint16Array) level.setMaterial(value)
    setTerrainTool(value ? 'brush' : 'eraser')
  }, [level, activeLayer])

  const handleFillActiveLayer = useCallback(() => {
    if (activeLayer?.kind === 'manual') {
      level.fillManualAll(manualSelectedTile)
      return
    }
    level.fillAll()
  }, [activeLayer, level, manualSelectedTile])

  const handleClearActiveLayer = useCallback(() => {
    if (activeLayer?.kind === 'manual') {
      level.clearManualTiles()
      return
    }
    level.clear()
  }, [activeLayer, level])

  useEffect(() => {
    if (!activeLayer) return
    const nextMode = activeLayer.kind === 'manual' ? 'manual' : 'autotile'
    setLevelMode(prev => prev === nextMode ? prev : nextMode)
  }, [activeLayer?.id, activeLayer?.kind])

  // View visibility flags. The three workspaces are kept MOUNTED once opened and
  // toggled with CSS (display:none) instead of unmount/remount, so switching back
  // is instant — no lazy re-download, no pixi re-init. Latch refs remember which
  // lazy views have been opened so their chunk loads only on first activation.
  const showTileset = activeView === 'editor' && editorKind === 'tileset'
  const showAssets  = activeView === 'editor' && editorKind === 'prop'
  const showLevel   = activeView === 'level'
  const everAssets = useRef(false); everAssets.current = everAssets.current || showAssets
  const everLevel  = useRef(false); everLevel.current  = everLevel.current  || showLevel

  // Remember the navigation context across reloads (see readUI above).
  useEffect(() => {
    try {
      localStorage.setItem('ts.ui.activeView', activeView)
      localStorage.setItem('ts.ui.editorKind', editorKind)
      localStorage.setItem('ts.ui.mode', mode)
      localStorage.setItem('ts.ui.theme', theme)
    } catch { /* storage unavailable — non-critical */ }
  }, [activeView, editorKind, mode, theme])

  // Stable array of overridden tile indices (avoids a fresh array prop each render).
  const overriddenTiles = useMemo(() => Object.keys(tileOverrides).map(Number), [tileOverrides])

  // Prefetch the lazy view chunks during idle time so the FIRST switch is also
  // instant (the chunk — incl. pixi for Levels — is already cached).
  useEffect(() => {
    const prefetch = () => {
      import('./components/Assets/AssetsView.jsx').catch(() => {})
      import('./components/Level/LevelsWorkspace.jsx').catch(() => {})
    }
    if (window.requestIdleCallback) {
      const id = window.requestIdleCallback(prefetch)
      return () => window.cancelIdleCallback?.(id)
    }
    const id = setTimeout(prefetch, 1200)
    return () => clearTimeout(id)
  }, [])

  // A saved tileset can carry a biomeId in its definition; don't also light up
  // the biome card when a saved tileset is the active selection.
  const galleryActiveBiomeId = activeView === 'level'
    ? (activeLayer?.tileset?.savedId ? null : (activeLayer?.tileset?.definition?.biomeId ?? null))
    : (editorTileset.savedId ? null : editorTileset.biomeId)
  const galleryActiveSavedId = activeView === 'level'
    ? (activeLayer?.tileset?.savedId ?? null)
    : editorTileset.savedId

  const galleryContext = activeView === 'level'
    ? tr(`Biblioteca: se aplica a la capa ${activeLayer?.name || '—'}`, `Library: applies to layer ${activeLayer?.name || '—'}`)
    : tr('Biblioteca', 'Library')


  const galleryDock = (
    <GalleryDock templateRequest={templateRequest}
      biomes={BIOMES}
      groundTemplates={GROUND_TEMPLATES}
      context={galleryContext}
      activeBiomeId={galleryActiveBiomeId}
      activeSavedTilesetId={galleryActiveSavedId}
      onSelectBiome={activeView === 'level'
        ? (biome) => level.setLayerProp(level.activeLayerIdx, {
            tileset: { name: biome.label, tileSize, definition: { mode: 'procedural', biomeId: biome.id, colors: biome.colors } },
          })
        : handleSelectBiome}
      tilesets={tilesets.tilesets}
      onLoadTileset={activeView === 'level'
        ? (row) => {
            // Only allow tilesets whose tile size matches the level's tile size.
            if ((row.tile_size || tileSize) !== tileSize) {
              showLevelNotice(tr(`“${row.name}” es de ${row.tile_size} px y el nivel usa ${tileSize} px. Cambia el tamaño de tile a ${row.tile_size} para usarlo.`, `“${row.name}” is ${row.tile_size}px and the level uses ${tileSize}px. Set the tile size to ${row.tile_size} to use it.`))
              return
            }
            level.setLayerProp(level.activeLayerIdx, {
              tileset: { name: row.name, tileSize: row.tile_size, definition: row.definition, savedId: row.id },
            })
          }
        : handleLoadTileset}
      onRemoveTileset={tilesets.remove}
      assets={assets.assets}
      selectedAssetId={assets.selectedId}
      onSelectAsset={assets.select}
      tilesetsLoading={tilesets.loading}
      tilesetsError={tilesets.error}
      propsLoading={assets.loading}
      propsError={assets.error}
      showStamps={activeView === 'level'}
      stamps={stamps.stamps}
      stampsLoading={stamps.loading}
      stampsError={stamps.error}
      onRemoveStamp={stamps.remove}
      onSelectStamp={(stamp) => {
        if (stamp.payload?.version !== 1 || !stamp.payload?.width || !stamp.payload?.height) {
          showLevelNotice(tr(`El sello “${stamp.name}” no es compatible.`, `“${stamp.name}” is not a supported stamp.`))
          return
        }
        if ((stamp.tile_size || stamp.payload?.tileSize) !== tileSize) {
          showLevelNotice(tr(`“${stamp.name}” usa tiles de ${stamp.tile_size || stamp.payload?.tileSize} px y el nivel, de ${tileSize} px.`, `“${stamp.name}” uses ${stamp.tile_size || stamp.payload?.tileSize}px tiles; this level uses ${tileSize}px.`))
          return
        }
        setPendingStamp({ stamp, nonce: Date.now() })
      }}
    />
  )

  return (
    <div className="app" data-theme={theme}>
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark"><Icon name="grid" size={17} /></div>
          <span className="brand-name">Tileset Studio</span>
        </div>

        <Segmented
          size="sm" label={tr('Áreas de trabajo', 'Workspaces')}
          value={activeView === 'level' ? 'level' : (editorKind === 'tileset' ? 'tileset' : 'prop')}
          onChange={(tab) => {
            if (tab === 'level') {
              setActiveView('level')
            } else {
              setActiveView('editor')
              setEditorKind(tab)
            }
          }}
          options={[
            { value: 'tileset', label: t('tileset'), icon: 'grid' },
            { value: 'prop', label: t('assets'), icon: 'image' },
            { value: 'level', label: t('levels'), icon: 'layers' }
          ]}
        />

        <div className="spacer" />

        <div className="topgroup">
          <span className="group-label">{tr('Tamaño de tile', 'Tile size')}</span>
          <Segmented size="sm" value={tileSize} onChange={handleTileSizeChange} label={tr('Tamaño de tile en píxeles', 'Tile size in pixels')}
            options={[{ value: 8, label: '8' }, { value: 16, label: '16' }, { value: 32, label: '32' }, { value: 64, label: '64' }]} />
        </div>

        <button className="project-new-btn" onClick={() => setProjectModalOpen(true)}
          title={tr(`Proyecto actual: ${projectName}. Crear uno nuevo`, `Current project: ${projectName}. Start a new one`)}>
          <Icon name="plus" size={15} />{tr('Nuevo proyecto', 'New project')}
        </button>

        <AccountMenu auth={auth} theme={theme} onTheme={toggleTheme} />
      </header>

      <div className={`view-pane ${showTileset ? '' : 'view-hidden'}`}>
        <EditorWorkspace
          mode={mode} setMode={handleModeChange} tileSize={tileSize} setTileSize={setTileSize}
          biome={editorTileset} onColorChange={handleColorChange}
          onProceduralParamChange={handleProceduralParamChange}
          onLoadPreset={handleLoadPreset} onBrowseTemplates={()=>setTemplateRequest(n=>n+1)}
          onResetColors={handleResetBiomeColors} onShuffleColors={handleShuffleBiomeColors}
          drawing={drawing} tiles={displayTiles} source={editorLayerTile}
          canRevise={editorSourceDef?.mode==='procedural'&&!aiTextures&&!editorTileset.proceduralParams?.blocks}
          onRevise={(before,next)=>setEditorTileset(current=>current===before?next:current)}
          onGenerate={() => handleGenerate()} onAITile={handleAITile} onAIProcedural={handleAIProcedural} onAIPlatform={handleAIPlatform} onRestyle={def=>handleAIPlatform({...def,label:editorTileset.name})}
          platform={mode==='procedural'&&!aiTextures&&editorSourceDef?.mode==='platform'&&editorSourceDef.version===2?editorSourceDef:null}
          onAIRecolor={handleAIRecolor}
          biomeId={editorTileset.biomeId}
          editingTile={editingTile} overrideDraw={overrideDraw}
          overriddenTiles={overriddenTiles}
          onEditTile={handleEditTile} onApplyTileEdit={handleApplyTileEdit}
          onCancelTileEdit={handleCancelTileEdit} onResetTileOverride={handleResetTileOverride}
          animFrameCount={animFrameCount} setAnimFrameCount={setAnimFrameCount}
          canAnimate={!aiTextures&&!editorTileset.proceduralParams?.blocks} animFrames={editorAnimFrames}
          onUseInLevel={handleUseCurrentTilesetInLevel}
          defaultName={mode === 'draw' ? tr('Tileset dibujado', 'Drawn tileset') : displayName(editorTileset.name, editorTileset.biomeId, language)} onSave={handleSaveTileset}
          active={showTileset}
        />
      </div>

      {everAssets.current && (
        <div className={`view-pane ${showAssets ? '' : 'view-hidden'}`}>
          <Suspense fallback={<div className="level-empty">{tr('Cargando…', 'Loading…')}</div>}>
            <AssetsView tileSize={tileSize} gallery={assets} active={showAssets} />
          </Suspense>
        </div>
      )}


      {everLevel.current && (
        <div className={`view-pane ${showLevel ? '' : 'view-hidden'}`}>
          <Suspense fallback={<div className="level-empty">{tr('Cargando…', 'Loading…')}</div>}>
            <LevelsWorkspace
              onSceneSaved={bundle=>{
                tilesets.include(bundle.tilesets)
                assets.include(bundle.assets)
                levels.include([bundle.level])
              }}
              levelMode={levelMode} setLevelMode={setLevelMode}
              level={level} tiles={displayTiles} tileSize={tileSize}
              cellPx={cellPx} setCellPx={setCellPx}
              showGrid={showLevelGrid} setShowGrid={setShowLevelGrid}
              onFit={handleFitLevel} levelCanvasAreaRef={levelCanvasAreaRef}
              levelTool={levelTool} setLevelTool={setLevelTool}
              terrainTool={terrainTool} setTerrainTool={setTerrainTool}
              terrainBrushSize={terrainBrushSize} setTerrainBrushSize={setTerrainBrushSize}
              manualSelectedTile={manualSelectedTile} setManualSelectedTile={setManualSelectedTile}
              layerTiles={layerTiles}
              assets={levelAssets} assetsById={assetsById}
              selectedAssetId={assets.selectedId} onSelectAsset={assets.select}
              propTransform={propTransform} setPropTransform={setPropTransform}
              onPlaceProp={handlePlaceProp} onRemovePropAt={handleRemovePropAt}
              selectedProp={selectedProp}
              onSelectPropAt={handleSelectPropAt} onMoveProp={handleMoveProp}
              onUpdateSelectedProp={handleUpdateSelectedProp}
              onMoveSelectedPropZ={handleMoveSelectedPropZ}
              onDeleteSelectedProp={handleDeleteSelectedProp}
              onTerrainStart={handleTerrainStart} onTerrainContinue={handleTerrainContinue}
              onTerrainFill={handleTerrainFill} onTerrainRect={handleTerrainRect} onTerrainPick={handleTerrainPick}
              onFillActiveLayer={handleFillActiveLayer} onClearActiveLayer={handleClearActiveLayer}
              onSurprise={handleSurprise}
              levels={levels.levels} onSaveLevel={handleSaveLevel} onLoadLevel={handleLoadLevel} onRemoveLevel={async id => {
                await levels.remove(id)
                if (id === activeLevelId) { setActiveLevelId(null); setLastLevelSavedAt(null); level.markDirty() }
              }}
              onExportLevel={handleExportLevel} onImportLevel={handleImportLevel}
              levelsLoading={levels.loading} levelsError={levels.error}
              onTileSizeChange={handleTileSizeChange} levelNotice={levelNotice}
              tileVariation={tileVariation} setTileVariation={setTileVariation}
              active={showLevel}
              smooth={layerTiles.some(lt => lt?.smooth)}
              fallbackTileset={fallbackLevelTileset}
              onNotice={showLevelNotice}
              pendingStamp={pendingStamp}
              onStampConsumed={() => setPendingStamp(null)}
              onSaveStamp={(name, payload) => stamps.save({ name, payload })}
              levelIdentity={activeLevelId}
              activeLevelId={activeLevelId}
              projectName={projectName}
              isDirty={level.isDirty || !activeLevelId}
              lastSavedAt={lastLevelSavedAt}
              recoveryDraft={recoveryDraft}
              onRestoreRecovery={restoreRecoveryDraft}
              onDiscardRecovery={discardRecoveryDraft}
              snapshots={levelSnapshots}
              onEnableMaterials={enableMaterials} onCreateSnapshot={createLevelSnapshot}
              onRestoreSnapshot={restoreLevelSnapshot}
              onRemoveSnapshot={removeLevelSnapshot}
            />
          </Suspense>
        </div>
      )}

      {galleryDock}

      {regenerating && (
        <div className="regen-overlay">
          <div className="regen-card">{tr('Regenerando el tileset a', 'Regenerating the tileset at')} {tileSize} px…</div>
        </div>
      )}

      {projectModalOpen && (
        <ProjectModal initialSeed={level.layers[0]?.tileset?.profile?.seed}
          onCancel={() => setProjectModalOpen(false)} initialName={projectName} initialSize={tileSize} onConfirm={handleProjectConfirm} />
      )}
    </div>
  )
}
