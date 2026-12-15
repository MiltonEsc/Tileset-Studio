const accents=['#12f6fa','#ff52df','#976bff']
const palette=i=>['#17133a','#553d9c',accents[i%3],'#ebffff']
const group=(design,name,x,y,w,count,i=0)=>({name,design,x,y,w,h:2,count,
  palette:palette(i)})

// Retain the intent of the description even when the model returns a plain night plan.
export function directScene(plan,prompt){
  if(plan.perspective!=='platforms')return plan
  const text=prompt.toLowerCase()
  if(plan.sky!=='moonforest'&&(!/biolumin|fluorescen|fluorecen|ne[oó]n/.test(text)||!/bosque|forest|selva|woodland/.test(text)))return plan
  const layers=plan.layers.map(l=>({...l,regions:[...l.regions]}))
  const wanted=/flotantes|floating|islas/.test(text)
  const pools=layers.filter(l=>l.biome==='ocean').flatMap(l=>l.regions)
  const terrain=layers.find(l=>['forest','g-moss','g-grass','grassland'].includes(l.biome))
  let fall
  if(terrain&&wanted){
    const high=layers.filter(l=>l.biome!=='ocean').flatMap(l=>l.regions).filter(r=>r.y<16&&r.h<=3)
    const islands=[]
    for(const lake of pools){
      if(lake.y<10||lake.w<2||lake.x>45||islands.length>=3)continue
      const x=Math.max(0,Math.min(44,lake.x-1)),y=lake.y-6
      if([...high,...islands].some(r=>r.x<x+5&&r.x+r.w>x-1))continue
      islands.push({shape:'box',x,y,w:4,h:2})
      if(!fall&&/cascada|waterfall/.test(text))fall=group('cascade','Cascada lunar',lake.x,y+2,2,1)
    }
    if(islands.length&&layers.length<5)layers.push({...terrain,biome:'g-moss',name:'Islas de musgo',regions:islands})
    else if(terrain.regions.length+islands.length<=16)terrain.regions.push(...islands)
    else fall=null
  }
  const groups=new Map()
  for(const p of plan.props){
    const name=p.name.toLowerCase()
    const design=/portal|umbral/.test(name)?'portal':/ancestral|ancient/.test(name)?'ancient':
      /hongo|seta|mushroom/.test(name)?'mushroom':/cristal|crystal/.test(name)?'crystal':
      /flor|flower/.test(name)?'flowers':/roca|rock/.test(name)?'rock':
      /farol|lamp/.test(name)?'lamp':p.design
    const key=typeof design==='string'?design:p.name
    const prev=groups.get(key)
    if(prev){
      prev.w=Math.min(48,Math.max(prev.x+prev.w,p.x+p.w)-Math.min(prev.x,p.x))
      prev.x=Math.min(prev.x,p.x)
      prev.count=Math.min(40,prev.count+p.count)
    }else groups.set(key,{...p,design})
  }
  for(const [pattern,key,name,x,n] of [[/portal/,'portal','Portal rúnico',43,1],[/ancestral|ancient/,'ancient','Árbol ancestral',0,2],
    [/farol|lamp/,'lamp','Farol azul',8,2],[/hongos?|mushroom/,'mushroom','Hongos cian',0,5],
    [/cristal|crystal/,'crystal','Cristal violeta',4,4],[/flor|flower/,'flowers','Flores de luz',0,5],
    [/helecho|fern/,'grass','Helechos',0,5]]){
    if(pattern.test(text)&&!groups.has(key))groups.set(key,group(key,name,x,17,48-x,n))
  }
  if(fall)groups.set('cascade',fall)
  const priority=['portal','ancient','cascade','lamp','mushroom','crystal','flowers','grass']
  const order=p=>priority.includes(p.design)?priority.indexOf(p.design):10
  const props=[...groups.values()].sort((a,b)=>order(a)-order(b)).slice(0,10)
  for(const p of props){
    if(p.design==='ancient')Object.assign(p,{x:0,w:42,y:12})
    if(p.design==='portal')Object.assign(p,{count:1,x:44,y:13,w:4})
    if(['mushroom','crystal','flowers','grass'].includes(p.design)){
      Object.assign(p,{x:0,w:48,count:Math.max(4,p.count)})
      if(p.design==='mushroom')p.palette=palette(0)
      if(p.design==='crystal')p.palette=palette(2)
    }
  }
  if(groups.has('mushroom')&&props.length<10)props.push(group('mushroom','Hongos rosas',0,16,48,4,1))
  return {...plan,sky:'moonforest',layers,props}
}
