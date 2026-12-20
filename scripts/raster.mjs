import {chromium} from 'playwright'
import {preview} from 'vite'
import {generateCaves} from '../src/core/levelGenerator.js'
import assert from 'node:assert/strict'
const browser=await chromium.launch()
const origin='http://127.0.0.1:3051/'
try{
  for(const [tag,root] of [['before',process.argv[2]],['after','.']]){
    const server=await preview({root,preview:{host:'127.0.0.1',port:3051,strictPort:true}})
    try{
      const p=await browser.newPage({viewport:{width:1600,height:960}})
      await p.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort())
      await p.goto(origin)
      const click=text=>p.getByText(text,{exact:true}).first().click({timeout:5000})
      await click('Crear proyecto')
      await click('Niveles')
      const wrapper=p.locator('.level-canvas-wrapper')
      await wrapper.waitFor()
      async function load(n){
        const grid=generateCaves(n,n,{seed:4242})
        const project={name:'Bench',width:n,height:n,tile_size:8,layers:[{id:'bench',kind:'autotile',name:'Ground',
          tileset:{name:'Dirt',tileSize:8,definition:{mode:'procedural',biomeId:'g-dirt'}},gridB64:Buffer.from(grid).toString('base64')}]}
        if(!await p.locator('.export-popover').isVisible()) await p.locator('.export-menu summary').click()
        await p.locator('.level-import-action input').setInputFiles({name:'check.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(project))})
        await click('Import level')
        await p.waitForTimeout(900)
        if(await p.locator('.export-popover').isVisible()) await p.locator('.export-menu summary').click()
      }
      for(let i=0;i<8;i++){
        await wrapper.dispatchEvent('wheel',{deltaY:100,clientX:650,clientY:400})
        await p.waitForTimeout(180)
      }
      await load(64)
      assert.equal(await wrapper.locator('canvas').first().evaluate(c=>c.width),512)
      await p.mouse.move(0,0)
      await wrapper.evaluate(el=>{el.style.border='none';el.style.borderRadius='0';el.style.width='512px';el.style.height='512px';el.lastElementChild.style.display='none'; for(const child of el.children)child.style.width=child.style.height='100%'})
      await wrapper.screenshot({path:'docs/visual/native-'+tag+'.png'})
      if(tag==='after'){
        await load(256)
        const header=p.getByRole('button',{name:'Generar',exact:true}).last()
        await header.press('Enter',{timeout:4000})
        const button=p.getByText('Variaciones',{exact:true}).first()
        await button.evaluate(b=>{b.click()})
        await p.getByText('Cancelar variaciones',{exact:true}).evaluate(b=>b.click(),null,{timeout:2000})
        await p.waitForTimeout(500)
        assert.equal(await p.locator('.gen-variation').count(),0)
        await button.click()
        await p.locator('.gen-variation').nth(5).waitFor({timeout:5000})
        console.log('Worker cancel + six previews OK')
      }
      await p.close()
    }finally{await new Promise(resolve=>server.httpServer.close(resolve))}
  }
}finally{await browser.close()}
