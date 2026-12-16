// Second, cheap model call: does the plan contain what the description asked
// for? Shared by the client (prompt + parsing) and the server (schema).
const str = max => ({ type: 'string', pattern: `^.{1,${max}}$` })
export const critiqueFormat = { type: 'json_schema', name: 'plan_critique', strict: true, schema: {
  type: 'object', additionalProperties: false, required: ['requested', 'missing'],
  // Enumerating the request first makes omissions (a dropped landmark) visible.
  properties: { requested: { type: 'array', maxItems: 20, items: str(80) }, missing: { type: 'array', maxItems: 8, items: {
    type: 'object', additionalProperties: false, required: ['element', 'problem'],
    properties: { element: str(60), problem: str(200) } } } },
} }

export const critiqueInstructions = [
  'You review a 2D game level plan against the user request that produced it. The plan is a compact JSON summary:',
  'perspective, sky, terrain layers (biome = material, ocean = water, area in cells) and prop groups (design, requested and actually placed counts).',
  'Design glossary: portal = magic portal or gate; ancient = huge ancient tree (NOT a portal); cascade = waterfall; inn and farm = houses; oak and fir = trees; lamp = street lamp; crystal, mushroom, flowers, grass, bush, log, rock, fence, crop = small details. Biomes: ocean = water; g-sand = sand; g-dirt = dirt; g-stonebrick = clay or stone blocks; forest, g-grass, grassland, g-moss = grass. A request is only met by the matching design or biome.',
  'Each prop group lists the x cells of its copies; the map is width cells wide. In a side-scroller "at the end" or "to the right" means a large x.',
  'First fill "requested" with every concrete element the user explicitly asked for, one per entry (each landmark, object type, terrain or water feature, material, route feature).',
  'Then check each one against the plan and put in "missing" ONLY those that are absent or represented the wrong way',
  '(for example a requested portal or landmark with no prop, water or paths drawn as props instead of terrain, the wrong material).',
  'Do NOT report counts: placement shortfalls are checked separately. Do not ask to merge, split or rename entries. Do not report things that are present just to ask for verification.',
  'Ignore style, exact positions, colors and anything the user did not request. If everything requested is present, "missing" is empty.',
  'Write element and problem in the language of the request, short and concrete, phrased as an instruction to fix the plan.',
].join(' ')

export function planSummary(plan, bundle) {
  const placed = {}
  for (const p of bundle?.level?.placed_props || []) placed[p.assetId] = (placed[p.assetId] || 0) + 1
  const cells = l => l.regions.reduce((s, r) => s + r.w * r.h, 0)
  return {
    perspective: plan.perspective, sky: plan.sky, width: bundle?.level?.width,
    layers: plan.layers.map(l => ({ name: l.name, biome: l.biome, blocks: l.blocks, area: cells(l) })),
    // Grouped by design: several entries of one design are fine and must not read as an error.
    props: Object.values(plan.props.reduce((acc, p, i) => {
      const design = Array.isArray(p.design) ? 'custom sprite' : p.design
      const key = design === 'custom sprite' ? 'custom:' + p.name : design
      const g = acc[key] ||= { design, names: [], placed: 0, x: [] }
      g.names.push(p.name); g.placed += placed[i] || 0
      for (const q of bundle?.level?.placed_props || []) if (q.assetId === i && g.x.length < 6) g.x.push(q.x)
      return acc
    }, {})),
  }
}

// A rendered level image the critic can look at (base64 PNG, at most 1024 px a side).
export function validLevelPng(png) {
  if (typeof png !== 'string' || png.length > 3000000 || !/^iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(png)) return false
  const bytes = Uint8Array.from(atob(png.slice(0, 64)), c => c.charCodeAt(0))
  const v = new DataView(bytes.buffer)
  return [v.getUint32(16), v.getUint32(20)].every(n => n >= 1 && n <= 1024)
}

export function critiqueInput(prompt, image) {
  if (image === undefined) return prompt
  return [{ role: 'user', content: [
    { type: 'input_text', text: prompt + '\n\nThe attached image is the level as rendered by the engine. Judge what is visible in it: an element counts only if you can see it, drawn the way the user asked (water as water, houses as houses, paths as visible paths).' },
    { type: 'input_image', detail: 'high', image_url: 'data:image/png;base64,' + image }] }]
}

export const critiquePrompt = (description, plan, bundle) =>
  JSON.stringify({ request: description.slice(0, 3000), plan: planSummary(plan, bundle) })

export function parseCritique(text) {
  const data = JSON.parse(text)
  if (!Array.isArray(data?.missing)) throw Error('Invalid critique')
  return data.missing.filter(m => typeof m?.element === 'string' && typeof m?.problem === 'string').slice(0, 8)
}
