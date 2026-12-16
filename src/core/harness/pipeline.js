// Supervised generation harness. A stage is
//   { id, run(input, ctx, item?) -> output, validate?(output, ctx, item?) -> issues[],
//     items?(input, ctx) -> item[], retry?: n, cost?: n }
// Issues are { severity: 'error' | 'review', code, message, item? }.
// Stages with `items` run and retry per item: only failing items are redone.
// Results are checkpointed by stage id so a rerun resumes instead of regenerating.

export const STATUS = { APPROVED: 'approved', REVIEW: 'needs_review', FAILED: 'failed' }

const errorsOf = issues => issues.filter(i => i.severity === 'error')

// A thrown attempt counts as a failed attempt (retryable); aborts and budget stops are not.
async function attempt(fn) {
  try { return { value: await fn() } } catch (e) {
    if (e.name === 'AbortError' || e.code === 'budget') throw e
    return { issues: [{ severity: 'error', code: e.code || 'exception', message: e.message }] }
  }
}

export async function runPipeline(stages, input, opts = {}) {
  const { checkpoints = {}, budget = Infinity, onProgress = () => {}, signal } = opts
  const ctx = { input, results: {}, spent: 0, budget, reuse: opts.reuse || {}, feedback: {} }
  const report = []
  // Stages may spend extra calls (ctx.charge(n)); the same budget applies.
  ctx.charge = (n = 1) => charge({ id: 'extra', cost: n })
  const charge = stage => {
    const cost = stage.cost || 0
    if (ctx.spent + cost > budget) throw Object.assign(Error(`Budget exceeded at ${stage.id}`), { code: 'budget' })
    ctx.spent += cost
  }
  let status = STATUS.APPROVED
  let current = input
  for (const stage of stages) {
    signal?.throwIfAborted?.()
    const saved = checkpoints[stage.id]
    if (saved) {
      ctx.results[stage.id] = current = saved.output
      report.push({ id: stage.id, state: 'cached', issues: saved.issues, attempts: 0 })
      onProgress(stage.id, 'cached')
      continue
    }
    onProgress(stage.id, 'running')
    let entry
    try {
      entry = stage.items ? await runItems(stage, current, ctx, charge) : await runWhole(stage, current, ctx, charge)
    } catch (e) {
      report.push({ id: stage.id, state: 'failed', issues: [{ severity: 'error', code: e.code || 'exception', message: e.message }], attempts: 1 })
      onProgress(stage.id, 'failed')
      return { status: STATUS.FAILED, output: current, report, checkpoints, spent: ctx.spent }
    }
    const errors = errorsOf(entry.issues)
    const state = errors.length ? 'failed' : entry.issues.length ? 'review' : 'done'
    report.push({ id: stage.id, state, issues: entry.issues, attempts: entry.attempts, itemOutputs: entry.itemOutputs })
    onProgress(stage.id, state)
    if (errors.length) return { status: STATUS.FAILED, output: entry.output, report, checkpoints, spent: ctx.spent }
    if (state === 'review') status = STATUS.REVIEW
    checkpoints[stage.id] = { output: entry.output, issues: entry.issues }
    ctx.results[stage.id] = current = entry.output
  }
  return { status, output: current, report, checkpoints, spent: ctx.spent }
}

// Fewer hard errors is better; among equals, fewer findings overall.
const rank = issues => errorsOf(issues).filter(i => !i.soft).length * 1000 + errorsOf(issues).length * 10 + issues.length

async function runWhole(stage, input, ctx, charge) {
  let issues = [], output, attempts = 0, best = null
  do {
    attempts++
    charge(stage)
    const r = await attempt(async () => {
      const out = await stage.run(input, ctx)
      return { out, issues: stage.validate ? await stage.validate(out, ctx) : [] }
    })
    output = r.value?.out
    issues = r.issues || r.value.issues
    if (r.value && (!best || rank(issues) < rank(best.issues))) best = { output, issues }
    // The next attempt can read what went wrong (e.g. to tell the model).
    ctx.feedback = { ...ctx.feedback, [stage.id]: errorsOf(issues) }
  } while (errorsOf(issues).length && attempts <= (stage.retry || 0))
  // Retries can make things worse: keep the best attempt, not the last one.
  if (errorsOf(issues).length && best && rank(best.issues) < rank(issues)) ({ output, issues } = best)
  // Soft errors (judgement calls, e.g. a model's critique) never fail a run:
  // once retries are exhausted they become findings for the user to review.
  const left = errorsOf(issues)
  if (left.length && left.every(i => i.soft)) issues = issues.map(i => i.soft ? { ...i, severity: 'review' } : i)
  return { output, issues, attempts }
}

async function runItems(stage, input, ctx, charge) {
  const items = await stage.items(input, ctx)
  const outputs = new Array(items.length), issuesByItem = new Array(items.length)
  const reuse = ctx.reuse[stage.id]
  let pending = items.map((_, i) => i), attempts = 0
  if (reuse) {
    pending = pending.filter(i => reuse.redo.includes(i) || reuse.outputs?.[i] === undefined)
    for (const i of items.keys()) if (!pending.includes(i)) {
      outputs[i] = reuse.outputs[i]
      issuesByItem[i] = (stage.validate ? await stage.validate(outputs[i], ctx, items[i]) : []).map(x => ({ ...x, item: i }))
    }
  }
  while (pending.length && attempts <= (stage.retry || 0)) {
    attempts++
    const failed = []
    for (const i of pending) {
      charge(stage)
      const r = await attempt(async () => {
        const out = await stage.run(input, ctx, items[i])
        return { out, issues: stage.validate ? await stage.validate(out, ctx, items[i]) : [] }
      })
      outputs[i] = r.value?.out
      issuesByItem[i] = (r.issues || r.value.issues).map(issue => ({ ...issue, item: i }))
      if (errorsOf(issuesByItem[i]).length) failed.push(i)
    }
    pending = failed
  }
  const output = stage.merge ? stage.merge(input, outputs, ctx) : outputs
  return { output, issues: issuesByItem.flat(), attempts, itemOutputs: outputs }
}

// Redo only the given items of an item-stage (others are reused, not paid
// for again), then re-run every later stage; earlier checkpoints are reused.
export async function retryItems(stages, input, previous, stageId, itemIndexes, opts = {}) {
  const idx = stages.findIndex(s => s.id === stageId)
  if (idx < 0 || !stages[idx].items) throw Error(`Not an item stage: ${stageId}`)
  const checkpoints = {}
  for (const s of stages.slice(0, idx)) if (previous.checkpoints[s.id]) checkpoints[s.id] = previous.checkpoints[s.id]
  const outputs = previous.report.find(r => r.id === stageId)?.itemOutputs
  return runPipeline(stages, input, { ...opts, checkpoints, reuse: { [stageId]: { outputs, redo: itemIndexes } } })
}
