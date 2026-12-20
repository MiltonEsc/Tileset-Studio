// Live check of "Crear con GPT" (text model drives the procedural engine).
//   node scripts/check-gpt-live.mjs <outDir> [description...]
import {chromium} from 'playwright'
import {randomUUID} from 'node:crypto'
import fs from 'node:fs'

const out=process.argv[2]||'node_modules/gpt-live'
const prompts=process.argv.slice(3).length?process.argv.slice(3):[
  'bosque de plataformas con césped verde brillante y flores amarillas sobre tierra marrón con ladrillos',
  'cueva de cristal morada con cristales azules brillantes',
  'nieve sobre roca gris con carámbanos',
  'desierto de arena dorada sobre arenisca naranja',
  'volcán de roca negra con grietas de lava',
]
fs.mkdirSync(out,{recursive:true})
const browser=await chromium.launch()
try{
  const page=await browser.newPage({baseURL:'http://127.0.0.1:3080',viewport:{width:1600,height:1030}})
  page.setDefaultTimeout(60000)
  page.on('dialog',d=>d.accept())
  const specs=[]
  page.on('response',async r=>{if(!r.url().endsWith('/api/art'))return;try{const j=await r.json();if(j.text)specs.push({model:j.model,text:j.text})}catch{}})
  await page.request.post('/api/auth/signup',{data:{email:randomUUID()+'@example.invalid',password:randomUUID()}})
  const click=label=>page.getByText(label,{exact:true}).filter({visible:true}).first().click()
  await page.goto('/')
  await click('Crear proyecto')
  await page.waitForTimeout(1500)
  for(const [n,prompt] of prompts.entries()){
    if(!await page.locator('.ai-prompt:visible').count())await click('Describir con GPT')
    await page.locator('.ai-prompt:visible').first().fill(prompt)
    const t0=Date.now()
    // The server allows one call every 3 s; wait for this proposal's own answer
    // (the sheet from the previous one stays on screen until it arrives).
    await page.waitForTimeout(3500)
    const answer=page.waitForResponse(r=>r.url().endsWith('/api/art'),{timeout:120000})
    await page.locator('button.filter-chip.on:visible').first().click()
    const res=await answer
    if(!res.ok())throw Error(`proposal ${n} failed: ${res.status()} ${await res.text()}`)
    await page.waitForTimeout(800)
    await click('Usar este diseño')
    await page.waitForTimeout(2500)
    await page.locator('.stage').first().screenshot({path:`${out}/${n}.png`})
    // Back to the create step for the next description.
    await page.getByText(/^Crear$/).filter({visible:true}).first().click().catch(()=>{})
    console.log(JSON.stringify({n,prompt,seconds:Math.round((Date.now()-t0)/1000)}))
  }
  fs.writeFileSync(`${out}/specs.json`,JSON.stringify(specs,null,1))
}finally{await browser.close()}
