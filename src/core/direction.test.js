import test from 'node:test'
import assert from 'node:assert/strict'
import {parseSpec,paletteFormat} from './artSpec.js'
import {directionDefaults} from './direction.js'
import {BIOME_MAP} from '../constants/biomes.js'

test('GPT direction contract, legacy palettes and invalid values',()=>{
  const {version,...art}=directionDefaults
  const schema=paletteFormat.schema.properties.art
  assert.deepEqual(schema.required.sort(),Object.keys(art).sort())
  const raw={biomeId:'forest',colors:BIOME_MAP.forest.colors,seed:4242}
  const parse=art=>parseSpec(JSON.stringify({...raw,art})).proceduralParams
  assert.deepEqual(parse(art).art,directionDefaults)
  assert.equal(parse().art,undefined)
  for(const patch of [{budget:9},{density:101},{roots:-1},{height:1.2},{light:'north'},
    {decoration:'tree'},{accent:'#fff'},{stones:undefined},{version:2}]){
    assert.throws(()=>parse({...art,...patch}),/Invalid GPT palette/)
  }
})
