import {woodlandKeys} from './sceneProps.js'
import {BIOME_MAP} from '../constants/biomes.js'
import {paletteFormat,parseArtJSON} from './artSpec.js'

const object=properties=>({type:'object',additionalProperties:false,required:Object.keys(properties),properties})
const array=(items,minItems,maxItems)=>({type:'array',items,minItems,maxItems})
const integer=(minimum,maximum)=>({type:'integer',minimum,maximum})
const choice=(...values)=>({type:'string',enum:values})
const name={type:'string',pattern:'^.{1,54}$'}
const color={type:'string',pattern:'^#[0-9a-fA-F]{6}$'}
const area={x:integer(0,47),y:integer(0,23),w:integer(1,48),h:integer(1,24)}
const terrain=object({
  name,biome:choice(...Object.keys(BIOME_MAP)),colors:paletteFormat.schema.properties.colors,
  blocks: {type:'boolean'},regions:array(object({shape:choice('box','oval'),...area}),1,16),
})
const prop=object({
  name,design:{anyOf:[choice('oak','fir','farm','inn','fence','lamp','crop','grass','rock','portal','ancient','cascade',...woodlandKeys),
    array({type:'string',pattern:'^[.1234]{16}$'},16,16)]},
  palette:array(color,4,4),count:integer(1,40),...area,
  // Where the engine should look for room: it places the copies itself.
  near:choice('any','path','water','edge'),
})
// The studio focuses on 2D side-scrolling platformers: the model may only
// propose platform levels. Saved top-down plans still validate (savedScene).
const sceneFields=perspective=>({
  name,sky:choice('night','sunset','moonforest'),seed:integer(0,2147483647),perspective,
  startX:integer(0,47),startY:integer(0,23),layers:array(terrain,1,5),props:array(prop,1,10),
})
export const sceneFormat={type:'json_schema',name:'studio_scene',strict:true,schema:object(sceneFields(choice('platforms')))}
const savedScene=object(sceneFields(choice('topdown','platforms')))

export const sceneInstructions=[
  'Design a complete, playable 2D side-scrolling platformer level in pixel art from the user request. The camera looks from the side: gravity pulls down, the player runs and jumps. Use the language of the user for all names.',
  'The grid is 48 columns by 24 rows, origin top left, coordinates in cells, x+w<=48 and y+h<=24. Row 23 is the bottom.',
  'Route: start on solid ground at the left (startX 1-5) and finish at a distinct end landmark (portal or ancient) standing on reachable ground at the right (x>=38). Vary ground height between rows 17 and 21. Jumps: rises of at most 3 cells, horizontal gaps of at most 3 cells, at least 3 empty rows of headroom above every surface you can stand on. Add floating ledges 3-6 cells wide and 1-2 thick, stepped climbs, a higher optional route, and pits or pools as obstacles.',
  'Terrain layers: the main ground first (forest, g-grass, grassland or g-moss for grassy tops; g-dirt or g-stonebrick for earth, rock or clay blocks; cave for caves). Water is an ocean layer at the surface with an open gap above it and a shallow solid bed below, never buried under ground. Build every requested landscape feature as terrain, never as props.',
  'Backdrops: moonforest for fluorescent, bioluminescent or magical night forests (with ancient trees 5x7, portal 4x5 and cascade 2x4 hanging below a ledge above water); sunset when sunset or scenery is requested; otherwise night.',
  'Choose a coherent palette per layer: border darkest, shadow dark, secondary midtone, primary main hue, highlight bright. Use 2-4 layers and 4-8 prop types unless the user asks otherwise.',
  'Props stand on surfaces; the engine finds the exact cells, so give a box around the intended area and the count you want (a box must have room: about twice count times the footprint). Set near to water for shore details, otherwise any. Side-view sizes: fir 4x6, ancient 5x7, portal 4x5, lamp 2x3, rock 2x1; small details 1x1. Put landmarks first and scatter small details last. Never block the route.',
  'Each prop palette has 4 colors from outline to highlight. For mushrooms, crystals, flowers, bushes and fallen logs ALWAYS use mushroom, crystal, flowers, bush and log, each 1x1, with the third palette color as the accent (cap, gem or petals), even for luminous or enchanted variants. Keep the plan compact: at most 24 regions and at most two custom sprites. Only for items without a named design draw a custom original 16x16 sprite as 16 strings of exactly 16 characters, dot transparent and digits 1-4 indexing the palette, with at least 36 transparent pixels, a distinct outline, shadows and highlights.',
].join(' ')

export function matches(schema,value){
  if(schema.anyOf)return schema.anyOf.some(item=>matches(item,value))
  switch(schema.type){
    case 'object':return !!value&&typeof value==='object'&&!Array.isArray(value)&&
      Object.keys(value).length===schema.required.length&&schema.required.every(k=>Object.hasOwn(value,k)&&matches(schema.properties[k],value[k]))
    case 'array':return Array.isArray(value)&&value.length>=schema.minItems&&value.length<=schema.maxItems&&value.every(v=>matches(schema.items,v))
    case 'integer':return Number.isInteger(value)&&value>=schema.minimum&&value<=schema.maximum
    case 'boolean':return typeof value==='boolean'
    case 'string':return typeof value==='string'&&!!value.trim()&&!value.includes('\0')&&
      (schema.enum?schema.enum.includes(value):new RegExp(schema.pattern,'u').test(value))
    default:return false
  }
}

// Plans saved before `near` existed stay valid.
const withDefaults=plan=>plan&&Array.isArray(plan.props)?{...plan,props:plan.props.map(p=>p&&typeof p==='object'&&!('near' in p)?{...p,near:'any'}:p)}:plan

export function validateScene(plan){
  const full=withDefaults(plan)
  if(!matches(savedScene,{sky:'sunset',...full}))throw Error('Invalid scene')
  return full
}

// Retry by editing: the previous plan travels separately from the user prompt
// (it can be larger than the prompt limit) and the model is asked for minimal changes.
export function editPrompt(prompt,previous){
  if(previous===undefined)return prompt
  validateScene(previous)
  return prompt+'\n\nPREVIOUS PLAN (JSON). Return the same plan edited with the MINIMAL changes that fix the problems listed above. Keep every other layer, region, prop, name and palette exactly as it is:\n'+JSON.stringify(previous)
}

export function parseScene(text){
  try{return validateScene(parseArtJSON(text))}catch{throw Error('Invalid scene')}
}
