import {useState,useRef,useEffect} from 'react'

export function useAIModel(){
  const [loading,setLoading]=useState(false)
  const [error,setError]=useState('')
  const active=useRef(null)
  function cancel(){
    active.current?.abort()
    active.current=null
    setLoading(false)
  }
  useEffect(()=>()=>{active.current?.abort();active.current=null},[])
  async function run(fn){
    active.current?.abort()
    const job=new AbortController()
    active.current=job
    setLoading(true)
    setError('')
    try{
      const value=await fn(job.signal)
      if(active.current===job)return value
    }catch(e){
      if(active.current===job && e.name!=='AbortError')setError(e.message)
    }finally{
      if(active.current===job)cancel()
    }
  }
  return {loading,error,run,cancel,clearError:()=>setError('')}
}
