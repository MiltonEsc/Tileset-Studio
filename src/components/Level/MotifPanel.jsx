import { useState } from 'react'
import { motifDefaults } from '../../core/tileVariants.js'
import { useI18n } from '../../i18n.jsx'

export function MotifPanel({ layer, tileset, onApply }) {
  const es = useI18n().language === 'es'
  const [draft, setDraft] = useState(null)
  const saved = tileset.variation || { ...motifDefaults, seed: tileset.profile?.seed ?? 4242 }
  const opts = draft || saved
  const set = patch => setDraft({ ...opts, ...patch })
  const names = es
    ? { density:'Densidad', intensity:'Intensidad', stone:'Piedras', tuft:'Mechones', crack:'Grietas' }
    : { density:'Density', intensity:'Intensity', stone:'Stones', tuft:'Tufts', crack:'Cracks' }
  const valid = opts.seed !== '' && Number.isInteger(+opts.seed) && +opts.seed >= 0 && +opts.seed <= 4294967295
  const apply = enabled => {
    const id = layer.id + '/' + tileset.definition?.biomeId
    const salt = [...id].reduce((n,c) => Math.imul(n,31) + c.charCodeAt(0) | 0, 1)
    onApply({ ...tileset, variation: { ...opts, seed:+opts.seed, enabled, salt } })
    setDraft(null)
  }
  return <fieldset className="motifs" disabled={layer.locked}>
    <label>{es ? 'Semilla' : 'Seed'}
      <input className="text-input" type="number" min="0" max="4294967295" value={opts.seed}
        onChange={e => set({ seed:e.target.value })} />
    </label>
    {Object.entries(names).map(([key,label]) => <label key={key}>{label}
      <input type="range" aria-label={label} min="0" max="100" value={opts[key]}
        onChange={e => set({ [key]:Number(e.target.value) })} />
      <output>{opts[key]}</output>
    </label>)}
    <small>{es ? 'Los tres motivos tienen pesos relativos.' : 'Motifs use relative weights.'}</small>
    <button className="project-size-btn on" disabled={!valid} onClick={() => apply(true)}>
      {es ? 'Aplicar motivos' : 'Apply motifs'}
    </button>
    {saved.enabled && <button className="project-size-btn" onClick={() => {
      setDraft(null)
      onApply({ ...tileset, variation:{ ...saved, enabled:false } })
    }}>{es ? 'Desactivar motivos' : 'Disable motifs'}</button>}
  </fieldset>
}
