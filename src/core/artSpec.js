import {directionSchema,readDirection} from './direction.js'
import {BIOME_MAP} from '../constants/biomes.js'
const keys=['primary','secondary','border','highlight','shadow']

export const instructions='Design a pixel art tile palette. Return only JSON with biomeId from '+Object.keys(BIOME_MAP).join(', ')+
  ', seed (integer 0..4294967295), colors (object with primary, secondary, border, highlight, shadow as #RRGGBB). Pick coherent hue-shifted ramps and distinct light and shadow. '+
  'Direct the local pixel renderer using art. Use forest for side-view turf with roots, g-grass for overhead grass, g-stone for rock. '+
  'All percentage fields are integers 0..100. vegetation and height control blades, roots control root clusters, stones control embedded stones, rockSize controls boulder size, intensity controls light contrast, density controls decoration frequency, variation controls nonrepeating shapes. Use 0 for explicitly absent features. Choose left or right light, a palette budget of 8,16,24 or 32, decoration none, flowers, mushrooms or crystals and accent #RRGGBB.'

export const paletteFormat={
  type:'json_schema',name:'tileset_palette',strict:true,
  schema:{
    type:'object',additionalProperties:false,required:['biomeId','seed','colors','art'],
    properties:{
      art:directionSchema,
      biomeId:{type:'string',enum:Object.keys(BIOME_MAP)},
      seed:{type:'integer',minimum:0,maximum:4294967295},
      colors:{type:'object',additionalProperties:false,required:keys,
        properties:Object.fromEntries(keys.map(k=>[k,{type:'string',pattern:'^#[a-fA-F0-9]{6}$'}]))}
    }
  }
}

// Side-view platform design (the editor's focus): a Forest-style surface cover
// over a body material, both with their own 5-colour palette.
import {BODY_MATERIALS} from '../constants/platformMaterials.js'
const swatches={type:'object',additionalProperties:false,required:keys,
  properties:Object.fromEntries(keys.map(k=>[k,{type:'string',pattern:'^#[a-fA-F0-9]{6}$'}]))}
export const platformFormat={
  type:'json_schema',name:'platform_tileset',strict:true,
  schema:{type:'object',additionalProperties:false,required:['name','cover','coverColors','body','bodyColors','seed','art'],
    properties:{
      name:{type:'string',pattern:'^.{1,40}$'},
      cover:{type:'boolean'},
      coverColors:swatches,
      body:{type:'string',enum:BODY_MATERIALS},
      bodyColors:swatches,
      seed:{type:'integer',minimum:0,maximum:4294967295},
      art:directionSchema,
    }},
}
export const platformInstructions=[
  'Design a side-view 2D platformer terrain tileset in clean classic 16-bit pixel art (like a bright grassy forest platform over brown earth).',
  'Return only JSON. cover: true when the ground has something growing or lying on top (grass, moss, snow, sand, ash, crystals), false for bare rock or bricks.',
  'coverColors: the 5-colour palette of that top cover (primary main hue, secondary slightly darker, border darkest outline, highlight brightest, shadow dark). Covers are bright and saturated: grass lime-to-green, snow white-to-ice-blue, sand gold, moss teal-green, ash grey, crystals vivid.',
  'body: the ground material under it, one of '+BODY_MATERIALS.join(', ')+' (dirt = earth with buried stones, brick = masonry, cobble = rounded stones, stone = rock slabs, sand/sandpebble = desert layers, snow/ice = frozen, lava = dark rock with glowing veins). bodyColors: its 5-colour palette, clearly darker and less saturated than the cover so the top edge pops.',
  'art: integers 0..100. vegetation and height shape the cover blades (snow and sand: low vegetation 15-35 and height 40-60; grass: vegetation 70-95, height 80-100), roots only for grass over dirt, stones 0, intensity 55-75, density 20-45, variation 60-90, light left, budget 16. decoration: flowers, mushrooms or crystals when the user asks for them or they fit, else none; accent is their colour.',
  'name: a short name in the language of the user.',
].join(' ')

export function parsePlatformSpec(raw){
  const spec=parseArtJSON(raw)
  const art=readDirection(spec?.art)
  const ok=c=>keys.every(k=>typeof c?.[k]==='string'&&/^#[a-f0-9]{6}$/i.test(c[k]))
  if(!art||!ok(spec.coverColors)||!ok(spec.bodyColors)||!BODY_MATERIALS.includes(spec.body)||typeof spec.cover!=='boolean'||
    !Number.isInteger(spec.seed)||spec.seed<0||spec.seed>4294967295)throw Error('Invalid GPT palette')
  const pick=c=>Object.fromEntries(keys.map(k=>[k,c[k]]))
  // Rendered by the 'forest' side-view base with a layered body.
  return {biomeId:'forest',label:typeof spec.name==='string'?spec.name.slice(0,40):'',colors:pick(spec.coverColors),
    proceduralParams:{...BIOME_MAP.forest.proceduralParams,seed:spec.seed,art:{...art,stones:0},
      layered:{body:spec.body,bodyColors:pick(spec.bodyColors),cover:spec.cover}}}
}

export function parseArtJSON(raw){
  const text=typeof raw==='string'?raw.trim():''
  const block=text.match(/^\x60{3}(?:json)?\s*([\s\S]*?)\s*\x60{3}$/i)
  let spec
  try{spec=JSON.parse(block?.[1]??text)}
  catch{throw Error('Invalid GPT palette')}
  return spec
}

export function parseSpec(raw){
  const spec=parseArtJSON(raw)
  const id=spec?.biomeId
  const art=readDirection(spec?.art)
  if(spec?.art!==undefined&&!art)throw Error('Invalid GPT palette')
  if(typeof id!=='string'||!Object.hasOwn(BIOME_MAP,id)||!Number.isInteger(spec.seed)||spec.seed<0||spec.seed>4294967295||
    !keys.every(k=>typeof spec.colors?.[k]==='string'&&/^#[a-f0-9]{6}$/i.test(spec.colors[k])))throw Error('Invalid GPT palette')
  return {biomeId:id,colors:Object.fromEntries(keys.map(k=>[k,spec.colors[k]])),
    proceduralParams:{...BIOME_MAP[id].proceduralParams,seed:spec.seed,...(art?{art}:{})}}
}

// The revision response never carries a seed, project identity or bitmap.
// Null means that the client must keep that field exactly as it was.
function nullableFields(group){
  const properties=Object.fromEntries(Object.entries(group.properties).map(
    ([key,field])=>[key,{anyOf:[field,{type:'null'}]}]))
  return {...group,properties}
}
export const revisionFormat={
  type:'json_schema',name:'tileset_revision',strict:true,
  schema:{type:'object',additionalProperties:false,required:['colors','art'],properties:{
    colors:nullableFields(paletteFormat.schema.properties.colors),
    art:nullableFields(directionSchema),
  }},
}

export const revisionInstructions=[
  'Edit the supplied procedural pixel-art settings. Return only the structured changes.',
  'The current settings include the latest draft. Earlier requests provide context. Follow the latest request.',
  'Use null for EVERY unchanged or unsupported property. If impossible, return all null.',
  'Keep geometry for recoloring or night scenes. Use coherent hue-shifted hex colors and retain readable value contrast.',
  'For grass use vegetation and height. For soil use roots, stones and rockSize. Intensity sets contrast.',
  'Density controls decorative accents. For new decorations set a nonzero density. Variation changes the spatial distribution.',
  'Only change fields listed in editable. Never infer a different biome or seed.',
].join(' ')
