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
import { Btn } from '../ui/Btn.jsx'
import { Icon } from '../ui/Icon.jsx'
import { Segmented } from '../ui/Segmented.jsx'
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
  { es: 'Cueva helada', en: 'Frozen cavern', prompt: 'dark cave rock with patches of snow and ice' },
  { es: 'Ruinas del desierto', en: 'Desert ruins', prompt: 'sun-baked sandstone floor with cracks' },
  { es: 'Bosque corrupto', en: 'Corrupted forest', prompt: 'muddy forest ground with roots and glowing toxic moss' },
]

// Ready-made descriptions. They fill the text box, where they can be edited.
function Ideas({ es, list, kind, prompt, onPick, disabled }) {
  return (
    <div className="idea-chips">
      {list.map(p => <button key={p.en} type="button" aria-pressed={prompt === p.prompt} className={`filter-chip ${prompt === p.prompt ? 'on' : ''}`}
        title={p.prompt} onClick={() => onPick(p.prompt)} disabled={disabled}>{es ? p.es : p.en}</button>)}
      <button type="button" className="filter-chip" onClick={() => onPick(surprisePrompt(kind))} disabled={disabled}><Icon name="dice" size={14} />{es ? 'Sorpréndeme' : 'Surprise me'}</button>
    </div>
  )
}

function FilePick({ es, file, accept, onPick, disabled }) {
  return (
    <div className="ai-file-row">
      <label className="ai-file-btn">
        {es ? 'Elegir imagen' : 'Choose image'}
        <input type="file" accept={accept} disabled={disabled} onChange={e => onPick(e.target.files?.[0] || null)} />
      </label>
      <span className="ai-file-name">{file ? file.name : 'PNG, JPG'}</span>
    </div>
  )
}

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
  const [styleFile, setStyleFile] = useState(null)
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
      {/* '13 piezas' (pieces13.js) is hidden: the image model draws each piece as a
          separate outlined block, so composed tiles show a grid (see docs/tileset-ai/13-piezas-*). */}
      {!importOnly && onPlatform && <Segmented full size="sm" value={kind} onChange={k => !loading && setKind(k)} label={es ? 'Tipo de tileset' : 'Tileset type'}
        options={[{ value: 'platform', label: es ? 'Plataforma lateral' : 'Side platform' }, { value: 'texture', label: es ? 'Textura uniforme' : 'Uniform texture' }]} />}
      {!importOnly && (kind === 'platform' || kind === 'pieces13') && onPlatform && <>
      <label className="field-label" htmlFor="ai-platform-prompt">{es ? 'Describe el material' : 'Describe the material'}</label>
      <textarea id="ai-platform-prompt" className="ai-prompt" rows={4} value={prompt} onChange={e => setPrompt(e.target.value)} disabled={loading}
        placeholder={es ? 'p. ej. tierra rojiza con piedras, con césped encima' : 'e.g. reddish soil with stones, grass on top'} />
      <Ideas es={es} list={PLATFORM_PRESETS} kind="platform" prompt={prompt} onPick={setPrompt} disabled={loading} />
      {kind === 'platform' && <>
      {!sheet && !styleRef && <>
        <span className="field-label">{es ? 'Acabado' : 'Finish'}</span>
        <Segmented full size="sm" value={look} onChange={k => !loading && setLook(k)} label={es ? 'Acabado' : 'Finish'}
          options={[{ value: 'clean', label: es ? 'Colores planos' : 'Flat colours' }, { value: 'detailed', label: es ? 'Detallado' : 'Detailed' }]} />
      </>}
      <label className="ai-check"><input type="checkbox" checked={cover} onChange={e => setCover(e.target.checked)} disabled={loading} />
        {es ? 'Capa superior (césped, nieve, musgo...)' : 'Top cover (grass, snow, moss...)'}</label>
      <label className="ai-check"><input type="checkbox" checked={underside} onChange={e => setUnderside(e.target.checked)} disabled={loading} />
        {es ? 'Borde colgante bajo las plataformas' : 'Hanging underside below platforms'}</label>
      </>}
      <span className="field-label">{es ? 'Copiar el estilo de una imagen (opcional)' : 'Copy the style of an image (optional)'}</span>
      <FilePick es={es} file={styleFile} accept="image/png,image/jpeg,image/webp" disabled={loading} onPick={file => { setStyleFile(file); pickStyle(file) }} />
      {kind === 'platform' && <>
        {styleRef && !sheet && <>
          <small className="hint">{es ? 'GPT mira la imagen y escribe una ficha con su estilo, no con su contenido. Podrás corregirla antes de generar.' : 'GPT looks at the image and writes a sheet with its style, not its content. You can correct it before generating.'}</small>
          <Btn full variant="primary" onClick={analyse} disabled={loading}>
            {analysing ? (es ? 'Analizando...' : 'Analysing...') : (es ? 'Analizar estilo · 1 unidad' : 'Analyse style · 1 unit')}</Btn>
        </>}
        {sheet && <StyleSheetEditor key={sheet.name} sheet={sheet.style} name={sheet.name} es={es} disabled={loading}
          onChange={style => setSheet(s => ({ ...s, style }))} onSaved={name => setSheet(s => ({ ...s, name }))} onRemove={() => setSheet(null)} />}
        {!sheet && <SavedStyles es={es} disabled={loading} onPick={(style, name) => setSheet({ style, name })} />}
      </>}
      {(!styleRef || sheet || kind !== 'platform') && <Btn full variant="primary" onClick={handlePlatform} disabled={loading || !prompt.trim()}>
        {loading && !analysing ? (es ? 'Generando…' : 'Generating…') : (es ? 'Generar tileset · 5 unidades' : 'Generate tileset · 5 units')}
      </Btn>}
      {loading && <Btn full variant="outline" onClick={cancel}>{es ? 'Cancelar' : 'Cancel'}</Btn>}
      {note && <p className="ai-hint" role="status">{note}</p>}
      </>}
      {!importOnly && kind === 'texture' && <>
      <label className="field-label" htmlFor="ai-texture-prompt">{es ? 'Describe la textura' : 'Describe the texture'}</label>
      <textarea id="ai-texture-prompt" className="ai-prompt" rows={4} value={prompt} onChange={e => setPrompt(e.target.value)} disabled={loading}
        placeholder={es ? 'p. ej. roca oscura de cueva con musgo' : 'e.g. dark cave rock with moss'} />
      <Ideas es={es} list={TEXTURE_PRESETS} kind="texture" prompt={prompt} onPick={setPrompt} disabled={loading} />
      <details className="more-options"><summary>{es ? 'Más opciones' : 'More options'}</summary>
        <label className="field-label" htmlFor="ai-dither">{es ? 'Tramado' : 'Dithering'}</label>
        <select id="ai-dither" className="ai-model" value={dither} onChange={e => setDither(e.target.value)} disabled={loading}>
          {DITHER_OPTIONS.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
        </select>
      </details>
      <Btn full variant="primary" onClick={() => handleGenerate(false)} disabled={loading || !prompt.trim()}>
        {loading ? (es ? 'Generando…' : 'Generating…') : (es ? 'Generar tileset · 5 unidades' : 'Generate tileset · 5 units')}
      </Btn>
      {canRecolor && <Btn full variant="outline" onClick={() => handleGenerate(true)} disabled={loading || !prompt.trim()}
        title={es ? 'Conserva la forma de la plantilla y solo cambia sus colores' : 'Keeps the template shape and only changes its colours'}>
        {es ? 'Solo recolorear · 5 unidades' : 'Recolour only · 5 units'}
      </Btn>}
      {loading && <Btn full variant="outline" onClick={cancel}>{es ? 'Cancelar' : 'Cancel'}</Btn>}
      </>}
      {importOnly && <>
        <FilePick es={es} file={imageFile} accept="image/*" disabled={loading} onPick={setImageFile} />
        <details className="more-options"><summary>{es ? 'Más opciones' : 'More options'}</summary>
          <label className="ai-check">
            <input type="checkbox" checked={usePixelSnapper && !smooth} disabled={loading || smooth} onChange={e => setUsePixelSnapper(e.target.checked)} />
            {es ? 'Ajustar a una rejilla de píxeles real' : 'Snap to a real pixel grid'}
          </label>
          {usePixelSnapper && !smooth && <div className="ai-snap-options">
            <label>{es ? 'Paleta' : 'Palette'}
              <select className="ai-model" value={snapColors} disabled={loading} onChange={e => setSnapColors(Number(e.target.value))}>
                {PIXEL_SNAPPER_COLOR_OPTIONS.map(value => <option key={value} value={value}>{value} {es ? 'colores' : 'colours'}</option>)}
              </select>
            </label>
            <label>{es ? 'Tamaño de píxel' : 'Pixel size'}
              <input className="ai-model" type="number" min="1" step="0.5" value={snapPixelSize} placeholder="Auto" disabled={loading} onChange={e => setSnapPixelSize(e.target.value)} />
            </label>
            <p className="hint">{es ? 'Déjalo en automático salvo que la rejilla salga mal.' : 'Leave it on auto unless the grid comes out wrong.'}</p>
          </div>}
          <label className="ai-check">
            <input type="checkbox" checked={smooth} disabled={loading} onChange={e => setSmooth(e.target.checked)} />
            {es ? 'Mantener suave, sin pixelar' : 'Keep it smooth, no pixels'}
          </label>
          {smooth && <p className="hint">{es ? 'Con tiles de 64 px se ve más nítido.' : '64px tiles look sharper.'}</p>}
        </details>
        <Btn full variant="primary" onClick={() => handleImport(false)} disabled={loading || !imageFile}>
          {loading ? (es ? 'Procesando…' : 'Processing…') : (es ? 'Crear tileset con la imagen' : 'Create tileset from image')}
        </Btn>
        {canRecolor && <Btn full variant="outline" onClick={() => handleImport(true)} disabled={loading || !imageFile}
          title={es ? 'Conserva la forma del tileset actual y solo toma los colores' : 'Keeps the current tileset shape and only takes the colours'}>
          {es ? 'Usar solo sus colores' : 'Use only its colours'}
        </Btn>}
      </>}
      {error && <div className="ai-error">{error}</div>}

      <RawAIPreview
        items={[{ label: preview?.provider === 'pixel-snapper' ? (es ? 'Ajustada' : 'Snapped') : (es ? 'Imagen' : 'Image'), preview }]}
      />
    </div>
  )
}
