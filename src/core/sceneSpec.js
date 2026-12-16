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
export const sceneFormat={type:'json_schema',name:'studio_scene',strict:true,schema:object({
  name,sky:choice('night','sunset','moonforest'),seed:integer(0,2147483647),perspective:choice('topdown','platforms'),
  startX:integer(0,47),startY:integer(0,23),layers:array(terrain,1,5),props:array(prop,1,10),
})}

export const sceneInstructions=[
  'Design a complete, playable pixel art game scene based on the user request. Use the language of the user for all names.',
  'The editable grid is 48 columns by 24 rows. Origin top left. Coordinates are cells. Keep x+w<=48 and y+h<=24.',
  'For topdown, the first layer fills the whole map as a walkable floor. Add separate layers for winding connected paths, water, cliffs or plazas. Use many joined boxes and ovals. Set blocks true for water and obstacles. Leave routes open from spawn.',
  'For fluorescent or bioluminescent forest platforms use moonforest, ancient trees (5x7), portal (4x5) and cascade (2x4 hanging below a ledge above water); leave room. For other platforms use night for a quiet dark navy backdrop unless sunset or scenery is requested. For woodland scenes use forest terrain and g-moss islands with grass and earth in one layer each, ocean pools over a g-dirt bed, g-stonebrick for clay blocks. For platforms design a side-scrolling route from left to right. Vary ground height between rows 17 and 21. Leave gaps for lakes, use ocean for water only, with a shallow solid bed underneath. Use stepped ledges 3-6 cells wide, 1-2 thick, rise at most 3 cells, horizontal gaps at most 3, clear headroom for jumps. Include a higher route and a distinct end landmark. Use broad prop boxes spanning the platforms, several trees, clusters of small details and custom sprites for requested features.',
  'Build every requested landscape feature as TERRAIN, never as props: lakes, rivers, ponds and the sea are an ocean layer; roads and paths are their own layer in the material the user names (dirt paths use g-dirt, sand use g-sand, stone use g-stonebrick). Use the materials the user names for floors. A path layer must use a different material from the floor under it, or it is invisible. In topdown, list water layers after the shore or ground layers around them.',
  'A prop box must have room for all its copies: w*h at least twice count times the footprint (for example 12 oaks of 3x4 need a box of about 288 cells, such as 24x12). Never put many copies in a box the size of one object.',
  'Choose a coherent palette per layer, border darkest, shadow dark, secondary midtone, primary main hue, highlight bright. Use 2-4 distinct layers and 4-8 prop types unless user requests otherwise.',
  'Each prop group also sets near: path (lamps, fences, trees or anything lining roads), water (shore details, reeds, docks), edge (a border of trees framing the map) or any. In topdown the engine places the copies itself, near what you asked, spreading them out and never on paths or water, so give the count you want and a box around the intended area.',
  'Each prop design is reused count times inside its box. For one object specify top-left x,y. Oak/fir occupy 3x4, inn/farm 5x4, lamp 1x2, fence 2x1, grass/crop 1x1. On side-view platforms instead fir is 4x6, lamp 2x3, rock 2x1. Put landmarks first, scatter smaller objects last. Use boxes to frame terrain without blocking paths.',
  'Each prop palette has 4 colors from outline to highlight. For mushrooms, crystals, flowers, bushes and fallen logs ALWAYS use mushroom, crystal, flowers, bush and log respectively. Each is 1x1. Set the third palette color to the accent (cap, gem or petals). Use the named designs for all variations, even luminous or enchanted ones. Keep the entire plan compact, at most 24 regions in total and at most two custom sprites. Only for items without a named design draw a custom original 16x16 pixel sprite as 16 strings of exactly 16 characters, dot transparent and digits 1-4 indexing the palette. Keep at least 36 transparent pixels, a distinct outline, shadows and highlights. These sprites occupy one cell. Prefer built-in designs where suitable.',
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
  if(!matches(sceneFormat.schema,{sky:'sunset',...full}))throw Error('Invalid scene')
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
