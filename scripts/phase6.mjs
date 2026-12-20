import fs from 'node:fs'
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {revisionFormat} from '../src/core/artSpec.js'

const blank=group=>Object.fromEntries(revisionFormat.schema.properties[group].required.map(k=>[k,null]))
const patch=(colors={},art={})=>JSON.stringify({colors:{...blank('colors'),...colors},art:{...blank('art'),...art}})
const night={primary:'#27798e',secondary:'#225781',shadow:'#1f3561',border:'#141933',highlight:'#93efd6'}
const calls=[],saves=[],errors=[]
const browser=await chromium.launch()
try{
  const page=await browser.newPage({baseURL:'http://127.0.0.1:3080',viewport:{width:1440,height:900}})
  page.setDefaultTimeout(5000)
  page.on('pageerror',e=>{console.log(e.message);errors.push(e.message)})
  await page.route('**/api/**',async route=>{
    const req=route.request(),path=new URL(req.url()).pathname
    if(path==='/api/art'){
      const data=req.postDataJSON()
      calls.push(data)
      const response=[
        'bad JSON',
        patch(night,{height:86,decoration:'crystals',density:92,accent:'#43e4ff'}),
        patch({},{roots:5,stones:0}),
        patch({primary:'#ffaf44'},{height:10}),
        patch({primary:'#ffaf44'},{height:10}),
        patch(night),
      ][calls.length-1]
      if(calls.length===6)await new Promise(resolve=>setTimeout(resolve,700))
      return route.fulfill({json:{text:response}})
    }
    if(path.startsWith('/api/items/tilesets')&&req.method()!=='GET'){
      saves.push(req.postDataJSON())
      return route.fulfill({json:{id:'saved'+saves.length,...saves.at(-1)}})
    }
    return route.fulfill({json:path==='/api/session'?{id:'qa',email:'qa@example.invalid'}:[]})
  })
  await page.goto('/')
  const click=label=>page.getByText(label,{exact:true}).filter({visible:true}).first().click()
  const step=id=>page.locator('[data-step="'+id+'"]').click()
  const hash=async i=>page.locator('.revision-preview canvas').nth(i).evaluate(c=>c.toDataURL())
  const submit=async (prompt,refine=false)=>{
    await page.locator('.revision-panel textarea').fill(prompt)
    await click(refine?'Refinar propuesta':'Proponer cambios')
  }
  const shot=async name=>{
    await page.waitForTimeout(300)
    await page.screenshot({path:'docs/art-engine/phase6-'+name+'.png'})
  }
  const save=async name=>{
    await page.locator('.lib-name:visible').fill(name)
    const request=page.waitForRequest(r=>r.url().includes('/api/items/tilesets')&&r.method()!=='GET')
    await page.locator('.lib-head:visible').getByText('Guardar',{exact:true}).click()
    return (await request).postDataJSON().definition
  }
  await click('Crear proyecto')
  await click('Forest')
  await step('edit')
  await page.locator('.main-canvas').click({position:{x:90,y:40}})
  await page.locator('.pixel-canvas-wrapper canvas').first().click({position:{x:55,y:55}})
  await click('Aplicar pieza')
  await click('Editar con GPT')
  await page.waitForFunction(()=>document.querySelector('.revision-preview canvas')?.getContext('2d').getImageData(0,0,640,256).data.some(v=>v))
  const initial=await hash(0)
  await submit('Bosque nocturno')
  await page.locator('.revision-panel [role=alert]').waitFor()
  assert.equal(await hash(0),initial)
  await submit('Bosque nocturno, hierba alta y cristales turquesa')
  await waitForProposal()
  async function waitForProposal(){await page.getByText('Aplicar cambios',{exact:true}).waitFor()}
  assert.equal(await hash(0),initial)
  const first=await hash(1)
  assert.notEqual(first,initial)
  await shot('compare')
  await step('test')
  await step('edit')
  await page.waitForFunction(url=>document.querySelectorAll('.revision-preview canvas')[1]?.toDataURL()===url,first)
  await submit('Quita las piedras y deja pocas raíces',true)
  await page.locator('.revision-diff').getByText('Raíces',{exact:true}).waitFor()
  const second=await hash(1)
  assert.notEqual(first,second)
  const ctx=JSON.parse(calls[2].prompt)
  assert.deepEqual(ctx.previous,['Bosque nocturno, hierba alta y cristales turquesa'])
  assert.equal(ctx.current.art.height,86)
  assert.equal(ctx.current.colors.primary,night.primary)
  assert.ok(calls.every(c=>c.kind==='text'&&c.revision&&!c.image&&!c.prompt.includes('overrides')))
  await shot('refine')
  const comparison=await page.locator('.revision-preview canvas').evaluateAll(canvases=>{
    const out=document.createElement('canvas')
    const w=canvases[0].width,h=canvases[0].height
    out.width=w*2+24;out.height=h+56
    const ctx=out.getContext('2d')
    ctx.fillStyle='#101925';ctx.fillRect(0,0,out.width,out.height)
    ctx.font='bold 16px Arial';ctx.fillStyle='#d7ebfd'
    canvases.forEach((canvas,i)=>{
      const x=i*(w+8)+8
      ctx.fillText(i?'Segunda propuesta':'Original',x+6,26)
      ctx.drawImage(canvas,x,40)
    })
    return out.toDataURL()
  })
  fs.writeFileSync('docs/art-engine/phase6-pixels.png',Buffer.from(comparison.split(',')[1],'base64'))
  await click('Aplicar cambios')
  await page.waitForFunction(url=>document.querySelector('.revision-preview canvas')?.toDataURL()===url,second)
  await click('Revertir GPT')
  await page.waitForFunction(url=>document.querySelector('.revision-preview canvas')?.toDataURL()===url,initial)
  await click('Rehacer GPT')
  await page.waitForFunction(url=>document.querySelector('.revision-preview canvas')?.toDataURL()===url,second)
  await shot('applied')
  await page.keyboard.press('Control+z')
  await page.waitForFunction(url=>document.querySelector('.revision-preview canvas')?.toDataURL()===url,initial)
  await page.keyboard.press('Control+Shift+z')
  await page.waitForFunction(url=>document.querySelector('.revision-preview canvas')?.toDataURL()===url,second)
  await click('Solo paleta en esta petición')
  await submit('Aclara los colores')
  await waitForProposal()
  assert.deepEqual(JSON.parse(calls[3].prompt).editable.art,[])
  assert.equal(await page.locator('.revision-diff div').count(),1)
  await click('Descartar')
  await page.waitForFunction(url=>document.querySelector('.revision-preview canvas')?.toDataURL()===url,second)
  await submit('Aclara los colores')
  await waitForProposal()
  await click('Aplicar cambios')
  await click('Revertir GPT')
  await page.waitForFunction(url=>document.querySelector('.revision-preview canvas')?.toDataURL()===url,second)
  const saved=await save('Magic QA')
  assert.equal(saved.biomeId,'forest')
  assert.equal(saved.proceduralParams.art.height,86)
  assert.equal(saved.proceduralParams.art.stones,0)
  assert.equal(saved.colors.primary,night.primary)
  assert.equal(Object.keys(saved.overrides).length,1)
  assert.ok(!JSON.stringify(saved).includes('nocturno'))
  await submit('Propuesta tardía')
  await page.getByText('Cancelar',{exact:true}).first().waitFor()
  await click('Desert')
  await page.waitForTimeout(850)
  assert.equal(await page.locator('.revision-preview figure').count(),1)
  assert.equal(await page.getByText('Aplicar cambios',{exact:true}).count(),0)
  assert.equal(calls.length,6)
  assert.deepEqual(errors,[])
  console.log('Revision OK: retry, comparison, follow-up, apply, undo, redo, discard, palette, override, save and stale response')
}finally{await browser.close()}
