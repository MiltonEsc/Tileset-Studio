import {BIOME_MAP} from '../constants/biomes.js'
import {directionDefaults,readDirection} from './direction.js'
import {parseArtJSON,revisionFormat} from './artSpec.js'

const groups=revisionFormat.schema.properties
const colors=groups.colors.required
const controls=groups.art.required
const extract=(data,keys)=>Object.fromEntries(keys.map(k=>[k,data[k]]))

function allowed(base){
  const type=base.proceduralParams.patternFn||BIOME_MAP[base.biomeId]?.proceduralParams.patternFn
  const soil=['dirt','mud','gravel','ash'].includes(type)||base.biomeId==='forest'
  return controls.filter(k=>{
    if(k==='vegetation'||k==='height')return type==='grass'
    if(k==='roots')return type==='dirt'||base.biomeId==='forest'
    if(k==='stones')return soil
    if(k==='rockSize')return soil||['stone','cobble'].includes(type)
    return true
  })
}

export function revisionPrompt(base,request,previous=[],onlyColors=false){
  const art=readDirection(base.proceduralParams.art)||directionDefaults
  return JSON.stringify({
    current:{biomeId:base.biomeId,colors:extract(base.colors,colors),art:extract(art,controls)},
    editable:{colors,art:onlyColors?[]:allowed(base)},
    previous:previous.slice(-3).map(text=>text.slice(0,400)),
    request:request.trim().slice(0,1200),
  })
}

function exact(obj,keys){
  return obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k))
}

export function revise(base,raw,onlyColors=false){
  const invalid=()=>{throw Error('Invalid revision')}
  let patch
  try{patch=parseArtJSON(raw)}catch{invalid()}
  if(!exact(patch,['colors','art'])||!exact(patch.colors,colors)||!exact(patch.art,controls))invalid()
  const nextColors={...base.colors}
  for(const k of colors){
    const value=patch.colors[k]
    if(value===null)continue
    if(typeof value!=='string'||!/^#[0-9a-f]{6}$/i.test(value))invalid()
    if(value.toLowerCase()!==nextColors[k].toLowerCase())nextColors[k]=value
  }
  const params=base.proceduralParams
  const prior=readDirection(params.art)||directionDefaults
  const proposed={...prior}
  for(const k of controls)if(patch.art[k]!==null)proposed[k]=patch.art[k]
  if(!readDirection(proposed))invalid()
  const art={...prior}
  if(!onlyColors)for(const k of allowed(base))art[k]=proposed[k]
  const changed=controls.some(k=>art[k]!==prior[k])
  if(!changed&&!colors.some(k=>nextColors[k]!==base.colors[k]))return base
  return {...base,colors:nextColors,proceduralParams:changed?{...params,art}:params}
}

export function revisionDiff(base,next){
  const from=readDirection(base.proceduralParams.art)||directionDefaults
  const to=readDirection(next.proceduralParams.art)||directionDefaults
  return [...colors.map(k=>[k,base.colors[k],next.colors[k]]),...controls.map(k=>[k,from[k],to[k]])]
    .filter(([,a,b])=>a!==b)
}
