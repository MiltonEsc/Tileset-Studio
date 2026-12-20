// Smoke test: reconstruction runs through the harness, shows its steps, and a
// failed background step resumes without repeating the inventory call.
import {chromium} from 'playwright'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const input='docs/art-engine/moon-map.png'
const browser=await chromium.launch()
try{
  const page=await browser.newPage({baseURL:'http://127.0.0.1:3080',viewport:{width:1600,height:1030}})
  page.setDefaultTimeout(30000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  const calls=[]
  let failPlate=2
  await page.route('**/api/art',r=>{
    const body=r.request().postDataJSON()
    calls.push(body.inventory?'inventory':body.kind)
    const rect=(kind,l,t,rr,b)=>({kind,outline:[{x:l,y:t},{x:rr,y:t},{x:rr,y:b},{x:l,y:b}]})
    if(body.inventory)return r.fulfill({json:{inventory:{
      objects:[{label:'Portal',left:828,top:560,right:925,bottom:739}],
      terrain:[rect('ground',0,740,1000,1000)],particles:[]}}})
    if(failPlate-->0)return r.fulfill({status:500,json:{error:'plate failed'}})
    return r.fulfill({json:{image:fs.readFileSync('docs/art-engine/seg-background.png','base64')}})
  })
  assert.ok((await page.request.post('/api/auth/signup',{data:{email:randomUUID()+'@example.invalid',password:randomUUID()}})).ok())
  const click=label=>page.getByText(label,{exact:true}).filter({visible:true}).first().click()
  await page.goto('/')
  await click('Crear proyecto')
  if(!await page.locator('.level-workspace:visible').count())await click('Niveles')
  await page.getByText('Crear con IA',{exact:true}).waitFor({timeout:90000})
  await page.waitForTimeout(1500)
  await click('Crear con IA')
  const dialog=page.locator('.scene-generator')
  await dialog.locator('input[type=file]').setInputFiles(input)
  await dialog.getByText(/Reconstruir y guardar/).click()
  await dialog.getByRole('alert').waitFor()
  const state=id=>dialog.locator('.harness-steps li').nth(id).getAttribute('data-state')
  assert.equal(await state(1),'done')
  assert.equal(await state(2),'failed')
  assert.deepEqual(calls,['inventory','edit','edit'])
  await page.screenshot({path:'node_modules/harness-failed.png'})
  await dialog.getByText('Reintentar desde el paso fallido').click()
  await dialog.locator('.harness-review, h2:has-text("Capas")').first().waitFor({timeout:90000})
  assert.deepEqual(calls,['inventory','edit','edit','edit'],'inventory must not be requested again')
  await page.screenshot({path:'node_modules/harness-done.png'})
  if(await dialog.locator('.harness-review').count()){
    console.log('review:',await dialog.locator('.harness-review li').allTextContents())
    await click('Aprobar y guardar')
  }
  await dialog.locator('h2',{hasText:'Capas'}).waitFor()
  assert.deepEqual(errors,[])
  console.log('harness smoke OK',calls)
}finally{await browser.close()}
