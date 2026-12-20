import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const b=await chromium.launch()
try{
 const p=await b.newPage({viewport:{width:1600,height:960}})
 const errors=[]
 p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)})
 await p.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:3000/')?r.continue():r.abort())
 await p.goto('http://127.0.0.1:3000/')
 await p.getByText('Crear proyecto',{exact:true}).first().click()
 await p.getByText('Niveles',{exact:true}).first().click()
 const lib=p.locator('.library:visible').last()
 await lib.waitFor({timeout:5000})
 await p.waitForTimeout(1200)
 const tag=process.argv[2]||'after'
 await lib.screenshot({path:'docs/art-engine/gallery-'+tag+'.png'})
 if(tag==='after'){
   await lib.locator('.lib-rail').evaluate(node=>node.style.height='500px')
   await lib.locator('.lib-rail').evaluate(node=>node.style.minHeight='500px')
   await lib.evaluate(node=>{node.style.position='fixed';node.style.inset='0';node.style.zIndex=999;node.style.height='570px'})
   await p.waitForTimeout(1200)
   await lib.screenshot({path:'docs/art-engine/catalog.png'})
   assert.equal(await lib.locator('.lib-card img').count(),23)
   assert.equal(await lib.locator('.lib-card img').evaluateAll(imgs=>new Set(imgs.map(i=>i.src)).size),23)
   await lib.locator('.lib-search').fill('forest')
   assert.equal(await lib.locator('.lib-card').count(),1)
   await lib.locator('.lib-card').first().press('Enter')
 }
 assert.deepEqual(errors,[])
}finally{await b.close()}
