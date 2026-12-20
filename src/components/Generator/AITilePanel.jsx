import { useState } from 'react'
import { generateBaseTileWithAI, DITHER_OPTIONS } from '../../core/aiTile.js'
import { rawToPreview } from '../../core/exportRaw.js'
import { useAIModel } from '../../hooks/useAIModel.js'
import { RawAIPreview } from './RawAIPreview.jsx'
import { Btn } from '../ui/Btn.jsx'
import { useI18n } from '../../i18n.jsx'

const PROMPT_PRESETS = [
  { es: 'Piedra con musgo', en: 'Mossy stone', prompt: 'mossy stone floor with crisp pixel edges' },
  { es: 'Roca volcánica', en: 'Volcanic rock', prompt: 'volcanic rock with glowing cracks, pixel art' },
  { es: 'Nieve', en: 'Snow', prompt: 'snowy ground with subtle icy texture, pixel art' },
]

export function AITilePanel({ tileSize, paletteHint, onGenerated }) {
  const { tr } = useI18n()
  const [prompt, setPrompt] = useState('')
  const [dither, setDither] = useState(DITHER_OPTIONS[0].value)
  const [preview, setPreview] = useState(null)
  const { cancel, loading, error, run } = useAIModel()

  const handleGenerate = async () => {
    const result = await run(signal => generateBaseTileWithAI({
      prompt,
      signal,
      tileSize,
      role: 'center',
      paletteHint,
      dither,
    }))
    if (result) {
      setPreview(rawToPreview(result))
      onGenerated(result.pixels, result)
    }
  }

  return (
    <div className="ai-panel">
      <p className="hint">{tr('Describe una superficie y se pinta en el lienzo. Puedes retocarla después.', 'Describe a surface and it is painted on the canvas. You can edit it afterwards.')}</p>
      <textarea className="ai-prompt" rows={4} value={prompt} onChange={e => setPrompt(e.target.value)} disabled={loading}
        aria-label={tr('Descripción de la superficie', 'Surface description')} placeholder={tr('p. ej. suelo de ladrillo de piedra', 'e.g. stone brick floor')} />
      <div className="idea-chips">
        {PROMPT_PRESETS.map(p => <button key={p.en} type="button" className={`filter-chip ${prompt === p.prompt ? 'on' : ''}`} title={p.prompt}
          onClick={() => setPrompt(p.prompt)} disabled={loading}>{tr(p.es, p.en)}</button>)}
      </div>
      <details className="more-options"><summary>{tr('Más opciones', 'More options')}</summary>
        <label className="field-label" htmlFor="ai-tile-dither">{tr('Tramado', 'Dithering')}</label>
        <select id="ai-tile-dither" className="ai-model" value={dither} onChange={e => setDither(e.target.value)} disabled={loading}>
          {DITHER_OPTIONS.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
        </select>
      </details>
      <Btn full variant="primary" onClick={handleGenerate} disabled={loading || !prompt.trim()}>
        {loading ? tr('Generando…', 'Generating…') : tr('Generar pieza · 5 unidades', 'Generate tile · 5 units')}
      </Btn>
      {loading && <Btn full variant="outline" onClick={cancel}>{tr('Cancelar', 'Cancel')}</Btn>}

      {error && <div className="ai-error">{error}</div>}

      <RawAIPreview items={[{ label: tr('Pieza', 'Tile'), preview }]} />
    </div>
  )
}
