import {connected} from '../lib/api.js'
export async function requestArt(payload,signal){

  const es=localStorage.getItem('ts.language')!=='en'
  if(!connected)throw Error(es?'Inicia sesión para usar OpenAI.':'Sign in to use OpenAI.')
  if(payload.kind!=='text'){
    const cost=({low:5,medium:10,high:20})[payload.quality||'low']
    const message=es?'Generar una imagen de 1024 × 1024 con OpenAI. Consume '+cost+' unidades de la cuota diaria y puede generar cargos. ¿Continuar?':
      'Generate one 1024 × 1024 image with OpenAI for '+cost+' daily quota units? API charges may apply.'
    if(!window.confirm(message))throw new DOMException('Cancelled','AbortError')
  }
  const res=await fetch('/api/art',{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)})
  if(res.status===503)throw Error(es?'Configura OPENAI_API_KEY en .env y reinicia el servicio app.':'Configure OPENAI_API_KEY in .env and restart app.')
  if(!res.ok){
    if(res.status===429)throw Error(es?'Límite de solicitudes o cuota alcanzado.':'Rate or quota limit reached.')
    throw Error((es?'OpenAI no disponible. Código ':'OpenAI unavailable. Status ')+res.status)
  }
  return res.json()
}
