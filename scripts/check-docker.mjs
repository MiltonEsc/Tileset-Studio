import {chromium,request} from 'playwright'
import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'

const compose=(...args)=>execFileSync('docker',['compose','exec','-T',...args],{encoding:'utf8'})
const url='http://127.0.0.1:3080'
const browser=await chromium.launch()
const other=await request.newContext({baseURL:url})
const email=randomUUID()+'@example.invalid',second=randomUUID()+'@example.invalid'
const password=randomUUID()
try{
 const page=await browser.newPage({baseURL:url,viewport:{width:1600,height:960}})
 page.setDefaultTimeout(6000)
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 const api=page.request
 assert.equal((await api.get('/api/items/levels')).status(),401)
 await page.goto('/')
 await page.getByText('Crear cuenta',{exact:true}).first().click()
 await page.fill('#auth-email',email)
 await page.fill('#auth-password',password)
 await page.locator('#auth-password').press('Enter')
 await page.getByText('Crear proyecto',{exact:true}).first().click()
 await page.locator('.lib-name:visible').fill('Test Docker')
 const saving=page.waitForResponse(r=>r.url().endsWith('/api/items/tilesets')&&r.request().method()==='POST')
 await page.locator('.lib-head:visible').getByText('Guardar',{exact:true}).click()
 assert.ok((await saving).ok())
 const {id}=await (await api.get('/api/session')).json()
 assert.match(id,/^[a-f0-9-]{36}$/)
 const sql=q=>compose('db','psql','-U','postgres','-d','studio','-Atc',q).trim()
 assert.equal(sql("set role studio_api;select reserve_art_units('"+id+"',1)").split('\n').at(-1).trim(),'t')
 assert.equal(sql("select reserve_art_units('"+id+"',5)"),'f')
 assert.ok([400,503].includes((await api.post('/api/art',{data:{kind:'invalid'}})).status()))
 await page.reload()
 await page.locator('.account-email').waitFor()
 assert.equal((await (await api.get('/api/items/tilesets')).json())[0].name,'Test Docker')
 assert.ok((await other.post('/api/auth/signup',{data:{email:second,password}})).ok())
 for(const kind of ['levels','stamps','assets','tilesets']){
   const path='/api/items/'+kind
   const data={name:'record',layers:[{id:'a'}],width:1,height:1}
   const row=await (await api.post(path,{data})).json()
   assert.ok(row.id)
   if(kind==='levels'&&process.argv.includes('--restart')){
     execFileSync('docker',['compose','stop','app','db'])
     execFileSync('docker',['compose','up','-d','--wait','db','app'])
     await page.waitForTimeout(2000)
     const stored=await (await api.get(path)).json()
     assert.deepEqual(stored.find(item=>item.id===row.id).layers,data.layers)
     console.log('Level and session persisted across service restart')
   }
   assert.deepEqual(await (await other.get(path)).json(),[])
   assert.equal((await other.post(path,{data:row})).status(),404)
   assert.equal((await other.delete(path+'/'+row.id,{headers:{'Content-Type':'application/json'}})).status(),404)
   assert.equal((await (await api.post(path,{data:{...row,name:'changed'}})).json()).name,'changed')
   assert.ok((await api.delete(path+'/'+row.id,{headers:{'Content-Type':'application/json'}})).ok())
 }
 const link=compose('app','node','server/main.js','recover',email).trim()
 const recovery=await request.newContext({baseURL:url})
 const next=randomUUID()
 const reset={code:new URL(link).hash.slice(9),password:next}
 assert.ok((await recovery.post('/api/auth/recover',{data:reset})).ok())
 assert.equal((await recovery.post('/api/auth/recover',{data:reset})).status(),401)
 assert.equal((await api.get('/api/items/levels')).status(),401)
 assert.ok((await api.post('/api/auth/login',{data:{email,password:next}})).ok())
 assert.ok((await api.post('/api/auth/logout',{data:{}})).ok())
 assert.equal((await api.get('/api/items/levels')).status(),401)
 assert.deepEqual(errors,[])
 console.log('Docker OK: registration, gallery save, reload, CRUD, isolation, single-use recovery, login and logout')
}finally{
 await browser.close()
 await other.dispose()
 compose('db','psql','-U','postgres','-d','studio','-c',"delete from accounts where email in ('"+email+"','"+second+"')")
}
