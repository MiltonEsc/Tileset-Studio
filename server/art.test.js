import {validateScene} from '../src/core/sceneSpec.js'
import {platformExample} from '../src/core/platformExample.js'
﻿import test from 'node:test'
import assert from 'node:assert/strict'
import {handle} from './art.js'
import {parseSpec} from '../src/core/artSpec.js'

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

test('palette accepts fenced JSON and rejects malformed or ambiguous output',()=>{
  const raw=JSON.stringify({biomeId:'forest',seed:4242,colors:{border:'#132133',primary:'#338955',secondary:'#247442',highlight:'#b4d662',shadow:'#163939'}})
  const fence='```'
  for(const label of ['json','JSON','']){
    const text='  '+fence+label+'\r\n'+raw+'\r\n'+fence+'\n'
    assert.deepEqual(parseSpec(text),parseSpec(raw))
    assert.throws(()=>parseSpec(text+text),/Invalid GPT palette/)
  }
  assert.throws(()=>parseSpec('not json'),/Invalid GPT palette/)
})

test('palette request uses the strict server schema',async()=>{
  const result=await call({kind:'text',palette:true,prompt:'bosque magico'},{
    send:async(_,init)=>{
      const {format}=JSON.parse(init.body).text
      assert.equal(format.type,'json_schema')
      assert.equal(format.strict,true)
      assert.ok(format.schema.properties.biomeId.enum.includes('forest'))
      assert.equal(format.schema.properties.colors.required.length,5)
      return Response.json({status:'completed',output:[{content:[{type:'output_text',text:'{}'}]}]})
    }
  })
  assert.equal(result.status,200)
})

test('revision schema is chosen by server, bounded, stateless and charged once',async()=>{
  let units=0
  const result=await call({kind:'text',prompt:'night',revision:true,system:'ignored'},{
    charge:(_,n)=>{units+=n;return true},
    send:async(_,init)=>{
      const body=JSON.parse(init.body)
      assert.notEqual(body.instructions,'ignored')
      assert.equal(body.store,false)
      assert.equal(body.text.format.name,'tileset_revision')
      assert.equal(body.text.format.strict,true)
      const schema=body.text.format.schema
      assert.deepEqual(schema.required,['colors','art'])
      assert.equal(schema.additionalProperties,false)
      for(const group of Object.values(schema.properties)){
        assert.equal(group.additionalProperties,false)
        assert.deepEqual(group.required,Object.keys(group.properties))
        for(const field of Object.values(group.properties))assert.equal(field.anyOf[1].type,'null')
      }
      return Response.json({status:'completed',output:[{content:[{type:'output_text',text:'{}'}]}]})
    },
  })
  assert.equal(result.status,200)
  assert.equal(units,1)
})

test('scene generation uses the server scene schema and one text quota unit',async()=>{
  let charge=0
  const result=await call({kind:'text',scene:true,system:'ignore',prompt:'Granja'},{
    charge:(_,n)=>{charge+=n;return true},
    send:async(_,init)=>{
      const body=JSON.parse(init.body)
      assert.equal(body.text.format.name,'studio_scene')
      assert.equal(body.text.format.strict,true)
      assert.equal(body.text.format.schema.properties.layers.maxItems,5)
      assert.equal(body.max_output_tokens,12000)
      assert.equal(body.store,false)
      assert.notEqual(body.instructions,'ignore')
      return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(platformExample)}]}]})
    },
  })
  assert.equal(result.status,200)
  assert.equal(charge,1)
})

test('scene failures return a safe diagnosis and refund the same local reservation once',async()=>{
  for(const [code,send] of [
    ['api_quota',async()=>Response.json({error:{code:'insufficient_quota',message:'private'}},{status:429})],
    ['api_rate',async()=>new Response('',{status:429})],
    ['api_key',async()=>new Response('',{status:401})],
    ['upstream',async()=>new Response('',{status:503})],
    ['network',async()=>{throw TypeError('private')}],
    ['timeout',async()=>{throw new DOMException('private','TimeoutError')}],
    ['output_limit',async()=>Response.json({status:'incomplete',incomplete_details:{reason:'max_output_tokens'}})],
    ['refusal',async()=>Response.json({output:[{content:[{type:'refusal'}]}]})],
    ['invalid_scene',async()=>Response.json({status:'completed',output:[{content:[{type:'output_text',text:'{}'}]}]})],
  ]){
    const refunds=[]
    const result=await call({kind:'text',scene:true,prompt:'Bosque fluorescente'},{
      send,charge:async()=> '2026-12-15',refund:async(...args)=>{refunds.push(args);return true},
    })
    assert.equal(result.ok,false)
    assert.deepEqual(await result.json(),{code,restored:true})
    assert.deepEqual(refunds,[['u',1,'2026-12-15']])
  }
})

test('local rejection and successful requests never refund',async()=>{
  let refunds=0
  for(const accepted of [true,false]){
    const result=await call({kind:'text',prompt:'a'},{
      charge:async()=>accepted,refund:()=>{refunds++},
      send:async()=>Response.json({status:'completed',output:[{content:[{type:'output_text',text:'ok'}]}]}),
    })
    assert.equal(result.status,accepted?200:429)
  }
  assert.equal(refunds,0)
})

test('a fluorescent forest description survives a generic night response without another request',async()=>{
  const {nightPlan,description,moonPlan}=await import('../scripts/moonFixture.mjs')
  let calls=0
  const result=await call({kind:'text',scene:true,prompt:description},{
    send:async()=>{
      calls++
      return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(nightPlan)}]}]})
    },
  })
  assert.equal(calls,1)
  assert.equal(result.status,200)
  assert.deepEqual(JSON.parse((await result.json()).text),validateScene(moonPlan))
})

test('a scene reference uses a single vision input, and bad images are rejected before charging',async()=>{
  let charge=0
  const options={charge:()=>++charge,send:async(_,init)=>{
    const {input,store}=JSON.parse(init.body)
    assert.equal(store,false)
    assert.equal(input[0].content[1].image_url,'data:image/png;base64,'+png)
    return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(platformExample)}]}]})
  }}
  const body={kind:'text',prompt:'forest',scene:true,reference:{mode:'layout',png,colors:['#537793']}}
  assert.equal((await call(body,options)).status,200)
  assert.equal((await call({...body,scene:false},options)).status,400)
  const large=Buffer.from(png,'base64')
  large.writeUInt32BE(2048,16)
  assert.equal((await call({...body,reference:{...body.reference,png:large.toString('base64')}},options)).status,400)
  assert.equal(charge,1)
})

test('inventory analysis requires visual input and validates coordinates before returning a plan',async()=>{
  const plan={objects:[],terrain:[],particles:[{x:401,y:399,color:'#00ffff'}]}
  const input={kind:'text',prompt:'layers',inventory:true}
  assert.equal((await call(input)).status,400)
  input.reference={mode:'layout',colors:['#000000','#ffffff'],png}
  const send=async(url,init)=>{
    const request=JSON.parse(init.body)
    assert.equal(request.text.format.name,'scene_inventory')
    assert.equal(request.input[0].content[1].type,'input_image')
    return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(plan)}]}]})
  }
  assert.deepEqual((await (await call(input,{send})).json()).inventory,plan)
  plan.particles[0].x=1001
  assert.equal((await call(input,{send})).status,422)
})
