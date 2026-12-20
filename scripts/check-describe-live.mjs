// Live (paid) run: real OpenAI calls through the Docker app. Records how many
// plan attempts each description needed, the validator feedback, the final
// harness state and a screenshot.   node scripts/check-describe-live.mjs
import {chromium} from 'playwright'
import {randomUUID} from 'node:crypto'
import fs from 'node:fs'

const cases=[
  ['bosque','Bosque de plataformas al atardecer: empieza en una pradera, cruza dos lagos con plataformas flotantes, sube por escalones de piedra y termina en un portal antiguo en lo alto a la derecha. Pinos, farolas, rocas y flores.'],
  ['cueva','Cueva nocturna de cristales con plataformas a distintas alturas, pozas de agua, hongos luminosos y un árbol ancestral como meta al final.'],
  ['canon','Cañón del desierto al mediodía: plataformas de roca a distintas alturas, un pozo de arena movediza que hay que saltar, cactus, rocas y un portal al final en lo alto.'],
]
const out=process.argv[2]||'node_modules/live'
fs.mkdirSync(out,{recursive:true})
const browser=await chromium.launch()
const results=[]
try{
  for(const [id,description] of cases){
    const page=await browser.newPage({baseURL:'http://127.0.0.1:3080',viewport:{width:1600,height:1030}})
    page.setDefaultTimeout(30000)
    const calls=[],errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('response',async r=>{
      if(!r.url().endsWith('/api/art'))return
      const body=r.request().postDataJSON()
      let text='',model=''
      try{const j=await r.json();text=j.text||'';model=j.model||''}catch{}
      calls.push({model,kind:body.kind,scene:!!body.scene,critique:!!body.critique,image:!!body.image,edit:!!body.previous,status:r.status(),feedback:body.prompt?.split('rejected your previous plan: ')[1]?.split('. Produce')[0]||null,text})
    })
    await page.request.post('/api/auth/signup',{data:{email:randomUUID()+'@example.invalid',password:randomUUID()}})
    const click=label=>page.getByText(label,{exact:true}).filter({visible:true}).first().click()
    await page.goto('/')
    await click('Crear proyecto')
    if(!await page.locator('.level-workspace:visible').count())await click('Niveles')
    await page.getByText('Crear con IA',{exact:true}).waitFor({timeout:90000})
    await page.waitForTimeout(1500)
    await click('Crear con IA')
    const dialog=page.locator('.scene-generator')
    await dialog.locator('#scene-description').fill(description)
    const t0=Date.now()
    await dialog.getByText('Generar y guardar').click()
    const done=dialog.locator('.harness-review, [role=alert], .scene-heading h2:not(:has-text("Crear un nivel"))').first()
    await done.waitFor({timeout:300000})
    const seconds=Math.round((Date.now()-t0)/1000)
    const steps=await dialog.locator('.harness-steps li').evaluateAll(l=>l.map(x=>x.dataset.state+' '+x.textContent.slice(2).trim())).catch(()=>[])
    const review=await dialog.locator('.harness-review li').allTextContents()
    const alert=await dialog.locator('[role=alert]').allTextContents()
    await page.screenshot({path:`${out}/${id}-dialog.png`})
    if(review.length){await click('Aprobar y guardar')}
    let title=''
    if(!alert.length){
      await dialog.getByText('Guardado en tu biblioteca').waitFor({timeout:60000}).catch(()=>{})
      title=await dialog.locator('.scene-heading h2').textContent()
      await dialog.locator('canvas').first().screenshot({path:`${out}/${id}-level.png`}).catch(()=>{})
    }
    const r={id,seconds,attempts:calls.filter(c=>c.scene).length,critiques:calls.filter(c=>c.critique).map(c=>c.text),calls:calls.map(({text,...c})=>c),steps,review,alert,title,errors}
    fs.writeFileSync(`${out}/${id}-plans.json`,JSON.stringify(calls.map(c=>c.text),null,1))
    console.log(JSON.stringify(r,null,1))
    results.push(r)
    await page.close()
  }
}finally{await browser.close();fs.writeFileSync(`${out}/summary.json`,JSON.stringify(results,null,1))}
