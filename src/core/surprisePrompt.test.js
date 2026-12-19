import test from 'node:test'
import assert from 'node:assert/strict'
import { surprisePrompt } from './surprisePrompt.js'

const seeded = seed => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }

test('texture surprise is a non-empty single-ground description', () => {
  const p = surprisePrompt('texture', seeded(7))
  assert.ok(p.length > 20)
  assert.ok(!p.includes('topped with'))
})

test('platform surprise names a body and a cover', () => {
  assert.match(surprisePrompt('platform', seeded(11)), /, topped with /)
})

test('same random source gives the same prompt, different ones vary', () => {
  assert.equal(surprisePrompt('texture', seeded(3)), surprisePrompt('texture', seeded(3)))
  const seen = new Set(Array.from({ length: 40 }, (_, i) => surprisePrompt('texture', seeded(i + 1))))
  assert.ok(seen.size > 10)
})

test('rng at the extremes never yields undefined parts', () => {
  for (const kind of ['texture', 'platform']) {
    for (const v of [0, 0.999999]) assert.ok(!/undefined/.test(surprisePrompt(kind, () => v)))
  }
})
