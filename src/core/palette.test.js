import test from 'node:test'
import assert from 'node:assert/strict'
import { palettes,recolor } from './palette.js'
import { sceneProject } from './scenes.js'
import { readLevelLayers } from './materialGrid.js'
import { propByKey } from './profileArt.js'

test('quantization preserves alpha, source data and exact palette membership',()=>{
  const bytes=Uint8ClampedArray.of(14,28,21,0,220,14,62,123,255,102,29,255)
  const original=bytes.slice()
  for(const palette of Object.values(palettes)){
    const result=recolor(bytes,palette)
    for(let i=0;i<bytes.length;i+=4){
      assert.equal(result[i+3],bytes[i+3])
      if(result[i+3]) assert.ok(palette.includes('#'+Buffer.from(result.slice(i,i+3)).toString('hex')))
    }
    assert.deepEqual(bytes,original)
  }
})

for(const id of ['rural','retro','forest']) test(id+' embeds reproducible terrain and known object references',()=>{
  const row=sceneProject(id,16,4242)
  assert.deepEqual(row,sceneProject(id,16,4242))
  const layer=readLevelLayers(JSON.parse(JSON.stringify(row)))[0]
  assert.equal(layer.tileset.profile.perspective,'topdown')
  assert.ok(layer.grid.includes(4))
  for(const p of row.placed_props) {
    const a=propByKey[p.assetId]
    assert.ok(a && p.x>=0 && p.y>=0 && p.x+a.cols<=row.width && p.y+a.rows<=row.height)
  }
})
