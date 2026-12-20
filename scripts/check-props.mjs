import {chromium} from 'playwright'
import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {platformFixture} from './sceneFixture.mjs'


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
    await click('Crear proyecto')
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
  await page.screenshot({path:'docs/art-engine/props-after.png',
    clip:{x:first.x,y:first.y,width:last.x+last.width-first.x,height:first.height}})
  assert.equal(await page.getByText('Mejorar props').count(),0)
  for(const a of assets){
    const pixels=Buffer.from(a.pixels,'base64')
    const colors=new Set()
    for(let i=0;i<pixels.length;i+=4)colors.add(pixels.readUInt32BE(i))
    assert.ok(colors.has(0)&&colors.size>=5,a.name)
  }
  console.log('Props OK',assets.length)
}finally{
  await browser.close()
  execFileSync('docker',['compose','exec','-T','db','psql','-U','postgres','-d','studio','-c',"delete from accounts where email='"+email+"'"])
}
