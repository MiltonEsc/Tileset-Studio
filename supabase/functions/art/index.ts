import {createClient} from 'npm:@supabase/supabase-js@2'
import {handle} from './handler.js'
const admin=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  {auth:{persistSession:false,autoRefreshToken:false}})
Deno.serve(req=>handle(req,{
  key:Deno.env.get('OPENAI_API_KEY'),
  auth:async(token:string)=>(await admin.auth.getUser(token)).data.user,
  charge:async(uid:string,units:number)=>{
    const {data,error}=await admin.rpc('reserve_art_units',{uid,units})
    if(error)throw error
    return data===true
  }
}))
