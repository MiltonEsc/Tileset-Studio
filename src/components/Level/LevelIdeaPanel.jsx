import { useState } from 'react'
import { useI18n } from '../../i18n.jsx'
import { Btn } from '../ui/Btn.jsx'
import { GridThumb } from './GridThumb.jsx'
import { useAIModel } from '../../hooks/useAIModel.js'
import { generateText } from '../../core/aiText.js'
import { buildIdeaSystemPrompt, buildIdeaUserPrompt, parseIdeas } from '../../core/levelIdeas.js'
import { GENERATORS } from '../../core/levelGenerator.js'


// AI assistant: describe a theme → the model proposes level concepts as cards.
// Each card carries a generator + params, so clicking it generates the level
// deterministically (the model never emits the raw grid).
export function LevelIdeaPanel({ level }) {
  const { tr } = useI18n()
  const [theme, setTheme] = useState('')
  const [ideas, setIdeas] = useState(null)
  const { cancel, loading, error, run } = useAIModel()

  const suggest = async () => {
    const result = await run(async signal => {
      const raw = await generateText({
        prompt: buildIdeaUserPrompt(theme),
        system: buildIdeaSystemPrompt(),
        signal,
      })
      // Pre-render each idea's preview grid once (with the current dimensions)
      // so cards don't regenerate on every render and survive a later resize.
      const w = level.width, h = level.height
      return parseIdeas(raw).map(idea => ({
        ...idea,
        w, h,
        grid: GENERATORS[idea.generator].fn(w, h, { ...idea.params, seed: idea.seed }),
      }))
    })
    if (result) setIdeas(result)
  }

  const applyIdea = (idea) => {
    level.generate(idea.generator, { ...idea.params, seed: idea.seed })
  }

  return (
    <div className="gen-panel">
      <p className="hint">{tr('Describe un ambiente y elige entre las propuestas.', 'Describe a mood and pick one of the proposals.')}</p>
      <textarea
        className="text-input"
        rows={2}
        aria-label={tr('Ambiente del nivel', 'Level mood')} placeholder={tr('p. ej. ruinas inundadas en un bosque', 'e.g. flooded forest ruins')}
        value={theme}
        onChange={e => setTheme(e.target.value)}
        disabled={loading}
      />
      {loading && <button type="button" className="filter-chip" onClick={cancel}>{tr('Cancelar', 'Cancel')}</button>}
      <Btn size="sm" variant="solid" icon="spark" full onClick={suggest} disabled={loading}>
        {loading ? tr('Pensando…', 'Thinking…') : tr('Proponer ideas · 1 unidad', 'Suggest ideas · 1 unit')}
      </Btn>

      {error && <div className="ai-error">{error}</div>}
      {ideas && ideas.length === 0 && !error && <div className="ai-hint">{tr('No llegó ninguna idea válida. Vuelve a intentarlo.', 'No usable ideas came back. Try again.')}</div>}

      {ideas && ideas.length > 0 && (
        <div className="idea-list">
          {ideas.map((idea, i) => (
            <button key={i} className="idea-card" onClick={() => applyIdea(idea)} title={tr(`Generar “${idea.name}”`, `Generate “${idea.name}”`)}>
              <div className="idea-thumb">
                <GridThumb grid={idea.grid} width={idea.w} height={idea.h} />
              </div>
              <div className="idea-body">
                <div className="idea-name">{idea.name}</div>
                <div className="idea-desc">{idea.description}</div>
                <div className="idea-meta">{GENERATORS[idea.generator].label}</div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
