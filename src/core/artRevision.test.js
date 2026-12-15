import test from 'node:test'
import assert from 'node:assert/strict'
import {revisionPrompt,revise,revisionDiff} from './artRevision.js'
import {revisionFormat} from './artSpec.js'
import {BIOME_MAP} from '../constants/biomes.js'

const base={biomeId:'forest',name:'Private',savedId:'ab',colors:BIOME_MAP.forest.colors,
  proceduralParams:{seed:77,edgeWidth:4,patternFn:'grass'},overrides:{1:'secret'}}
const blank=group=>Object.fromEntries(revisionFormat.schema.properties[group].required.map(k=>[k,null]))
const raw=(colors={},art={})=>JSON.stringify({colors:{...blank('colors'),...colors},art:{...blank('art'),...art}})

test('revision request limits context and never includes project data',()=>{
  const text=revisionPrompt(base,' Night ',['a','b','c','d'],true)
  const ctx=JSON.parse(text)
  assert.deepEqual(ctx.previous,['b','c','d'])
  assert.equal(ctx.request,'Night')
  assert.deepEqual(ctx.editable.art,[])
  assert.deepEqual(Object.keys(ctx.current),['biomeId','colors','art'])
  assert.doesNotMatch(text,/Private|secret|seed|savedId|overrides|edgeWidth/)
})

test('recoloring preserves geometry even if the model suggests extra settings',()=>{
  const next=revise(base,raw({primary:'#141859'},{roots:0}),true)
  assert.equal(next.proceduralParams,base.proceduralParams)
  assert.equal(next.overrides,base.overrides)
  assert.deepEqual(revisionDiff(base,next),[['primary',base.colors.primary,'#141859']])
  assert.equal(revise(base,raw()),base)
})

test('follow-ups keep earlier edits, unrelated settings and identifiers',()=>{
  const first=revise(base,'```json\n'+raw({shadow:'#552244'},{height:94})+'\n```')
  const next=revise(first,raw({},{stones:0,decoration:'crystals'}))
  assert.equal(next.colors.shadow,'#552244')
  assert.equal(next.proceduralParams.art.height,94)
  assert.equal(next.proceduralParams.art.stones,0)
  assert.equal(next.proceduralParams.seed,77)
  assert.equal(next.proceduralParams.edgeWidth,4)
  assert.equal(next.savedId,base.savedId)
  assert.equal(base.proceduralParams.art,undefined)
  const stone={...base,biomeId:'g-stone',proceduralParams:{patternFn:'stone'}}
  assert.equal(revise(stone,raw({},{vegetation:75})),stone)
})

test('rejects partial, malformed, unexpected and out-of-range changes',()=>{
  for(const response of ['bad','{}',raw({highlight:'bad'}),raw({seed:99}),raw({},{stones:101}),
    raw({},{height:false}),raw({},{budget:15}),raw({},{light:'top'}),raw({},{version:2}),
    JSON.stringify({...JSON.parse(raw()),biomeId:'lava'})])
    assert.throws(()=>revise(base,response),/Invalid revision/)
})
