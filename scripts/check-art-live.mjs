// Live (paid) run of block 3: platformer levels with AI terrain + props, with
// and without a style reference.   node scripts/check-art-live.mjs [outDir]
import {chromium} from 'playwright'
import {randomUUID} from 'node:crypto'
import fs from 'node:fs'

const cases=[
  ['texto','Bosque de plataformas al atardecer: pradera al inicio, dos lagos con plataformas flotantes, escalones de piedra y un portal antiguo arriba a la derecha. Pinos, farolas, rocas, flores y setas rojas.',null],
  ['referencia','Nivel de plataformas en un bosque diurno: suelo de césped sobre tierra, una cascada, plataformas flotantes de roca, cajas de madera, setas rojas, un farol y un portal al final arriba a la derecha.','docs/eval/scenes/green-forest/scene.png'],
]
const out=process.argv[2]||'node_modules/art-live2'
fs.mkdirSync(out,{recursive:true})
const browser=await chromium.launch()
const results=[]
try{
  for(const [id,description,reference] of cases){
    const page=await browser.newPage({baseURL:'http://127.0.0.1:3080',viewport:{width:1600,height:1030}})
    page.setDefaultTimeout(30000)
    const calls=[],errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    const dialogs=[]
    page.on('dialog',d=>{dialogs.push(d.message().slice(0,40));d.accept()})
    page.on('response',async r=>{
      if(!r.url().endsWith('/api/art'))return
      const body=r.request().postDataJSON()
      let model=''
      try{model=(await r.json()).model||''}catch{}
      calls.push({kind:body.kind,scene:!!body.scene,critique:!!body.critique,status:r.status(),model})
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
    if(reference){
      await dialog.locator('input[type=file]').setInputFiles(reference)
      await dialog.locator('.reference-card select').selectOption('layout')
    }
    await dialog.locator('#scene-description').fill(description)
    await dialog.locator('.scene-originals input').check()
    const t0=Date.now()
    await dialog.getByText('Generar y guardar').click()
    await dialog.locator('.harness-review, [role=alert], .scene-heading h2:not(:has-text("Crear un nivel"))').first().waitFor({timeout:600000})
    const review=await dialog.locator('.harness-review li').allTextContents()
    const alert=await dialog.locator('[role=alert]').allTextContents()
    if(review.length)await click('Aprobar y guardar')
    let saved=false
    if(!alert.length){
      saved=await dialog.getByText('Guardado en tu biblioteca').waitFor({timeout:90000}).then(()=>true,()=>false)
      await dialog.locator('canvas').first().screenshot({path:`${out}/${id}-level.png`}).catch(()=>{})
    }
    const r={id,seconds:Math.round((Date.now()-t0)/1000),saved,images:calls.filter(c=>c.kind!=='text').map(c=>c.kind+':'+c.status),
      plans:calls.filter(c=>c.scene).length,critiques:calls.filter(c=>c.critique).length,review,alert,errors,dialogs:dialogs.length}
    console.log(JSON.stringify(r))
    results.push(r)
    await page.close()
  }
}finally{await browser.close();fs.writeFileSync(`${out}/summary.json`,JSON.stringify(results,null,1))}
