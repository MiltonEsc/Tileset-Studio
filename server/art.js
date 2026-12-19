import {inventoryFormat,inventoryInstructions,validateInventory} from '../src/core/decomposition.js'
import {sceneReferenceInput} from '../src/core/sceneReference.js'
import {directScene} from '../src/core/sceneDirection.js'
import {buildScene} from '../src/core/sceneBundle.js'
import {sceneFormat,sceneInstructions,parseScene,editPrompt,validateScene} from '../src/core/sceneSpec.js'
import {paletteFormat,platformFormat,platformInstructions,revisionFormat,revisionInstructions} from '../src/core/artSpec.js'
import {critiqueFormat,critiqueInstructions,parseCritique,critiqueInput,validLevelPng} from '../src/core/planCritique.js'
import {styleFormat,styleInstructions,styleInput,parseStyle,validReferencePng} from '../src/core/styleSheet.js'
const headers={'Cache-Control':'no-store'}
const reply=(status,data={})=>Response.json(data,{status,headers})
const png=s=>typeof s==='string' && s.startsWith('iVBORw0KGgo') && s.length<=12000000 && /^[A-Za-z0-9+/]+=*$/.test(s)
export async function handle(req,{auth,charge,refund,key,send=fetch}){
  if(req.method==='OPTIONS')return reply(200)
  if(req.method!=='POST')return reply(405)
  if(!key)return reply(503)
  const token=req.headers.get('authorization')
  if(!token?.startsWith('Bearer '))return reply(401)
  let reservation,operation,requestId
  async function fail(status,code,upstream){
    let restored=false
    if(reservation&&refund&&code!=='cancelled'){
      try{restored=await refund(...reservation)}catch{console.warn('art refund failed',requestId)}
    }
    console.warn('art failure',{operation,code,status,upstream,requestId,restored})
    return reply(status,{code,requestId,restored})
  }
  try{
    const user=await auth(token.slice(7))
    if(!user?.id||user.is_anonymous)return reply(401)
    const stream=req.body?.getReader()
    if(!stream)return reply(400)
    const decoder=new TextDecoder()
    let raw='',bytes=0
    while(true){
      const {done,value}=await stream.read()
      if(done)break
      bytes+=value.length
      if(bytes>6000000){await stream.cancel();return reply(413)}
      raw+=decoder.decode(value,{stream:true})
    }
    let input
    try{input=JSON.parse(raw+decoder.decode())}catch{return reply(400)}
    const {kind,prompt,system='',image,quality='low'}=input||{}
    if(!['text','image','edit'].includes(kind)||typeof prompt!=='string'||!prompt.trim()||prompt.length>8000||
      typeof system!=='string'||system.length>20000||!['low','medium','high'].includes(quality))return reply(400)
    const text=kind==='text'
    const scene=text&&input.scene===true
    const inventory=text&&input.inventory===true
    if(inventory&&(scene||input.reference?.mode!=='layout'))return reply(400)
    // A retry may carry the previous plan to edit instead of starting over.
    let scenePrompt=prompt
    if(input.previous!==undefined){
      if(!scene||JSON.stringify(input.previous).length>60000)return reply(400)
      try{scenePrompt=editPrompt(prompt,input.previous)}catch{return reply(400)}
    }
    let reference
    if(input.reference!==undefined){
      if(!scene&&!inventory)return reply(400,{code:'reference'})
      try{reference=sceneReferenceInput(scenePrompt,input.reference)}
      catch{return reply(400,{code:'reference'})}
    }
    const revision=text&&input.revision===true
    const critique=text&&input.critique===true&&!scene&&!inventory&&!revision
    const style=text&&input.style===true&&!scene&&!inventory&&!revision&&!critique
    if(style){if(!validReferencePng(input.image))return reply(400)}
    else if(input.image!==undefined&&kind==='text'&&(!critique||!validLevelPng(input.image)))return reply(400)
    operation=style?'style':inventory?'inventory':scene?"scene":revision?"revision":critique?'critique':kind
    const format=style?styleFormat:inventory?inventoryFormat:scene?sceneFormat:revision?revisionFormat:critique?critiqueFormat:input.platform===true?platformFormat:input.palette===true?paletteFormat:null
    // Level planning and its critique can use a stronger model (SCENE_MODEL);
    // reasoning models get a bounded effort so the output budget is not spent thinking.
    const planning=scene||critique||style||(text&&input.platform===true)
    const model=text?planning?process.env.SCENE_MODEL||'gpt-5.4-mini':'gpt-4.1-mini':'gpt-image-2'
    const reasoning=planning&&/^(gpt-5|gpt-6|o\d)/.test(model)?{reasoning:{effort:process.env.SCENE_REASONING||'low'}}:{}
    const options={model,prompt,quality,size:'1024x1024',n:1}
    const requestHeaders={Authorization:'Bearer '+key}
    let body,path
    if(kind==='edit'){
      if(!png(image))return reply(400)
      const bytes=Uint8Array.from(atob(image),c=>c.charCodeAt(0))
      const view=new DataView(bytes.buffer)
      if(bytes.length<33||view.getUint32(16)>2048||view.getUint32(20)>2048)return reply(400)
      body=new FormData()
      for(const [k,v] of Object.entries(options))body.append(k,String(v))
      body.append('image',new Blob([bytes],{type:'image/png'}),'base.png')
      path='images/edits'
    }else{
      requestHeaders['Content-Type']='application/json'
      body=JSON.stringify(text?{model,instructions:style?styleInstructions:inventory?inventoryInstructions:scene?[sceneInstructions,reference?.instructions].filter(Boolean).join(' '):revision?revisionInstructions:critique?critiqueInstructions:input.platform===true?platformInstructions:system,input:reference?.input??(style?styleInput(prompt,input.image):critique?critiqueInput(prompt,input.image):scene?scenePrompt:prompt),...(format?{text:{format}}:{}),max_output_tokens:scene||inventory?12000:4096,...reasoning,store:false}:options)
      path=text?'responses':'images/generations'
    }
    const units=text?1:({low:5,medium:10,high:20})[quality]
    const bucket=await charge(user.id,units)
    if(!bucket)return reply(429,{code:'local_limit'})
    reservation=[user.id,units,bucket]
    const res=await send('https://api.openai.com/v1/'+path,{method:'POST',headers:requestHeaders,body,
      signal:AbortSignal.any([req.signal,AbortSignal.timeout(text?150000:210000)])})
    requestId=res.headers.get('x-request-id')||undefined
    if(!res.ok){
      const reason=await res.json().then(data=>data?.error?.code).catch(()=>null)
      const code=reason==='insufficient_quota'||reason==='billing_hard_limit_reached'?'api_quota':
        reason==='content_policy_violation'?'refusal':
        reason==='model_not_found'?'model':
        res.status===429?'api_rate':res.status===401?'api_key':res.status===403?'access':
        res.status===400?'invalid_request':'upstream'
      return fail(res.status===429?429:502,code,res.status)
    }
    const json=await res.json()
    if(text){
      const output=json.output?.flatMap(o=>o.content||[]).filter(c=>c.type==='output_text').map(c=>c.text).join('')
      if(json.incomplete_details?.reason==='max_output_tokens')return fail(502,'output_limit')
      if(json.incomplete_details?.reason==='content_filter'||json.output?.some(o=>o.content?.some(c=>c.type==='refusal')))
        return fail(422,'refusal')
      if(json.status!=='completed'||!output?.trim())return fail(502,'incomplete')
      if(inventory){
        try{return reply(200,{inventory:validateInventory(JSON.parse(output)),model})}
        catch{return fail(422,'invalid_scene')}
      }
      if(scene){
        try{
          const plan=validateScene(directScene(parseScene(output),prompt))
          buildScene(plan,16)
          return reply(200,{text:JSON.stringify(plan),model})
        }catch{return fail(422,'invalid_scene')}
      }
      if(style){
        try{return reply(200,{text:JSON.stringify(parseStyle(output)),model})}
        catch{return fail(502,'invalid_response')}
      }
      if(critique){
        try{return reply(200,{text:JSON.stringify({missing:parseCritique(output)}),model})}
        catch{return fail(502,'invalid_response')}
      }
      return reply(200,{text:output,model})
    }
    const result=json.data?.[0]?.b64_json
    return png(result)?reply(200,{image:result,model}):fail(502,'invalid_image')
  }catch(e){
    if(req.signal.aborted)return fail(499,'cancelled')
    if(e.name==='TimeoutError')return fail(504,'timeout')
    return fail(502,!reservation?'internal':e instanceof SyntaxError?'invalid_response':'network')
  }
}
