import { GENERATORS } from './levelGenerator.js'

self.onmessage=({data:{type,w,h,base,seeds}})=>{
  const items=seeds.map(seed=>({seed,w,h,grid:GENERATORS[type].fn(w,h,{...base,seed})}))
  self.postMessage(items,items.map(item=>item.grid.buffer))
}
