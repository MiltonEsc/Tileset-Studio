// Level from a description, supervised by the harness. The model only proposes
// a plan; the engine builds every terrain layer and prop separately, so the
// result is editable by construction. Plans the engine cannot build, or whose
// route cannot be crossed, go back to the model with the validator's findings.
import { generateText } from './aiText.js'
import { parseScene } from './sceneSpec.js'
import { buildScene } from './sceneBundle.js'
import { applyArtwork, sheetSlots } from './sceneArtwork.js'
import { runPipeline, STATUS } from './harness/pipeline.js'
import { repairBundle } from './harness/repair.js'
import { levelIssues, routeIssues } from './harness/levelChecks.js'

// The API enforces a three second interval between quota reservations.
const spacing = async (ctx, signal) => {
  await new Promise(resolve => setTimeout(resolve, Math.max(0, 3500 - (Date.now() - (ctx.lastCall || 0)))))
  signal?.throwIfAborted()
  ctx.lastCall = Date.now()
}

export function feedbackPrompt(description, issues = []) {
  if (!issues.length) return description
  return description + '\n\nThe level validator rejected your previous plan: ' + issues.map(i => i.message).join('; ') +
    '. Produce a corrected plan that fixes these problems: keep a continuous left-to-right route with gaps of at most 3 cells, rises of at most 3 cells, and the end landmark on reachable ground.'
}

export function describeStages({ description, size, hint, originals, signal, es, draw, generate = generateText, wait = spacing }) {
  return [
    { id: 'plan', cost: 1, retry: 2,
      run: async (_, ctx) => {
        await wait(ctx, signal)
        const text = await generate({ prompt: feedbackPrompt(description, ctx.feedback.plan), scene: true, signal, reference: hint })
        const plan = parseScene(text)
        let bundle
        try { bundle = buildScene(plan, size) } catch {
          return { plan, bundle: null }
        }
        return { plan, bundle }
      },
      validate: ({ bundle }) => bundle ? routeIssues(bundle, es) :
        [{ severity: 'error', code: 'unbuildable', message: es ? 'El plano no se puede construir (sin props o sin punto de inicio).' : 'The plan cannot be built (no props or no spawn point).' }],
    },
    { id: 'repair', run: prev => {
      const bundle = structuredClone(prev.bundle)
      return { ...prev, bundle, repairs: repairBundle(bundle) }
    } },
    { id: 'validate', run: prev => prev,
      validate: ({ bundle }) => [...levelIssues(bundle, es), ...routeIssues(bundle, es, 'review')] },
    { id: 'artwork', cost: originals ? 1 : 0, run: async (prev, ctx) => {
      const slots = originals ? sheetSlots(prev.bundle) : []
      let artwork = [], warning = ''
      if (slots.length) {
        try {
          await wait(ctx, signal)
          artwork = await draw(prev.plan, prev.bundle, signal)
        } catch (e) {
          if (signal?.aborted) throw e
          warning = e.name === 'AbortError' ? (es ? 'Imagen cancelada.' : 'Image declined.') : e.message
        }
      }
      applyArtwork(prev.bundle, artwork, hint?.colors)
      return { ...prev, artwork, warning, requested: slots.length }
    } },
  ]
}

export async function describeLevel(opts, onProgress, checkpoints = {}) {
  const result = await runPipeline(describeStages(opts), null, { checkpoints, budget: 4, onProgress, signal: opts.signal })
  if (result.status === STATUS.FAILED) {
    opts.signal?.throwIfAborted()
    const issue = result.report.at(-1)?.issues?.[0]
    throw Error(issue?.message || (opts.es ? 'No se pudo crear el nivel.' : 'Could not create the level.'))
  }
  const { plan, bundle, artwork, warning, requested, repairs } = result.output
  return { bundle, warning, requested, repairs, harness: { status: result.status, report: result.report },
    request: { requestId: crypto.randomUUID(), plan, size: opts.size, artwork, colors: opts.hint?.colors } }
}
