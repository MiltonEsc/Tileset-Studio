import {chromium} from 'playwright'
import fs from 'node:fs'
const browser=await chromium.launch()
const page=await browser.newPage({viewport:{width:1160,height:760}})
const panels=['before','after'].map((tag,i)=>{
  const img=fs.readFileSync('docs/visual/native-'+tag+'.png').toString('base64')
  const report=JSON.parse(fs.readFileSync('docs/bench-prod-'+tag+'.json'))
  return `<article><h2>${i?'Después · Canvas 2D':'Antes · PixiJS'}</h2>
  <img src="data:image/png;base64,${img}">
  <table><tr><th>Mapa</th><th>p95 · ms</th><th>FPS</th><th>JS · MiB</th><th>Gen · ms</th></tr>
  ${report.results.map(r=>'<tr>'+[r.n+'²',r.p95Ms.toFixed(1),r.fps.toFixed(1),r.heapMiB.toFixed(1),r.generationMs.toFixed(1)].map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')}</table></article>`
})
await page.setContent(`<style>body{background:#101720;color:white;font:16px system-ui;margin:20px 40px;display:flex;justify-content:space-between}h2{font-size:20px;margin:0 0 14px}table{margin-top:12px;width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums;text-align:right}td,th{padding:6px}th{font-size:14px;color:#97acc0}td:first-child,th:first-child{text-align:left}tr:nth-child(3){background:#1c2d39}td:nth-child(2){color:#54e4c6;font-weight:bold}</style>${panels.join('')}`)
console.log(await page.evaluate(()=>{
  const [a,b]=Array.from(document.images,img=>{
    const c=document.createElement('canvas')
    c.width=c.height=512
    const ctx=c.getContext('2d')
    ctx.drawImage(img,0,0)
    return new Uint32Array(ctx.getImageData(0,0,512,512).data.buffer)
  })
  const differences={}
  let count=0,interior=0
  a.forEach((v,i)=>{
    if(v===b[i])return
    count++
    if(i%512>=8 && i%512<504 && i>=4096 && i<512*504)interior++
    const pair=v.toString(16)+' '+b[i].toString(16)
    differences[pair]=(differences[pair]||0)+1
  })
  return {count,interior,top:Object.entries(differences).sort((a,b)=>b[1]-a[1]).slice(0,5)}
}))
await page.screenshot({path:'docs/visual/bench.png'})
await browser.close()
