import { computeIndexMap } from '../../core/autotile.js'
import { useState, useEffect, useRef, useMemo, memo } from 'react'
import { Segmented } from '../ui/Segmented.jsx'
import { Btn } from '../ui/Btn.jsx'
import { tilesFromDefinition } from '../../core/tilesetDefinition.js'
import { composeNativeSheet } from '../../core/composeSheet.js'
import { useInView } from '../../hooks/useInView.js'
import { getThumb, setThumb, pruneThumbs } from '../../lib/thumbCache.js'
import { decodeRegionPlane } from '../../core/levelSelection.js'
import { templateLabel } from '../../constants/biomes.js'
import { Icon } from '../ui/Icon.jsx'
import { useI18n } from '../../i18n.jsx'

// Run a one-off task during browser idle time (falling back to a microtask-ish
// timeout) so a burst of cards scrolling into view doesn't generate their 48-tile
// previews all in the same frame and stutter the scroll.
const scheduleIdle = typeof requestIdleCallback !== 'undefined'
  ? (cb) => requestIdleCallback(cb, { timeout: 500 })
  : (cb) => setTimeout(cb, 1)
const cancelIdle = typeof cancelIdleCallback !== 'undefined'
  ? (id) => cancelIdleCallback(id)
  : (id) => clearTimeout(id)

const LIB_META_KEY = 'ts.assetLibraryMeta.v1'
const itemKey = (type, id) => `${type}:${id}`

function CardActions({ favorite, onFavorite, onEdit, onRemove }) {
  const { t } = useI18n()
  const action = (name, label, run, className = '') => (
    <button type="button" className={className} title={label} aria-label={label}
      onClick={e => { e.stopPropagation(); run() }}><Icon name={name} size={14} /></button>
  )
  return <div className="lib-card-actions">
    {action('star', favorite ? t('removeFavorite') : t('addFavorite'), onFavorite, favorite ? 'favorite' : '')}
    {action('more', t('editMeta'), onEdit)}
    {onRemove && action('trash', t('delete'), onRemove, 'danger')}
  </div>
}

// Same two-line foot on every card, so rows keep one height.
function CardFoot({ name, detail }) {
  return <div className="lib-card-foot">
    <span className="lib-card-name" title={name}>{name}</span>
    <span className="lib-card-detail">{detail}</span>
  </div>
}

// Enter or Space on the card itself, not on its inner buttons.
const cardKey = run => e => {
  if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); run() }
}

function MetaBadges({ meta }) {
  if (!meta?.category && !meta?.tags?.length) return null
  return <div className="lib-meta-badges">
    {meta.category && <span>{meta.category}</span>}
    {meta.tags?.slice(0, 1).map(tag => <span key={tag}>#{tag}</span>)}
  </div>
}

// Transparent-aware prop thumbnail rendered from pixel data.
function PropThumb({ asset }) {
  const ref = useRef(null)
  const pxW = asset.cols * asset.tileSize
  const pxH = asset.rows * asset.tileSize
  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const box = 100
    cv.width = box; cv.height = box
    const ctx = cv.getContext('2d')
    ctx.imageSmoothingEnabled = false
    ctx.clearRect(0, 0, box, box)
    const scale = Math.min(box / pxW, box / pxH)
    const dW = pxW * scale, dH = pxH * scale
    const tmp = document.createElement('canvas')
    tmp.width = pxW; tmp.height = pxH
    const expected = pxW * pxH * 4; const data = asset.pixels.length === expected ? asset.pixels : new Uint8ClampedArray(expected); data.set(asset.pixels.subarray(0, Math.min(asset.pixels.length, expected))); tmp.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data), pxW, pxH), 0, 0)
    ctx.drawImage(tmp, (box - dW) / 2, (box - dH) / 2, dW, dH)
  }, [asset, pxW, pxH])
  return <canvas ref={ref} />
}

// The card only shows a tiny 12-tile preview at 24 px cells, so cap the generation
// size hard — composing 48 tiles at a saved 64/128/256 px is wasteful (cost scales
// with the square of the size). 24 px native is already more than the thumbnail can
// show. Bump THUMB_VERSION to invalidate every cached thumbnail (e.g. if the
// generators or this layout change).
const PREVIEW_MAX = 24
const THUMB_VERSION = 6
const THUMB_COLS = 4
const THUMB_ROWS = 3
const THUMB_CELL = 24
const samples=['110011111111','011011111111','111111111111','111110011001','101111111111']
  .map(bits=>computeIndexMap(Uint8Array.from(bits,Number),4,3))
const layouts={forest:0,desert:1,snow:1,cave:3,ocean:2,lava:2,grassland:4,dungeon:3,
  'g-grass':2,'g-sand':2,'g-ice':2,'g-lava':1,'g-moss':3,'g-brick':4,'g-stonebrick':3}


// Compose the first 12 tiles into the mini-preview and return a PNG data-URL.
function tilesToThumbDataURL(tiles, tileSize, smooth, example) {
  if (!tiles) return null
  const canvas = document.createElement('canvas')
  canvas.width = THUMB_COLS * THUMB_CELL
  canvas.height = THUMB_ROWS * THUMB_CELL
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingEnabled = smooth
  const native = composeNativeSheet(tiles, tileSize)
  for (let i = 0; i < THUMB_COLS * THUMB_ROWS; i++) {
    const tileIdx = example ? samples[layouts[example]??0][i] : i+1 // skip the empty tile at 0
    if (!tileIdx || !tiles[tileIdx]) continue
    const sx = (tileIdx % 8) * tileSize
    const sy = Math.floor(tileIdx / 8) * tileSize
    const col = i % THUMB_COLS
    const row = Math.floor(i / THUMB_COLS)
    ctx.drawImage(native, sx, sy, tileSize, tileSize, col * THUMB_CELL, row * THUMB_CELL, THUMB_CELL, THUMB_CELL)
  }
  return canvas.toDataURL('image/png')
}

// Tile-preview thumbnail for a tileset definition, cached as a data-URL in
// IndexedDB by `keyBase` (a stable id). On a cache hit the thumbnail shows
// instantly with zero tile generation; on a miss it builds once (during idle
// time, so a burst of cards scrolling in stays smooth) and stores the result.
function CachedTileThumb({ definition, tileSize, keyBase, smooth = false }) {
  const previewSize = Math.min(tileSize || 16, PREVIEW_MAX)
  const cacheKey = `${keyBase}:v${THUMB_VERSION}:${previewSize}`
  const [url, setUrl] = useState(null)

  useEffect(() => {
    let cancelled = false
    let idleId = null
    getThumb(cacheKey).then((cached) => {
      if (cancelled) return
      if (cached) { setUrl(cached); return }
      idleId = scheduleIdle(() => {
        if (cancelled) return
        try {
          const tiles = tilesFromDefinition(definition, previewSize)
          // Draw-mode tiles ignore the requested size and render at their native
          // basePixels side, so use the tiles' actual width as the source size.
          const actualSize = tiles?.[1]?.width || previewSize
          const dataUrl = tilesToThumbDataURL(tiles, actualSize, smooth, keyBase.startsWith("gt:")?definition.biomeId:null)
          if (cancelled || !dataUrl) return
          setUrl(dataUrl)
          setThumb(cacheKey, dataUrl)
        } catch { /* leave the empty placeholder; the gallery still works */ }
      })
    })
    return () => { cancelled = true; if (idleId != null) cancelIdle(idleId) }
  }, [definition, previewSize, cacheKey, smooth, keyBase])

  if (!url) return null
  return <img className="biome-card-preview" src={url} alt="" style={{ imageRendering: smooth ? 'auto' : 'pixelated' }} />
}

// Ground-template card. Like a biome card but shows the REAL procedural texture
// (so you see the "form"), viewport-gated so it only generates when scrolled in.
const GroundCard = memo(function GroundCard({ template, active, onSelect, meta, onFavorite, onEdit }) {
  const { tr, language } = useI18n()
  const [ref, inView] = useInView()
  const def = useMemo(() => ({ mode: 'procedural', biomeId: template.id, colors: template.colors }), [template])
  return (
    <div ref={ref} className={`lib-card ${active ? 'on' : ''}`} role="button" tabIndex={0} onClick={() => onSelect(template)}
      onKeyDown={cardKey(() => onSelect(template))}>
      <CardActions favorite={meta?.favorite} onFavorite={onFavorite} onEdit={onEdit} />
      <MetaBadges meta={meta} />
      <div className="lib-thumb">{inView && <CachedTileThumb definition={def} tileSize={32} keyBase={`gt:${template.id}`} />}</div>
      <CardFoot name={templateLabel(template, language)} detail={template.id.startsWith('g-') ? tr('Terreno', 'Ground') : tr('Bioma', 'Biome')} />
    </div>
  )
})

// Saved-tileset card. Memoized + viewport-gated: the expensive 48-tile preview
// only builds once the card scrolls into the rail, and the card skips re-render
// when only sibling state (search/tab) changes (props are stable refs).
const SavedCard = memo(function SavedCard({ tileset, active, onLoad, onRemove, meta, onFavorite, onEdit }) {
  const [ref, inView] = useInView()
  const { tr } = useI18n()
  return (
    <div
      ref={ref}
      className={`lib-card ${active ? 'on' : ''}`}
      role="button"
      tabIndex={0}
      onClick={() => onLoad(tileset)}
      onKeyDown={cardKey(() => onLoad(tileset))}
    >
      <CardActions favorite={meta?.favorite} onFavorite={onFavorite} onEdit={onEdit}
        onRemove={() => { if (window.confirm(tr(`¿Eliminar “${tileset.name}”? No se puede deshacer.`, `Delete “${tileset.name}”? This cannot be undone.`))) onRemove(tileset.id) }} />
      <MetaBadges meta={meta} />
      <div className="lib-thumb">
        {inView && <CachedTileThumb definition={tileset.definition} tileSize={tileset.tile_size}
          keyBase={`ts:${tileset.id}`} smooth={tileset.definition?.smooth || false} />}
      </div>
      <CardFoot name={tileset.name} detail={`${tileset.tile_size || 16} px`} />
    </div>
  )
})

// Prop card. Memoized + viewport-gated: the pixel decode + thumbnail draw only
// happen once the card scrolls into view.
const PropCard = memo(function PropCard({ asset, selected, onSelect, meta, onFavorite, onEdit }) {
  const [ref, inView] = useInView()
  return (
    <div ref={ref} className={`lib-card ${selected ? 'on' : ''}`} role="button" tabIndex={0} onClick={() => onSelect(asset.id)}
      onKeyDown={cardKey(() => onSelect(asset.id))}>
      <CardActions favorite={meta?.favorite} onFavorite={onFavorite} onEdit={onEdit} />
      <MetaBadges meta={meta} />
      <div className="lib-thumb checker-bg">{inView && <PropThumb asset={asset} />}</div>
      <CardFoot name={asset.name} detail={`${asset.cols}×${asset.rows} tiles`} />
    </div>
  )
})

const stampThumbCache = new Map()
function StampThumb({ stamp }) {
  const ref = useRef(null)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    canvas.width = 100; canvas.height = 100
    const cached = stampThumbCache.get(stamp.id)
    if (cached) {
      const img = new Image()
      img.onload = () => canvas.getContext('2d').drawImage(img, 0, 0)
      img.src = cached
      return
    }
    const payload = stamp.payload
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#141a20'; ctx.fillRect(0, 0, 100, 100)
    if (!payload?.width || !payload?.height) return
    const scale = Math.min(88 / payload.width, 88 / payload.height)
    const ox = (100 - payload.width * scale) / 2
    const oy = (100 - payload.height * scale) / 2
    const colors = ['#2fd6a6', '#6ea8fe', '#e8b84a', '#c084fc', '#fb7185']
    payload.planes?.forEach((plane, planeIdx) => {
      let data
      try { data = decodeRegionPlane(plane, payload.width, payload.height) } catch { return }
      ctx.fillStyle = colors[planeIdx % colors.length]
      for (let y = 0; y < payload.height; y++) for (let x = 0; x < payload.width; x++) {
        const i = y * payload.width + x
        if (data.grid[i] || data.manualTiles[i] >= 0) {
          ctx.fillRect(ox + x * scale, oy + y * scale, Math.max(1, scale), Math.max(1, scale))
        }
      }
    })
    ctx.fillStyle = '#fff'
    payload.props?.forEach(p => ctx.fillRect(ox + p.dx * scale, oy + p.dy * scale, Math.max(2, scale), Math.max(2, scale)))
    stampThumbCache.set(stamp.id, canvas.toDataURL('image/png'))
  }, [stamp])
  return <canvas ref={ref} />
}

const StampCard = memo(function StampCard({ stamp, onSelect, onRemove, meta, onFavorite, onEdit }) {
  const { tr } = useI18n()
  return (
    <div className="lib-card" role="button" tabIndex={0} onClick={() => onSelect(stamp)}
      onKeyDown={cardKey(() => onSelect(stamp))}>
      <CardActions favorite={meta?.favorite} onFavorite={onFavorite} onEdit={onEdit}
        onRemove={() => { if (window.confirm(tr(`¿Eliminar “${stamp.name}”? No se puede deshacer.`, `Delete “${stamp.name}”? This cannot be undone.`))) onRemove(stamp.id) }} />
      <MetaBadges meta={meta} />
      <div className="lib-thumb"><StampThumb stamp={stamp} /></div>
      <CardFoot name={stamp.name} detail={`${stamp.width}×${stamp.height} tiles`} />
    </div>
  )
})

// Bottom library drawer: Tilesets (biome presets + saved) and Props.
export function GalleryDock({templateRequest,
  biomes, groundTemplates = [], context = '', activeBiomeId, activeSavedTilesetId, onSelectBiome,
  tilesets, onLoadTileset, onRemoveTileset,
  assets, selectedAssetId, onSelectAsset,
  tilesetsLoading = false, tilesetsError = '', propsLoading = false, propsError = '',
  showStamps = false, stamps = [], onSelectStamp, onRemoveStamp,
  stampsLoading = false, stampsError = '',
}) {
  const { t, tr, language } = useI18n()
  const [expanded, setExpanded] = useState(false)
  const [tab, setTab] = useState('tilesets')
  const [scope, setScope] = useState('all')
  const [search, setSearch] = useState('')
  // 'all' | 'favorites' | 'recent' | 'cat:<collection>'
  const [filter, setFilter] = useState('all')
  const [editingMeta, setEditingMeta] = useState(null)
  const [libraryMeta, setLibraryMeta] = useState(() => {
    try { const parsed = JSON.parse(localStorage.getItem(LIB_META_KEY)); return parsed && typeof parsed === 'object' ? parsed : {} } catch { return {} }
  })

  const updateMeta = (key, patch) => setLibraryMeta(prev => {
    const next = { ...prev, [key]: { ...prev[key], ...patch } }
    try { localStorage.setItem(LIB_META_KEY, JSON.stringify(next)) } catch { /* optional */ }
    return next
  })
  const touch = (key) => updateMeta(key, { lastUsed: Date.now() })
  const toggleFavorite = key => updateMeta(key, { favorite: !libraryMeta[key]?.favorite })
  const beginEdit = (key, label) => setEditingMeta({ key, label, category: libraryMeta[key]?.category || '', tags: (libraryMeta[key]?.tags || []).join(', ') })
  const saveEditingMeta = () => {
    if (!editingMeta) return
    updateMeta(editingMeta.key, { category: editingMeta.category.trim(), tags: editingMeta.tags.split(',').map(tag => tag.trim()).filter(Boolean) })
    setEditingMeta(null)
  }

  // Storage status for the active tab (props vs tilesets).
  const status = tab === 'props'
    ? { loading: propsLoading, error: propsError }
    : tab === 'stamps'
      ? { loading: stampsLoading, error: stampsError }
      : { loading: tilesetsLoading, error: tilesetsError }

  useEffect(() => {
    if (!showStamps && tab === 'stamps') setTab('tilesets')
  }, [showStamps, tab])

  // Once the saved list is fully loaded, drop cached thumbnails for tilesets that
  // no longer exist (deleted). Guarded so a transient empty/loading/error list
  // never wipes the persistent cache.
  useEffect(() => {
    if (tilesetsLoading || tilesetsError) return
    const valid = new Set()
    for (const t of tilesets) valid.add(`ts:${t.id}:v${THUMB_VERSION}:${Math.min(t.tile_size || 16, PREVIEW_MAX)}`)
    for (const t of [...biomes,...groundTemplates]) valid.add(`gt:${t.id}:v${THUMB_VERSION}:${Math.min(32, PREVIEW_MAX)}`)
    pruneThumbs(valid)
  }, [tilesets, biomes, groundTemplates, tilesetsLoading, tilesetsError])

  const searchRef=useRef(null)
  useEffect(()=>{
    if(!templateRequest)return
    setTab('tilesets')
    setScope('templates')
    setSearch('')
    setFilter('all')
    setExpanded(true)
    searchRef.current?.focus()
  },[templateRequest])

  const q = search.trim().toLowerCase()
  const accepts = (key, text, defaultCategory = '') => {
    const meta = libraryMeta[key] || {}
    const category = meta.category || defaultCategory
    if (filter === 'favorites' && !meta.favorite) return false
    if (filter === 'recent' && !meta.lastUsed) return false
    if (filter.startsWith('cat:') && category.toLowerCase() !== filter.slice(4).toLowerCase()) return false
    return !q || `${text} ${category} ${(meta.tags || []).join(' ')}`.toLowerCase().includes(q)
  }
  const recentSort = (type) => (a, b) => filter === 'recent'
    ? (libraryMeta[itemKey(type, b.id)]?.lastUsed || 0) - (libraryMeta[itemKey(type, a.id)]?.lastUsed || 0) : 0
  const biomeList = biomes.filter(b => accepts(itemKey('biome', b.id), `${b.label} ${templateLabel(b, language)} ${b.id} biome procedural`, templateLabel(b, language)))
  const groundList = groundTemplates.filter(t => accepts(itemKey('ground', t.id), `${t.label} ${templateLabel(t, language)} ${t.id} ground terrain 32px`, templateLabel(t, language)))
  const savedList = tilesets.filter(t => {
    const biomeId = t.definition?.biomeId
    const base = [...biomes, ...groundTemplates].find(b => b.id === biomeId)
    const collection = base ? templateLabel(base, language) : ''
    return accepts(itemKey('tileset', t.id), `${t.name} ${t.tile_size || 16}px tileset saved ${biomeId || ''} ${collection}`, collection)
  }).sort(recentSort('tileset'))
  const propList = assets.filter(a => accepts(itemKey('prop', a.id), `${a.name} ${a.cols}x${a.rows} ${a.tileSize || 16}px prop asset`, 'Props')).sort(recentSort('prop'))
  const stampList = stamps.filter(s => accepts(itemKey('stamp', s.id), `${s.name} ${s.width}x${s.height} stamp terrain props ${s.payload?.planes?.length || 0} layers ${s.payload?.props?.length || 0} props`, 'Stamps')).sort(recentSort('stamp'))
  const categories = [...new Set([
    ...Object.values(libraryMeta).map(meta => meta.category).filter(Boolean),
    ...[...biomes, ...groundTemplates].map(b => templateLabel(b, language)),
  ])].sort((a, b) => a.localeCompare(b))

  const showSaved = tab === 'tilesets' && scope !== 'templates'
  const showTemplates = tab === 'tilesets' && scope !== 'saved'
  const filtering = !!q || filter !== 'all'
  const clearFilters = () => { setSearch(''); setFilter('all') }
  const shown = tab === 'props' ? propList.length : tab === 'stamps' ? stampList.length
    : (showSaved ? savedList.length : 0) + (showTemplates ? biomeList.length + groundList.length : 0)
  const empty = tab === 'props' ? tr('Aún no hay objetos. Créalos en la pestaña Objetos y aparecerán aquí.', 'No props yet. Create them in the Assets tab and they will show up here.')
    : tab === 'stamps' ? tr('Aún no hay sellos. En un nivel, selecciona un área y guárdala como sello para repetirla.', 'No stamps yet. In a level, select an area and save it as a stamp to reuse it.')
    : tr('Aún no has guardado ningún tileset. Ponle nombre arriba y pulsa Guardar.', 'You have not saved a tileset yet. Name it above and press Save.')

  return (
    <footer className={`library ${expanded ? 'is-expanded' : ''}`} aria-label={context||t("tilesets")}>
      <div className="lib-head">
        <Segmented size="sm" value={tab} onChange={setTab} label={tr('Biblioteca', 'Library')}
          options={[
            { value: 'tilesets', label: t('tilesets') },
            { value: 'props', label: `${t('props')} (${assets.length})` },
            ...(showStamps ? [{ value: 'stamps', label: `${t('stamps')} (${stamps.length})` }] : []),
          ]} />
        {tab === 'tilesets' && (
          <div className="lib-filters" role="group" aria-label={tr('Mostrar', 'Show')}>
            {[['all', t('all')], ['saved', `${tr('Guardados', 'Saved')} (${tilesets.length})`], ['templates', tr('Plantillas', 'Templates')]].map(([v, l]) => (
              <button key={v} type="button" aria-pressed={scope === v} className={`lib-scope ${scope === v ? 'on' : ''}`} onClick={() => setScope(v)}>{l}</button>
            ))}
          </div>
        )}
        <div className="spacer" />
        <select aria-label={tr('Filtrar', 'Filter')} className="text-input lib-filter" value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="all">{tr('Sin filtro', 'No filter')}</option>
          <option value="favorites">{t('favorites')}</option>
          <option value="recent">{t('recent')}</option>
          <optgroup label={tr('Colecciones', 'Collections')}>
            {categories.map(category => <option key={category} value={`cat:${category}`}>{category}</option>)}
          </optgroup>
        </select>
        <input ref={searchRef} type="search" aria-label={t("search")} className="text-input lib-search" value={search} onChange={e => setSearch(e.target.value)}
          placeholder={t('search')} />
        <button type="button" className="icon-btn lib-expand" aria-expanded={expanded} onClick={() => setExpanded(v => !v)}
          title={expanded ? tr('Reducir biblioteca', 'Collapse library') : tr('Ampliar biblioteca', 'Expand library')}
          aria-label={expanded ? tr('Reducir biblioteca', 'Collapse library') : tr('Ampliar biblioteca', 'Expand library')}>
          <Icon name="chevron" size={16} />
        </button>
      </div>

      {editingMeta && <div className="lib-meta-editor">
        <b>{editingMeta.label}</b>
        <input className="text-input" value={editingMeta.category} placeholder={tr('Colección', 'Collection')} aria-label={tr('Colección', 'Collection')}
          onChange={e => setEditingMeta(prev => ({ ...prev, category: e.target.value }))} />
        <input className="text-input" value={editingMeta.tags} placeholder={tr('Etiquetas separadas por comas', 'Tags separated by commas')} aria-label={tr('Etiquetas', 'Tags')}
          onChange={e => setEditingMeta(prev => ({ ...prev, tags: e.target.value }))} onKeyDown={e => { if (e.key === 'Enter') saveEditingMeta() }} />
        <Btn size="sm" variant="ghost" onClick={() => setEditingMeta(null)}>{t('cancel')}</Btn>
        <Btn size="sm" variant="primary" onClick={saveEditingMeta}>{t('apply')}</Btn>
      </div>}

      <div className="lib-rail">
        {status.error && <div className="lib-empty lib-error" role="alert">{tr('No se pudo cargar la biblioteca', 'Could not load the library')}: {status.error}</div>}
        {status.loading && <div className="lib-empty">{tr('Cargando la biblioteca…', 'Loading the library…')}</div>}
        {!status.error && !status.loading && !shown && (filtering
          ? <div className="lib-empty">{tr('Nada coincide con la búsqueda.', 'Nothing matches the search.')} <button type="button" className="text-btn" onClick={clearFilters}>{tr('Quitar filtros', 'Clear filters')}</button></div>
          : <div className="lib-empty">{empty}</div>)}
        {tab === 'tilesets' ? (
          <>
            {showSaved && savedList.map(t => (
              <SavedCard
                key={t.id}
                tileset={t}
                active={t.id === activeSavedTilesetId}
                onRemove={onRemoveTileset}
                meta={libraryMeta[itemKey('tileset', t.id)]}
                onFavorite={() => toggleFavorite(itemKey('tileset', t.id))}
                onEdit={() => beginEdit(itemKey('tileset', t.id), t.name)}
                onLoad={item => { touch(itemKey('tileset', item.id)); onLoadTileset(item) }}
              />
            ))}
            {showTemplates && biomeList.map(b => (
              <GroundCard key={b.id} template={b} active={b.id===activeBiomeId}
                meta={libraryMeta[itemKey('biome',b.id)]}
                onFavorite={()=>toggleFavorite(itemKey('biome',b.id))} onEdit={()=>beginEdit(itemKey('biome',b.id),templateLabel(b, language))}
                onSelect={item=>{touch(itemKey('biome',item.id));onSelectBiome(item)}} />
            ))}
            {showTemplates && groundList.map(t => (
              <GroundCard key={t.id} template={t} active={t.id === activeBiomeId}
                meta={libraryMeta[itemKey('ground', t.id)]}
                onFavorite={() => toggleFavorite(itemKey('ground', t.id))} onEdit={() => beginEdit(itemKey('ground', t.id), templateLabel(t, language))}
                onSelect={item => { touch(itemKey('ground', item.id)); onSelectBiome(item) }} />
            ))}
          </>
        ) : tab === 'props' ? propList.map(a => (
              <PropCard key={a.id} asset={a} selected={selectedAssetId === a.id}
                meta={libraryMeta[itemKey('prop', a.id)]}
                onFavorite={() => toggleFavorite(itemKey('prop', a.id))} onEdit={() => beginEdit(itemKey('prop', a.id), a.name)}
                onSelect={id => { touch(itemKey('prop', id)); onSelectAsset(id) }} />
            ))
          : stampList.map(stamp => (
              <StampCard key={stamp.id} stamp={stamp} onRemove={onRemoveStamp}
                meta={libraryMeta[itemKey('stamp', stamp.id)]}
                onFavorite={() => toggleFavorite(itemKey('stamp', stamp.id))} onEdit={() => beginEdit(itemKey('stamp', stamp.id), stamp.name)}
                onSelect={item => { touch(itemKey('stamp', item.id)); onSelectStamp(item) }} />
            ))}
      </div>
    </footer>
  )
}
