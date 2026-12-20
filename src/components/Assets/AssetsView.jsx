import { useState, useEffect, useCallback, lazy, Suspense } from 'react'
import { Section } from '../ui/Section.jsx'
import { Btn } from '../ui/Btn.jsx'
import { ColorRow } from '../ui/ColorRow.jsx'
import { Icon } from '../ui/Icon.jsx'
import { AssetCanvas } from './AssetCanvas.jsx'
import { SizeSelector } from './SizeSelector.jsx'
import { AssetGallery } from './AssetGallery.jsx'
import { useAssetEditor } from '../../hooks/useAssetEditor.js'
import { useI18n } from '../../i18n.jsx'

// Loads the OpenAI request code only when the Assets view is shown.
const AssetAIPanel = lazy(() => import('./AssetAIPanel.jsx').then(m => ({ default: m.AssetAIPanel })))
import { exportAsset, exportAllAssets } from '../../core/exportAsset.js'

const ATOOLS = [
  { id: 'move',       icon: 'move',     label: ['Mover', 'Move'] },
  { id: 'pencil',     icon: 'pencil',   label: ['Lápiz', 'Pencil'] },
  { id: 'eraser',     icon: 'eraser',   label: ['Borrador', 'Eraser'] },
  { id: 'fill',       icon: 'bucket',   label: ['Rellenar', 'Fill'] },
  { id: 'line',       icon: 'line',     label: ['Línea', 'Line'] },
  { id: 'rect',       icon: 'rect',     label: ['Marco', 'Frame'] },
  { id: 'rectFill',   icon: 'rectFill', label: ['Bloque', 'Block'] },
  { id: 'eyedropper', icon: 'picker',   label: ['Color', 'Pick'] },
]
const QUICK_SWATCHES = [
  '#ef6f6f','#e84d4d','#e8902f','#f2c94c','#5fc96a','#3fd6a0',
  '#3fc7d6','#4d8de8','#a06be0','#9aa0a8','#3a3f47','#f4f6f8',
]

const MIN_ZOOM = 1
const MAX_ZOOM = 32

function fitZoom(pxW, pxH) {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.floor(340 / Math.max(pxW, pxH))))
}

export function AssetsView({ tileSize, gallery, active = true }) {
  const { t, tr } = useI18n()
  const [cols, setCols] = useState(2)
  const [rows, setRows] = useState(2)
  const [workTileSize, setWorkTileSize] = useState(tileSize)
  const [name, setName] = useState(() => tr('objeto', 'prop'))
  const [solidThreshold, setSolidThreshold] = useState(128)
  const [zoom, setZoom] = useState(() => fitZoom(2 * tileSize, 2 * tileSize))

  const pxW = cols * workTileSize
  const pxH = rows * workTileSize
  const editor = useAssetEditor(pxW, pxH)

  useEffect(() => {
    setWorkTileSize(tileSize)
    editor.resetCanvas(cols * tileSize, rows * tileSize)
    setZoom(fitZoom(cols * tileSize, rows * tileSize))
  }, [tileSize]) // eslint-disable-line

  const handleSizeChange = useCallback((c, r) => {
    setCols(c); setRows(r)
    editor.resetCanvas(c * workTileSize, r * workTileSize)
    setZoom(fitZoom(c * workTileSize, r * workTileSize))
  }, [editor, workTileSize])

  const handleGenerated = useCallback((pixels) => {
    editor.loadPixels(pixels, pxW, pxH)
    editor.applySolidify(solidThreshold, true)
  }, [editor, pxW, pxH, solidThreshold])

  const handleSolidPreview = useCallback((v) => { setSolidThreshold(v); editor.applySolidify(v, false) }, [editor])
  const handleSolidCommit  = useCallback(() => { editor.applySolidify(solidThreshold, true) }, [editor, solidThreshold])

  const handleSave = useCallback(() => {
    gallery.add({ name, cols, rows, tileSize: workTileSize, pixels: editor.getPixels() })
  }, [gallery, name, cols, rows, workTileSize, editor])

  const handleLoadToEditor = useCallback((asset) => {
    setCols(asset.cols); setRows(asset.rows); setWorkTileSize(asset.tileSize); setName(asset.name)
    editor.loadPixels(asset.pixels, asset.cols * asset.tileSize, asset.rows * asset.tileSize)
    setZoom(fitZoom(asset.cols * asset.tileSize, asset.rows * asset.tileSize))
  }, [editor])

  const changeZoom = useCallback((delta) => {
    setZoom(z => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z + delta)))
  }, [])

  // Keyboard shortcuts: Ctrl+Z / Ctrl+Y (ignored while typing in a field, so
  // the name input keeps its native text undo). Only while the Assets view is
  // active — it stays mounted (hidden) when in the tileset/level view, and a live
  // listener there would hijack Ctrl+Z from those editors.
  useEffect(() => {
    if (!active) return
    const handleKey = (e) => {
      if (!e.ctrlKey) return
      const tag = e.target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return
      if (e.key === 'z') { e.preventDefault(); editor.undo() }
      if (e.key === 'y') { e.preventDefault(); editor.redo() }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [active, editor])

  return (
    <div className="editor-grid">
      {/* LEFT */}
      <aside className="panel">
        <div className="panel-scroll">
          <Section title={t('assetSize')} icon="grid">
            <SizeSelector cols={cols} rows={rows} tileSize={workTileSize} onChange={handleSizeChange} />
          </Section>

          <Section title={t('generateAI')} icon="spark">
            <Suspense fallback={<p className="hint">{tr('Cargando…', 'Loading…')}</p>}>
              <AssetAIPanel pxW={pxW} pxH={pxH} onGenerated={handleGenerated} />
            </Suspense>
          </Section>

          <Section title={t('tools')} icon="brush">
            <div className="tool-grid">
              {ATOOLS.map(({ id, icon, label }) => (
                <button key={id} className={`tool-btn ${editor.tool === id ? 'on' : ''}`} aria-pressed={editor.tool === id} onClick={() => editor.setTool(id)}>
                  <Icon name={icon} size={18} /><span>{tr(...label)}</span>
                </button>
              ))}
            </div>
            <div className="asset-brush-row">
              <label className="field-label" style={{ margin: 0 }}>{t('brushSize')}</label>
              <span className="asset-pp-value">{editor.brush} px</span>
            </div>
            <input
              type="range" min="1" max={Math.max(8, Math.floor(Math.max(pxW, pxH) / 4))}
              value={editor.brush} onChange={e => editor.setBrush(+e.target.value)}
              aria-label={t('brushSize')}
            />
            <div className="row-btns">
              <Btn size="sm" variant="outline" icon="undo" full onClick={editor.undo} disabled={!editor.canUndo}>{t('undo')}</Btn>
              <Btn size="sm" variant="outline" icon="redo" full onClick={editor.redo} disabled={!editor.canRedo}>{t('redo')}</Btn>
            </div>
          </Section>

          <Section title={t('color')} icon="brush">
            <ColorRow label={tr('Color activo', 'Active colour')} value={editor.activeColor} onChange={editor.setActiveColor} />
            <div className="swatch-grid">
              {QUICK_SWATCHES.map(c => (
                <button key={c} className={`swatch ${editor.activeColor === c ? 'active' : ''}`}
                  style={{ background: c }} title={c} aria-label={c} onClick={() => editor.setActiveColor(c)} />
              ))}
            </div>
          </Section>

        </div>
      </aside>

      {/* CENTER */}
      <main className="stage">
        <div className="stage-toolbar">
          <input className="text-input asset-name-input" value={name} onChange={e => setName(e.target.value)} placeholder={tr('Nombre del objeto', 'Prop name')} aria-label={tr('Nombre del objeto', 'Prop name')} />
          <span className="tool-meta">{pxW} × {pxH} px</span>
          <div className="spacer" />
          <div className="zoom-ctrl">
            <button onClick={() => changeZoom(-1)} disabled={zoom <= MIN_ZOOM} title={tr('Alejar', 'Zoom out')} aria-label={tr('Alejar', 'Zoom out')}><Icon name="minus" size={14} /></button>
            <span>{zoom}×</span>
            <button onClick={() => changeZoom(1)} disabled={zoom >= MAX_ZOOM} title={tr('Acercar', 'Zoom in')} aria-label={tr('Acercar', 'Zoom in')}><Icon name="plus" size={14} /></button>
            <button onClick={() => setZoom(fitZoom(pxW, pxH))} title={tr('Ajustar a la vista', 'Fit to view')} aria-label={tr('Ajustar a la vista', 'Fit to view')}><Icon name="fit" size={14} /></button>
          </div>
          <Btn variant="outline" size="sm" icon="trash" onClick={editor.clear}>{t('clear')}</Btn>
          <Btn variant="primary" size="sm" icon="save" onClick={handleSave}>{t('save')}</Btn>
        </div>

        <div className="stage-canvas" style={{ overflow: 'auto', alignItems: 'flex-start' }}>
          <div className="asset-edit-block" style={{ margin: 'auto', paddingBottom: 16 }}>
            <AssetCanvas
              pixels={editor.pixels} width={pxW} height={pxH} zoom={zoom}
              tool={editor.tool}
              onStartStroke={editor.startStroke}
              onContinueStroke={editor.continueStroke}
              onEndStroke={editor.endStroke}
              onStartErase={editor.startErase}
              onContinueErase={editor.continueErase}
              onZoomChange={changeZoom}
            />
          </div>
        </div>

        <div className="stage-actions asset-postprocess">
          <label htmlFor="asset-solid" title={tr('Vuelve nítidos los bordes semitransparentes', 'Makes half-transparent edges crisp')}>{tr('Nitidez del borde', 'Edge solidity')}</label>
          <input id="asset-solid" type="range" min="1" max="255" value={solidThreshold}
            onChange={e => handleSolidPreview(+e.target.value)}
            onPointerUp={handleSolidCommit} onKeyUp={handleSolidCommit} />
          <span className="asset-pp-value">{solidThreshold}</span>
          <Btn size="sm" variant="outline" onClick={handleSolidCommit}>{tr('Aplicar', 'Apply')}</Btn>
        </div>
      </main>

      {/* RIGHT */}
      <aside className="panel">
        <div className="panel-scroll" style={{ padding: 0 }}>
          <AssetGallery
            assets={gallery.assets} selectedId={gallery.selectedId}
            onSelect={gallery.select} onRemove={gallery.remove}
            onExport={(a) => exportAsset(a)} onExportAll={() => exportAllAssets(gallery.assets)}
            onLoadToEditor={handleLoadToEditor}
            loading={gallery.loading} error={gallery.error}
          />
        </div>
      </aside>
    </div>
  )
}
