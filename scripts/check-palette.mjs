import {directionDefaults} from '../src/core/direction.js'
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const browser=await chromium.launch()
try{
  const page=await browser.newPage({baseURL:'http://127.0.0.1:3080'})
  page.setDefaultTimeout(7000)
  let calls=0
  const {version,...art}={...directionDefaults,decoration:'mushrooms',density:85}
  const json=JSON.stringify({art,biomeId:'forest',seed:4242,colors:{border:'#132133',primary:'#338955',secondary:'#247442',highlight:'#b4d662',shadow:'#163939'}})
  await page.route('**/api/**',route=>{
    const path=new URL(route.request().url()).pathname
    if(path==='/api/art'){
      const data=route.request().postDataJSON()
      assert.equal(data.prompt,'bosque magico')
      assert.equal(data.palette,true)
      return route.fulfill({json:{text:++calls===1?'invalid':'```json\n'+json+'\n```'}})
    }
    if(path==='/api/items/tilesets'&&route.request().method()==='POST')
      return route.fulfill({json:{id:'qa',...route.request().postDataJSON()}})
    return route.fulfill({json:path==='/api/session'?{id:'qa',email:'qa@example.invalid'}:[]})
  })
  await page.goto('/')
  const click=label=>page.getByText(label,{exact:true}).first().click()
  await click('Crear proyecto')
  await click('Describir con GPT')
  await page.locator('textarea[placeholder*="Bosque"]').fill('bosque magico')
  await click('Proponer diseño · 1 unidad')
  await page.getByRole('alert').filter({hasText:'Vuelve a intentarlo'}).waitFor()
  await click('Proponer diseño · 1 unidad')
  await page.getByText('Aplicar propuesta',{exact:true}).waitFor()
  await page.locator('img[alt="Forest"]').first().waitFor()
  await page.locator('.ai-panel').filter({has:page.locator('textarea')}).first().screenshot({path:'docs/art-engine/director-mock.png'})
  page.once('dialog',d=>d.accept())
  await click('Aplicar propuesta')
  await click('Direcci\u00f3n de arte 2.1')
  await page.locator('select').filter({has:page.locator('option[value=flowers]')}).selectOption('crystals')
  await page.locator('.lib-name:visible').fill('Forest QA')
  const saving=page.waitForRequest(r=>r.url().endsWith('/api/items/tilesets')&&r.method()==='POST')
  await page.locator('.lib-head:visible').getByText('Guardar',{exact:true}).click()
  const body=(await saving).postDataJSON()
  assert.deepEqual(body.definition.proceduralParams.art,{version,...art,decoration:'crystals'})
  assert.equal(calls,2)
  console.log('Docker UI OK: malformed response, retry, fenced JSON, forest preview')
}finally{await browser.close()}
