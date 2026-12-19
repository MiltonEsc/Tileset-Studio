// "Surprise me" prompts for the AI tileset panels. Pure and local: no API call,
// so it costs no quota. Every material only combines with details that belong to
// it (no frozen lava or sandy moss) and uses plain material words the texture
// prompt already handles well.
const pick = (list, rng) => list[Math.floor(rng() * list.length) % list.length]

const GROUNDS = [
  { base: 'mossy cobblestone floor', details: ['with deep mortar gaps', 'with small ferns between the stones', 'with chipped and worn stones'] },
  { base: 'cracked dry earth', details: ['with fine deep cracks', 'with scattered pebbles', 'with dry curled roots'] },
  { base: 'dark cave rock', details: ['with patches of frost', 'with tiny blue crystals', 'with damp moss in the cracks'] },
  { base: 'packed brown dirt', details: ['with small stones and thin roots', 'with soft footprints and pebbles', 'with scattered fallen leaves'] },
  { base: 'sun-baked sandstone', details: ['with wind-carved ripples', 'with hairline cracks', 'with sparse tufts of dry grass'] },
  { base: 'fresh snow', details: ['with soft blue drifts', 'with sparkling ice crystals', 'with small animal tracks'] },
  { base: 'black volcanic basalt', details: ['with glowing lava veins', 'with grey ash dust', 'with sharp cooled ridges'] },
  { base: 'wet swamp mud', details: ['with shallow puddles', 'with tangled roots', 'with green algae patches'] },
  { base: 'lush meadow grass', details: ['with tiny white flowers', 'with layered blade tufts', 'with a few clover leaves'] },
  { base: 'red clay soil', details: ['with smooth cracks', 'with small round pebbles', 'with dried grass fibers'] },
  { base: 'ancient castle flagstones', details: ['with worn edges and moss', 'with fine hairline cracks', 'with faded carved lines'] },
  { base: 'frozen ice sheet', details: ['with trapped air bubbles', 'with white frost cracks', 'with soft cyan reflections'] },
]
const TONES = ['warm earthy tones', 'cool muted tones', 'rich saturated colors', 'soft faded colors', 'high contrast between light and shadow']

const PLATFORMS = [
  { body: ['rich brown soil with small stones and roots', 'dark packed earth with pebbles and worms'], cover: ['lush green grass', 'thick moss and small flowers'] },
  { body: ['dark purple cave rock with embedded glowing blue crystals', 'deep violet stone with amethyst veins'], cover: ['a thin layer of glowing crystal dust', 'dripping cyan moss'] },
  { body: ['cold grey stone with frost', 'blue-grey rock with frozen cracks'], cover: ['thick snow and hanging icicles', 'a smooth cap of fresh snow'] },
  { body: ['layered orange sandstone', 'sun-bleached red rock with deep bands'], cover: ['golden sand and dry grass', 'cracked dry earth and small cacti'] },
  { body: ['black volcanic basalt with glowing lava cracks', 'charred dark rock with ember veins'], cover: ['grey ash', 'crusty cooled lava'] },
  { body: ['old grey castle stone bricks', 'weathered dark brick with chipped corners'], cover: ['moss and creeping vines', 'a layer of dust and small weeds'] },
]

// kind: 'texture' (one uniform ground) or 'platform' (body + top cover).
export function surprisePrompt(kind = 'texture', rng = Math.random) {
  if (kind === 'platform') {
    const set = pick(PLATFORMS, rng)
    return `${pick(set.body, rng)}, topped with ${pick(set.cover, rng)}`
  }
  const ground = pick(GROUNDS, rng)
  return `${ground.base} ${pick(ground.details, rng)}, ${pick(TONES, rng)}`
}
