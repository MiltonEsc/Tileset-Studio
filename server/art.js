import {sceneFormat,sceneInstructions} from '../src/core/sceneSpec.js'
import {paletteFormat,revisionFormat,revisionInstructions} from '../src/core/artSpec.js'
const headers={'Cache-Control':'no-store'}
const reply=(status,data={})=>Response.json(data,{status,headers})
const png=s=>typeof s==='string' && s.startsWith('iVBORw0KGgo') && s.length<=12000000 && /^[A-Za-z0-9+/]+=*$/.test(s)
export async function handle(req,{auth,charge,key,send=fetch}){
  if(req.method==='OPTIONS')return reply(200)
  if(req.method!=='POST')return reply(405)
  if(!key)return reply(503)
  const token=req.headers.get('authorization')
  if(!token?.startsWith('Bearer '))return reply(401)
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
    const revision=text&&input.revision===true
    const format=scene?sceneFormat:revision?revisionFormat:input.palette===true?paletteFormat:null
    const model=text?'gpt-4.1-mini':'gpt-image-2'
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
      body=JSON.stringify(text?{model,instructions:scene?sceneInstructions:revision?revisionInstructions:system,input:prompt,...(format?{text:{format}}:{}),max_output_tokens:scene?8000:4096,store:false}:options)
      path=text?'responses':'images/generations'
    }
    if(!await charge(user.id,text?1:({low:5,medium:10,high:20})[quality]))return reply(429)
    const res=await send('https://api.openai.com/v1/'+path,{method:'POST',headers:requestHeaders,body,
      signal:AbortSignal.any([req.signal,AbortSignal.timeout(110000)])})
    if(!res.ok){
      console.warn('art upstream',res.status,res.headers.get('x-request-id'))
      return reply(res.status===429?429:502)
    }
    const json=await res.json()
    if(text){
      const output=json.output?.flatMap(o=>o.content||[]).filter(c=>c.type==='output_text').map(c=>c.text).join('')
      return output?.trim()&&json.status==='completed'?reply(200,{text:output,model}):reply(502)
    }
    const result=json.data?.[0]?.b64_json
    return png(result)?reply(200,{image:result,model}):reply(502)
  }catch(e){
    console.warn('art request',e.name)
    return reply(e.name==='TimeoutError'?504:502)
  }
}
