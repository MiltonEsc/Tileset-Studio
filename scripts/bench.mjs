import {chromium} from 'playwright'
import {writeFile} from 'node:fs/promises'
import {generateCaves} from '../src/core/levelGenerator.js'
const tag=process.argv[2] || 'after'
if(!['before','after'].includes(tag)) throw Error('Use before or after')
const browser=await chromium.launch({args:['--enable-precise-memory-info']})
const report={browser:browser.version(),results:[]}
try {
  for(const n of [64,256,512]) {
    const p=await browser.newPage({viewport:{width:1600,height:960}})
    await p.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:3000/')?r.continue():r.abort())
    const errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    await p.goto('http://127.0.0.1:3000/')
    const click=text=>p.getByText(text,{exact:true}).first().click()
    await click('OK')
    await click('Niveles')
    const wrapper=p.locator('.level-canvas-wrapper')
    await wrapper.waitFor()
    await wrapper.hover()
    for(let i=0;i<8;i++) {await wrapper.dispatchEvent('wheel',{deltaY:100,clientX:650,clientY:400});await p.waitForTimeout(300)}
    console.log('initial zoom',await wrapper.evaluate(el=>el.style.width))
    const grid=generateCaves(n,n,{seed:4242})
    for(let x=10;x<30;x++) grid[n*18+x]=0
    const project={name:'Bench',width:n,height:n,tile_size:8,layers:[{id:'bench',kind:'autotile',name:'Ground',
      tileset:{name:'Dirt',tileSize:8,definition:{mode:'procedural',biomeId:'g-dirt'}},gridB64:Buffer.from(grid).toString('base64')}]}
    await p.locator('.export-menu summary').click()
    await p.locator('.level-import-action input').setInputFiles({name:'bench.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(project))})
    await click('Import level')
    await p.waitForFunction(n=>document.querySelector('.level-canvas-wrapper').style.width===n*4+'px',n)
    await p.waitForTimeout(1500)
    const result=await wrapper.evaluate(async(el,n)=>{
      const {generateCaves}=await import('/src/core/levelGenerator.js')
      const clock=()=>performance.now(),raf=()=>new Promise(requestAnimationFrame)
      const runs=[]
      for(let i=0;i<9;i++){
        const t=clock()
        generateCaves(n,n,{seed:4242})
        runs.push(clock()-t)
      }
      const rect=el.getBoundingClientRect(), timings=[]
      await raf()
      const begin=clock()
      for(let i=0;i<40;i++){
        const t=clock()
        for(const type of ['pointerdown','pointerup']) el.dispatchEvent(new PointerEvent(type,{
          bubbles:true,pointerId:1,pointerType:'mouse',button:i<20?0:2,buttons:type==='pointerup'?0:i<20?1:2,
          clientX:rect.left+(10+i%20)*4+2,clientY:rect.top+18*4+2,
        }))
        await raf();await raf()
        timings.push(clock()-t)
      }
      const fps=80000/(clock()-begin)
      return {n,generationMs:runs.sort((a,b)=>a-b)[4],p95Ms:timings.slice().sort((a,b)=>a-b)[37],
        fps,heapMiB:performance.memory.usedJSHeapSize/1048576,timings}
    },n)
    if(errors.length || await p.getByText('Deshacer',{exact:true}).first().isDisabled()) throw Error('Paint failed '+errors.join())
    report.results.push(result)
    console.log(n,result.generationMs,result.p95Ms,result.fps,result.heapMiB)
    await writeFile('docs/bench-'+tag+'.json',JSON.stringify(report,null,2))
    await p.close()
  }
} finally {await browser.close()}
