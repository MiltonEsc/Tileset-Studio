// Metadata follows the original ImageData through array copies. Replacing a
// tile manually detaches its generator without changing the project format.
export const shapes=new WeakMap()
const derived=new WeakMap()
export function structuralAtlas(source,pick){
  if(derived.has(source))return derived.get(source)
  const frames=[source.tiles,...(source.frames||[])]
  const blocks=frames.map(f=>f.slice())
  const origins=[],sets=new Map()
  for(let i=1;i<48;i++){
    if(source.overrides?.[i])continue
    const makers=frames.map(f=>shapes.get(f[i]))
    if(makers.some(m=>!m?.amount))continue
    const {amount,seed}=makers[0]
    const count=i===47?6:3
    sets.set(i,{amount,seed,count,start:blocks[0].length})
    for(let n=1;n<=count;n++){
      origins.push(i)
      makers.forEach((m,j)=>blocks[j].push(m.render(n)))
    }
  }
  if(!sets.size)return source
  const resolve=(id,x,y)=>{
    const info=sets.get(id)
    if(!info||pick(x^info.seed,y+731,100)>=info.amount)return id
    const offset=pick(Math.floor(x/2)^info.seed,y+178,info.count)
    return info.start+((offset+(x&1)*(info.count/2|0)+2*y)%info.count+info.count)%info.count
  }
  const atlas={...source,tiles:blocks[0],frames:blocks.slice(1),resolve,origins}
  derived.set(source,atlas)
  return atlas
}
