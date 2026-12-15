import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const browser=await chromium.launch()
try{
  const page=await browser.newPage({baseURL:'http://127.0.0.1:3080'})
  page.setDefaultTimeout(7000)
  let calls=0
  const json=JSON.stringify({biomeId:'forest',seed:4242,colors:{border:'#132133',primary:'#338955',secondary:'#247442',highlight:'#b4d662',shadow:'#163939'}})
  await page.route('**/api/**',route=>{
    const path=new URL(route.request().url()).pathname
    if(path==='/api/art'){
      const data=route.request().postDataJSON()
      assert.equal(data.prompt,'bosque magico')
      assert.equal(data.palette,true)
      return route.fulfill({json:{text:++calls===1?'invalid':'```json\n'+json+'\n```'}})
    }
    return route.fulfill({json:path==='/api/session'?{id:'qa',email:'qa@example.invalid'}:[]})
  })
  await page.goto('/')
  const click=label=>page.getByText(label,{exact:true}).first().click()
  await click('OK')
  await click('Crear con GPT')
  await page.locator('textarea[placeholder*="Bosque"]').fill('bosque magico')
  await click('Proponer diseño')
  await page.getByRole('alert').filter({hasText:'Vuelve a intentarlo'}).waitFor()
  await click('Proponer diseño')
  await page.getByText('Aplicar propuesta',{exact:true}).waitFor()
  await page.locator('img[alt="Forest"]').first().waitFor()
  assert.equal(calls,2)
  console.log('Docker UI OK: malformed response, retry, fenced JSON, forest preview')
}finally{await browser.close()}
