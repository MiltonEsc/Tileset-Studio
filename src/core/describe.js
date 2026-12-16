// Level from a description, supervised by the harness. The model only proposes
// a plan; the engine builds every terrain layer and prop separately, so the
// result is editable by construction. Plans the engine cannot build, or whose
// route cannot be crossed, go back to the model with the validator's findings.
import { generateText } from './aiText.js'
import { readLevelLayers } from './materialGrid.js'
import { parseScene } from './sceneSpec.js'
import { buildScene } from './sceneBundle.js'
import { applyArtwork, applyTerrainArt, sheetSlots } from './sceneArtwork.js'
import { runPipeline, STATUS } from './harness/pipeline.js'
import { repairBundle } from './harness/repair.js'
import { levelIssues, routeIssues } from './harness/levelChecks.js'
import { critiquePrompt, parseCritique } from './planCritique.js'

// The API enforces a three second interval between quota reservations.
const spacing = async (ctx, signal) => {
  await new Promise(resolve => setTimeout(resolve, Math.max(0, 3500 - (Date.now() - (ctx.lastCall || 0)))))
  signal?.throwIfAborted()
  ctx.lastCall = Date.now()
}

// Prop groups whose copies did not fit in their box (the engine drops them silently).
export function placementIssues(plan, bundle, es) {
  const placed = {}
  for (const p of bundle.level.placed_props || []) placed[p.assetId] = (placed[p.assetId] || 0) + 1
  return plan.props.flatMap((g, i) => {
    const n = placed[i] || 0
    if (n >= g.count) return []
    // A few missing decorations are not worth a new plan; most of a group is.
    const severe = n < g.count / 2
    return [{ severity: severe ? 'error' : 'review', soft: severe, code: 'props_dropped', group: i,
      message: es ? `Solo cupieron ${n} de ${g.count} "${g.name}" en la zona de ${g.w}x${g.h} celdas: amplía la zona o reduce la cantidad`
        : `Only ${n} of ${g.count} "${g.name}" fit in the ${g.w}x${g.h} box: widen the box or lower the count` }]
  })
}

// Water that terrain covers from above reads as a buried cave pool, not a lake.
export function buriedWater(bundle, es) {
  const { level } = bundle
  const { width: w, height: h } = level
  const layers = readLevelLayers(level)
  const water = layers.filter(l => l.tileset?.liquid), ground = layers.filter(l => !l.tileset?.liquid && l.kind !== 'manual')
  if (!water.length || layers[0]?.tileset?.profile?.perspective === 'topdown') return []
  let surface = 0, buried = 0
  for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) {
    const k = y * w + x
    if (!water.some(l => l.grid[k]) || (y && water.some(l => l.grid[k - w]))) continue
    surface++
    // Only ground directly on the surface counts; platforms above are fine.
    if (y && ground.some(l => l.grid[(y - 1) * w + x])) buried++
  }
  return surface && buried / surface > 0.5 ? [{ severity: 'error', soft: true, code: 'buried_water',
    message: es ? 'El agua queda enterrada bajo el suelo: haz los lagos en la superficie, con hueco abierto encima' : 'Water is buried under the ground: put lakes at the surface, open to the sky' }] : []
}

// A fix must not be achieved by deleting what was there (e.g. an unreachable portal).
// Only landmarks and buildings must survive a fix; swapping decorations is fine.
const KEY = { portal: 'portal', ancient: 'ancient', cascade: 'cascade', inn: 'house', farm: 'house' }
const designs = plan => plan.props.map(p => KEY[p.design]).filter(Boolean)
export function droppedDesigns(previous = [], plan, es) {
  const now = new Set(designs(plan))
  return [...new Set(previous.flatMap(designs))].filter(d => !now.has(d)).map(d => ({
    severity: 'error', soft: true, code: 'design_dropped',
    message: es ? `Se eliminó "${d}" respecto a un plano anterior: consérvalo y corrige su posición en lugar de quitarlo` : `"${d}" was removed from the previous plan: keep it and fix its position instead` }))
}

const GENERIC = { exception: 'Your previous output was not a valid, buildable plan.', unbuildable: 'Your previous plan could not be built.' }
export function feedbackPrompt(description, issues = []) {
  if (!issues.length) return description
  const lines = [...new Set(issues.map(i => GENERIC[i.code] || i.message))]
  return description + '\n\nThe level validator rejected your previous plan: ' + lines.join('; ') +
    '. Produce a corrected plan that fixes these problems. Keep everything else the user asked for. For platforms keep a continuous left-to-right route with gaps of at most 3 cells, rises of at most 3 cells, and the end landmark on reachable ground.'
}

export function describeStages({ description, size, hint, originals, signal, es, draw, art, generate = generateText, wait = spacing, critique = true, render }) {
  return [
    { id: 'plan', cost: 1, retry: 2,
      run: async (_, ctx) => {
        await wait(ctx, signal)
        // Every earlier attempt counts: a landmark dropped twice is still dropped.
        const previous = ctx.earlierPlans || []
        // A retry edits the last plan instead of starting over, so fixing one
        // problem does not undo what was already right.
        const base = ctx.feedback.plan?.length ? previous.at(-1) : undefined
        const text = await generate({ prompt: feedbackPrompt(description, ctx.feedback.plan), scene: true, signal, reference: hint,
          ...(base ? { previous: base } : {}) })
        const plan = parseScene(text)
        ctx.earlierPlans = [...previous, plan]
        let bundle
        try { bundle = buildScene(plan, size) } catch {
          return { plan, bundle: null, previous }
        }
        return { plan, bundle, previous }
      },
      // Cheapest checks first; the paid critique only runs on a structurally sound plan.
      validate: async ({ plan, bundle, previous }, ctx) => {
        if (!bundle) return [{ severity: 'error', code: 'unbuildable', message: es ? 'El plano no se puede construir (sin props o sin punto de inicio).' : 'The plan cannot be built (no props or no spawn point).' }]
        const kept = droppedDesigns(previous, plan, es)
        const hard = routeIssues(bundle, es)
        if (hard.length) return [...hard, ...kept]
        const issues = [...kept, ...placementIssues(plan, bundle, es), ...buriedWater(bundle, es)]
        if (!critique) return issues
        ctx.charge(1)
        await wait(ctx, signal)
        let missing, image
        try { image = render?.(bundle) } catch { image = undefined }
        try {
          missing = parseCritique(await generate({ prompt: critiquePrompt(description, plan, bundle), critique: true, signal, ...(image ? { image } : {}) }))
        } catch (e) {
          if (signal?.aborted) throw e
          // A failed review must not throw away a sound plan: flag it instead.
          return [...issues, { severity: 'review', code: 'critique_failed', message: es ? 'No se pudo comprobar que el nivel cumpla la descripción.' : 'Could not check the level against the description.' }]
        }
        // Judged from a text summary alone the critique was unreliable in live runs,
        // so it only informs the review. Looking at the rendered level it may ask
        // for a (minimal, edited) correction.
        return [...issues, ...missing.map(m => ({ severity: image ? 'error' : 'review', soft: !!image, code: 'request_missing', message: `${m.element}: ${m.problem}` }))]
      },
    },
    { id: 'repair', run: prev => {
      const bundle = structuredClone(prev.bundle)
      return { ...prev, bundle, repairs: repairBundle(bundle) }
    } },
    { id: 'validate', run: prev => prev,
      validate: ({ bundle }) => [...levelIssues(bundle, es), ...routeIssues(bundle, es, 'review')] },
    // AI art (block 3): terrain textures + prop sheets, each image independent so
    // one failure keeps the others and the level falls back to procedural art.
    { id: 'artwork', cost: 0, run: async (prev, ctx) => {
      let artwork = [], terrain = [], warnings = []
      const slots = originals ? sheetSlots(prev.bundle) : []
      const attempt = async (job, label) => {
        try {
          ctx.charge(1)
          await wait(ctx, signal)
          return await job()
        } catch (e) {
          if (signal?.aborted || e.code === 'budget') throw e
          warnings.push(label + ': ' + (e.name === 'AbortError' ? (es ? 'imagen cancelada' : 'image declined') : e.message))
          return []
        }
      }
      let background
      if (originals && art) {
        terrain = await attempt(() => art.terrain(prev.plan, prev.bundle, signal), es ? 'Terreno' : 'Terrain')
        for (let s = 0; s * 4 < slots.length && s < 2; s++)
          artwork.push(...await attempt(() => art.props(prev.plan, prev.bundle, signal, s), 'Props'))
        if (art.backdrop) {
          const png = await attempt(() => art.backdrop(prev.plan, prev.bundle, signal), es ? 'Fondo' : 'Backdrop')
          if (typeof png === 'string') background = png
        }
      } else if (slots.length && draw) {
        artwork = await attempt(() => draw(prev.plan, prev.bundle, signal), 'Props')
      }
      applyArtwork(prev.bundle, artwork, hint?.colors)
      if (terrain.length) applyTerrainArt(prev.bundle, terrain)
      return { ...prev, artwork, terrain, background, warning: warnings.join(' · '), requested: slots.length }
    } },
  ]
}

export async function describeLevel(opts, onProgress, checkpoints = {}) {
  const result = await runPipeline(describeStages(opts), null, { checkpoints, budget: 10, onProgress, signal: opts.signal })
  if (result.status === STATUS.FAILED) {
    opts.signal?.throwIfAborted()
    const issue = result.report.at(-1)?.issues?.[0]
    throw Error(issue?.message || (opts.es ? 'No se pudo crear el nivel.' : 'Could not create the level.'))
  }
  const { plan, bundle, artwork, terrain, background, warning, requested, repairs } = result.output
  // A generated backdrop replaces the engine sky in the preview and on save.
  if (background) bundle.level.layers[0].tileset.profile.backgroundPng = background
  return { bundle, warning, requested, repairs, background, harness: { status: result.status, report: result.report },
    request: { requestId: crypto.randomUUID(), plan, size: opts.size, artwork, colors: opts.hint?.colors, ...(terrain?.length ? { terrain } : {}) } }
}
