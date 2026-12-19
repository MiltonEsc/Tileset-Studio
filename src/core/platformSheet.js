// The editable "ficha" of a side-view platform tileset: every choice the
// procedural engine needs, flat and named, so the user can read and fix any of
// them. The same sheet always renders the same tileset (no AI at render time).
import {BIOME_MAP} from '../constants/biomes.js'
import {BODY_MATERIALS} from '../constants/platformMaterials.js'
import {directionDefaults} from './direction.js'

export const COLOR_KEYS = ['primary', 'secondary', 'border', 'highlight', 'shadow']
export const DECORATIONS = ['none', 'flowers', 'mushrooms', 'crystals']
// Fields a user can lock: a locked field keeps its value when GPT proposes again.
export const LOCKABLE = ['body', 'cover', 'coverColors', 'bodyColors', 'decoration', 'vegetation', 'height', 'seed']
const ART_FIELDS = ['decoration', 'accent', 'vegetation', 'height']

const hex = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)
const pct = v => Number.isInteger(v) && v >= 0 && v <= 100
const palette = c => Object.fromEntries(COLOR_KEYS.map(k => [k, c[k].toLowerCase()]))

// Sheet from a procedural definition made by parsePlatformSpec (or saved).
export function sheetFromSpec(spec) {
  const p = spec.proceduralParams
  const art = {...directionDefaults, ...p.art}
  return {
    name: spec.label || '',
    body: p.layered.body,
    cover: p.layered.cover !== false,
    coverColors: palette(spec.colors),
    bodyColors: palette(p.layered.bodyColors),
    decoration: art.decoration,
    accent: art.accent,
    vegetation: art.vegetation,
    height: art.height,
    seed: p.seed,
    art,
  }
}

// Returns a list of problems; empty means the sheet renders.
export function sheetIssues(sheet) {
  const out = []
  if (!BODY_MATERIALS.includes(sheet?.body)) out.push('body')
  if (typeof sheet?.cover !== 'boolean') out.push('cover')
  for (const k of ['coverColors', 'bodyColors'])
    if (!COLOR_KEYS.every(c => hex(sheet?.[k]?.[c]))) out.push(k)
  if (!DECORATIONS.includes(sheet?.decoration)) out.push('decoration')
  if (!hex(sheet?.accent)) out.push('accent')
  for (const k of ['vegetation', 'height']) if (!pct(sheet?.[k])) out.push(k)
  if (!Number.isInteger(sheet?.seed) || sheet.seed < 0 || sheet.seed > 4294967295) out.push('seed')
  return out
}

// Procedural definition (same shape as parsePlatformSpec) from a sheet.
export function specFromSheet(sheet) {
  if (sheetIssues(sheet).length) throw Error('Invalid platform sheet')
  const art = {...directionDefaults, ...sheet.art, stones: 0}
  for (const k of ART_FIELDS) art[k] = sheet[k]
  return {
    biomeId: 'forest', label: sheet.name.slice(0, 40), colors: palette(sheet.coverColors),
    proceduralParams: {...BIOME_MAP.forest.proceduralParams, seed: sheet.seed, art,
      layered: {body: sheet.body, bodyColors: palette(sheet.bodyColors), cover: sheet.cover}},
  }
}

// A new proposal with the user's locked fields carried over from the current sheet.
export function applyLocks(proposal, current, locks) {
  if (!current) return proposal
  const out = {...proposal, art: {...proposal.art}}
  for (const k of LOCKABLE) {
    if (!locks?.[k]) continue
    out[k] = typeof current[k] === 'object' ? {...current[k]} : current[k]
    if (k === 'decoration') out.accent = current.accent
  }
  return out
}
