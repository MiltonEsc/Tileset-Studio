import test from 'node:test'
import assert from 'node:assert/strict'
import {handle} from './handler.js'
import {parseSpec} from '../../../src/core/artSpec.js'

const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
function call(body,options={}){
  const req=new Request('http://localhost',{method:'POST',headers:{Authorization:'Bearer test'},body:JSON.stringify(body)})
  return handle(req,{key:'server',auth:async()=>({id:'u'}),charge:async()=>true,send:async()=>{throw Error('unexpected')},...options})
}
test('requires authentication, a valid prompt and a quota reservation',async()=>{
  const input={kind:'text',prompt:'example'}
  assert.equal((await call(input,{auth:()=>null})).status,401)
  assert.equal((await call(input,{auth:()=>({id:'u',is_anonymous:true})})).status,401)
  assert.equal((await call({...input,prompt:''})).status,400)
  assert.equal((await call(input,{charge:()=>false})).status,429)
  assert.equal((await call(input,{key:''})).status,503)
})
test('only server chooses model, host and tokens',async()=>{
  const res=await call({kind:'text',prompt:'a',model:'other',url:'http://invalid'},{
    send:async(url,init)=>{
      assert.equal(url,'https://api.openai.com/v1/responses')
      assert.equal(JSON.parse(init.body).model,'gpt-4.1-mini')
      assert.equal(init.headers.Authorization,'Bearer server')
      assert.equal(JSON.parse(init.body).store,false)
      return Response.json({status:'completed',output:[{content:[{type:'output_text',text:'hello'}]}]})
    }})
  assert.deepEqual(await res.json(),{text:'hello',model:'gpt-4.1-mini'})
})
for(const kind of ['image','edit'])test(kind+' uses one bounded OpenAI operation',async()=>{
  const response=await call({kind,prompt:'a',image:png},{
    charge:(id,n)=>id==='u'&&n===5,
    send:async(url,init)=>{
      assert.equal(url,'https://api.openai.com/v1/images/'+(kind==='edit'?'edits':'generations'))
      const data=kind==='edit'?Object.fromEntries(init.body):JSON.parse(init.body)
      assert.equal(data.model,'gpt-image-2')
      assert.equal(data.size,'1024x1024')
      assert.equal(Number(data.n),1)
      return Response.json({data:[{b64_json:png}]})
    }})
  assert.equal((await response.json()).image,png)
})
test('rejects invalid image and incomplete response',async()=>{
  assert.equal((await call({kind:'edit',prompt:'a',image:'invalid'})).status,400)
  assert.equal((await call({kind:'text',prompt:'a'},{send:async()=>Response.json({status:'incomplete'})})).status,502)
})
test('GPT specification is restricted to local presets, hex ramps and an unsigned seed',()=>{
  const palette={primary:'#467030',secondary:'#335520',shadow:'#183020',border:'#172820',highlight:'#97ce55'}
  const spec={biomeId:'forest',seed:4242,colors:palette,engine:'other'}
  assert.deepEqual(parseSpec(JSON.stringify(spec)).colors,palette)
  for(const bad of [{biomeId:'__proto__'},{seed:-1},{colors:{}}])assert.throws(()=>parseSpec(JSON.stringify({...spec,...bad})))
})
