import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const browser=await chromium.launch()
try{
 const page=await browser.newPage({viewport:{width:2200,height:1200}})
 const errors=[]
 page.on('pageerror',e=>{errors.push(e.message);console.log(e.message)})
 await page.goto('http://127.0.0.1:3000/art-lab.html')
 const canvas=page.locator('canvas')
 const dir='docs/art-engine/'
 for(const v of process.argv[2]?['old']:['old','new']){
  await page.selectOption('#version',v)
  for(const view of ['scene','atlas','tiles']){
   await page.selectOption('#view',view)
   for(const z of view==='tiles'?[1,4,8]:[1]){
    await page.selectOption('#zoom',String(z))
    await canvas.evaluate(c=>c.parentNode.style.maxHeight='none')
    await canvas.screenshot({path:dir+v+'-'+view+z+'.png'})
   }
   await page.selectOption('#zoom','1')
  }
  await page.selectOption('#view','scene')
  const png=()=>page.locator('#save').getAttribute('href')
  const before=await png()
  await canvas.click({position:{x:64,y:64}})
  assert.notEqual(await png(),before)
  await page.click('#reset')
  assert.equal(await png(),before)
 }
 assert.deepEqual(errors,[])
 if(!process.argv[2]){
  const stats={}
  for(const v of ['old','new']){
   await page.selectOption('#version',v)
   await page.selectOption('#view','tiles')
   stats[v]=await canvas.evaluate(c=>{
    const ctx=c.getContext('2d')
    return [0,1,2].map(n=>{
     const a=new Uint32Array(ctx.getImageData(n*32,0,32,32).data.buffer)
     let isolated=0
     a.forEach((p,i)=>{
      if(i%32 && i%32!==31 && i>=32 && i<992 && [1,-1,32,-32].every(k=>a[i+k]!==p))isolated++
     })
     return {colors:new Set(a).size,isolated}
    })
   })
  }
  fs.writeFileSync(dir+'stats.json',JSON.stringify(stats,null,2))
  for(const v of ['old','new']){
    const result=await page.evaluate(async v=>{
      const {artTiles}=await import('/src/engine/materials.js')
      const {generateBiomeTiles}=await import('/src/core/proceduralGen.js')
      const {BIOME_MAP}=await import('/src/constants/biomes.js')
      const start=performance.now()
      for(const m of ['grass','dirt','stone']){
        if(v==='new')artTiles(m,32,4242)
        else generateBiomeTiles(BIOME_MAP['g-'+m],32)
      }
      return performance.now()-start
    },v)
    console.log(v,'three sheets (warm)',result)
  }
  const img=name=>'data:image/png;base64,'+fs.readFileSync(dir+name+'.png').toString('base64')
  const panels=['old','new'].map((v,i)=>'<section><h2>'+(i?'02 / Motor art\u00edstico':'01 / Motor anterior')+'</h2><img src="'+img(v+'-tiles8')+'"><div><img src="'+img(v+'-scene1')+'"></div></section>')
  await page.setContent('<style>body{display:flex;background:#101721;color:#8be2bd;gap:20px;margin:20px;font:16px system-ui}section{width:768px}h2{margin:0 0 14px}img{display:block}div{margin-top:16px;overflow:hidden;height:672px}div img{margin:-96px 0 0 -64px}</style>'+panels.join(''))
  await page.setViewportSize({width:1596,height:1032})
  await page.screenshot({path:dir+'comparison.png'})
 }
}finally{await browser.close()}
