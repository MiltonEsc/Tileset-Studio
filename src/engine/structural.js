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
  // Even positions are anchors. Odd positions exclude both adjacent
  // anchors, so consecutive offsets always differ modulo three.
  function axis(i,seed){
    const left=pick(i>>1,seed,3)
    if(!(i&1))return left
    const right=pick((i>>1)+1,seed,3)
    return left===right?(left+1+pick(i,seed,2))%3:3-left-right
  }
  const resolve=(id,x,y)=>{
    const info=sets.get(id)
    if(!info)return id
    const {amount,seed,start,count}=info
    if(50*((x+y+seed)&1)+pick(x^seed,y+731,50)>=amount)return id
    const group=(axis(x,seed)+axis(y,seed^731))%3
    return start+group+(count===6?3*pick(x^seed,y+178,2):0)
  }
  const atlas={...source,tiles:blocks[0],frames:blocks.slice(1),resolve,origins}
  derived.set(source,atlas)
  return atlas
}
