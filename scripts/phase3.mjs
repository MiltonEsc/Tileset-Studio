import {compareTerrain} from './compareTerrain.mjs'
import {chromium} from 'playwright'
import fs from 'node:fs'
const browser=await chromium.launch()
try{
  const page=await browser.newPage()
  await page.goto('http://127.0.0.1:3000/art-lab.html')
  const before=process.argv[2]==='before'
  const phase4=process.argv.includes('--phase4')
  const dir=phase4?'docs/art-engine/phase4-':'docs/art-engine/phase3-'
  for(const s of [16,32,64]){
    const file=dir+'before'+s+'.png'
    const result=await page.evaluate(async ({s,legacy})=>{
      const {computeIndexMap}=await import('/src/core/autotile.js')
      const {tilesFromDefinition}=await import('/src/core/tilesetDefinition.js')
      const {bakeMaterials,materialTile}=await import('/src/core/materialArt.js')
      const {MATERIAL_KEY}=await import('/src/core/materialRules.js')
      const atlas={tileSize:s,tiles:tilesFromDefinition({mode:'procedural',biomeId:'g-stone',proceduralParams:{seed:4242}},s)}
      const w=20,h=10
      const rows=['11111111111111111111','11111111111222221111','11112222222222221111',
        '11222222222222222211','22222222222222222222','66666666666666666666',
        '66666666666666333333','33333333333333333333','33333333444444444444','44444444444444444444']
      const grid=Uint16Array.from(rows.join(''),v=>legacy&&v==='6'?5:Number(v))
      const c=document.createElement('canvas'),ctx=c.getContext('2d')
      c.width=s*w;c.height=s*h
      const start=performance.now()
      const ids=computeIndexMap(grid,w,h,1,'blob47')
      const baked=bakeMaterials(atlas,ids)
      ids.forEach((key,i)=>{
        const tile=key>=MATERIAL_KEY?materialTile(atlas,key):atlas.tiles[key]
        if(tile!==baked.atlas.tiles[baked.indices[i]])throw Error('Export mismatch')
        ctx.putImageData(tile,i%w*s,Math.floor(i/w)*s)
      })
      const ms=performance.now()-start
      const url=c.toDataURL()
      return {url,ms}
    },{s,legacy:before&&!phase4})
    if(before)fs.writeFileSync(file,Buffer.from(result.url.split(',')[1],'base64'),{flag:'wx'})
    else await compareTerrain(page,s,result.url,...(phase4?
      ['phase4-before','phase4-compare',['Fase 3','Fase 4']]:
      ['phase3-before','phase3-compare',['Antes','Fase 3']]))
    console.log(s,result.ms)
  }
}finally{await browser.close()}
