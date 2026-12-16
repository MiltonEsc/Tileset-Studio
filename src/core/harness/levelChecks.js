// Structural checks shared by the generation pipelines, on a level bundle as
// produced by imageLevel/buildScene ({level, assets}). Findings ask for review:
// none of them can be fixed by asking the model again.
import { readLevelLayers } from '../materialGrid.js'
import { checkSeams, checkHoles, checkReachability, checkRoute } from './validators.js'

export const bundleWorld = ({ level, assets = [] }) => ({
  world: { width: level.width, height: level.height, layers: readLevelLayers(level), placedProps: level.placed_props || [] },
  assetsById: Object.fromEntries(assets.map((a, i) => [a.id ?? i, a])),
})

const terrainOnly = world => ({ ...world, layers: world.layers.filter(l => l.kind !== 'manual' && !l.tileset?.liquid) })

const TEXT = {
  diagonal_seam: 'Terreno unido solo por una esquina', hole: 'Hueco de una celda', no_spawn: 'No hay dónde aparecer al jugador',
  unreachable_exit: 'Salida inalcanzable', unreachable_goal: 'El objetivo final no se alcanza desde el inicio',
  route_blocked: 'El recorrido se corta antes del final', walled_off: 'Gran parte del mapa queda inaccesible',
}
const localize = (issues, es, severity = 'review') => issues.map(i => ({ ...i, severity,
  message: es && TEXT[i.code] ? (i.x !== undefined ? `${TEXT[i.code]} (${i.x},${i.y})` : TEXT[i.code]) : i.message }))

export function levelIssues(bundle, es) {
  const { world, assetsById } = bundleWorld(bundle)
  const terrain = terrainOnly(world)
  return localize([...checkSeams(terrain), ...checkHoles(terrain), ...checkReachability(world, assetsById)], es)
}

// Landmarks (portal, ancient tree) mark the end of a side-scrolling route.
export function routeGoal({ level, assets = [] }) {
  // A landmark in the first half is scenery, not the end of a left-to-right route.
  const ends = (level.placed_props || []).filter(p => ['portal', 'ancient'].includes(assets[p.assetId]?.design) && p.x >= level.width / 2)
  if (!ends.length) return null
  const p = ends.reduce((a, b) => b.x > a.x ? b : a)
  const a = assets[p.assetId]
  return { x: p.x + Math.floor(a.cols / 2), y: p.y + a.rows - 1 }
}

export function routeIssues(bundle, es, severity = 'error') {
  const { world, assetsById } = bundleWorld(bundle)
  return localize(checkRoute(world, assetsById, { goal: routeGoal(bundle) }), es, severity)
}
