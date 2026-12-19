import { useI18n } from '../../i18n.jsx'
import { useState } from 'react'
import { generateBaseTileWithAI, processImageToTile, DITHER_OPTIONS } from '../../core/aiTile.js'
import { fileToRgba } from '../../core/imageImport.js'
import { PIXEL_SNAPPER_COLOR_OPTIONS, snapImageFile } from '../../core/pixelSnapper.js'
import { rawToPreview } from '../../core/exportRaw.js'
import { useAIModel } from '../../hooks/useAIModel.js'
import { RawAIPreview } from './RawAIPreview.jsx'
import { StyleSheetEditor, SavedStyles } from './StyleSheetEditor.jsx'
import { surprisePrompt } from '../../core/surprisePrompt.js'
import { rgbaToDataURL } from '../../core/exportRaw.js'

// Side-view platformer presets (Spanish/English label, material description).
const PLATFORM_PRESETS = [
  { es: 'Bosque', en: 'Forest', prompt: 'rich brown soil with small stones and roots, topped with lush green grass' },
  { es: 'Cueva de cristal', en: 'Crystal cave', prompt: 'dark purple cave rock with embedded glowing blue crystals' },
  { es: 'Nieve', en: 'Snow', prompt: 'cold grey stone with frost, topped with thick snow and hanging icicles' },
  { es: 'Desierto', en: 'Desert', prompt: 'layered orange sandstone, topped with golden sand and dry grass' },
  { es: 'Volcán', en: 'Volcano', prompt: 'black volcanic basalt with glowing lava cracks, topped with ash' },
  { es: 'Castillo', en: 'Castle', prompt: 'old grey castle stone bricks with moss' },
]

const TEXTURE_PRESETS = [
  { label: 'Frozen cavern',    prompt: 'dark cave rock with patches of snow and ice' },
  { label: 'Desert ruins',     prompt: 'sun-baked sandstone floor with cracks' },
  { label: 'Corrupted forest', prompt: 'muddy forest ground with roots and glowing toxic moss' },
]

// Generates ONE terrain texture from a single prompt (or an imported image),
// then hands it to the tilesheet to compose all 48 autotiles. Borders are
// synthesized from the texture itself (darkened edges), so no second prompt is
// needed — one image becomes a full autotiled set with edges and all.
export function AIProceduralPanel({ importOnly=false, tileSize, paletteHint, onGenerated, onPlatform, onRecolor, canRecolor = false }) {
  const es=useI18n().language==="es"
  const [prompt, setPrompt] = useState('')
  const [dither, setDither] = useState(DITHER_OPTIONS[0].value)
  const [preview, setPreview] = useState(null)
  const [imageFile, setImageFile] = useState(null)
  const [smooth, setSmooth] = useState(false)
  const [usePixelSnapper, setUsePixelSnapper] = useState(true)
  const [snapColors, setSnapColors] = useState(16)
  const [snapPixelSize, setSnapPixelSize] = useState('')
  const { cancel, loading, error, run } = useAIModel()
  // 'platform' (side view: cover on top, hanging underside, rim) or 'texture'
  // (one uniform texture, the original flow).
  const [kind, setKind] = useState(onPlatform ? 'platform' : 'texture')
  const [cover, setCover] = useState(true)
  const [underside, setUnderside] = useState(true)
  const [styleRef, setStyleRef] = useState(null)
  const [look, setLook] = useState('clean')
  const [sheet, setSheet] = useState(null) // { style, name }: how the reference is drawn
  const [analysing, setAnalysing] = useState(false)
  const [note, setNote] = useState('')

  const handlePlatform = async () => {
    setNote('')
    const result = await run(async signal => {
      if (kind === 'pieces13') {
        const { generatePieces13WithAI } = await import('../../core/pieces13.js')
        const r = await generatePieces13WithAI({ subject: prompt, tileSize, reference: styleRef?.png, signal })
        return { ...r, missing: r.issues.length ? ['pieces'] : [] }
      }
      const { generatePlatformTilesetWithAI } = await import('../../core/aiPlatformTileset.js')
      return generatePlatformTilesetWithAI({ subject: prompt, tileSize, cover, underside, reference: styleRef?.png, signal, style: look, sheet: sheet?.style })
    })
    if (!result) return
    const { data, width, height } = result.sheet
    setPreview({ url: rgbaToDataURL(data, width, height), width, height, provider: 'openai' })
    if (result.missing.length) setNote(es
      ? (result.missing[0] === 'pieces' ? 'Algunas piezas no salieron con la forma esperada; revisa los bordes y esquinas.' : 'La IA no dibujó bien: ' + result.missing.map(m => m === 'cover' ? 'la capa superior' : 'el borde colgante').join(' ni ') + '. Se omitió esa parte.')
      : 'The AI did not draw: ' + result.missing.join(', ') + '. That part was left out.')
    onPlatform(result.definition)
  }

  const analyse = async () => {
    setNote(''); setAnalysing(true)
    const style = await run(async signal => (await import('../../core/aiPlatformTileset.js')).analyseStyle(styleRef.png, signal))
    setAnalysing(false)
    if (style) setSheet({ style, name: '' })
  }

  const pickStyle = async file => {
    setSheet(null)
    if (!file) return setStyleRef(null)
    const { readReference } = await import('../../core/sceneReference.js')
    try { setStyleRef(await readReference(file)) } catch { setStyleRef(null); setNote(es ? 'No se pudo leer la imagen de referencia.' : 'Could not read the reference image.') }
  }

  // Shared sink for both AI generation and image import. `recolor` decides what
  // the image does to the active template:
  //   • recolor (a procedural form is active): extract only the palette and repaint
  //     the form — keeps the shape (cobble/brick/cracks…), does NOT make a new set.
  //   • replace: compose the 48 autotiles straight from the image (a texture set).
  // edge is always null: generateTilesFromTextures synthesizes the border from the
  // center texture. We keep only the lightweight preview descriptor in state.
  const applyResult = (centerResult, recolor) => {
    setPreview(rawToPreview(centerResult))
    if (recolor && canRecolor && onRecolor) onRecolor(centerResult.pixels)
    else onGenerated(centerResult.pixels, null, { center: centerResult, edge: null })
  }

  // Two explicit actions (mirrors the image-import buttons below):
  //   • recolor=false: compose a full texture tileset from the AI center texture.
  //   • recolor=true: only repaint the active procedural form with the AI palette.
  const handleGenerate = async (recolor = false) => {
    const result = await run(signal => generateBaseTileWithAI({
      prompt,
      signal,
      tileSize,
      role: 'center',
      paletteHint,
      dither,
    }))
    if (result) applyResult(result, recolor)
  }

  // Import your own image. Two distinct actions:
  //   • recolor=false (default): run the downscale + quantize pipeline and compose a
  //     full texture tileset FROM the image — turns a photo into pixel-art autotiles.
  //   • recolor=true: only extract the image's palette and repaint the active
  //     procedural form, keeping its shape (cobble/brick/cracks…). Separate feature.
  // `smooth` only affects the pixelize step (keep full colour vs. pixel art).
  const handleImport = async (recolor = false) => {
    if (!imageFile) return
    const result = await run(async () => {
      const snapped = usePixelSnapper && !smooth
      const rgba = snapped
        ? await snapImageFile(imageFile, { colorCount: snapColors, pixelSize: snapPixelSize })
        : await fileToRgba(imageFile)
      return processImageToTile({
        ...rgba,
        tileSize,
        role: 'center',
        dither,
        smooth,
        source: snapped ? 'pixel-snapper' : 'import',
      })
    })
    if (result) applyResult(result, recolor)
  }

  return (
    <div className="ai-panel">
      {!importOnly && onPlatform && <div className="ai-kind" role="radiogroup" aria-label={es ? 'Tipo de tileset' : 'Tileset type'}>
        {/* '13 piezas' (pieces13.js) is hidden: the image model draws each piece as a
            separate outlined block, so composed tiles show a grid (see docs/tileset-ai/13-piezas-*). */}
        {[['platform', es ? 'Plataforma lateral' : 'Side-view platform'], ['texture', es ? 'Textura uniforme' : 'Uniform texture']].map(([k, label]) =>
          <button key={k} type="button" role="radio" aria-checked={kind === k} className={'filter-chip' + (kind === k ? ' active' : '')} onClick={() => setKind(k)} disabled={loading}>{label}</button>)}
      </div>}
      {!importOnly && (kind === 'platform' || kind === 'pieces13') && onPlatform && <>
      <div className="ai-hint" style={{ marginTop: 0 }}>
        {es ? 'Describe cualquier material. Una imagen (5 unidades) da el cuerpo, la capa de arriba y lo que cuelga debajo; el motor compone los 47 tiles con bordes, esquinas, luz y dibujo continuos.'
            : 'Describe any material. One image (5 units) gives the body, the top cover and what hangs below; the engine composes the 47 tiles with continuous edges, corners, light and drawing.'}
      </div>
      <div className="ai-preset-stack">
        {PLATFORM_PRESETS.map(p => (
          <button key={p.en} className="ai-preset-block" type="button" onClick={() => setPrompt(p.prompt)} disabled={loading}>
            <span className="ai-preset-title">{es ? p.es : p.en}</span>
            <span className="ai-preset-copy">{p.prompt}</span>
          </button>
        ))}
      </div>
      <button type="button" className="filter-chip" onClick={() => setPrompt(surprisePrompt('platform'))} disabled={loading}>{es ? 'Sorpréndeme' : 'Surprise me'}</button>
      <textarea className="ai-prompt" rows={3} value={prompt} onChange={e => setPrompt(e.target.value)} disabled={loading}
        placeholder={es ? 'p. ej. tierra rojiza con piedras, con césped encima' : 'e.g. reddish soil with stones, grass on top'} />
      {kind === 'platform' && <>
      {!sheet && !styleRef && <div className="ai-kind" role="radiogroup" aria-label={es ? 'Estilo' : 'Style'}>
        {[['clean', es ? 'Limpio (colores planos)' : 'Clean (flat colours)'], ['detailed', es ? 'Detallado' : 'Detailed']].map(([k, label]) =>
          <button key={k} type="button" role="radio" aria-checked={look === k} className={'filter-chip' + (look === k ? ' active' : '')} onClick={() => setLook(k)} disabled={loading}>{label}</button>)}
      </div>}
      <label className="ai-check"><input type="checkbox" checked={cover} onChange={e => setCover(e.target.checked)} disabled={loading} />
        {es ? 'Capa superior (césped, nieve, musgo...)' : 'Top cover (grass, snow, moss...)'}</label>
      <label className="ai-check"><input type="checkbox" checked={underside} onChange={e => setUnderside(e.target.checked)} disabled={loading} />
        {es ? 'Borde colgante bajo las plataformas' : 'Hanging underside below platforms'}</label>
      </>}
      <label className="ai-check ai-ref">{es ? 'Estilo de referencia (opcional)' : 'Style reference (optional)'}
        <input type="file" accept="image/png,image/jpeg,image/webp" disabled={loading} onChange={e => pickStyle(e.target.files?.[0])} /></label>
      {kind === 'platform' && <>
        {styleRef && !sheet && <>
          <small>{es ? 'GPT mira la imagen y escribe una ficha con su estilo, no con su contenido. Podrás corregirla antes de generar.' : 'GPT looks at the image and writes a sheet with its style, not its content. You can correct it before generating.'}</small>
          <button type="button" className="ai-generate-btn" onClick={analyse} disabled={loading}>
            {analysing ? (es ? 'Analizando...' : 'Analysing...') : (es ? 'Analizar estilo · 1 unidad' : 'Analyse style · 1 unit')}</button>
        </>}
        {sheet && <StyleSheetEditor key={sheet.name} sheet={sheet.style} name={sheet.name} es={es} disabled={loading}
          onChange={style => setSheet(s => ({ ...s, style }))} onSaved={name => setSheet(s => ({ ...s, name }))} onRemove={() => setSheet(null)} />}
        {!sheet && <SavedStyles es={es} disabled={loading} onPick={(style, name) => setSheet({ style, name })} />}
      </>}
      {loading && <button type="button" className="filter-chip" onClick={cancel}>{es ? 'Cancelar' : 'Cancel'}</button>}
      <button className="ai-generate-btn" onClick={handlePlatform} disabled={loading || !prompt.trim() || (kind === 'platform' && !!styleRef && !sheet)}>
        {loading && !analysing ? (es ? 'Generando...' : 'Generating...') : (es ? 'Generar tileset de plataforma' : 'Generate platform tileset')}
      </button>
      {note && <p className="ai-hint" role="status">{note}</p>}
      </>}
      {!importOnly && kind === 'texture' && <>
      <div className="ai-hint" style={{ marginTop: 0 }}>
        {canRecolor
          ? 'Generate builds a new autotiled set. Recolor keeps the active shape and only repaints it.'
          : 'Describe one texture; the app builds the full autotiled set.'}
      </div>

      <div className="ai-preset-stack">
        {TEXTURE_PRESETS.map((preset) => (
          <button
            key={preset.label}
            className="ai-preset-block"
            type="button"
            onClick={() => setPrompt(preset.prompt)}
            disabled={loading}
          >
            <span className="ai-preset-title">{preset.label}</span>
            <span className="ai-preset-copy">{preset.prompt}</span>
          </button>
        ))}
      </div>

      <button type="button" className="filter-chip" onClick={() => setPrompt(surprisePrompt('texture'))} disabled={loading}>{es ? 'Sorpréndeme' : 'Surprise me'}</button>
      <textarea
        className="ai-prompt"
        rows={3}
        placeholder="e.g. dark cave rock with moss"
        value={prompt}
        onChange={e => setPrompt(e.target.value)}
        disabled={loading}
      />

      {loading && <button type="button" className="filter-chip" onClick={cancel}>Cancel</button>}
      <select className="ai-model" value={dither} onChange={e => setDither(e.target.value)} disabled={loading} title="Dithering">
        {DITHER_OPTIONS.map(d => <option key={d.value} value={d.value}>Dither: {d.label}</option>)}
      </select>

      <button className="ai-generate-btn" onClick={() => handleGenerate(false)} disabled={loading || !prompt.trim()}>
        {loading ? 'Generating...' : 'Generate tileset from prompt'}
      </button>
      {canRecolor && (
        <button
          className="ai-generate-btn ai-generate-soft"
          onClick={() => handleGenerate(true)}
          disabled={loading || !prompt.trim()}
          title="Keep the active template's shape (cobblestone, bricks, cracks…) and only repaint it with the AI palette"
        >
          {loading ? 'Generating...' : 'Recolor form with AI'}
        </button>
      )}

      </>}
      {importOnly && <div className="ai-import">
        <div className="ai-hint" style={{ marginTop: 12 }}>
          PNG / JPG
        </div>
        <div className="ai-file">
          <span className="ai-file-title">{es?'Textura':'Texture'}</span>
          <div className="ai-file-row">
            <label className="ai-file-btn">
              {es?'Elegir imagen':'Choose image'}
              <input type="file" accept="image/*" disabled={loading}
                onChange={e => setImageFile(e.target.files?.[0] || null)} />
            </label>
            <span className="ai-file-name">{imageFile ? imageFile.name : (es?'Sin archivo':'No file selected')}</span>
          </div>
        </div>
        <details><summary>{es?'Ajustes avanzados':'Advanced settings'}</summary>
        <label className="ai-smooth-toggle" style={{ marginTop: 8 }}>
          <input type="checkbox" checked={usePixelSnapper && !smooth} disabled={loading || smooth}
            onChange={e => setUsePixelSnapper(e.target.checked)} />
          <span>Pixel Snapper (real pixel grid)</span>
        </label>
        {usePixelSnapper && !smooth && (
          <div className="ai-snap-options">
            <label>
              <span>Palette</span>
              <select className="ai-model" value={snapColors} disabled={loading}
                onChange={e => setSnapColors(Number(e.target.value))}>
                {PIXEL_SNAPPER_COLOR_OPTIONS.map(value => (
                  <option key={value} value={value}>{value} colors</option>
                ))}
              </select>
            </label>
            <label>
              <span>AI pixel size</span>
              <input className="ai-model" type="number" min="1" step="0.5" value={snapPixelSize}
                placeholder="Auto" disabled={loading}
                onChange={e => setSnapPixelSize(e.target.value)} />
            </label>
            <div className="ai-hint">Auto detects the fake AI pixel grid. Set a size only when detection misses it.</div>
          </div>
        )}
        <label className="ai-smooth-toggle" style={{ marginTop: 8 }}>
          <input type="checkbox" checked={smooth} disabled={loading}
            onChange={e => setSmooth(e.target.checked)} />
          <span>Smooth (no pixelizing)</span>
        </label>
        {smooth && (
          <div className="ai-hint">Tip: Use 64px Grid for maximum crisp detail.</div>
        )}
        </details>
        <button className="ai-generate-btn" onClick={() => handleImport(false)} disabled={loading || !imageFile}>
          {loading ? 'Processing...' : (es?'Generar desde imagen':'Generate tileset from image')}
        </button>
        {canRecolor && (
          <>
            <button
              className="ai-generate-btn ai-generate-soft"
              onClick={() => handleImport(true)}
              disabled={loading || !imageFile}
              title="Keep the active template's shape (cobblestone, bricks, cracks…) and only repaint it with the image's palette"
            >
              {loading ? 'Processing...' : (es?'Usar solo la paleta':'Recolor form from image')}
            </button>
            <div className="ai-hint">{es?'La paleta mantiene la forma actual.':'Recolor keeps the current shape.'}</div>
          </>
        )}
      </div>}
      {error && <div className="ai-error">{error}</div>}

      <RawAIPreview
        items={[{ label: preview?.provider === 'pixel-snapper' ? 'Pixel Snapper' : 'Texture', preview }]}
        hint={preview?.provider === 'pixel-snapper'
          ? 'Grid-snapped pixel art used by the procedural tileset:'
          : undefined}
      />
    </div>
  )
}
