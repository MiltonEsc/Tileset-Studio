import {chromium} from 'playwright'
import {randomUUID} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'

const browser=await chromium.launch()
const email=randomUUID()+'@example.invalid'
try{
  const page=await browser.newPage({baseURL:'http://127.0.0.1:3080'})
  page.setDefaultTimeout(7000)
  const account=await page.request.post('/api/auth/signup',{data:{email,password:randomUUID()}})
  assert.ok(account.ok())
  const click=text=>page.getByText(text,{exact:true}).filter({visible:true}).first().click()
  let count=0
  await page.route('**/api/art',route=>{
    const {prompt,scene}=route.request().postDataJSON()
    assert.equal(scene,true)
    assert.ok(prompt.length>1600)
    count++
    return route.fulfill({status:502,json:{code:'output_limit',restored:true}})
  })
  await page.goto('/')
  await click('Crear proyecto')
  await click('Niveles')
  await click('Crear con IA')
  await page.locator('#scene-description').fill('Bosque mágico fluorescente con árboles y cristales. '.repeat(40))
  await click('Generar y guardar')
  const message=page.locator('.scene-generator [role=alert]')
  await message.waitFor()
  assert.match(await message.innerText(),/límite de salida.*Se devolvió la cuota de Studio/)
  assert.equal(count,1)
  assert.deepEqual(await (await page.request.get('/api/items/levels')).json(),[])
  console.log('Scene failure message and long prompt OK')
}finally{
  await browser.close()
  execFileSync('docker',['compose','exec','-T','db','psql','-U','postgres','-d','studio','-c',"delete from accounts where email='"+email+"'"])
}
