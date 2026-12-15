import {chromium} from 'playwright'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const browser=await chromium.launch()
try{
  const page=await browser.newPage()
  await page.goto('http://127.0.0.1:3000/art-lab.html')
  const before=process.argv[2]==='before'
  const dir='docs/art-engine/phase3-'
  for(const s of [16,32,64]){
    const file=dir+'before'+s+'.png'
    const old=before?null:'data:image/png;base64,'+fs.readFileSync(file,'base64')
    const result=await page.evaluate(async ({s,old})=>{
      const {computeIndexMap}=await import('/src/core/autotile.js')
      const {tilesFromDefinition}=await import('/src/core/tilesetDefinition.js')
      const {bakeMaterials,materialTile}=await import('/src/core/materialArt.js')
      const {MATERIAL_KEY}=await import('/src/core/materialRules.js')
      const atlas={tileSize:s,tiles:tilesFromDefinition({mode:'procedural',biomeId:'g-stone',proceduralParams:{seed:4242}},s)}
      const w=20,h=10
      const rows=['11111111111111111111','11111111111222221111','11112222222222221111',
        '11222222222222222211','22222222222222222222','66666666666666666666',
        '66666666666666333333','33333333333333333333','33333333444444444444','44444444444444444444']
      const grid=Uint16Array.from(rows.join(''),v=>!old&&v==='6'?5:Number(v))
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
      if(!old)return {url,ms}
      const image=new Image();image.src=old;await image.decode()
      const pair=document.createElement('canvas'),p=pair.getContext('2d')
      const width=Math.max(640,c.width)
      pair.width=2*width+8;pair.height=width/2+40
      p.imageSmoothingEnabled=false
      p.fillStyle='#101925';p.fillRect(0,0,pair.width,pair.height)
      p.fillStyle='#cdeaf8';p.font='bold 16px Arial'
      for(const [i,img] of [image,c].entries()){
        const x=i*(width+8)
        p.fillText((i?'Fase 3':'Antes')+'   /   '+s+' px',x+15,26)
        p.drawImage(img,x,40,width,width/2)
      }
      return {url,ms,pair:pair.toDataURL()}
    },{s,old})
    const bytes=url=>Buffer.from(url.split(',')[1],'base64')
    if(before)fs.writeFileSync(file,bytes(result.url),{flag:'wx'})
    else{
      assert.notEqual(result.url,old)
      fs.writeFileSync(dir+'compare'+s+'.png',bytes(result.pair))
    }
    console.log(s,result.ms)
  }
}finally{await browser.close()}
