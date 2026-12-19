// Renders saved AI sheets through the real pipeline, without calling any API.
//   node scripts/render-sheets.mjs <outDir> <tileSize> sheet.png [...]
// Writes <name>-scene.png (a level with every kind of edge) and <name>-sheet.png.
// STYLE='{"pixels":16,"outline":"thick"}' composes them with a style sheet.
// Without Playwright's own browser: PW_CHANNEL=msedge (or chrome).
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const [out, size, ...files] = process.argv.slice(2)
const scene = ['........................', '....######.........##...', '....######..........#...', '..............#.........',
  '..####.................#', '..####...#######......##', '###############......###', '####..#########..#######',
  '####..#################.', '######################..', '#######...############..', '#######...######.#####..']
const server = await createServer({ server: { port: 4517, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {})
const page = await browser.newPage()
await page.goto('http://127.0.0.1:4517/art-lab.html').catch(() => {})
fs.mkdirSync(out, { recursive: true })
for (const file of files) {
  const url = 'data:image/png;base64,' + fs.readFileSync(file).toString('base64')
  const result = await page.evaluate(async ({ url, size, scene, style }) => {
    const { readStyle } = await import('/src/core/styleSheet.js')
    const { sheetToDefinition } = await import('/src/core/aiPlatformTileset.js')
    const { tilesFromDefinition } = await import('/src/core/tilesetDefinition.js')
    const { variantAtlas, visualIndex } = await import('/src/core/tileVariants.js')
    const { computeIndexMap } = await import('/src/core/autotile.js')
    const img = new Image(); img.src = url; await img.decode()
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height
    const g = c.getContext('2d'); g.drawImage(img, 0, 0)
    const t0 = performance.now()
    const def = sheetToDefinition(g.getImageData(0, 0, c.width, c.height), { sheet: style && readStyle(style) })
    const tiles = tilesFromDefinition(def, size)
    const atlas = variantAtlas({ tiles, tileSize: size })
    const ms = Math.round(performance.now() - t0)
    const draw = (w, h, fn) => {
      const a = document.createElement('canvas'); a.width = w * size; a.height = h * size
      const x = a.getContext('2d'); fn((tile, cx, cy) => x.putImageData(tile, cx * size, cy * size))
      const k = Math.max(1, Math.round(64 / size)), b = document.createElement('canvas')
      b.width = a.width * k; b.height = a.height * k
      const y = b.getContext('2d'); y.imageSmoothingEnabled = false
      y.fillStyle = '#16202e'; y.fillRect(0, 0, b.width, b.height); y.drawImage(a, 0, 0, b.width, b.height)
      return b.toDataURL()
    }
    const W = scene[0].length, H = scene.length
    const map = computeIndexMap(Uint8Array.from(scene.join(''), v => +(v === '#')), W, H)
    return {
      ms, slots: atlas.tiles.length, keys: Object.keys(def).join(','), bytes: JSON.stringify(def).length,
      scene: draw(W, H, put => map.forEach((id, i) => { const x = i % W, y = Math.floor(i / W); if (id) put(atlas.tiles[visualIndex(atlas, id, -1, x, y)], x, y) })),
      sheet: draw(8, 6, put => tiles.forEach((t, i) => put(t, i % 8, i >> 3))),
    }
  }, { url, size: +size, scene, style: process.env.STYLE ? JSON.parse(process.env.STYLE) : null })
  const name = path.basename(file, '.png')
  for (const k of ['scene', 'sheet']) fs.writeFileSync(path.join(out, `${name}-${k}.png`), Buffer.from(result[k].split(',')[1], 'base64'))
  console.log(name, result.ms + 'ms', result.slots + ' slots', result.bytes + ' bytes', result.keys)
}
await browser.close()
await server.close()
