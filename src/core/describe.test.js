import test from 'node:test'
import assert from 'node:assert/strict'
import { describeStages, feedbackPrompt } from './describe.js'
import { runPipeline, STATUS } from './harness/pipeline.js'
import { repairBundle, fillHoles, joinDiagonals } from './harness/repair.js'
import { routeIssues, levelIssues } from './harness/levelChecks.js'
import { platformExample } from './platformExample.js'
import { buildScene } from './sceneBundle.js'

const noWait = async () => {}
const run = (generate, extra = {}) => runPipeline(describeStages({ description: 'bosque', size: 16, es: true, generate, wait: noWait, ...extra }), null, { budget: 4 })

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
