import {BIOME_MAP} from '../constants/biomes.js'
const keys=['primary','secondary','border','highlight','shadow']

export const instructions='Design a pixel art tile palette. Return only JSON with biomeId from '+Object.keys(BIOME_MAP).join(', ')+
  ', seed (integer 0..4294967295), colors (object with primary, secondary, border, highlight, shadow as #RRGGBB). Pick coherent hue-shifted ramps and distinct light and shadow.'

export function parseSpec(raw){
  const spec=JSON.parse(raw)
  const id=spec?.biomeId
  if(typeof id!=='string'||!Object.hasOwn(BIOME_MAP,id)||!Number.isInteger(spec.seed)||spec.seed<0||spec.seed>4294967295||
    !keys.every(k=>typeof spec.colors?.[k]==='string'&&/^#[a-f0-9]{6}$/i.test(spec.colors[k])))throw Error('Invalid GPT palette')
  return {biomeId:id,colors:Object.fromEntries(keys.map(k=>[k,spec.colors[k]])),
    proceduralParams:{...BIOME_MAP[id].proceduralParams,seed:spec.seed}}
}
