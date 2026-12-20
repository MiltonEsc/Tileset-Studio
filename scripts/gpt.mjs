import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const browser=await chromium.launch()
try{
 for(const mock of [false,true]){
  const page=await browser.newPage({viewport:{width:1600,height:960}})
  page.setDefaultTimeout(5000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:3000/')?r.continue():r.abort())
  if(mock)await page.route('**/src/core/openAI.js*',r=>r.fulfill({contentType:'text/javascript',body:
    'export async function requestArt({prompt}){return {text:JSON.stringify({biomeId:"forest",seed:4242,colors:{border:"#132133",primary:"#338955",secondary:"#247442",highlight:"#b4d662",shadow:"#163939"}})}}'}))
  await page.goto('http://127.0.0.1:3000/')
  const click=text=>page.getByText(text,{exact:true}).first().click()
  await click('Crear proyecto')
  await click('Explorar plantillas')
  await page.locator('.lib-search:focus').waitFor()
  await click('Importar imagen')
  await page.locator('.ai-import input[type=file]').waitFor({state:'attached'})
  await click('Describir con GPT')
  await page.locator('textarea[placeholder*="Bosque"]').fill('Bosque de esmeralda')
  await click('Proponer diseño · 1 unidad')
  if(!mock){
    await page.getByRole('alert').filter({hasText:/sesión/}).waitFor()
  }else{
    await page.getByText('Aplicar propuesta',{exact:true}).waitFor()
    page.once('dialog',d=>d.accept())
    await click('Aplicar propuesta')
    await page.waitForTimeout(600)
    await page.screenshot({path:'docs/art-engine/editor-gpt-mock.png'})
  }
  assert.deepEqual(errors,[])
  await page.close()
 }
 console.log('offline and simulated palette preview OK')
}finally{await browser.close()}
