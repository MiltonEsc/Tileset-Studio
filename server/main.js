import {saveScene} from './scenes.js'
import express from 'express'
import {rateLimit} from 'express-rate-limit'
import {randomBytes,scrypt,timingSafeEqual,createHash} from 'node:crypto'
import {promisify} from 'node:util'
import pg from 'pg'
import {handle} from './art.js'

const db=new pg.Pool()
db.on('error',err=>console.error('PostgreSQL',err.code))
const one=async(sql,args)=>(await db.query(sql,args)).rows[0]
const digest=s=>createHash('sha256').update(s).digest('hex')
const token=()=>randomBytes(32).toString('hex')
const derive=(password,salt)=>promisify(scrypt)(password,salt,64,{N:32768,maxmem:64*1024*1024})
const hash=async(password,salt=token())=>salt+':'+(await derive(password,salt)).toString('hex')

if(process.argv[2]==='recover'){
  const code=token()
  const row=await one("update accounts set recovery_hash=$1,recovery_until=now()+interval '15 minutes' where email=$2 returning id",
    [digest(code),process.argv[3]?.trim().toLowerCase()])
  if(!row)throw Error('Cuenta no encontrada')
  console.log('http://127.0.0.1:3080/#recover='+code)
  await db.end()
  process.exit(0)
}

const app=express()
app.disable('x-powered-by')
app.use('/api',(req,res,next)=>{
  res.set('Cache-Control','no-store')
  if(!['localhost:3080','127.0.0.1:3080'].includes(req.headers.host))return res.sendStatus(403)
  if(req.method!=='GET' && (req.headers['content-type']?.split(';')[0]!=='application/json' || req.headers.origin && req.headers.origin!=='http://'+req.headers.host))return res.sendStatus(403)
  req.digest=digest(req.headers.cookie?.match(/(?:^|; *)studio=([a-f0-9]{64})(?:;|$)/)?.[1]||'')
  next()
})
const cookie={httpOnly:true,sameSite:'strict',path:'/api'}
app.use('/api/auth',rateLimit({windowMs:60000,limit:25}),express.json({limit:'4kb'}))
app.post('/api/auth/:action',async(req,res)=>{
  const {action}=req.params
  if(action==='logout'){
    await db.query('delete from sessions where digest=$1',[req.digest])
    return res.clearCookie('studio',cookie).json({})
  }
  const {password,code}=req.body
  const email=String(req.body.email||'').trim().toLowerCase()
  if(typeof password!=='string'||password.length<8||password.length>256)return res.status(400).json({error:'Usa de 8 a 256 caracteres.'})
  let user
  if(action==='recover'){
    if(!/^[a-f0-9]{64}$/.test(code))return res.sendStatus(400)
    user=await one(`with changed as (
      update accounts set password_hash=$1,recovery_hash=null,recovery_until=null
      where recovery_hash=$2 and recovery_until>now() returning id,email
    ), revoked as (delete from sessions where account in (select id from changed))
    select * from changed`,[await hash(password),digest(code)])
  }else if(action==='signup'){
    if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)||email.length>254)return res.sendStatus(400)
    user=await one('insert into accounts(email,password_hash) values($1,$2) on conflict do nothing returning id,email',[email,await hash(password)])
    if(!user)return res.status(409).json({error:'Esta cuenta ya existe.'})
  }else if(action==='login'){
    const row=await one('select * from accounts where email=$1',[email])
    const [salt,stored]=row?.password_hash.split(':')||[token(),token()+token()]
    if(timingSafeEqual(await derive(password,salt),Buffer.from(stored,'hex'))&&row)user={id:row.id,email}
  }
  if(!user)return res.status(401).json({error:'Credenciales incorrectas o enlace caducado.'})
  const id=token()
  await db.query('delete from sessions where expires<=now() or digest=$1',[req.digest])
  await db.query('insert into sessions(digest,account) values($1,$2)',[digest(id),user.id])
  res.cookie('studio',id,{...cookie,maxAge:604800000}).json(user)
})
app.use('/api',async(req,res,next)=>{
  req.user=await one('select a.id,a.email from sessions s join accounts a on s.account=a.id where digest=$1 and expires>now()',[req.digest])
  if(req.path==='/session')return res.json(req.user||null)
  if(!req.user)return res.sendStatus(401)
  next()
})
app.post('/api/scenes',express.json({limit:'96kb'}),async(req,res)=>{
  res.json(await saveScene(db,req.user.id,req.body||{}))
})
app.post('/api/art',async(req,res)=>{
  const job=new AbortController()
  res.on('close',()=>job.abort())
  const request=new Request('http://localhost/art',{method:'POST',body:req,duplex:'half',
    headers:{Authorization:'Bearer '+req.digest},signal:job.signal})
  const result=await handle(request,{key:process.env.OPENAI_API_KEY,auth:()=>req.user,
    charge:async(id,n)=>(await one('select reserve_art_units($1,$2) as ok',[id,n])).ok})
  res.status(result.status).json(await result.json())
})
const fields='content,id,created_at,updated_at'
const format=({content,...row})=>({...content,...row})
app.use('/api/items/:kind',(req,res,next)=>{
  if(!['levels','stamps','tilesets','assets'].includes(req.params.kind))return res.sendStatus(404)
  req.scope=[req.user.id,req.params.kind]
  next()
})
app.get('/api/items/:kind',async(req,res)=>{
  const result=await db.query('select '+fields+' from documents where owner=$1 and kind=$2 order by created_at',req.scope)
  res.json(result.rows.map(format))
})
app.post('/api/items/:kind',express.json({limit:'32mb'}),async(req,res)=>{
  const {id,...data}=req.body
  if(typeof data.name!=='string'||data.name.length>512)return res.sendStatus(400)
  const row=id
    ? await one('update documents set content=$3,updated_at=now() where owner=$1 and kind=$2 and id=$4 returning '+fields,[...req.scope,data,id])
    : await one('insert into documents(owner,kind,content) values($1,$2,$3) returning '+fields,[...req.scope,data])
  if(!row)return res.sendStatus(404)
  res.json(format(row))
})
app.delete('/api/items/:kind/:id',async(req,res)=>{
  const row=await one('delete from documents where owner=$1 and kind=$2 and id=$3 returning id',[...req.scope,req.params.id])
  if(!row)return res.sendStatus(404)
  res.json(row)
})
app.use(express.static('dist'))
app.use((err,req,res,next)=>{
  console.error('API',err.code||err.name)
  res.sendStatus(err.status|| (err.code==='22P02'?400:500))
})
await db.query('select id from documents limit 0')
app.listen(3080,()=>console.log('Tileset Studio ready'))
