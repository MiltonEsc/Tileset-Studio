import test from 'node:test'
import assert from 'node:assert/strict'
import { coverTones, drawCover, flatten } from './cartoon.js'

test('flatten keeps few colours, all of them from the drawing, without specks', () => {
  const w = 32, pic = new Uint8ClampedArray(w * w * 4), own = new Set()
  for (let i = 0; i < w * w; i++) {
    const x = i % w, y = i / w | 0, v = x > 8 && x < 20 && y > 8 && y < 20 ? 170 : 90
    const c = i % 37 === 0 ? [20, 20, 20] : [v + (y >> 3 & 1) * 6, v - 20, 40] // close shades, already quantized as in the app
    own.add(c.join()); pic.set([...c, 255], i * 4)
  }
  const [out] = flatten([pic], w, w, 3, 8), seen = new Set()
  for (let i = 0; i < out.length; i += 4) seen.add([...out.slice(i, i + 3)].join())
  assert.ok(seen.size >= 2 && seen.size <= 3)
  for (const c of seen) assert.ok(own.has(c), c)
  assert.ok(!seen.has('20,20,20'), 'specks are gone')
})

test('covers have no holes, join at the wrap and thick ones hang lower', () => {
  const tones = { light: [120, 230, 40], mid: [70, 180, 30], dark: [20, 80, 10] }
  for (const art of [16, 32]) for (const edge of ['straight', 'wavy', 'dripping']) {
    const mean = [true, false].map(thick => {
      const d = drawCover(tones, 64, art, { thick, edge }), low = []
      for (let x = 0; x < 64; x++) {
        let n = 0
        while (n < art && d[(n * 64 + x) * 4 + 3]) n++
        for (let y = n; y < art; y++) assert.equal(d[(y * 64 + x) * 4 + 3], 0)
        assert.ok(n > 0 && n < art, `${edge} ${art} column ${x} is ${n}`)
        low.push(n)
      }
      const step = Math.max(...low.slice(1).map((v, i) => Math.abs(v - low[i])))
      assert.ok(Math.abs(low[0] - low[63]) <= step, 'the wrap is no rougher than the rest')
      return low.reduce((a, b) => a + b) / 64
    })
    assert.ok(mean[0] > mean[1])
  }
  assert.equal(coverTones(new Uint8ClampedArray(64)), null)
})
