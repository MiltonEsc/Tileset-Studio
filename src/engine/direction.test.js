import test from 'node:test'
import assert from 'node:assert/strict'
import {artTiles} from './materials.js'
import {variantAtlas,visualIndex} from '../core/tileVariants.js'
import {directionDefaults} from '../core/direction.js'
import {tilesFromDefinition} from '../core/tilesetDefinition.js'

globalThis.ImageData=class{
  constructor(data,width,height){Object.assign(this,{data,width,height})}
}
const art={...directionDefaults,decoration:'flowers',density:100,variation:100}
for(const size of [16,32,64])test('Structural atlas at '+size+' px protects every perimeter and respects the palette',()=>{
  for(const [budget,material] of [[8,'grass'],[16,'stone'],[24,'dirt'],[32,'grass']]){
    const tiles=artTiles(material,size,86,0,{platform:true,art:{...art,budget}})
    const source={tiles,tileSize:size}
    const atlas=variantAtlas(source)
    assert.equal(atlas,variantAtlas(source))
    assert.equal(atlas.tiles.length,192)
    const colors=new Set()
    atlas.tiles.forEach((tile,id)=>{
      const pixels=new Uint32Array(tile.data.buffer)
      const original=id>=48&&new Uint32Array(tiles[atlas.origins[id-48]].data.buffer)
      pixels.forEach((p,i)=>{
        if(p)colors.add(p)
        if(original&&(i<size||i>=pixels.length-size||i%size===0||i%size===size-1))assert.equal(p,original[i])
      })
    })
    assert.ok(colors.size<=budget)
    assert.equal(visualIndex(atlas,47,47,3,2),47)
    assert.ok(visualIndex(atlas,47,-1,3,2)>47)
    assert.notDeepEqual(tiles[47].data,atlas.tiles.at(-1).data)
  }
})
test('Directions survive serialization, preserve manual overrides and support disabling variation',()=>{
  const def={mode:'procedural',biomeId:'forest',proceduralParams:{art,seed:86}}
  const tiles=tilesFromDefinition(def,16)
  assert.deepEqual(tiles,tilesFromDefinition(JSON.parse(JSON.stringify(def)),16))
  const atlas=variantAtlas({tiles,frames:[tiles],overrides:{47:true},tileSize:16})
  assert.equal(atlas.frames[0].length,atlas.tiles.length)
  assert.equal(atlas.resolve(47,1,1),47)
  const fixed=artTiles('grass',16,86,0,{art:{...art,variation:0}})
  assert.equal(variantAtlas({tiles:fixed,tileSize:16},true).tiles.length,48)
  assert.deepEqual(artTiles('grass',16),artTiles('grass',16,4242,0,{platform:true,art:{version:99}}))
})
test('Material controls alter rendered pixels',()=>{
  for(const [material,patch] of [['stone',{light:'right'}],['stone',{rockSize:10}],['grass',{roots:0}],
    ['grass',{height:0}],['grass',{vegetation:0}],['dirt',{stones:100}],['grass',{density:0}],
    ['grass',{decoration:'mushrooms'}],['grass',{decoration:'crystals'}]]){
    const draw=opts=>artTiles(material,32,86,0,{art:{...art,...opts}}).map(t=>Buffer.from(t.data))
    const changed=draw(patch)
    assert.ok(draw({}).some((b,i)=>!b.equals(changed[i])),JSON.stringify(patch))
  }
})

test('directed structural variants avoid equal cardinal neighbours at 50 percent and above',()=>{
  for(const variation of [50,85,100]){
    const tiles=artTiles('grass',16,42,0,{art:{...art,variation}})
    const {resolve}=variantAtlas({tiles,tileSize:16})
    for(const id of [1,17,47])for(let x=0;x<48;x++)for(let y=0;y<24;y++){
      const slot=resolve(id,x,y)
      assert.notEqual(slot,resolve(id,x+1,y))
      assert.notEqual(slot,resolve(id,x,y+1))
    }
  }
})
