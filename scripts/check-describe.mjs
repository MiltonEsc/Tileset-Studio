// Smoke test: a description goes through the harness; a plan with a blocked
// route is sent back to the model with the validator's findings, the corrected
// plan is built, validated and saved. Needs the Docker app on :3080.
import {chromium} from 'playwright'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {platformExample} from '../src/core/platformExample.js'

const blocked=structuredClone(platformExample)
blocked.layers[0].regions.push({shape:'box',x:24,y:0,w:2,h:24})
const browser=await chromium.launch()
try{
  const page=await browser.newPage({baseURL:'http://127.0.0.1:3080',viewport:{width:1600,height:1030}})
  page.setDefaultTimeout(30000)
  const errors=[],prompts=[]
  let critiques=0
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/api/art',r=>{
    const body=r.request().postDataJSON()
    if(body.kind==='text'&&body.critique){critiques++;return r.fulfill({json:{text:'{"requested":[],"missing":[]}'}})}
    if(body.kind!=='text'||!body.scene){errors.push('unexpected call '+body.kind);return r.abort()}
    prompts.push(body.prompt)
    return r.fulfill({json:{text:JSON.stringify(prompts.length===1?blocked:platformExample)}})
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
  await dialog.locator('#scene-description').fill('Bosque de plataformas con un portal al final')
  await dialog.getByText('Generar y guardar').click()
  await dialog.locator('.harness-review, .scene-heading h2:not(:has-text("Crear un nivel"))').first().waitFor({timeout:90000})
  assert.equal(prompts.length,2,'the blocked plan must be sent back once')
  assert.match(prompts[1],/rejected your previous plan/)
  assert.match(prompts[1],/recorrido se corta|objetivo final/)
  await page.screenshot({path:'node_modules/describe-result.png'})
  if(await dialog.locator('.harness-review').count()){
    console.log('review:',await dialog.locator('.harness-review li').allTextContents())
    await click('Aprobar y guardar')
  }
  await dialog.getByText('Guardado en tu biblioteca').waitFor()
  assert.deepEqual(errors,[])
  assert.equal(critiques,1,'only the sound plan is critiqued')
  console.log('describe smoke OK; feedback sent:',prompts[1].split('rejected your previous plan: ')[1].split('.')[0])
}finally{await browser.close()}
