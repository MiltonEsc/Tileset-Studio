import { readLevelLayers, encodeGrid } from '../materialGrid.js'

// Deterministic terrain repairs. Each mutates the grid in place and returns the
// list of cells it changed, so the harness can report exactly what it fixed.

// Fill one-cell pockets enclosed on four sides.
export function fillHoles(grid, w, h) {
  const fixed = []
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x
    if (grid[i] || !grid[i - 1] || !grid[i + 1] || !grid[i - w] || !grid[i + w]) continue
    grid[i] = grid[i - w] || grid[i - 1]
    fixed.push([x, y])
  }
  return fixed
}

// Two solids touching only at a corner render a broken seam. Join them by
// filling the empty cell that sits on top of terrain (it reads as a step).
export function joinDiagonals(grid, w, h) {
  const fixed = []
  const at = (x, y) => x >= 0 && y >= 0 && x < w && y < h ? grid[y * w + x] : 0
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
    const a = at(x, y), b = at(x + 1, y), c = at(x, y + 1), d = at(x + 1, y + 1)
    let cell = null
    if (a && d && !b && !c) cell = [x, y + 1]        // fill under the upper-left solid
    else if (b && c && !a && !d) cell = [x + 1, y + 1] // fill under the upper-right solid
    if (!cell) continue
    const value = a || b
    grid[cell[1] * w + cell[0]] = value
    fixed.push(cell)
  }
  return fixed
}

// Repair terrain in place on the encoded level and report what changed.
// Also run by the server after rebuilding a plan, so saved levels match.
export function repairBundle(bundle) {
  const { level } = bundle
  const repairs = []
  // Top-down layers draw in order: water listed before a shore that overlaps it
  // is hidden. Move liquids after the opaque layers (the floor stays first).
  const top = level.layers[0]?.tileset?.profile?.perspective === 'topdown'
  if (top && bundle.tilesets?.length === level.layers.length) {
    const liquid = l => l.tileset?.definition?.biomeId === 'ocean'
    const rest = level.layers.map((_, i) => i).slice(1)
    const sorted = [0, ...rest.filter(i => !liquid(level.layers[i])), ...rest.filter(i => liquid(level.layers[i]))]
    if (sorted.some((v, i) => v !== i)) {
      level.layers = sorted.map(i => level.layers[i])
      bundle.tilesets = sorted.map(i => bundle.tilesets[i])
      repairs.push({ reordered: sorted })
    }
  }
  const decoded = readLevelLayers(level)
  level.layers = level.layers.map((raw, i) => {
    const layer = decoded[i]
    if (layer.kind === 'manual' || layer.tileset?.liquid) return raw
    const grid = layer.grid.slice()
    const fixed = [...fillHoles(grid, level.width, level.height), ...joinDiagonals(grid, level.width, level.height)]
    if (!fixed.length) return raw
    repairs.push({ layer: raw.id, cells: fixed })
    const { gridB64, materialGrid } = encodeGrid(grid)
    const next = { ...raw, gridB64 }
    if (materialGrid) next.materialGrid = materialGrid
    else delete next.materialGrid
    return next
  })
  return repairs
}

