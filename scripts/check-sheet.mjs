// Smoke test of the editable platform sheet ("Describir con GPT") with a mocked
// model: the proposal shows as a sheet, a field edit redraws the preview, a
// locked field survives a second proposal, and applying loads the tileset.
//   node scripts/check-sheet.mjs   (needs the Docker app on :3080)
import {chromium} from 'playwright'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'

const pal=(a,b,c,d,e)=>({primary:a,secondary:b,border:c,highlight:d,shadow:e})
const art={vegetation:80,height:90,roots:50,stones:0,rockSize:50,intensity:60,density:30,variation:70,light:'left',decoration:'flowers',accent:'#ffdd33',budget:16}
const design=body=>({name:'Bosque',cover:true,body,seed:7,art,
  coverColors:pal('#77cc22','#55aa22','#224411','#bbee55','#336611'),
  bodyColors:pal('#885533','#664422','#332211','#aa7755','#442211')})
const browser=await chromium.launch()
try{
  const page=await browser.newPage({baseURL:'http://127.0.0.1:3080',viewport:{width:1600,height:1030}})
  page.setDefaultTimeout(30000)
  page.on('dialog',d=>d.accept())
  let calls=0
  await page.route('**/api/art',r=>{calls++;return r.fulfill({json:{text:JSON.stringify(design(calls===1?'dirt':'stone'))}})})
  await page.request.post('/api/auth/signup',{data:{email:randomUUID()+'@example.invalid',password:randomUUID()}})
  const click=label=>page.getByText(label,{exact:true}).filter({visible:true}).first().click()
  await page.goto('/')
  await click('Crear proyecto')
  await click('Describir con GPT')
  await page.locator('.ai-prompt:visible').fill('césped sobre ladrillo')
  await click('Proponer diseño · 1 unidad')
  const sheet=page.locator('.platform-sheet:visible')
  await sheet.waitFor()
  const body=sheet.locator('select').first()
  assert.equal(await body.inputValue(),'dirt')
  const before=await sheet.locator('img').getAttribute('src')
  await body.selectOption('brick')
  await page.waitForFunction(b=>document.querySelector('.platform-sheet img')?.src!==b,before)
  await sheet.locator('.sheet-lock').first().click()
  await click('Proponer otra vez · 1 unidad')
  await page.waitForFunction(()=>true)
  await page.waitForTimeout(800)
  assert.equal(calls,2)
  assert.equal(await body.inputValue(),'brick','locked body survives the new proposal')
  await sheet.screenshot({path:'node_modules/sheet.png'})
  await click('Usar este diseño')
  await page.waitForTimeout(1500)
  await page.locator('.stage').first().screenshot({path:'node_modules/sheet-applied.png'})
  console.log('sheet smoke OK')
}finally{await browser.close()}
