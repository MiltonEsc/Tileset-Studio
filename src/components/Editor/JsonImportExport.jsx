import { useState, useRef, useEffect } from 'react'
import { Btn } from '../ui/Btn.jsx'
import { Section } from '../ui/Section.jsx'
import { Segmented } from '../ui/Segmented.jsx'
import { useI18n } from '../../i18n.jsx'
import { generateText } from '../../core/aiText.js'
import {
  validateTileJson,
  validateSeamlessEdges,
  enforceSeamlessEdges,
  exportTileJson,
  downloadTileJson,
  copyTileJson,
  matrixToPixels,
  createPaletteFromPixels
} from '../../core/jsonTileCodec.js'

export function JsonImportExport({ drawing, tileSize, setTileSize }) {
  const { tr } = useI18n()
  const [copied, setCopied] = useState(false)
  const [dragHover, setDragHover] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [pasteText, setPasteText] = useState('')
  const [validationResult, setValidationResult] = useState(null)
  
  const [aiModalOpen, setAiModalOpen] = useState(false)
  const [aiPrompt, setAiPrompt] = useState('')
  const [aiLoading, setAiLoading] = useState(false)
  const [aiError, setAiError] = useState('')

  const fileInputRef = useRef(null)

  // Sync parent tileSize if undo/redo changes the underlying pixel array size
  useEffect(() => {
    if (!drawing || !drawing.pixels) return
    const actualSize = Math.round(Math.sqrt(drawing.pixels.length / 4))
    if (actualSize && actualSize !== tileSize && setTileSize) {
      setTileSize(actualSize)
    }
  }, [drawing?.pixels?.length, tileSize, setTileSize])

  const processJson = (jsonStr) => {
    const res = validateTileJson(jsonStr)
    if (!res.valid) {
      setValidationResult({ success: false, errors: res.errors })
      return null
    }
    const seamlessRes = validateSeamlessEdges(res.tile.data)
    setValidationResult({
      success: true,
      tile: res.tile,
      seamless: seamlessRes.valid,
      seamlessErrors: seamlessRes.errors
    })
    return res.tile
  }

  const handlePasteChange = (e) => {
    const txt = e.target.value
    setPasteText(txt)
    if (txt.trim()) {
      processJson(txt)
    } else {
      setValidationResult(null)
    }
  }

  const doImport = (tile) => {
    const pixels = matrixToPixels(tile.data, tile.palette)
    if (tile.size !== tileSize && setTileSize) {
      setTileSize(tile.size)
    }
    drawing.loadPixels(pixels, tile.size)
    setModalOpen(false)
    setPasteText('')
    setValidationResult(null)
  }

  const handleFile = (file) => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = (e) => {
      const tile = processJson(e.target.result)
      if (tile) {
        setModalOpen(true) // Open modal to show seamless warnings if any, or just import
        // Alternatively, if it's perfectly valid and seamless, just import it immediately.
        // Let's open modal to show the validation state so user can confirm or fix.
      } else {
        setModalOpen(true)
      }
    }
    reader.readAsText(file)
  }

  const handleExport = () => {
    const jsonStr = exportTileJson("custom-tile", drawing.committedPixels, tileSize)
    downloadTileJson(jsonStr, "custom-tile", tileSize)
  }

  const handleCopy = async () => {
    const jsonStr = exportTileJson("custom-tile", drawing.committedPixels, tileSize)
    await copyTileJson(jsonStr)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }
  
  const handleAIGenerate = async () => {
    if (!aiPrompt.trim()) return
    setAiLoading(true)
    setAiError('')
    try {
      const systemPrompt = `You are an expert pixel art AI.
Return ONLY valid JSON. Do NOT include markdown code blocks.
The JSON must follow this precise schema:
{
  "version": 1,
  "type": "pixel-tile",
  "name": "a descriptive name based on the prompt",
  "size": ${tileSize},
  "width": ${tileSize},
  "height": ${tileSize},
  "palette": ["#RRGGBB", ...], // Up to 12 colors
  "data": [[0, 1, ...], ...] // 2D array of integers (${tileSize}x${tileSize}). Each integer is an index in the palette.
}
Ensure the tile is visually interesting, repeats seamlessly (the top edge matches the bottom edge, left matches right), and fits the prompt.
The dimensions must be exactly ${tileSize}x${tileSize}.
Do not output anything else but the raw JSON.`

      const text = await generateText({ prompt: aiPrompt, system: systemPrompt })
      const cleanText = text.replace(/^```json\n?/, '').replace(/\n?```$/, '').trim()
      
      const res = validateTileJson(cleanText)
      if (!res.valid) {
        setAiError(tr('GPT devolvió un dibujo no válido: ', 'GPT returned an invalid drawing: ') + res.errors.join(', '))
        return
      }
      
      const tile = res.tile
      if (tile.size !== tileSize && setTileSize) {
        setTileSize(tile.size)
      }
      const pixels = matrixToPixels(tile.data, tile.palette)
      drawing.loadPixels(pixels, tile.size)
      setAiModalOpen(false)
      setAiPrompt('')
    } catch (err) {
      setAiError(err.message || tr('No se pudo generar.', 'Generation failed.'))
    } finally {
      setAiLoading(false)
    }
  }

  const handleFixEdges = () => {
    if (validationResult?.success && validationResult.tile) {
      const fixedData = enforceSeamlessEdges(validationResult.tile.data)
      const fixedTile = { ...validationResult.tile, data: fixedData }
      const seamlessRes = validateSeamlessEdges(fixedData)
      setValidationResult({
        ...validationResult,
        tile: fixedTile,
        seamless: seamlessRes.valid,
        seamlessErrors: seamlessRes.errors
      })
    }
  }
  
  const handleFixEdgesCanvas = () => {
    const { palette, data } = createPaletteFromPixels(drawing.committedPixels, tileSize)
    const fixedData = enforceSeamlessEdges(data)
    const pixels = matrixToPixels(fixedData, palette)
    drawing.loadPixels(pixels, tileSize)
  }

  const { palette: currentPalette, data: currentData } = createPaletteFromPixels(drawing.committedPixels, tileSize)
  const currentSeamless = validateSeamlessEdges(currentData).valid

  return (
    <Section title={tr('Datos del dibujo', 'Drawing data')} icon="code" defaultOpen={false}>
      <div className="json-tools">
        <div className="field-row">
          <span className="field-label">{tr('Tamaño', 'Size')}</span>
          <Segmented full size="sm" value={tileSize} label={tr('Tamaño del dibujo', 'Drawing size')}
            onChange={(sz) => {
              const s = parseInt(sz, 10)
              drawing.resizeCanvas(s)
              setTileSize(s)
            }}
            options={[8, 16, 32, 64].map(n => ({ value: n, label: String(n) }))} />
        </div>
        <div className="export-info">
          <span>{tr('Bordes repetibles', 'Repeating edges')}</span>
          <b className={currentSeamless ? '' : 'is-warn'}>{currentSeamless ? tr('Sí', 'Yes') : tr('No', 'No')}</b>
        </div>
        {!currentSeamless && <Btn size="sm" variant="outline" full onClick={handleFixEdgesCanvas}>{tr('Igualar bordes', 'Match edges')}</Btn>}
        <div className={`drop-zone ${dragHover ? 'hover' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setDragHover(true) }}
          onDragLeave={() => setDragHover(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragHover(false)
            handleFile(e.dataTransfer.files[0])
          }}>
          {tr('Suelta aquí un archivo JSON', 'Drop a JSON file here')}
        </div>
        <div className="btn-grid">
          <Btn size="sm" variant="outline" icon="upload" onClick={() => fileInputRef.current?.click()}>{tr('Abrir', 'Open')}</Btn>
          <Btn size="sm" variant="outline" icon="text" onClick={() => setModalOpen(true)}>{tr('Pegar', 'Paste')}</Btn>
          <Btn size="sm" variant="outline" icon="download" onClick={handleExport}>{tr('Descargar', 'Download')}</Btn>
          <Btn size="sm" variant="outline" icon="copy" onClick={handleCopy}>{copied ? tr('Copiado', 'Copied') : tr('Copiar', 'Copy')}</Btn>
        </div>
        <input type="file" ref={fileInputRef} accept=".json" hidden onChange={(e) => handleFile(e.target.files[0])} />
        <button type="button" className="text-btn" onClick={() => setAiModalOpen(true)}>{tr('Generar el dibujo con GPT · 1 unidad', 'Generate the drawing with GPT · 1 unit')}</button>
      </div>

      {modalOpen && (
        <div className="project-modal-overlay">
          <div className="project-modal" role="dialog" aria-modal="true" aria-labelledby="json-title">
            <h2 id="json-title" className="project-modal-title">{tr('Importar un tile en JSON', 'Import a JSON tile')}</h2>
            <textarea className="text-input json-text" rows={7} autoFocus value={pasteText} onChange={handlePasteChange}
              placeholder={tr('Pega aquí el JSON', 'Paste the JSON here')} aria-label="JSON" />
            {validationResult && (validationResult.success ? (
              <div className={validationResult.seamless ? 'auth-notice' : 'warn-box'}>
                <b>{validationResult.tile.name}</b> · {validationResult.tile.size}×{validationResult.tile.size} · {validationResult.tile.palette.length} {tr('colores', 'colours')}
                {!validationResult.seamless && <>
                  <ul>{validationResult.seamlessErrors.map((err, i) => <li key={i}>{err.message}</li>)}</ul>
                  <Btn size="sm" variant="outline" onClick={handleFixEdges}>{tr('Igualar bordes', 'Match edges')}</Btn>
                </>}
              </div>
            ) : (
              <div className="ai-error" role="alert">
                {tr('No se pudo leer el JSON:', 'Could not read the JSON:')}
                <ul>{validationResult.errors.map((err, i) => <li key={i}>{err}</li>)}</ul>
              </div>
            ))}
            <div className="project-modal-actions">
              <Btn variant="outline" onClick={() => { setModalOpen(false); setPasteText(''); setValidationResult(null) }}>{tr('Cancelar', 'Cancel')}</Btn>
              <Btn variant="primary" disabled={!validationResult?.success} onClick={() => validationResult?.success && doImport(validationResult.tile)}>
                {validationResult?.success && !validationResult.seamless ? tr('Importar así', 'Import as is') : tr('Importar', 'Import')}
              </Btn>
            </div>
          </div>
        </div>
      )}

      {aiModalOpen && (
        <div className="project-modal-overlay">
          <div className="project-modal" role="dialog" aria-modal="true" aria-labelledby="json-ai-title">
            <h2 id="json-ai-title" className="project-modal-title">{tr('Generar un dibujo con GPT', 'Generate a drawing with GPT')}</h2>
            <textarea className="ai-prompt" rows={4} autoFocus value={aiPrompt} onChange={(e) => setAiPrompt(e.target.value)} disabled={aiLoading}
              aria-label={tr('Descripción', 'Description')} placeholder={tr('p. ej. suelo de bosque con setas', 'e.g. forest floor with mushrooms')} />
            {aiError && <div className="ai-error" role="alert">{aiError}</div>}
            <div className="project-modal-actions">
              <Btn variant="outline" onClick={() => { setAiModalOpen(false); setAiPrompt(''); setAiError('') }} disabled={aiLoading}>{tr('Cancelar', 'Cancel')}</Btn>
              <Btn variant="primary" onClick={handleAIGenerate} disabled={aiLoading || !aiPrompt.trim()}>
                {aiLoading ? tr('Generando…', 'Generating…') : tr('Generar · 1 unidad', 'Generate · 1 unit')}
              </Btn>
            </div>
          </div>
        </div>
      )}
    </Section>
  )
}
