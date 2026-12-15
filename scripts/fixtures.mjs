import {generatePlatforms} from '../src/core/levelGenerator.js'
import {writeFileSync} from 'node:fs'
const grid=generatePlatforms(48,24,{seed:4242})
const encode=a=>Buffer.from(a).toString('base64')
for(const kind of ['autotile','manual','animation','objects']){
  const definition={mode:'procedural',biomeId:'g-dirt',animationFrames:kind==='animation'?3:1}
  const layer={id:'ground',name:'Terrain',kind:kind==='manual'?kind:'autotile',tileset:{name:'Tierra',tileSize:32,definition},gridB64:encode(grid),manualTilesB64:encode(grid.map(x=>kind==='manual'?x*12:0))}
  writeFileSync('docs/fixtures/'+kind+'.json',JSON.stringify({name:'Demo',width:48,height:24,tile_size:32,layers:[layer],placed_props:kind==='objects'?[{id:'tree',assetId:'sample',x:2,y:3}]:[],seamless_edges:false},null,2))
}
