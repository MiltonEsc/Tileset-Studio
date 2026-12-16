// Deterministic level checks. Each returns issues[] ({severity, code, message, ...}).
import { packageIssues } from '../levelPackage.js'
import { playWorld, spawn, advance } from '../playtest.js'

const err = (code, message, extra) => ({ severity: 'error', code, message, ...extra })
const review = (code, message, extra) => ({ severity: 'review', code, message, ...extra })

export function checkReferences(ctx) {
  return packageIssues(ctx).map(ref => err('missing_reference', `Missing or corrupt resource: ${ref}`, { ref }))
}

const solidAt = (grid, w, h, x, y) => x >= 0 && y >= 0 && x < w && y < h && !!grid[y * w + x]

// Solids touching only by a corner render as a visible seam in blob47 autotiling.
export function checkSeams({ layers, width: w, height: h }) {
  const out = []
  for (const l of layers) {
    if (l.kind === 'manual') continue
    for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
      const a = solidAt(l.grid, w, h, x, y), b = solidAt(l.grid, w, h, x + 1, y)
      const c = solidAt(l.grid, w, h, x, y + 1), d = solidAt(l.grid, w, h, x + 1, y + 1)
      if ((a && d && !b && !c) || (b && c && !a && !d))
        out.push(review('diagonal_seam', `Corner-only contact at ${x},${y} in ${l.name || l.id}`, { layer: l.id, x, y }))
    }
  }
  return out
}

// One-cell empty pockets fully enclosed by terrain are almost always unintended.
export function checkHoles({ layers, width: w, height: h }) {
  const out = []
  for (const l of layers) {
    if (l.kind === 'manual') continue
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      if (l.grid[y * w + x]) continue
      if ([[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => solidAt(l.grid, w, h, x + dx, y + dy)))
        out.push(review('hole', `Enclosed 1-cell hole at ${x},${y} in ${l.name || l.id}`, { layer: l.id, x, y }))
    }
  }
  return out
}

// Which cells can the player stand on, starting from the spawn? Top-down:
// 4-neighbour walking. Platformers: simulated with the same physics as the
// playtest (advance), so a jump counts exactly when the game allows it.
const MAX_STEPS = 300 // 2.5 s of air time is far more than any jump
function landings(world, x, y) {
  const out = new Set()
  const run = (plan) => {
    const p = { x: x + 0.5, y: y + 1, vy: 0, grounded: true, facing: 1 }
    let left = false
    for (let t = 0; t < MAX_STEPS; t++) {
      const [dx, jump] = plan(t)
      advance(world, p, dx, 0, jump && !left)
      if (!p.grounded) left = true
      else if (left || Math.abs(p.x - (x + 0.5)) >= 1) {
        out.add(Math.floor(p.x) + ',' + (Math.round(p.y) - 1))
        return
      }
      if (p.y > world.height + 2) return
    }
  }
  for (const d of [-1, 1]) {
    run(() => [d, false])                         // walk to the next cell or off a ledge
    run(() => [d, true])                          // full running jump
    for (const k of [8, 16, 28, 40]) {
      run(t => [t < k ? 0 : d, true])             // jump straight up, then steer
      run(t => [t < k ? d : 0, true])             // short hop: steer, then let go
    }
  }
  return out
}

export function reachableCells(level, assets = {}) {
  const world = playWorld(level, assets)
  const { width: w, height: h, top, fits } = world
  // In a platformer the bottom edge of the map is a fall to death, not a floor.
  const stand = (x, y) => top ? fits(x + 0.5, y + 0.72) : y < h - 1 && fits(x + 0.5, y + 1) && !fits(x + 0.5, y + 1.01)
  const start = spawn(world)
  if (!start) return { start: null, seen: new Set(), stand }
  const key = (x, y) => y * w + x
  const sx = Math.floor(start.x), sy = Math.round(start.y - (top ? 0.72 : 1))
  const seen = new Set([key(sx, sy)]), queue = [[sx, sy]]
  while (queue.length) {
    const [x, y] = queue.shift()
    const next = top ? [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => [x + dx, y + dy])
      : [...landings(world, x, y)].map(c => c.split(',').map(Number))
    for (const [nx, ny] of next) {
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || seen.has(key(nx, ny)) || !stand(nx, ny)) continue
      seen.add(key(nx, ny))
      queue.push([nx, ny])
    }
  }
  return { start: [sx, sy], seen, stand, key }
}

export function checkReachability(level, assets = {}) {
  const goal = level.gameplay?.exit
  const { start, seen, key } = reachableCells(level, assets)
  if (!start) return [err('no_spawn', 'No valid spawn position')]
  if (goal && !seen.has(key(goal.x, goal.y))) return [err('unreachable_exit', `Exit ${goal.x},${goal.y} is not reachable`)]
  return []
}

// Faithful copy: share of differing pixels between two RGBA buffers.
export function pixelDiff(a, b) {
  if (a.length !== b.length) return 1
  let diff = 0
  for (let i = 0; i < a.length; i += 4)
    if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2] || a[i + 3] !== b[i + 3]) diff++
  return diff / (a.length / 4)
}
export function checkFidelity(original, rebuilt, tolerance = 0) {
  const d = pixelDiff(original, rebuilt)
  return d > tolerance ? [err('fidelity', `${(d * 100).toFixed(2)}% of pixels differ from the reference`, { diff: d })] : []
}

// Uncertain separations must not be auto-approved.
export function checkConfidence(objects, threshold = 0.6) {
  return objects.flatMap((o, i) => (o.confidence ?? 0) < threshold
    ? [review('low_confidence', `Low-confidence separation: ${o.label || i}`, { object: i, confidence: o.confidence ?? 0 })] : [])
}

export function validateLevel(level, { assetsById = {}, layerTiles } = {}) {
  return [
    ...(layerTiles ? checkReferences({ level, layerTiles, assetsById }) : []),
    ...checkSeams(level), ...checkHoles(level), ...checkReachability(level, assetsById),
  ]
}

// Can the player actually cross the level? Platformers must reach the goal (or
// the far right edge when there is none); top-down maps must not wall off
// most of the walkable floor.
export function checkRoute(level, assets = {}, { goal, minShare = 0.7, edge = 6 } = {}) {
  const { start, seen, stand, key } = reachableCells(level, assets)
  if (!start) return [err('no_spawn', 'No valid spawn position')]
  const { width: w, height: h } = level
  const top = playWorld(level, assets).top
  if (top) {
    let total = 0
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (stand(x, y)) total++
    const share = total ? seen.size / total : 1
    return share < minShare ? [err('walled_off', `Only ${Math.round(share * 100)}% of the floor is reachable from the start`, { share })] : []
  }
  if (goal) {
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (seen.has(key(goal.x + dx, goal.y + dy))) return []
    return [err('unreachable_goal', `The goal at ${goal.x},${goal.y} cannot be reached from the start`, { goal })]
  }
  let far = 0
  for (const k of seen) far = Math.max(far, k % w)
  return far < w - edge ? [err('route_blocked', `The route stops at column ${far} of ${w}`, { far })] : []
}
