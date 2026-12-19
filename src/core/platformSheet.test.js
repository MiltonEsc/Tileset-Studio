import test from 'node:test'
import assert from 'node:assert/strict'
import {parsePlatformSpec} from './artSpec.js'
import {sheetFromSpec, specFromSheet, sheetIssues, applyLocks} from './platformSheet.js'

const pal = (a, b, c, d, e) => ({primary: a, secondary: b, border: c, highlight: d, shadow: e})
const raw = (o = {}) => JSON.stringify({
  name: 'Bosque', cover: true, body: 'dirt', seed: 7,
  coverColors: pal('#77cc22', '#55aa22', '#224411', '#bbee55', '#336611'),
  bodyColors: pal('#885533', '#664422', '#332211', '#aa7755', '#442211'),
  art: {vegetation: 80, height: 90, roots: 50, stones: 0, rockSize: 50, intensity: 60, density: 30,
    variation: 70, light: 'left', decoration: 'flowers', accent: '#ffdd33', budget: 16},
  ...o,
})

test('a GPT spec survives sheet round-trip unchanged', () => {
  const spec = parsePlatformSpec(raw())
  const sheet = sheetFromSpec(spec)
  assert.deepEqual(sheetIssues(sheet), [])
  assert.equal(sheet.body, 'dirt')
  assert.equal(sheet.decoration, 'flowers')
  assert.deepEqual(specFromSheet(sheet), spec)
})

test('editing a sheet field changes only that part of the definition', () => {
  const sheet = sheetFromSpec(parsePlatformSpec(raw()))
  const spec = specFromSheet({...sheet, body: 'brick', vegetation: 20})
  assert.equal(spec.proceduralParams.layered.body, 'brick')
  assert.equal(spec.proceduralParams.art.vegetation, 20)
  assert.equal(spec.proceduralParams.art.height, 90)
  assert.equal(spec.proceduralParams.seed, 7)
})

test('invalid sheets are reported field by field and refused', () => {
  const sheet = sheetFromSpec(parsePlatformSpec(raw()))
  const bad = {...sheet, body: 'cheese', bodyColors: {...sheet.bodyColors, shadow: 'red'}, height: 120}
  assert.deepEqual(sheetIssues(bad), ['body', 'bodyColors', 'height'])
  assert.throws(() => specFromSheet(bad))
})

test('locked fields keep their values when GPT proposes again', () => {
  const cur = {...sheetFromSpec(parsePlatformSpec(raw())), body: 'brick', decoration: 'crystals', accent: '#ff00ff'}
  const next = sheetFromSpec(parsePlatformSpec(raw({body: 'stone', seed: 99, art: {...JSON.parse(raw()).art, decoration: 'none'}})))
  const merged = applyLocks(next, cur, {body: true, decoration: true})
  assert.equal(merged.body, 'brick')
  assert.equal(merged.decoration, 'crystals')
  assert.equal(merged.accent, '#ff00ff')
  assert.equal(merged.seed, 99, 'unlocked fields take the new proposal')
  assert.equal(applyLocks(next, null, {body: true}), next)
})
