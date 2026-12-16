import { validateScene } from './sceneSpec.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { describeStages, feedbackPrompt, placementIssues, droppedDesigns, buriedWater } from './describe.js'
import { planSummary, parseCritique } from './planCritique.js'
import { runPipeline, STATUS } from './harness/pipeline.js'
import { repairBundle, fillHoles, joinDiagonals } from './harness/repair.js'
import { routeIssues, levelIssues } from './harness/levelChecks.js'
import { platformExample } from './platformExample.js'
import { buildScene } from './sceneBundle.js'

const noWait = async () => {}
const OK = '{"requested":[],"missing":[]}'
// Plans come from `plan`; critique calls get `review` (default: nothing missing).
const run = (plan, extra = {}, review = async () => OK) => runPipeline(describeStages({ description: 'bosque', size: 16, es: true, wait: noWait,
  generate: async args => args.critique ? review(args) : plan(args), ...extra }), null, { budget: 7 })

test('repairs fill holes and join corner-only contacts', () => {
  const g = Uint8Array.from([1,1,1, 1,0,1, 1,1,1]); assert.deepEqual(fillHoles(g, 3, 3), [[1, 1]]); assert.equal(g[4], 1)
  const d = Uint8Array.from([1,0, 0,1]); assert.equal(joinDiagonals(d, 2, 2).length, 1); assert.deepEqual([...d], [1,0, 1,1])
})

test('example plan builds, crosses and passes through the pipeline', async () => {
  const bundle = buildScene(platformExample, 16)
  assert.deepEqual(routeIssues(bundle, true), [])
  const r = await run(async () => JSON.stringify(platformExample))
  assert.notEqual(r.status, STATUS.FAILED, JSON.stringify(r.report))
  assert.equal(r.report[0].attempts, 1)
})

test('a blocked route goes back to the model with the findings', async () => {
  // Wall the route: a full-height stone column in the middle of the map.
  const blocked = structuredClone(platformExample)
  blocked.layers[0].regions.push({ shape: 'box', x: 24, y: 0, w: 2, h: 24 })
  const prompts = []
  const r = await run(async ({ prompt }) => {
    prompts.push(prompt)
    return JSON.stringify(prompts.length === 1 ? blocked : platformExample)
  })
  assert.notEqual(r.status, STATUS.FAILED)
  assert.equal(prompts.length, 2)
  assert.match(prompts[1], /rejected your previous plan/)
  assert.ok(!prompts[0].includes('rejected'))
})

test('three bad plans fail without exceeding the budget', async () => {
  let calls = 0
  const r = await run(async () => (calls++, '{"not":"a plan"}'))
  assert.equal(r.status, STATUS.FAILED); assert.equal(calls, 3)
  assert.ok(r.spent <= 7)
})

test('feedback prompt lists messages', () => {
  assert.equal(feedbackPrompt('x'), 'x')
  assert.match(feedbackPrompt('x', [{ message: 'Salida inalcanzable' }]), /Salida inalcanzable/)
})

test('repairBundle keeps the level decodable', () => {
  const bundle = buildScene(platformExample, 16)
  repairBundle(bundle)
  assert.ok(Array.isArray(levelIssues(bundle, true)))
})

const crowded = () => {
  const p = structuredClone(platformExample)
  const i = p.props.findIndex(g => g.design === 'fir')
  Object.assign(p.props[i], { count: 40, w: 4, h: 6 }) // far fewer than half fit: severe
  return p
}

test('props that do not fit are reported and sent back', async () => {
  const plan = crowded()
  const issues = placementIssues(plan, buildScene(plan, 16), true)
  assert.equal(issues.length, 1); assert.equal(issues[0].soft, true)
  assert.match(issues[0].message, /de 40/)
  const prompts = []
  const r = await run(async ({ prompt }) => (prompts.push(prompt), JSON.stringify(prompts.length === 1 ? plan : platformExample)))
  assert.equal(r.status, STATUS.APPROVED); assert.equal(prompts.length, 2); assert.match(prompts[1], /de 40/)
})

test('critique findings go to review without forcing a new plan', async () => {
  const reviews = []
  const r = await run(async () => JSON.stringify(platformExample), {}, async ({ prompt }) => {
    reviews.push(JSON.parse(prompt))
    return '{"requested":["Lago"],"missing":[{"element":"Lago","problem":"Añade una capa de agua"}]}'
  })
  assert.equal(r.status, STATUS.REVIEW)
  assert.equal(reviews.length, 1); assert.equal(r.report[0].attempts, 1)
  assert.ok(reviews[0].plan.props[0].placed > 0)
  assert.equal(r.spent, 2) // 1 plan + 1 critique
})

test('when retries make things worse the best attempt is kept', async () => {
  let n = 0
  const crowdedPlan = crowded()
  // 1: crowded (soft error), 2-3: not even a plan.
  const r = await run(async () => ++n === 1 ? JSON.stringify(crowdedPlan) : '{"bad":1}')
  assert.equal(n, 3)
  assert.equal(r.status, STATUS.REVIEW)
  assert.equal(r.output.plan.props.length, crowdedPlan.props.length)
})

test('persistent soft findings end in review, not failure', async () => {
  const r = await run(async () => JSON.stringify(platformExample), {}, async () => '{"requested":["Lago"],"missing":[{"element":"Lago","problem":"Falta"}]}')
  assert.equal(r.status, STATUS.REVIEW)
  assert.equal(r.report[0].issues[0].severity, 'review')
})

test('a failed critique call flags review without discarding the plan', async () => {
  const r = await run(async () => JSON.stringify(platformExample), {}, async () => { throw Error('502') })
  assert.equal(r.status, STATUS.REVIEW); assert.equal(r.report[0].attempts, 1)
})

test('plan summary and critique parsing', () => {
  const s = planSummary(platformExample, buildScene(platformExample, 16))
  assert.ok(s.props.every(p => p.placed > 0 && p.names.length))
  assert.deepEqual(parseCritique('{"missing":[{"element":"a","problem":"b"},{"x":1}]}'), [{ element: 'a', problem: 'b' }])
  assert.throws(() => parseCritique('{}'))
})

test('removing a landmark to pass the route check is flagged against all earlier plans', async () => {
  const withPortal = structuredClone(platformExample)
  withPortal.props.find(p => p.design === 'lamp').design = 'portal'
  const noPortal = structuredClone(platformExample)
  assert.equal(droppedDesigns([withPortal], noPortal, true)[0].code, 'design_dropped')
  assert.deepEqual(droppedDesigns([platformExample], { ...noPortal, props: noPortal.props.filter(p => p.design !== 'rock') }, true), [])
  assert.deepEqual(droppedDesigns([], noPortal, true), [])
  // Attempt 1 has a portal but too many firs (forces a retry); attempts 2-3 drop the portal.
  const first = structuredClone(withPortal)
  Object.assign(first.props.find(p => p.design === 'fir'), { count: 40, w: 4, h: 6 })
  let n = 0
  const r = await run(async () => JSON.stringify(++n === 1 ? first : noPortal))
  assert.equal(r.status, STATUS.REVIEW)
  assert.ok(r.report[0].issues.some(i => i.code === 'design_dropped'))
})

test('water covered by terrain is reported as buried', () => {
  const plan = structuredClone(platformExample)
  const bed = plan.layers.findIndex(l => l.biome !== 'ocean')
  plan.layers[bed].regions.push({ shape: 'box', x: 0, y: 19, w: 48, h: 2 })
  assert.equal(buriedWater(buildScene(plan, 16), true)[0]?.code, 'buried_water')
  assert.deepEqual(buriedWater(buildScene(platformExample, 16), true), [])
})

test('feedback lines are deduplicated and exceptions are generic', () => {
  const p = feedbackPrompt('x', [{ message: 'zzz' }, { message: 'zzz' }, { code: 'exception', message: 'Se devolvió la cuota' }])
  assert.equal(p.match(/zzz/g).length, 1); assert.ok(!p.includes('cuota'))
})

test('top-down water hidden under a later shore layer is moved on top', async () => {
  const { readFileSync } = await import('node:fs')
  // A real model plan: lake listed before its sand shore, so the shore hid it.
  const plan = JSON.parse(readFileSync(new URL('../../docs/fixtures/plan-village-hidden-lake.json', import.meta.url)))
  const bundle = buildScene(plan, 16)
  repairBundle(bundle)
  const names = bundle.level.layers.map(l => l.name)
  assert.equal(names.at(-1), 'lago')
  assert.deepEqual(bundle.tilesets.map(t => t.name), names)
  assert.equal(bundle.level.layers[0].tileset.profile.perspective, 'topdown')
})

test('retries edit the previous plan; the first attempt does not', async () => {
  const sent = []
  const plan = crowded()
  await run(async args => (sent.push(args), JSON.stringify(sent.length === 1 ? plan : platformExample)))
  assert.equal(sent[0].previous, undefined)
  assert.deepEqual(sent[1].previous, validateScene(plan))
})

test('with a rendered image the critique can ask for an edit; without it only review', async () => {
  const missing = '{"requested":["casas"],"missing":[{"element":"casas","problem":"Faltan las casas"}]}'
  const images = []
  let n = 0
  const withImage = await run(async () => JSON.stringify(platformExample), { render: () => 'iVBORw0KGgoAAAA' },
    async args => (images.push(args.image), ++n === 1 ? missing : OK))
  assert.equal(withImage.status, STATUS.APPROVED); assert.equal(withImage.report[0].attempts, 2)
  assert.equal(images[0], 'iVBORw0KGgoAAAA')
  const textOnly = await run(async () => JSON.stringify(platformExample), {}, async () => missing)
  assert.equal(textOnly.status, STATUS.REVIEW); assert.equal(textOnly.report[0].attempts, 1)
})

test('a render failure falls back to the text critique', async () => {
  const args = []
  await run(async () => JSON.stringify(platformExample), { render: () => { throw Error('no canvas') } }, async a => (args.push(a), OK))
  assert.equal(args[0].image, undefined)
})

test('the model may only propose platformer levels; saved top-down plans still validate', async () => {
  const { sceneFormat } = await import('./sceneSpec.js')
  const { sceneFixture } = await import('../../scripts/sceneFixture.mjs')
  assert.deepEqual(sceneFormat.schema.properties.perspective.enum, ['platforms'])
  assert.equal(sceneFixture.perspective, 'topdown')
  assert.equal(validateScene(sceneFixture).perspective, 'topdown')
})

test('AI art: terrain and prop sheets are applied, charged, and a failed image keeps the rest', async () => {
  const { describeLevel } = await import('./describe.js')
  const { terrainSlots, sheetSlots } = await import('./sceneArtwork.js')
  const tex = Buffer.alloc(16 * 16 * 4, 255).toString('base64')
  const calls = []
  const art = {
    terrain: async (plan, bundle) => (calls.push('terrain'), terrainSlots(bundle).map(layer => ({ layer, bodyPixels: tex }))),
    props: async (plan, bundle, signal, sheet) => { calls.push('props' + sheet); throw Error('declined') },
    backdrop: async () => (calls.push('backdrop'), 'iVBORw0KGgoBACKDROP'),
  }
  const r = await describeLevel({ description: 'bosque', size: 16, es: true, originals: true, art, wait: noWait,
    generate: async a => a.critique ? OK : JSON.stringify(platformExample) })
  assert.deepEqual(calls, ['terrain', 'props0', ...(sheetSlots(buildScene(platformExample, 16)).length > 4 ? ['props1'] : []), 'backdrop'])
  assert.equal(r.background, 'iVBORw0KGgoBACKDROP')
  assert.equal(r.bundle.level.layers[0].tileset.profile.backgroundPng, 'iVBORw0KGgoBACKDROP')
  assert.ok(r.request.terrain.length > 0)
  assert.ok(r.bundle.tilesets.some(t => t.definition.mode === 'platform'))
  assert.match(r.warning, /Props: declined/)
})
