import {SceneMotion} from './SceneMotion.jsx'
import {loadSky} from '../../core/sceneSky.js'
import { SceneLight } from './SceneLight.jsx'
import { Playtest } from './Playtest.jsx'
import { MATERIAL_KEY } from '../../core/materialRules.js'
import { materialTile } from '../../core/materialArt.js'
import { useRef, useEffect, useLayoutEffect, useCallback, useMemo, useState } from 'react'
import { useGesture } from '@use-gesture/react'
import { Application, Container, Rectangle, Sprite, Texture } from 'pixi.js'
import { autotileModeForDefinition, computeIndexMap, patchIndexMap, patchIndexMapFromCells } from '../../core/autotile.js'
import { composeNativeSheet } from '../../core/composeSheet.js'
import { visualIndex } from '../../core/tileVariants.js'
import { ANIM_FRAME_MS } from '../../core/tilesetDefinition.js'
import { MIN_CELL_PX, MAX_CELL_PX, ZOOM_STEP, ZOOM_FACTOR } from './zoomConfig.js'

const NO_TRANSFORM = { flipX: false, flipY: false, rotation: 0 }
// Positions/scales/rotates a pixi prop sprite for its placement transform.
// Uses a centered anchor so flip (negative scale) and rotation pivot in place.
function applyPropTransform(sprite, placed, entry, viewCellPx) {
  const tex = sprite.texture
  const baseSx = (entry.cols * viewCellPx) / tex.width
  const baseSy = (entry.rows * viewCellPx) / tex.height
  sprite.anchor.set(0.5)
  sprite.scale.set(baseSx * (placed.flipX ? -1 : 1), baseSy * (placed.flipY ? -1 : 1))
  sprite.rotation = ((placed.rotation || 0) * Math.PI) / 180
  sprite.x = (placed.x + entry.cols / 2) * viewCellPx
  sprite.y = (placed.y + entry.rows / 2) * viewCellPx
}

function assetToCanvas(asset) {
  const pxW = asset.cols * asset.tileSize
  const pxH = asset.rows * asset.tileSize
  const c = document.createElement('canvas')
  c.width = pxW
  c.height = pxH
  const expected = pxW * pxH * 4; const data = asset.pixels.length === expected ? asset.pixels : new Uint8ClampedArray(expected); data.set(asset.pixels.subarray(0, Math.min(asset.pixels.length, expected))); c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data), pxW, pxH), 0, 0)
  return c
}

function updateCells(state,layer,layerTile,width,height,border) {
  const expected = width*height
  const autotileMode = autotileModeForDefinition(layer.tileset?.definition)
  const usesNegativeEmpty = autotileMode === 'dual-grid-15' || autotileMode === 'cardinal-17'
  const fullRebuild = !state.indexMap
    || state.tileRef !== layerTile
    || state.grid?.constructor !== layer.grid.constructor
    || state.border !== border
    || state.autotileMode !== autotileMode

    || state.collision !== !!layer.collision

  let indexMap = state.indexMap
  let dirtyCells = []

  if (fullRebuild) {
    indexMap = computeIndexMap(layer.grid, width, height, border, autotileMode)
    dirtyCells = Array.from({ length: expected }, (_, cell) => cell)
  } else if (state.grid !== layer.grid) {
    const dirty = []
    const terrainDirty = Array.isArray(layer._dirtyTerrain) ? layer._dirtyTerrain : null
    indexMap = terrainDirty?.length
      ? patchIndexMapFromCells(state.indexMap, layer.grid, terrainDirty, width, height, border, dirty, autotileMode).map
      : patchIndexMap(state.indexMap, state.grid, layer.grid, width, height, border, dirty, autotileMode).map
    dirtyCells = dirty
  }

  if (state.manualTiles !== layer.manualTiles) {
    const manualDirty = Array.isArray(layer._dirtyManual) ? layer._dirtyManual : null
    if (manualDirty?.length) {
      const merged = new Set(dirtyCells)
      for (const cell of manualDirty) merged.add(cell)
      dirtyCells = [...merged]
    } else if (!fullRebuild) {
      const merged = new Set(dirtyCells)
      for (let cell = 0; cell < layer.manualTiles.length; cell++) {
        if (state.manualTiles?.[cell] !== layer.manualTiles[cell]) merged.add(cell)
      }
      dirtyCells = [...merged]
    }
  }

  Object.assign(state,{indexMap,grid:layer.grid,manualTiles:layer.manualTiles,tileRef:layerTile,
    border,autotileMode,collision:!!layer.collision})
  return {dirtyCells,indexMap,usesNegativeEmpty}
}

// Static terrain has no ticker. Keep the last raster and patch only dirty neighbourhoods.
function TerrainRaster({layer,atlas,width,height,border,px}) {
  const canvas = useRef(null)
  const cache = useRef({})
  useLayoutEffect(()=>{
    const ctx=canvas.current.getContext('2d')
    const state=cache.current
    if(state.width!==width || state.height!==height || state.px!==px || state.tileRef!==atlas || state.kind!==layer.kind){
      Object.assign(state,{width,height,px,kind:layer.kind,indexMap:null,images:new Map()})
      ctx.clearRect(0,0,width*px,height*px)
    }
    const {dirtyCells,indexMap,usesNegativeEmpty}=updateCells(state,layer,atlas,width,height,border)
    ctx.imageSmoothingEnabled=false
    for(const i of dirtyCells){
      const x=i%width,y=Math.floor(i/width)
      ctx.clearRect(x*px,y*px,px,px)
      const manual=layer.manualTiles[i]
      const idx=layer.kind==='manual'||manual>=0 ? manual : indexMap[i]
      if(layer.kind==='manual'||usesNegativeEmpty ? idx<0 : !idx) continue
      const id=visualIndex(atlas,idx,manual,x,y)
      let image=state.images.get(id)
      if(!image){
        const tile=id>=MATERIAL_KEY ? materialTile(atlas,id) : atlas.tiles[id]
        if(!tile) continue
        image=document.createElement('canvas')
        image.width=tile.width
        image.height=tile.height
        image.getContext('2d').putImageData(tile,0,0)
        if(state.images.size>=512) state.images.delete(state.images.keys().next().value)
        state.images.set(id,image)
      }
      ctx.drawImage(image,x*px,y*px,px,px)
    }
  },[layer,atlas,width,height,border,px])
  return <canvas ref={canvas} width={width*px} height={height*px}
    style={{position:'absolute',inset:0,width:'100%',height:'100%',imageRendering:'pixelated',
      display:layer.visible===false?'none':'block',opacity:layer.opacity??1,pointerEvents:'none'}} />
}

export function LevelCanvas({
  layers = [], layerTiles = [],
  width, height, tileSize, cellPx, setCellPx, seamlessEdges, showGrid,
  onStartPaint, onContinuePaint, onEndPaint,
  terrainTool = 'brush', terrainBrushSize = 1, onFillTerrain, onRectTerrain, onPickTerrain,
  levelTool = 'terrain', placedProps = [], assetsById = {}, selectedAssetId = null,
  propTransform = NO_TRANSFORM,
  onPlaceProp, onRemovePropAt,
  selectedProp = null, onSelectPropAt, onMoveProp,
  selectMode = 'object', areaSelection = null, areaLayerCount = 0, areaPropCount = 0,
  placement = null, pasteMode = 'overlay',
  onAreaSelect, onAreaMove, onAreaTransform, onAreaHover, onPlacementCommit, onCancelPlacement,
  onCursorCell, readOnly = false, terrainLocked = false,
  active = true, smooth = false, effects,
}) {
  const wrapperRef = useRef(null)
  const pixiHostRef = useRef(null)
  const overlayRef = useRef(null)
  const painting = useRef(false)
  const hoverCell = useRef(null)
  const zoomAnchor = useRef(null)
  const rectDrag = useRef(null)
  const lastPaintCell = useRef(null)
  const grassStroke=useRef(null)
  const propDrag = useRef(null) // { id, dx, dy, lastX, lastY, histPushed } for the Select tool
  const areaDrag = useRef(null)
  const placementHover = useRef(null)
  const dashOffset = useRef(0)
  const overlayRaf = useRef(0)
  const panDrag = useRef(null)

  const appRef = useRef(null)
  const appReadyRef = useRef(false)
  const skyHost=useRef(null)
  const skyProfile=layers.find(l=>l.tileset?.profile)?.tileset.profile
  useEffect(()=>{
    let live=true
    const el=skyHost.current
    loadSky(skyProfile,width,height).then(sky=>{
      if(!live||!sky)return
      sky.style.cssText='display:block;width:100%;height:100%;image-rendering:pixelated'
      el.replaceChildren(sky)
    })
    return ()=>{live=false;el.replaceChildren()}
  },[skyProfile?.seed,skyProfile?.backdrop,skyProfile?.backgroundPng,width,height])
  const terrainContainerRef = useRef(null)
  const propsContainerRef = useRef(null)
  const layerStateCacheRef = useRef(new Map())
  const terrainTextureCache = useRef(new WeakMap())
  const assetTextureCache = useRef(new Map())
  const propSpriteCacheRef = useRef(new Map())
  const [pixiReady, setPixiReady] = useState(false)
  const [gizmoHover, setGizmoHover] = useState(false)
  const [spacePan, setSpacePan] = useState(false)
  const [panning, setPanning] = useState(false)

  const displayW = width * cellPx
  const displayH = height * cellPx
  // Match the interactive render resolution to the on-screen zoom, not to the
  // project's export grid. This keeps 8–64 px projects equally responsive,
  // while avoiding a visibly low-resolution intermediate canvas.
  const viewCellPx = layerTiles.some(a=>a?.palette) ? tileSize : Math.max(8, Math.min(32, Math.ceil(cellPx)))
  const raster = width*height>=4096 && levelTool==='terrain' && !placedProps.length && !smooth
    && layers.every((l,i)=>!l.collision && layerTiles[i]?.tiles && !layerTiles[i].frames?.length)
    && Math.max(width,height)*viewCellPx<=8192
  const cursor = panning ? 'grabbing' : spacePan ? 'grab' : readOnly ? 'default' : levelTool === 'props'
    ? (selectedAssetId != null ? 'copy' : 'not-allowed')
    : levelTool === 'select' && selectMode === 'area'
      ? (placement ? 'copy' : gizmoHover ? 'grab' : 'crosshair')
      : levelTool === 'select' ? 'default' : 'crosshair'

  useEffect(() => {
    if (!active) return undefined
    const down = (event) => {
      if (event.code !== 'Space' || event.repeat) return
      const tag = event.target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || event.target?.isContentEditable) return
      event.preventDefault()
      setSpacePan(true)
    }
    const up = (event) => { if (event.code === 'Space') setSpacePan(false) }
    const blur = () => { setSpacePan(false); setPanning(false); panDrag.current = null }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', blur) }
  }, [active])

  const forEachCellOnLine = useCallback((fromX, fromY, toX, toY, visit) => {
    let x = fromX
    let y = fromY
    const dx = Math.abs(toX - fromX)
    const dy = Math.abs(toY - fromY)
    const sx = fromX < toX ? 1 : -1
    const sy = fromY < toY ? 1 : -1
    let err = dx - dy

    while (true) {
      visit(x, y)
      if (x === toX && y === toY) break
      const e2 = err * 2
      if (e2 > -dy) {
        err -= dy
        x += sx
      }
      if (e2 < dx) {
        err += dx
        y += sy
      }
    }
  }, [])

  const assetTextures = useMemo(() => {
    const cache = {}
    const ids = new Set(placedProps.map(p => p.assetId))
    if (selectedAssetId != null) ids.add(selectedAssetId)

    for (const id of ids) {
      const asset = assetsById[id]
      if (!asset) continue

      const cacheKey = `${asset.paletteId || 0}:${asset.id}:${asset.cols}:${asset.rows}:${asset.tileSize}:${asset.pixels?.byteLength || asset.pixels?.length || 0}`
      const cached = assetTextureCache.current.get(cacheKey)
      if (cached) {
        cache[id] = cached
        continue
      }

      const canvas = assetToCanvas(asset)
      const texture = Texture.from(canvas, true)
      texture.source.scaleMode = 'nearest'
      const entry = { texture, cols: asset.cols, rows: asset.rows }
      assetTextureCache.current.set(cacheKey, entry)
      cache[id] = entry
    }

    return cache
  }, [placedProps, assetsById, selectedAssetId])

  const getTerrainTextures = useCallback((layerTile) => {
    if (!layerTile?.tiles?.length) return null
    const textureSmooth = !!layerTile.smooth

    const cached = terrainTextureCache.current.get(layerTile)
    if (cached && cached.tileSize === (layerTile.tileSize || tileSize) && cached.smooth === textureSmooth) return cached

    const native = composeNativeSheet(layerTile.tiles, layerTile.tileSize || tileSize)
    const sheetTexture = Texture.from(native, true)
    const source = sheetTexture.source
    source.scaleMode = textureSmooth ? 'linear' : 'nearest'
    const sourceTileSize = layerTile.tileSize || tileSize

    const textures = Array.from({ length: layerTile.tiles.length }, (_, idx) => new Texture({
      source,
      frame: new Rectangle((idx % 8) * sourceTileSize, Math.floor(idx / 8) * sourceTileSize, sourceTileSize, sourceTileSize),
    }))

    // Animation frames (procedural tilesets): one extra 48-texture set per frame.
    const frameTextures = (layerTile.frames || []).map(frameTiles => {
      const frameNative = composeNativeSheet(frameTiles, sourceTileSize)
      const frameSource = Texture.from(frameNative, true).source
      frameSource.scaleMode = textureSmooth ? 'linear' : 'nearest'
      return Array.from({ length: frameTiles.length }, (_, idx) => new Texture({
        source: frameSource,
        frame: new Rectangle((idx % 8) * sourceTileSize, Math.floor(idx / 8) * sourceTileSize, sourceTileSize, sourceTileSize),
      }))
    })

    const entry = { tileSize: sourceTileSize, smooth: textureSmooth, textures, sheetTexture, frameTextures }
    terrainTextureCache.current.set(layerTile, entry)
    return entry
  }, [tileSize])

  useEffect(() => {
    if(raster) return
    let cancelled = false
    const app = new Application()

    const init = async () => {
      await app.init({
        width: Math.max(1, width * viewCellPx),
        height: Math.max(1, height * viewCellPx),
        antialias: false,
        autoDensity: false,
        resolution: 1,
        backgroundAlpha: 0,
        preference: 'webgl',
        powerPreference: 'high-performance',
      })

      if (cancelled) {
        app.destroy()
        return
      }

      appReadyRef.current = true
      app.canvas.style.width = '100%'
      app.canvas.style.height = '100%'
      app.canvas.style.display = 'block'
      app.canvas.style.imageRendering = 'pixelated'

      const terrain = new Container()
      const props = new Container()
      // Draw order of placed props follows their array order via zIndex (the
      // reconciler reuses sprites, so insertion order alone can't express it).
      props.sortableChildren = true
      app.stage.addChild(terrain)
      app.stage.addChild(props)

      terrainContainerRef.current = terrain
      propsContainerRef.current = props
      appRef.current = app
      pixiHostRef.current?.appendChild(app.canvas)
      setPixiReady(true)
    }

    init()

    return () => {
      const initialized = appRef.current === app
      cancelled = true
      setPixiReady(false)
      appReadyRef.current = false
      layerStateCacheRef.current = new Map()
      // Sprites belong to the app being destroyed; drop the stale cache so the
      // props effect rebuilds against the fresh container after re-init.
      propSpriteCacheRef.current = new Map()
      appRef.current = null
      terrainContainerRef.current = null
      propsContainerRef.current = null
      if (initialized) app.destroy({ removeView: true })
    }
  }, [raster])

  useEffect(() => {
    const app = appRef.current
    if (!app) return
    app.renderer.resize(Math.max(1, width * viewCellPx), Math.max(1, height * viewCellPx))
  }, [pixiReady, width, height, viewCellPx])

  // The Levels view is kept mounted (for instant switching) but hidden via CSS
  // when inactive. Pause pixi's render ticker while hidden to free GPU/CPU; the
  // ticker resumes (and repaints on its next frame) when the view is shown again.
  useEffect(() => {
    if (!pixiReady) return
    const app = appRef.current
    if (!app?.ticker) return
    if (active) app.ticker.start()
    else app.ticker.stop()
  }, [active, pixiReady])

  // Smooth (non-pixel) tilesets render un-pixelated. The pixi canvas draws 1:1
  // and the on-screen zoom is CSS scaling of the canvas, so image-rendering is
  // the real control: 'auto' interpolates smoothly, 'pixelated' keeps it crisp.
  useEffect(() => {
    const app = appRef.current
    if (!app?.canvas) return
    app.canvas.style.imageRendering = smooth ? 'auto' : 'pixelated'
  }, [smooth, pixiReady])

  useEffect(() => {
    if (!pixiReady || !terrainContainerRef.current) return
    const terrainContainer = terrainContainerRef.current
    const border = seamlessEdges ? 1 : 0
    const expected = width * height
    const activeIds = new Set(layers.map(layer => layer.id))

    for (const [layerId, state] of layerStateCacheRef.current.entries()) {
      if (activeIds.has(layerId)) continue
      terrainContainer.removeChild(state.container)
      state.container.destroy({ children: true })
      layerStateCacheRef.current.delete(layerId)
    }

    // One Container of width*height Sprites per layer; tiles update incrementally
    // (only dirty cells swap texture). Reliable and efficient at these map sizes.
    const ensureLayerState = (layer, layerIdx) => {
      let state = layerStateCacheRef.current.get(layer.id)
      if (!state) {
        const container = new Container()
        terrainContainer.addChild(container)
        state = {
          container,
          sprites: [],
          indexMap: null,
          grid: null,
          manualTiles: null,
          tileRef: null,
          border: null,
          width: 0,
          height: 0,
        }
        layerStateCacheRef.current.set(layer.id, state)
      } else if (terrainContainer.getChildIndex(state.container) !== layerIdx) {
        terrainContainer.setChildIndex(state.container, Math.min(layerIdx, terrainContainer.children.length - 1))
      }

      state.container.visible = layer.visible !== false
      state.container.alpha = Math.max(0, Math.min(1, layer.opacity ?? 1))
      if (state.sprites.length !== expected || state.width !== width || state.height !== height) {
        state.container.removeChildren()
        state.sprites = []
        for (let cell = 0; cell < expected; cell++) {
          const sprite = new Sprite(Texture.EMPTY)
          sprite.visible = false
          sprite.roundPixels = true
          sprite.x = (cell % width) * viewCellPx
          sprite.y = ((cell / width) | 0) * viewCellPx
          sprite.width = viewCellPx
          sprite.height = viewCellPx
          state.container.addChild(sprite)
          state.sprites.push(sprite)
        }
        state.indexMap = null
        state.grid = null
        state.manualTiles = null
        state.cellIdx = new Int32Array(expected).fill(-1) // sheet index per cell (-1 = empty), for the animation ticker
        state.width = width
        state.height = height
      } else if (state.viewCellPx !== viewCellPx) {
        for (let cell = 0; cell < expected; cell++) {
          const sprite = state.sprites[cell]
          sprite.x = (cell % width) * viewCellPx
          sprite.y = ((cell / width) | 0) * viewCellPx
          sprite.width = viewCellPx
          sprite.height = viewCellPx
        }
      }
      state.viewCellPx = viewCellPx
      return state
    }

    layers.forEach((layer, layerIdx) => {
      const layerTile = layerTiles[layerIdx]
      const textureEntry = getTerrainTextures(layerTile)
      if (!textureEntry) return
      const state = ensureLayerState(layer, layerIdx)
      const textures = textureEntry.textures
      const {dirtyCells,indexMap,usesNegativeEmpty}=updateCells(state,layer,layerTile,width,height,border)
      for (const cell of dirtyCells) {
        const sprite = state.sprites[cell]
        const manualIdx = layer.manualTiles[cell]
        const idx = layer.kind === 'manual'
          ? manualIdx
          : (manualIdx >= 0 ? manualIdx : (indexMap[cell] ?? 0))
        const isEmpty = layer.kind === 'manual' || usesNegativeEmpty ? idx < 0 : !idx
        state.cellIdx[cell] = isEmpty ? -1 : idx
        if (isEmpty) {
          sprite.visible = false
          sprite.texture = Texture.EMPTY
          continue
        }
        const visual = visualIndex(layerTile, idx, manualIdx, cell % width, Math.floor(cell / width))
        state.cellIdx[cell] = visual
        if (visual >= MATERIAL_KEY) {
          const bank = textureEntry.materials ??= new Map()
          if (!bank.has(visual)) {
            // Evict cache references only. Pixi sprites may still own the texture.
            if (bank.size >= 512) bank.delete(bank.keys().next().value)
            const tile = materialTile(layerTile,visual)
            const canvas = document.createElement('canvas')
            canvas.width = canvas.height = tile.width
            canvas.getContext('2d').putImageData(tile,0,0)
            const texture = Texture.from(canvas,true)
            texture.source.scaleMode = 'nearest'
            bank.set(visual,texture)
          }
          sprite.texture = bank.get(visual)
        } else sprite.texture = textures[visual] || Texture.EMPTY
        sprite.tint = layer.collision ? 0xff5c68 : 0xffffff
        sprite.visible = true
      }


      state.texEntry = textureEntry
    })
  }, [pixiReady, layers, layerTiles, width, height, tileSize, viewCellPx, seamlessEdges, getTerrainTextures])

  // Animation ticker: when any layer's tileset has frames, cycle every sprite's
  // texture through [base, ...frames] using the per-cell sheet index recorded
  // by the terrain effect. The base slot restores fill-tile variants.
  useEffect(() => {
    if (!pixiReady || !active) return
    if (!layerTiles.some(lt => lt?.frames?.length)) return
    let tick = 0
    const id = setInterval(() => {
      tick++
      for (const state of layerStateCacheRef.current.values()) {
        const entry = state.texEntry
        const frames = entry?.frameTextures
        if (!frames?.length || !state.cellIdx) continue
        const slot = tick % (frames.length + 1)
        const set = slot === 0 ? entry.textures : frames[slot - 1]

        for (let cell = 0; cell < state.cellIdx.length; cell++) {
          const idx = state.cellIdx[cell]
          if (idx < 0 || idx >= MATERIAL_KEY) continue
          const sprite = state.sprites[cell]
          if (!sprite) continue
          sprite.texture = set[idx] || Texture.EMPTY
        }
      }
    }, ANIM_FRAME_MS)
    return () => clearInterval(id)
  }, [pixiReady, layerTiles, active])

  useEffect(() => {
    if (!pixiReady || !propsContainerRef.current) return

    const propsContainer = propsContainerRef.current
    const cache = propSpriteCacheRef.current
    const seen = new Set()

    // Reconcile sprites against placedProps by id instead of rebuilding the
    // whole layer, so placing/removing one prop touches only that sprite.
    placedProps.forEach((placed, order) => {
      const entry = assetTextures[placed.assetId]
      if (!entry) return
      seen.add(placed.id)

      let sprite = cache.get(placed.id)
      if (!sprite) {
        sprite = new Sprite(entry.texture)
        sprite.roundPixels = true
        propsContainer.addChild(sprite)
        cache.set(placed.id, sprite)
      } else if (sprite.texture !== entry.texture) {
        sprite.texture = entry.texture
      }
      sprite.zIndex = order
      applyPropTransform(sprite, placed, entry, viewCellPx)
    })

    for (const [id, sprite] of cache) {
      if (seen.has(id)) continue
      propsContainer.removeChild(sprite)
      sprite.destroy()
      cache.delete(id)
    }
  }, [pixiReady, placedProps, assetTextures, viewCellPx])

  const getAreaGizmo = useCallback((rect) => {
    if (!rect) return null
    const pivot = { x: rect.x * cellPx + 1, y: rect.y * cellPx + 1 }
    const radius = 28
    const candidates = [-Math.PI / 2, 0, Math.PI / 2, Math.PI]
    const angle = candidates.find(a => {
      const x = pivot.x + Math.cos(a) * radius
      const y = pivot.y + Math.sin(a) * radius
      return x >= 10 && y >= 10 && x <= width * cellPx - 10 && y <= height * cellPx - 10
    }) ?? 0
    return {
      pivot, radius,
      handle: { x: pivot.x + Math.cos(angle) * radius, y: pivot.y + Math.sin(angle) * radius },
    }
  }, [cellPx, width, height])

  const captureAreaPreview = useCallback((rect) => {
    const app = appRef.current
    if (!rect || !app?.renderer?.extract || !app.stage) return null
    try {
      return app.renderer.extract.canvas({
        target: app.stage,
        frame: new Rectangle(rect.x * viewCellPx, rect.y * viewCellPx, rect.width * viewCellPx, rect.height * viewCellPx),
        resolution: 1,
      })
    } catch {
      return null
    }
  }, [viewCellPx])

  const drawOverlay = useCallback(() => {
    const canvas = overlayRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    const dW = width * cellPx
    const dH = height * cellPx

    if (canvas.width !== dW || canvas.height !== dH) {
      canvas.width = dW
      canvas.height = dH
    }

    ctx.clearRect(0, 0, dW, dH)

    if (showGrid) {
      ctx.strokeStyle = 'rgba(255,255,255,0.08)'
      ctx.lineWidth = 1
      for (let x = 0; x <= width; x++) { ctx.beginPath(); ctx.moveTo(x * cellPx, 0); ctx.lineTo(x * cellPx, dH); ctx.stroke() }
      for (let y = 0; y <= height; y++) { ctx.beginPath(); ctx.moveTo(0, y * cellPx); ctx.lineTo(dW, y * cellPx); ctx.stroke() }
    }

    if (levelTool === 'props' && hoverCell.current && selectedAssetId != null) {
      const entry = assetTextures[selectedAssetId]
      if (entry) {
        const [hx, hy] = hoverCell.current
        const w = entry.cols * cellPx
        const h = entry.rows * cellPx
        ctx.imageSmoothingEnabled = false
        ctx.globalAlpha = 0.55
        // Preview the placement transform (flip/rotation) around the footprint centre.
        ctx.save()
        ctx.translate(hx * cellPx + w / 2, hy * cellPx + h / 2)
        ctx.rotate(((propTransform.rotation || 0) * Math.PI) / 180)
        ctx.scale(propTransform.flipX ? -1 : 1, propTransform.flipY ? -1 : 1)
        ctx.drawImage(entry.texture.source.resource, -w / 2, -h / 2, w, h)
        ctx.restore()
        ctx.globalAlpha = 1
        ctx.strokeStyle = 'rgba(255,255,255,0.8)'
        ctx.lineWidth = 1
        ctx.strokeRect(hx * cellPx + 0.5, hy * cellPx + 0.5, w - 1, h - 1)
      }
    }

    if (levelTool === 'select' && selectMode === 'object' && selectedProp) {
      const a = assetsById[selectedProp.assetId]
      if (a) {
        // Same visual footprint as the hit-test: rotation swaps the extents.
        const swap = ((selectedProp.rotation || 0) % 180) !== 0
        const w = (swap ? a.rows : a.cols) * cellPx
        const h = (swap ? a.cols : a.rows) * cellPx
        const cx = (selectedProp.x + a.cols / 2) * cellPx
        const cy = (selectedProp.y + a.rows / 2) * cellPx
        ctx.strokeStyle = 'rgba(47,214,166,0.95)'
        ctx.lineWidth = 2
        ctx.setLineDash([6, 4])
        ctx.strokeRect(cx - w / 2 + 1, cy - h / 2 + 1, w - 2, h - 2)
        ctx.setLineDash([])
      }
    }

    if (levelTool === 'terrain' && terrainTool === 'rect' && rectDrag.current?.cur) {
      const { start, cur } = rectDrag.current
      const x0 = Math.min(start[0], cur[0])
      const y0 = Math.min(start[1], cur[1])
      const x1 = Math.max(start[0], cur[0])
      const y1 = Math.max(start[1], cur[1])
      ctx.strokeStyle = 'rgba(47,214,166,0.95)'
      ctx.lineWidth = 2
      ctx.strokeRect(x0 * cellPx + 1, y0 * cellPx + 1, (x1 - x0 + 1) * cellPx - 2, (y1 - y0 + 1) * cellPx - 2)
    }

    if (levelTool === 'select' && selectMode === 'area') {
      const drag = areaDrag.current
      let rect = areaSelection
      let ghost = false

      if (drag?.cur) {
        if (drag.kind === 'select') {
          const x = Math.min(drag.start[0], drag.cur[0])
          const y = Math.min(drag.start[1], drag.cur[1])
          rect = { x, y, width: Math.abs(drag.cur[0] - drag.start[0]) + 1, height: Math.abs(drag.cur[1] - drag.start[1]) + 1 }
        } else if (drag.kind === 'move') {
          rect = {
            ...drag.origin,
            x: drag.origin.x + drag.cur[0] - drag.start[0],
            y: drag.origin.y + drag.cur[1] - drag.start[1],
          }
          ghost = true
        } else if (drag.kind === 'rotate') {
          const quarterTurns = ((drag.turns % 4) + 4) % 4
          const swap = quarterTurns % 2 === 1
          rect = {
            ...drag.origin,
            width: swap ? drag.origin.height : drag.origin.width,
            height: swap ? drag.origin.width : drag.origin.height,
          }
          ghost = quarterTurns !== 0
        }
      }

      if (placement) {
        const hover = placementHover.current || [placement.x || 0, placement.y || 0]
        rect = { x: hover[0], y: hover[1], width: placement.payload.width, height: placement.payload.height }
        ghost = true
      }

      if (rect) {
        const px = rect.x * cellPx
        const py = rect.y * cellPx
        const pw = rect.width * cellPx
        const ph = rect.height * cellPx
        ctx.save()

        if ((drag?.kind === 'move' || drag?.kind === 'rotate') && drag.preview) {
          const source = drag.origin
          const displaySourceW = source.width * cellPx
          const displaySourceH = source.height * cellPx
          const quarterTurns = drag.kind === 'rotate' ? ((drag.turns % 4) + 4) % 4 : 0

          ctx.fillStyle = 'rgba(4,8,13,0.38)'
          ctx.fillRect(source.x * cellPx, source.y * cellPx, displaySourceW, displaySourceH)
          ctx.globalAlpha = 0.52
          ctx.imageSmoothingEnabled = smooth
          if (quarterTurns === 1) {
            ctx.translate(px + pw, py)
            ctx.rotate(Math.PI / 2)
            ctx.drawImage(drag.preview, 0, 0, drag.preview.width, drag.preview.height, 0, 0, displaySourceW, displaySourceH)
          } else if (quarterTurns === 2) {
            ctx.translate(px + pw, py + ph)
            ctx.rotate(Math.PI)
            ctx.drawImage(drag.preview, 0, 0, drag.preview.width, drag.preview.height, 0, 0, displaySourceW, displaySourceH)
          } else if (quarterTurns === 3) {
            ctx.translate(px, py + ph)
            ctx.rotate(-Math.PI / 2)
            ctx.drawImage(drag.preview, 0, 0, drag.preview.width, drag.preview.height, 0, 0, displaySourceW, displaySourceH)
          } else {
            ctx.drawImage(drag.preview, 0, 0, drag.preview.width, drag.preview.height, px, py, displaySourceW, displaySourceH)
          }
          ctx.restore()
          ctx.save()
        }

        ctx.fillStyle = ghost
          ? (pasteMode === 'replace' ? 'rgba(255,178,72,0.16)' : 'rgba(47,214,166,0.16)')
          : 'rgba(47,214,166,0.08)'
        ctx.fillRect(px, py, pw, ph)
        ctx.strokeStyle = ghost && pasteMode === 'replace' ? '#ffb248' : '#2fd6a6'
        ctx.lineWidth = 2
        ctx.setLineDash([7, 5])
        ctx.lineDashOffset = -dashOffset.current
        ctx.strokeRect(px + 1, py + 1, Math.max(0, pw - 2), Math.max(0, ph - 2))
        ctx.setLineDash([])

        const layerCount = placement?.payload?.planes?.length ?? areaLayerCount
        const propCount = placement?.payload?.props?.length ?? areaPropCount
        const minX = Math.min(0, rect.x)
        const minY = Math.min(0, rect.y)
        const maxX = Math.max(width, rect.x + rect.width)
        const maxY = Math.max(height, rect.y + rect.height)
        const futureW = maxX - minX
        const futureH = maxY - minY
        let label = `${rect.width}×${rect.height} · ${layerCount} capa${layerCount === 1 ? '' : 's'} · ${propCount} prop${propCount === 1 ? '' : 's'}`
        if (futureW !== width || futureH !== height) label += ` · mapa ${futureW}×${futureH}`
        ctx.font = '600 12px system-ui, sans-serif'
        const metrics = ctx.measureText(label)
        const labelX = Math.max(2, Math.min(dW - metrics.width - 12, px + 2))
        const labelY = Math.max(18, Math.min(dH - 4, py - 6))
        ctx.fillStyle = 'rgba(12,18,27,0.9)'
        ctx.fillRect(labelX, labelY - 16, metrics.width + 10, 20)
        ctx.fillStyle = '#eafcf7'
        ctx.fillText(label, labelX + 5, labelY - 2)
        ctx.restore()
      }

      if (areaSelection && !placement && areaDrag.current?.kind !== 'select' && areaDrag.current?.kind !== 'move') {
        const gizmo = getAreaGizmo(areaSelection)
        if (gizmo) {
          const rotateDrag = areaDrag.current?.kind === 'rotate' ? areaDrag.current : null
          const snappedAngle = rotateDrag ? rotateDrag.startAngle + rotateDrag.turns * Math.PI / 2 : null
          const handle = rotateDrag
            ? { x: gizmo.pivot.x + Math.cos(snappedAngle) * gizmo.radius, y: gizmo.pivot.y + Math.sin(snappedAngle) * gizmo.radius }
            : gizmo.handle
          ctx.save()
          ctx.strokeStyle = 'rgba(47,214,166,0.95)'
          ctx.lineWidth = 2
          ctx.beginPath(); ctx.moveTo(gizmo.pivot.x, gizmo.pivot.y); ctx.lineTo(handle.x, handle.y); ctx.stroke()
          ctx.fillStyle = '#101923'
          ctx.beginPath(); ctx.arc(gizmo.pivot.x, gizmo.pivot.y, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
          ctx.fillStyle = '#2fd6a6'
          ctx.beginPath(); ctx.arc(handle.x, handle.y, 8, 0, Math.PI * 2); ctx.fill()
          ctx.fillStyle = '#07120f'
          ctx.font = '700 11px system-ui, sans-serif'
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('↻', handle.x, handle.y)
          ctx.restore()
        }
      }
    }
  }, [width, height, cellPx, showGrid, smooth, levelTool, selectedAssetId, assetTextures, terrainTool, propTransform, selectedProp, assetsById, selectMode, areaSelection, placement, pasteMode, areaLayerCount, areaPropCount, getAreaGizmo])

  const scheduleOverlay = useCallback(() => {
    if (overlayRaf.current) return
    overlayRaf.current = requestAnimationFrame(() => {
      overlayRaf.current = 0
      drawOverlay()
    })
  }, [drawOverlay])

  useEffect(() => () => {
    if (overlayRaf.current) cancelAnimationFrame(overlayRaf.current)
  }, [])

  useEffect(() => { drawOverlay() }, [drawOverlay])

  useEffect(() => {
    if (levelTool !== 'select' || selectMode !== 'area' || (!areaSelection && !placement)) return undefined
    const timer = window.setInterval(() => {
      dashOffset.current = (dashOffset.current + 1) % 12
      drawOverlay()
    }, 90)
    return () => window.clearInterval(timer)
  }, [levelTool, selectMode, areaSelection, placement, drawOverlay])

  useEffect(() => {
    placementHover.current = placement ? [placement.x || 0, placement.y || 0] : null
    drawOverlay()
  }, [placement, drawOverlay])

  useLayoutEffect(() => {
    const anchor = zoomAnchor.current
    if (!anchor) return
    zoomAnchor.current = null
    const container = wrapperRef.current?.closest('.level-canvas-area')
    const rect = wrapperRef.current?.getBoundingClientRect()
    if (!container || !rect) return
    container.scrollLeft += (rect.left + anchor.worldX * cellPx) - anchor.clientX
    container.scrollTop += (rect.top + anchor.worldY * cellPx) - anchor.clientY
  }, [cellPx])

  const cellFromEvent = useCallback((e) => {
    const rect = wrapperRef.current.getBoundingClientRect()
    return [
      Math.floor((e.clientX - rect.left) / cellPx),
      Math.floor((e.clientY - rect.top) / cellPx),
    ]
  }, [cellPx])

  const pixelFromEvent = useCallback((e) => {
    const rect = wrapperRef.current.getBoundingClientRect()
    return [e.clientX - rect.left, e.clientY - rect.top]
  }, [])

  // Zoom to a target cell size, anchored at a client point so the cursor/pinch
  // centre stays put (the useLayoutEffect above restores scroll from zoomAnchor).
  // Reads cellPx from a ref so the gesture handlers never go stale.
  const cellPxRef = useRef(cellPx)
  cellPxRef.current = cellPx
  const clampCell = (v) => Math.max(MIN_CELL_PX, Math.min(MAX_CELL_PX, v))
  const zoomToCell = useCallback((newCell, clientX, clientY) => {
    const cur = cellPxRef.current
    if (newCell === cur || !wrapperRef.current) return
    const rect = wrapperRef.current.getBoundingClientRect()
    zoomAnchor.current = {
      worldX: (clientX - rect.left) / cur,
      worldY: (clientY - rect.top) / cur,
      clientX,
      clientY,
    }
    setCellPx(newCell)
  }, [setCellPx])

  // Pointer-agnostic zoom: mouse/trackpad wheel + touch/trackpad pinch. Bound on
  // the wrapper with passive:false so preventDefault works (no console warnings).
  useGesture(
    {
      onWheel: ({ event }) => {
        if (!setCellPx) return
        event.preventDefault()
        const cur = cellPxRef.current
        const zoomIn = event.deltaY < 0
        // Multiplicative (proportional) zoom; always move at least 1px so small
        // cell sizes don't get stuck when rounding.
        let next = Math.round(cur * (zoomIn ? ZOOM_FACTOR : 1 / ZOOM_FACTOR))
        if (next === cur) next = cur + (zoomIn ? 1 : -1)
        zoomToCell(clampCell(next), event.clientX, event.clientY)
      },
      onPinch: ({ da: [dist], origin: [ox, oy], first, memo }) => {
        if (!setCellPx) return memo
        if (first || !memo) return { startDist: dist || 1, startCell: cellPxRef.current }
        const ratio = dist / memo.startDist
        const target = clampCell(Math.round((memo.startCell * ratio) / ZOOM_STEP) * ZOOM_STEP)
        zoomToCell(target, ox, oy)
        return memo
      },
    },
    { target: wrapperRef, eventOptions: { passive: false } },
  )

  const handleDown = useCallback((e) => {
    e.preventDefault()
    if ((spacePan && e.button === 0) || e.button === 1) {
      const container = wrapperRef.current?.closest('.level-canvas-area')
      if (container) {
        panDrag.current = { clientX: e.clientX, clientY: e.clientY, scrollLeft: container.scrollLeft, scrollTop: container.scrollTop, container }
        setPanning(true)
        e.currentTarget.setPointerCapture?.(e.pointerId)
      }
      return
    }
    if (readOnly) return
    if (terrainLocked && levelTool === 'terrain') return
    const [x, y] = cellFromEvent(e)
    if (levelTool === 'select') {
      if (selectMode === 'area') {
        if (e.button === 2) {
          if (placement) onCancelPlacement?.()
          return
        }
        if (placement) {
          placementHover.current = [x, y]
          onPlacementCommit?.(x, y)
          return
        }
        const pointerPx = pixelFromEvent(e)
        const gizmo = getAreaGizmo(areaSelection)
        if (gizmo && Math.hypot(pointerPx[0] - gizmo.handle.x, pointerPx[1] - gizmo.handle.y) <= 13) {
          const startAngle = Math.atan2(pointerPx[1] - gizmo.pivot.y, pointerPx[0] - gizmo.pivot.x)
          setGizmoHover(true)
          areaDrag.current = {
            kind: 'rotate', origin: areaSelection,
            startPx: pointerPx, curPx: pointerPx,
            startAngle, lastAngle: startAngle, accumulatedAngle: 0,
            pivot: gizmo.pivot, turns: 0, cur: [x, y],
            preview: captureAreaPreview(areaSelection),
          }
          e.currentTarget.setPointerCapture?.(e.pointerId)
          drawOverlay()
          return
        }
        if (areaSelection && x >= areaSelection.x && y >= areaSelection.y && x < areaSelection.x + areaSelection.width && y < areaSelection.y + areaSelection.height) {
          areaDrag.current = {
            kind: 'move', start: [x, y], cur: [x, y], origin: areaSelection,
            preview: captureAreaPreview(areaSelection),
          }
        } else {
          areaDrag.current = { kind: 'select', start: [x, y], cur: [x, y] }
        }
        e.currentTarget.setPointerCapture?.(e.pointerId)
        scheduleOverlay()
        return
      }
      const hit = onSelectPropAt?.(x, y)
      propDrag.current = hit
        ? { id: hit.id, dx: x - hit.x, dy: y - hit.y, lastX: hit.x, lastY: hit.y, histPushed: false }
        : null
      return
    }
    if (levelTool === 'props') {
      if (e.button === 2) onRemovePropAt?.(x, y)
      else if (selectedAssetId==='studio.v1.grass') {
        grassStroke.current={x,y,visited:new Set(placedProps.filter(p=>p.assetId===selectedAssetId).map(p=>p.y*width+p.x)),started:false}
        const stroke=grassStroke.current
        if(!stroke.visited.has(y*width+x)) {
          onPlaceProp(x,y)
          stroke.started=true
          stroke.visited.add(y*width+x)
        }
      } else onPlaceProp?.(x, y)
      return
    }
    if (terrainTool === 'picker') { onPickTerrain?.(x, y); return }
    if (terrainTool === 'fill') { onFillTerrain?.(x, y, e.button === 2); return }
    if (terrainTool === 'rect') {
      rectDrag.current = { start: [x, y], cur: [x, y], erase: e.button === 2 }
      drawOverlay()
      return
    }
    painting.current = true
    lastPaintCell.current = [x, y]
    onStartPaint(x, y, e.button === 2, terrainBrushSize)
  }, [spacePan, readOnly, terrainLocked, selectedAssetId,placedProps,width, cellFromEvent, pixelFromEvent, getAreaGizmo, captureAreaPreview, drawOverlay, scheduleOverlay, levelTool, selectMode, placement, areaSelection, onCancelPlacement, onPlacementCommit, onFillTerrain, onPickTerrain, onPlaceProp, onRemovePropAt, onSelectPropAt, onStartPaint, terrainBrushSize, terrainTool])

  const handleMove = useCallback((e) => {
    if (panDrag.current) {
      const drag = panDrag.current
      drag.container.scrollLeft = drag.scrollLeft - (e.clientX - drag.clientX)
      drag.container.scrollTop = drag.scrollTop - (e.clientY - drag.clientY)
      return
    }
    const [x, y] = cellFromEvent(e)
    onCursorCell?.(x, y)
    if (levelTool === 'select') {
      if (selectMode === 'area') {
        onAreaHover?.(x, y)
        if (placement) placementHover.current = [x, y]
        if (areaDrag.current?.kind === 'rotate') {
          const pointerPx = pixelFromEvent(e)
          const drag = areaDrag.current
          drag.curPx = pointerPx
          drag.cur = [x, y]
          const angle = Math.atan2(pointerPx[1] - drag.pivot.y, pointerPx[0] - drag.pivot.x)
          let delta = angle - drag.lastAngle
          if (delta > Math.PI) delta -= Math.PI * 2
          else if (delta < -Math.PI) delta += Math.PI * 2
          drag.accumulatedAngle += delta
          drag.lastAngle = angle
          drag.turns = Math.round(drag.accumulatedAngle / (Math.PI / 2))
        } else if (areaDrag.current) areaDrag.current.cur = [x, y]
        else if (!placement) {
          const pointerPx = pixelFromEvent(e)
          const gizmo = getAreaGizmo(areaSelection)
          const hovering = !!gizmo && Math.hypot(pointerPx[0] - gizmo.handle.x, pointerPx[1] - gizmo.handle.y) <= 13
          setGizmoHover(prev => prev === hovering ? prev : hovering)
        }
        scheduleOverlay()
        return
      }
      const d = propDrag.current
      if (!d) return
      const nx = x - d.dx
      const ny = y - d.dy
      if (nx === d.lastX && ny === d.lastY) return
      // First real move records history once; the rest of the drag doesn't,
      // so the whole drag undoes in one step.
      onMoveProp?.(d.id, nx, ny, !d.histPushed)
      d.histPushed = true
      d.lastX = nx
      d.lastY = ny
      return
    }
    if (levelTool === 'props') {
      const stroke=grassStroke.current
      if (stroke && e.buttons===1) {
        forEachCellOnLine(stroke.x,stroke.y,x,y,(i,j)=>{
          const cell=j*width+i
          if(stroke.visited.has(cell)) return
          stroke.visited.add(cell)
          onPlaceProp(i,j,!stroke.started)
          stroke.started=true
        })
        stroke.x=x; stroke.y=y
      }
      hoverCell.current = [x, y]
      scheduleOverlay()
      return
    }
    if (terrainTool === 'rect' && rectDrag.current) {
      rectDrag.current.cur = [x, y]
      scheduleOverlay()
      return
    }
    if (!painting.current) return
    const prev = lastPaintCell.current
    if (!prev) {
      lastPaintCell.current = [x, y]
      onContinuePaint(x, y, terrainBrushSize)
      return
    }
    if (prev[0] === x && prev[1] === y) return
    forEachCellOnLine(prev[0], prev[1], x, y, (px, py) => onContinuePaint(px, py, terrainBrushSize))
    lastPaintCell.current = [x, y]
  }, [cellFromEvent, pixelFromEvent, getAreaGizmo, areaSelection, scheduleOverlay, forEachCellOnLine,width,onPlaceProp, levelTool, selectMode, placement, onCursorCell, onAreaHover, onContinuePaint, onMoveProp, terrainBrushSize, terrainTool])

  const handleUp = useCallback((e) => {
    grassStroke.current=null
    if (panDrag.current) {
      panDrag.current = null
      setPanning(false)
      e?.currentTarget?.releasePointerCapture?.(e.pointerId)
      return
    }
    if (levelTool === 'select' && selectMode === 'area' && areaDrag.current) {
      const drag = areaDrag.current
      areaDrag.current = null
      if (drag.kind === 'rotate') {
        let turns = drag.turns
        if (turns === 0 && Math.hypot(drag.curPx[0] - drag.startPx[0], drag.curPx[1] - drag.startPx[1]) < 6) turns = 1
        const normalized = ((turns % 4) + 4) % 4
        const operation = normalized === 1 ? 'rotate' : normalized === 2 ? 'rotate180' : normalized === 3 ? 'rotate270' : null
        if (operation) onAreaTransform?.(operation)
      } else if (drag.kind === 'select') {
        const x = Math.min(drag.start[0], drag.cur[0])
        const y = Math.min(drag.start[1], drag.cur[1])
        onAreaSelect?.({ x, y, width: Math.abs(drag.cur[0] - drag.start[0]) + 1, height: Math.abs(drag.cur[1] - drag.start[1]) + 1 })
      } else {
        const x = drag.origin.x + drag.cur[0] - drag.start[0]
        const y = drag.origin.y + drag.cur[1] - drag.start[1]
        if (x !== drag.origin.x || y !== drag.origin.y) onAreaMove?.(x, y)
      }
      e?.currentTarget?.releasePointerCapture?.(e.pointerId)
      setGizmoHover(false)
      drawOverlay()
      return
    }
    if (rectDrag.current) {
      const { start, cur, erase } = rectDrag.current
      if (cur && onRectTerrain) onRectTerrain({ x: start[0], y: start[1] }, { x: cur[0], y: cur[1] }, erase)
      rectDrag.current = null
      drawOverlay()
    }
    painting.current = false
    lastPaintCell.current = null
    propDrag.current = null
    onEndPaint?.()
  }, [drawOverlay, levelTool, selectMode, onAreaMove, onAreaSelect, onAreaTransform, onEndPaint, onRectTerrain])

  const handleLeave = useCallback(() => {
    grassStroke.current=null
    if (levelTool === 'select' && selectMode === 'area') {
      setGizmoHover(false)
      if (placement && placementHover.current) {
        placementHover.current = null
        drawOverlay()
      }
      return
    }
    painting.current = false
    rectDrag.current = null
    lastPaintCell.current = null
    propDrag.current = null
    onEndPaint?.()
    if (hoverCell.current) {
      hoverCell.current = null
      drawOverlay()
    }
  }, [drawOverlay, levelTool, selectMode, placement, onEndPaint])

  return (
    <div
      ref={wrapperRef}
      className="level-canvas-wrapper"
      // touchAction:none lets @use-gesture handle touch pinch-zoom on the canvas.
      style={{ position: 'relative', width: displayW, height: displayH, cursor, touchAction: 'none', userSelect: 'none' }}
      onPointerDown={handleDown}
      onPointerMove={handleMove}
      onPointerUp={handleUp}
      onPointerCancel={handleUp}
      onPointerLeave={handleLeave}
      onContextMenu={e => e.preventDefault()}
    >
      <div ref={skyHost} style={{position:"absolute",inset:0,pointerEvents:"none"}}/>
      {active && effects?.lighting && !effects.economy &&
        <SceneLight {...{effects,layers,placedProps,width,height}} />}
      {readOnly && active && <Playtest {...{layers,width,height,placedProps,assetsById,cellPx}} />}
      {raster && <div style={{position:"absolute",inset:0,pointerEvents:"none"}}>{layers.map((layer,i)=><TerrainRaster key={layer.id} {...{layer,width,height}}
        px={viewCellPx} atlas={layerTiles[i]} border={seamlessEdges?1:0} />)}</div>}
      <div
        ref={pixiHostRef}
        style={{ position: 'absolute', inset: 0, width: displayW, height: displayH, overflow: 'hidden' }}
      />
      {active&&skyProfile?.profileId==='ai'&&skyProfile.perspective==='platforms'&&
        <SceneMotion width={width} height={height} placed={placedProps} assets={assetsById} profile={skyProfile}/>}
      <canvas
        ref={overlayRef}
        style={{ position: 'absolute', inset: 0, pointerEvents: 'none', width: displayW, height: displayH }}
      />
    </div>
  )
}
