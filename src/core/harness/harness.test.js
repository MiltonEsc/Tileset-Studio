import test from 'node:test'
import assert from 'node:assert/strict'
import { runPipeline, retryItems, STATUS } from './pipeline.js'
import { checkSeams, checkHoles, checkReachability, checkFidelity, checkConfidence, reachableCells } from './validators.js'

const layer = (w, h, cells) => {
  const grid = new Uint8Array(w * h)
  for (const [x, y] of cells) grid[y * w + x] = 1
  return { id: 'a', name: 'A', kind: 'autotile', grid, manualTiles: new Int16Array(w * h).fill(-1) }
}
const floor = (w, y) => Array.from({ length: w }, (_, x) => [x, y])

test('pipeline approves, checkpoints and resumes', async () => {
  let runs = 0
  const stages = [{ id: 'a', run: x => (runs++, x + 1) }, { id: 'b', run: x => x * 2 }]
  const r = await runPipeline(stages, 1)
  assert.equal(r.status, STATUS.APPROVED); assert.equal(r.output, 4)
  const again = await runPipeline(stages, 1, { checkpoints: r.checkpoints })
  assert.equal(again.output, 4); assert.equal(runs, 1)
})

test('whole-stage retry, review and failure', async () => {
  let n = 0
  const flaky = { id: 'f', retry: 2, run: () => ++n, validate: v => v < 3 ? [{ severity: 'error', code: 'x' }] : [] }
  assert.equal((await runPipeline([flaky], 0)).status, STATUS.APPROVED)
  const rev = { id: 'r', run: x => x, validate: () => [{ severity: 'review', code: 'y' }] }
  assert.equal((await runPipeline([rev], 0)).status, STATUS.REVIEW)
  const bad = { id: 'b', run: () => 0, validate: () => [{ severity: 'error', code: 'z' }] }
  assert.equal((await runPipeline([bad], 0)).status, STATUS.FAILED)
})

test('item stage retries only failing items and respects budget', async () => {
  const calls = []
  let treeFails = 1
  const stage = { id: 'props', retry: 2, cost: 1, items: () => ['tree', 'rock', 'lamp'],
    run: (_, __, item) => { calls.push(item); return item === 'tree' && treeFails-- > 0 ? null : item },
    validate: v => v ? [] : [{ severity: 'error', code: 'bad' }] }
  const r = await runPipeline([stage], null)
  assert.equal(r.status, STATUS.APPROVED)
  assert.deepEqual(calls, ['tree', 'rock', 'lamp', 'tree'])
  assert.equal(r.spent, 4)
  const poor = await runPipeline([stage], null, { budget: 2 })
  assert.equal(poor.status, STATUS.FAILED)
})

test('retryItems redoes only chosen items and reruns later stages', async () => {
  const calls = []
  const stages = [
    { id: 'props', items: () => [0, 1, 2], run: (_, __, i) => (calls.push(i), `p${i}`) },
    { id: 'pack', run: xs => xs.join(',') },
  ]
  const first = await runPipeline(stages, null)
  calls.length = 0
  const r = await retryItems(stages, null, first, 'props', [1])
  assert.deepEqual(calls, [1]); assert.equal(r.output, 'p0,p1,p2')
})

test('validators detect seams, holes, fidelity and confidence', () => {
  const w = 5, h = 5
  assert.equal(checkSeams({ width: w, height: h, layers: [layer(w, h, [[1, 1], [2, 2]])] }).length, 1)
  const ring = [[1, 0], [0, 1], [2, 1], [1, 2]]
  assert.equal(checkHoles({ width: w, height: h, layers: [layer(w, h, ring)] }).length, 1)
  assert.equal(checkFidelity(new Uint8Array(8), new Uint8Array(8)).length, 0)
  assert.equal(checkFidelity(new Uint8Array(8), Uint8Array.of(0, 0, 0, 0, 1, 0, 0, 0)).length, 1)
  assert.equal(checkConfidence([{ confidence: 0.9 }, { confidence: 0.2 }])[0].object, 1)
})

test('reachability: exit on the floor is reachable, behind a wall is not', () => {
  const w = 20, h = 10
  const open = { width: w, height: h, layers: [layer(w, h, floor(w, 9))], gameplay: { exit: { x: 18, y: 8 } } }
  assert.deepEqual(checkReachability(open), [])
  const wall = [...floor(w, 9), ...Array.from({ length: 9 }, (_, y) => [15, y])]
  const blocked = { width: w, height: h, layers: [layer(w, h, wall)], gameplay: { exit: { x: 18, y: 8 } } }
  assert.equal(checkReachability(blocked)[0]?.code, 'unreachable_exit')
})

test('thrown attempts are retried; aborts are not', async () => {
  let n = 0
  const throws = { id: 't', retry: 1, run: () => { if (!n++) throw Error('500'); return 1 } }
  assert.equal((await runPipeline([throws], 0)).status, STATUS.APPROVED)
  let calls = 0
  const abort = { id: 'a', retry: 3, run: () => { calls++; throw Object.assign(Error('x'), { name: 'AbortError' }) } }
  assert.equal((await runPipeline([abort], 0)).status, STATUS.FAILED); assert.equal(calls, 1)
})

test('platform reachability follows the real jump physics', () => {
  const w = 40, h = 16
  // Start on the left, like a real platformer level.
  const level = cells => ({ width: w, height: h, layers: [{ ...layer(w, h, cells), tileset: { profile: { spawn: [2, 14] } } }] })
  const ground = (from, to, y = 15) => Array.from({ length: to - from }, (_, i) => [from + i, y])
  const reach = (cells, x, y) => {
    const r = reachableCells(level(cells))
    return r.seen.has(r.key(x, y))
  }
  // Gaps: 6 empty cells is a normal running jump, 10 is not.
  assert.ok(reach([...ground(0, 14), ...ground(20, 40)], 25, 14))
  assert.ok(!reach([...ground(0, 14), ...ground(24, 40)], 30, 14))
  // Ledges: 3 cells up is reachable, 8 is not.
  assert.ok(reach([...ground(0, 40), ...ground(22, 28, 12)], 24, 11))
  assert.ok(!reach([...ground(0, 40), ...ground(22, 28, 7)], 24, 6))
})
