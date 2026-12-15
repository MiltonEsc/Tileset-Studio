export const connected=import.meta.env?.VITE_LOCAL_API==='1'
export async function api(path,body,method=body?'POST':'GET'){
  if(!connected)throw Error('Inicia Tileset Studio con Docker para guardar en PostgreSQL.')
  const res=await fetch('/api/'+path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  const data=await res.json().catch(()=>null)
  if(!res.ok)throw Error(data?.error||'API '+res.status)
  return data
}
