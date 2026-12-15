import {chromium} from 'playwright'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const browser=await chromium.launch()
try{
 const page=await browser.newPage()
 await page.goto('http://127.0.0.1:3000/art-lab.html')
 const dir='docs/art-engine/'
 const tag=process.argv[2]||'after'
 for(const size of [16,32,64]){
  const result=await page.evaluate(async s=>{
    const {tilesFromDefinition}=await import('/src/core/tilesetDefinition.js')
    const {computeIndexMap}=await import('/src/core/autotile.js')
    const {variantAtlas,visualIndex}=await import('/src/core/tileVariants.js')
    const {composeNativeSheet}=await import('/src/core/composeSheet.js')
    const art={version:1,vegetation:85,height:75,roots:72,stones:45,rockSize:60,light:'left',intensity:70,
      decoration:'flowers',density:35,accent:'#ffcc42',budget:24,variation:85}
    const canvas=document.createElement('canvas')
    const w=20,h=10
    canvas.width=w*s;canvas.height=h*s
    const ctx=canvas.getContext('2d')
    ctx.fillStyle='#192638';ctx.fillRect(0,0,canvas.width,canvas.height)
    const map=['....................','..####.......#####..','..####..###..#####..','....................',
    '######........######','#########..#########','####################','#####....####...####','####......##.....###','####################']
    const grid=Uint8Array.from(map.join(''),v=>Number(v==='#'))
    const ids=computeIndexMap(grid,w,h)
    const counts=[]
    const start=performance.now()
    for(const [i,id] of ['forest','g-dirt','g-stone'].entries()){
      const def={mode:'procedural',biomeId:id,proceduralParams:{seed:4242,art:i?{...art,decoration:'none'}:art}}
      const base={tiles:tilesFromDefinition(def,s),tileSize:s}
      const atlas=variantAtlas(base)
      counts.push(atlas.tiles.length)
      const sheet=composeNativeSheet(atlas.tiles,s)
      grid.forEach((solid,index)=>{
        if(!solid)return
        const x=index%w,y=Math.floor(index/w)
        if(i!==(y>=6?2:y===5&&grid[index-w]?1:0))return
        const t=visualIndex(atlas,ids[index],-1,x,y)
        ctx.drawImage(sheet,t%8*s,Math.floor(t/8)*s,s,s,x*s,y*s,s,s)
      })
    }
    return {counts,ms:performance.now()-start,url:canvas.toDataURL()}
  },size)
  console.log(tag,size,result.counts,result.ms)
  if(tag==='after'||tag==='phase3'){
    const phase=tag==='phase3'
    assert.ok(result.counts.every(n=>n===192))
    const old='data:image/png;base64,'+fs.readFileSync(dir+(phase?'art21-after':'art21-before')+size+'.png','base64')
    const pair=await page.evaluate(async ({old,url,size,phase})=>{
      const c=document.createElement('canvas'),ctx=c.getContext('2d')
      const scale=Math.max(1,32/size),w=size*20*scale,h=w/2
      c.width=w*2+8;c.height=h+42
      ctx.fillStyle='#0f1620';ctx.fillRect(0,0,c.width,c.height)
      ctx.font='bold 16px Arial';ctx.fillStyle='#d7ebfd';ctx.imageSmoothingEnabled=false
      for(const [i,src] of [old,url].entries()){
        const img=new Image()
        img.src=src;await img.decode()
        const x=i*(w+8)
        ctx.fillText((phase?(i?'Fase 3':'Motor 2.1'):(i?'Motor 2.1':'Antes'))+'   /   '+size+' px',x+16,26)
        ctx.drawImage(img,x,42,w,h)
      }
      return c.toDataURL()
    },{old,url:result.url,size,phase})
    fs.writeFileSync(dir+(phase?'phase3-variants':'art21-compare')+size+'.png',Buffer.from(pair.split(',')[1],'base64'))
  }
  if(tag!=='phase3')fs.writeFileSync(dir+'art21-'+tag+size+'.png',Buffer.from(result.url.split(',')[1],'base64'))
 }
}finally{await browser.close()}
