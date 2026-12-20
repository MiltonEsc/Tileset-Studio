import { useState } from 'react'
import { generateAssetWithAI } from '../../core/aiAsset.js'
import { useAIModel } from '../../hooks/useAIModel.js'
import { Btn } from '../ui/Btn.jsx'
import { Segmented } from '../ui/Segmented.jsx'
import { useI18n } from '../../i18n.jsx'
import { STORAGE_KEYS } from '../../constants/storageKeys.js'

const QUALITY_OPTIONS = [
  { value: 'low', label: ['Rápida', 'Fast'], units: 5 },
  { value: 'medium', label: ['Media', 'Medium'], units: 10 },
  { value: 'high', label: ['Alta', 'High'], units: 20 },
]

const ASSET_PRESETS = [
  ['Roble', 'oak tree'], ['Pino', 'pine tree'], ['Palmera', 'palm tree'], ['Barril', 'wooden barrel'], ['Pilar', 'stone pillar'],
  ['Cofre', 'treasure chest'], ['Hoguera', 'campfire'], ['Valla', 'wooden fence'], ['Pozo', 'stone well'], ['Cactus', 'cactus'],
  ['Setas', 'mushroom cluster'], ['Tienda', 'tent'], ['Casa', 'wooden house'], ['Torre', 'stone tower'], ['Molino', 'windmill'],
  ['Arbusto', 'bush'], ['Flores', 'flower patch'], ['Paja', 'hay bale'],
]

export function AssetAIPanel({ pxW, pxH, onGenerated }) {
  const { tr } = useI18n()
  const [prompt, setPrompt] = useState('')
  const [all, setAll] = useState(false)
  const { cancel, loading, error, run } = useAIModel()
  const [quality, setQuality] = useState(() => localStorage.getItem(STORAGE_KEYS.AI_IMAGE_QUALITY) || 'low')

  const handleQualityChange = (v) => { setQuality(v); localStorage.setItem(STORAGE_KEYS.AI_IMAGE_QUALITY, v) }

  const { units } = QUALITY_OPTIONS.find(q => q.value === quality) || QUALITY_OPTIONS[0]

  const handleGenerate = async () => {
    const pixels = await run(signal => generateAssetWithAI({ prompt, signal, quality, pxW, pxH }))
    if (pixels) onGenerated(pixels)
  }

  return (
    <div className="ai-panel">
      <textarea className="ai-prompt" rows={3} value={prompt} onChange={e => setPrompt(e.target.value)} disabled={loading}
        aria-label={tr('Describe el objeto', 'Describe the prop')} placeholder={tr('p. ej. roble, barril de madera, torre de piedra', 'e.g. oak tree, wooden barrel, stone tower')} />
      <div className="idea-chips">
        {ASSET_PRESETS.slice(0, all ? undefined : 6).map(([es, en]) => (
          <button key={en} type="button" className={`filter-chip ${prompt === en ? 'on' : ''}`} onClick={() => setPrompt(en)} disabled={loading}>{tr(es, en)}</button>
        ))}
        <button type="button" className="text-btn" aria-expanded={all} onClick={() => setAll(v => !v)}>{all ? tr('Menos', 'Fewer') : tr('Más ideas', 'More ideas')}</button>
      </div>
      <span className="field-label">{tr('Calidad', 'Quality')}</span>
      <Segmented full size="sm" value={quality} onChange={v => !loading && handleQualityChange(v)} label={tr('Calidad', 'Quality')}
        options={QUALITY_OPTIONS.map(q => ({ value: q.value, label: tr(...q.label) }))} />
      <Btn full variant="primary" onClick={handleGenerate} disabled={loading || !prompt.trim()}>
        {loading ? tr('Generando…', 'Generating…') : tr(`Generar objeto · ${units} unidades`, `Generate prop · ${units} units`)}
      </Btn>
      {loading && <Btn full variant="outline" onClick={cancel}>{tr('Cancelar', 'Cancel')}</Btn>}
      {error && <div className="ai-error" role="alert">{error}</div>}
    </div>
  )
}
