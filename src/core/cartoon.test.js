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

test('stones on plain ground keep one attached shadow; bricks are left alone', () => {
  const w = 32, G = [120, 66, 28], L = [190, 100, 34], D = [96, 52, 26]
  const draw = at => { const p = new Uint8ClampedArray(w * w * 4); for (let i = 0; i < w * w; i++) p.set([...at(i % w, i / w | 0), 255], i * 4); return p }
  const stone = (x, y) => x >= 10 && x < 20 && y >= 10 && y < 16
  const soil = draw((x, y) => stone(x, y) ? L : x < 6 && y > 24 && y < 30 ? D : G)
  const [out] = flatten([soil], w, w, 4, 8, 1), at = (x, y) => [...out.slice((y * w + x) * 4, (y * w + x) * 4 + 3)]
  assert.deepEqual(at(14, 12), L)
  assert.deepEqual(at(3, 27), G, 'the loose shadow is gone')
  for (const y of [16, 17]) assert.ok(at(14, y)[0] < G[0] * 0.75, 'shadow at row ' + y)
  assert.deepEqual([at(14, 18), at(14, 9), at(9, 17)], [G, G, G])
  const wall = draw((x, y) => y % 8 === 0 || x % 16 === 0 ? D : y % 8 < 4 ? L : G)
  assert.deepEqual([...flatten([wall], w, w, 4, 8, 1)[0]], [...flatten([wall], w, w, 4, 8)[0]])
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
