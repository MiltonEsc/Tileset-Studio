import test from 'node:test'
import assert from 'node:assert/strict'
import { boxIoU, maskIoU, matchBoxes, fromNormalized, maskBounds, polygonMask, validateAnnotation } from './evalMetrics.js'
import { decodePng, encodePng } from './pngDecode.js'

test('box and mask IoU', () => {
  assert.equal(boxIoU([0, 0, 10, 10], [0, 0, 10, 10]), 1)
  assert.equal(boxIoU([0, 0, 10, 10], [10, 0, 20, 10]), 0)
  assert.equal(boxIoU([0, 0, 10, 10], [5, 0, 15, 10]), 1 / 3)
  assert.equal(maskIoU([1, 1, 0, 0], [1, 0, 1, 0]), 1 / 3)
})

test('one-to-one matching reports recall, precision and misses', () => {
  const m = matchBoxes([[0, 0, 10, 10], [20, 20, 30, 30]], [[0, 0, 10, 9], [1, 0, 10, 10], [50, 50, 60, 60]])
  assert.equal(m.matches.length, 1); assert.equal(m.recall, 0.5); assert.equal(m.precision, 1 / 3)
  assert.deepEqual(m.missed, [1])
  assert.deepEqual(fromNormalized({ left: 500, top: 0, right: 1000, bottom: 500 }, 200, 100), [100, 0, 200, 50])
})

test('polygon rasterization and bounds', () => {
  const m = polygonMask([[2, 1], [6, 1], [6, 4], [2, 4]], 8, 6)
  assert.equal(m.reduce((s, v) => s + v, 0), 12)
  assert.deepEqual(maskBounds(m, 8, 6), [2, 1, 6, 4])
  assert.throws(() => validateAnnotation({ image: 'a.png', width: 1, height: 1, objects: [{ label: 'x', box: [3, 0, 1, 1] }] }))
})

test('PNG encode/decode round-trip', () => {
  const px = Uint8Array.from({ length: 3 * 2 * 4 }, (_, i) => (i * 37) & 255)
  const back = decodePng(encodePng(3, 2, px))
  assert.equal(back.width, 3); assert.deepEqual([...back.data], [...px])
})
