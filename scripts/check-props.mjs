import {chromium} from 'playwright'
import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {platformFixture} from './sceneFixture.mjs'

const before=process.argv.includes('--before')
const browser=await chromium.launch()
const email=randomUUID()+'@example.invalid'
try{
  const page=await browser.newPage({baseURL:'http://127.0.0.1:3080',viewport:{width:1440,height:900}})
  page.setDefaultTimeout(6000)
  const api=page.request
  const post=async(path,data)=>{
    const res=await api.post('/api/'+path,{data})
    assert.ok(res.ok(),String(res.status()))
    return res.json()
  }
  await post('auth/signup',{email,password:randomUUID()})
  const props=['Hongos rojos','Hongos azules','Cristales violetas','Flores silvestres','Arbustos','Faroles','Troncos caídos'].map((name,i)=>({
    name,x:1+i*6,y:19,w:6,h:2,count:2,
    palette:['#26203a','#365027',['#ba310a','#a5acff','#7724bc','#548f30','#b4d98c','#ffad43','#cdaa49'][i],'#fffbb7'],
    design:i===5?'lamp':Array.from({length:16},(_,j)=>j===0?'333..33..333.333':i===3?'3232323232323232':'3333333333333333'),
  }))
  const {level,assets}=await post('scenes',{requestId:randomUUID(),plan:{...platformFixture,props},size:32})
  async function open(){
    await page.goto('/')
    const click=text=>page.getByText(text,{exact:true}).filter({visible:true}).first().click()
    await click('OK')
    if(!await page.locator('.level-workspace:visible').count())await click('Niveles')
    await click('Crear con IA')
    await page.locator('.scene-recent button').filter({hasText:level.name}).first().click()
    await page.locator('.scene-picks button').first().waitFor()
    await page.getByText(/Props · 7/).filter({visible:true}).first().click()
    await page.locator('.lib-card canvas').nth(6).waitFor()
    await page.waitForTimeout(400)
  }
  await open()
  const first=await page.locator('.lib-card').first().boundingBox()
  const last=await page.locator('.lib-card').nth(6).boundingBox()
  await page.screenshot({path:'docs/art-engine/props-'+(before?'before':'after')+'.png',
    clip:{x:first.x,y:first.y,width:last.x+last.width-first.x,height:first.height}})
  if(!before){
    // Recreate old gallery data in this disposable account only.
    for(const a of assets){
      if(a.rows!==1)continue
      const data=Buffer.alloc(32*32*4)
      const color=props.find(p=>p.name===a.name).palette[2]
      for(let i=0;i<32*32;i++)data.writeUInt32BE(parseInt(color.slice(1)+'ff',16),i*4)
      await post('items/assets',{...a,pixels:data.toString('base64')})
    }
    await open()
    await page.getByRole('button',{name:'Mejorar props'}).click()
    const dialog=page.locator('dialog:has(.prop-repair)')
    assert.equal(await dialog.locator('.prop-repair').count(),6)
    await dialog.screenshot({path:'docs/art-engine/props-repair.png'})
    await dialog.getByText('Usar copia').first().click()
    await page.waitForFunction(()=>document.querySelectorAll('.prop-repair').length===5)
    await dialog.getByText('Cerrar').click()
    const copy=page.locator('.scene-picks button').filter({hasText:'Pixel'})
    await copy.waitFor()
    await page.keyboard.press('Control+z')
    await copy.waitFor({state:'detached'})
    await page.keyboard.press('Control+y')
    await copy.waitFor()
    await page.locator('.level-toolbar-primary').getByText('Guardar',{exact:true}).first().click()
    const saved=page.waitForResponse(r=>r.url().endsWith('/items/levels')&&r.request().method()==='POST')
    await page.getByText('Overwrite',{exact:true}).click()
    const row=await (await saved).json()
    const all=await (await api.get('/api/items/assets')).json()
    assert.equal(all.length,8)
    const newId=all.find(a=>a.name.includes('Pixel')).id
    assert.deepEqual(row.placed_props,level.placed_props.map(p=>p.assetId===assets[0].id?{...p,assetId:newId}:p))
    await page.reload()
    await page.getByText('OK',{exact:true}).first().click()
    if(!await page.locator('.level-workspace:visible').count())await page.getByText('Niveles',{exact:true}).first().click()
    await page.getByText('Crear con IA',{exact:true}).first().click()
    await page.locator('.scene-recent button').first().click()
    await copy.waitFor()
  }
  console.log('Props OK',assets.length)
}finally{
  await browser.close()
  execFileSync('docker',['compose','exec','-T','db','psql','-U','postgres','-d','studio','-c',"delete from accounts where email='"+email+"'"])
}
