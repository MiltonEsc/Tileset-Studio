import {useState,useEffect} from 'react'
import {api,connected} from '../lib/api.js'

export function useAuth(){
  const [user,setUser]=useState(null)
  const [loading,setLoading]=useState(connected)
  const [code,setCode]=useState(()=>location.hash.match(/^#recover=([a-f0-9]{64})$/)?.[1])
  useEffect(()=>{
    if(!connected)return
    let current=true
    api('session').then(data=>{if(current)setUser(data)}).catch(()=>{}).finally(()=>{if(current)setLoading(false)})
    return ()=>{current=false}
  },[])
  return {
    user,loading,configured:connected,recovery:!!code,
    async signIn(email,password){setUser(await api('auth/login',{email,password}))},
    async signUp(email,password){setUser(await api('auth/signup',{email,password}));return {needsConfirmation:false}},
    async signOut(){await api('auth/logout',{});setUser(null)},
    async updatePassword(password){
      setUser(await api('auth/recover',{code,password}))
      history.replaceState(null,'',location.pathname)
      setCode(null)
    }
  }
}
