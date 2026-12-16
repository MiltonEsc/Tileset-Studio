import {artError} from './artErrors.js'
import {connected} from '../lib/api.js'
// `confirmed`: the caller already asked the user for this spend (e.g. one
// confirmation for all the images of a generated level).
export async function requestArt(payload,signal,{reconstruction=false,confirmed=false}={}){

  const es=localStorage.getItem('ts.language')!=='en'
  if(!connected)throw Error(es?'Inicia sesión para usar OpenAI.':'Sign in to use OpenAI.')
  if(payload.kind!=='text'&&!confirmed&&!(reconstruction&&payload.kind==='edit'&&payload.quality==='low')){
    const cost=({low:5,medium:10,high:20})[payload.quality||'low']
    const message=es?'Generar una imagen de 1024 × 1024 con OpenAI. Consume '+cost+' unidades de la cuota diaria y puede generar cargos. ¿Continuar?':
      'Generate one 1024 × 1024 image with OpenAI for '+cost+' daily quota units? API charges may apply.'
    if(!window.confirm(message))throw new DOMException('Cancelled','AbortError')
  }
  const res=await fetch('/api/art',{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)})
  if(res.status===503)throw Error(es?'Configura OPENAI_API_KEY en .env y reinicia el servicio app.':'Configure OPENAI_API_KEY in .env and restart app.')
  if(!res.ok){
    throw Error(artError(await res.json().catch(()=>null),res.status,es))
  }
  return res.json()
}
