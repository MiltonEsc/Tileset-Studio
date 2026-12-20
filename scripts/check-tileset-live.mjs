// Live (paid) check of AI tileset creation in the Editor ("Imagen con OpenAI").
//   node scripts/check-tileset-live.mjs <outDir> [prompt...]
import {chromium} from 'playwright'
import {randomUUID} from 'node:crypto'
import fs from 'node:fs'

const out=process.argv[2]||'node_modules/tileset-live'
const prompts=process.argv.slice(3).length?process.argv.slice(3):[
  'rich brown soil with small stones and roots, topped with lush green grass',
  'dark purple cave rock with embedded glowing blue crystals',
  'cold grey stone with frost, topped with thick snow and hanging icicles',
]
fs.mkdirSync(out,{recursive:true})
const browser=await chromium.launch()
try{
  const page=await browser.newPage({baseURL:'http://127.0.0.1:3080',viewport:{width:1600,height:1030}})
  page.setDefaultTimeout(30000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('dialog',d=>d.accept())
  await page.request.post('/api/auth/signup',{data:{email:randomUUID()+'@example.invalid',password:randomUUID()}})
  const click=label=>page.getByText(label,{exact:true}).filter({visible:true}).first().click()
  await page.goto('/')
  await click('Crear proyecto')
  await page.waitForTimeout(1500)
  for(const [n,prompt] of prompts.entries()){
    if(!await page.locator('.ai-prompt:visible').count())await click('Imagen con OpenAI')
    if(process.env.KIND)await page.getByText(process.env.KIND,{exact:true}).filter({visible:true}).first().click()
    await page.locator('.ai-prompt:visible').first().fill(prompt)
    const t0=Date.now()
    await page.getByText(/Generar tileset de plataforma|Generate tileset from prompt/).filter({visible:true}).first().click()
    await page.locator('.ai-generate-btn:visible:not([disabled])').first().waitFor({timeout:180000})
    await page.waitForTimeout(1500)
    const s=Math.round((Date.now()-t0)/1000)
    await page.locator('.stage').first().screenshot({path:`${out}/${n}-sheet.png`})
    const thumb=page.locator('.ai-raw-thumb:visible').first()
    if(await thumb.count()){const src=await thumb.getAttribute('src');fs.writeFileSync(`${out}/${n}-ai.png`,Buffer.from(src.split(',')[1],'base64'))}
    const note=await page.locator('.ai-hint[role=status]:visible').allTextContents()
    if(note.length)console.log('note',note)
    console.log(JSON.stringify({n,prompt,seconds:s,errors}))
  }
}finally{await browser.close()}
