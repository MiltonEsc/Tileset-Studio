import fs from 'node:fs'
import {randomBytes} from 'node:crypto'
let env=fs.existsSync('.env')?fs.readFileSync('.env','utf8'):'OPENAI_API_KEY=\n'
const previous=env
for(const key of ['POSTGRES_PASSWORD','STUDIO_PASSWORD']){
  const entry=new RegExp('^'+key+'=(.*)$','m')
  const value=env.match(entry)
  if(value?.[1])continue
  const pair=key+'='+randomBytes(32).toString('hex')
  env=value?env.replace(entry,pair):env.trimEnd()+'\n'+pair+'\n'
}
if(env!==previous)fs.writeFileSync('.env',env,{mode:0o600})
