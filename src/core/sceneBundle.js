import {moonProp,moonTint} from './moonProps.js'
import {platformSprite} from './platformSprites.js'
import {woodlandType,woodlandKeys,woodlandPixels,usableSprite} from './sceneProps.js'
import {validateScene} from './sceneSpec.js'
import {propByKey} from './profileArt.js'
import {BIOME_MAP} from '../constants/biomes.js'
import {directionDefaults} from './direction.js'
import {pickVariant} from './tileVariants.js'
import {bytesToBase64} from '../lib/serialize.js'
import {encodeGrid,readLevelLayers} from './materialGrid.js'
import {playWorld,spawn} from './playtest.js'

const width=48,height=24
const range=(a,n,limit)=>Math.min(a+n,limit)

function makeGrid(regions,fill){
  const grid=new Uint8Array(width*height)
  if(fill)return grid.fill(1)
  for(const {shape,x,y,w,h} of regions){
    const right=range(x,w,width),bottom=range(y,h,height)
    for(let j=y;j<bottom;j++)for(let i=x;i<right;i++){
      const u=(2*i+1-right-x)/(right-x),v=(2*j+1-bottom-y)/(bottom-y)
      if(shape==='box'||u*u+v*v<=1)grid[j*width+i]=1
    }
  }
  return grid
}

function makeAsset(group,size,side=false,moon=false,seed=0){
  const design=Array.isArray(group.design)?woodlandType(group.name):group.design
  const native=moonProp(design,size)
  const detailed=native||((side||design==='rock')?platformSprite(design,size,group.count>1,seed):null)
  if(moon&&detailed&&!native)moonTint(detailed)
  if(detailed)return {name:group.name,design,cols:detailed.cols,rows:detailed.rows,base:0,tile_size:size,pixels:bytesToBase64(detailed.pixels)}

  const colors=group.palette.map(hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)))
  const custom=Array.isArray(group.design)
  const key=woodlandKeys.includes(group.design)?group.design:
    custom?woodlandType(group.name):null
  if(key)return {name:group.name,design:key,cols:1,rows:1,base:0,tile_size:size,
    pixels:bytesToBase64(woodlandPixels(key,size,colors[2]))}
  if(custom&&!usableSprite(group.design))throw Error('Invalid scene')
  const sprite=custom?null:propByKey['studio.v1.'+group.design]
  const {cols=1,rows=1,base=0}=sprite||{}
  const pixels=new Uint8ClampedArray(cols*rows*size*size*4)
  for(let y=0;y<rows*size;y++)for(let x=0;x<cols*size;x++){
    const u=Math.floor(x*16/size),v=Math.floor(y*16/size)
    const index=(y*cols*size+x)*4
    if(sprite){
      const p=(v*cols*16+u)*4
      const original=sprite.pixels
      if(!original[p+3])continue
      const luma=(original[p]+2*original[p+1]+original[p+2])/4
      const tone=colors[luma<65?0:luma<120?1:luma<178?2:3]
      for(let c=0;c<3;c++)pixels[index+c]=Math.round(tone[c]*.68+original[p+c]*.32)
    }else{
      const key=group.design[v][u]
      if(key==='.')continue
      pixels.set(colors[Number(key)-1],index)
    }
    pixels[index+3]=255
  }
  if(!pixels.some(Boolean))throw Error('Invalid scene')
  return {name:group.name,cols,rows,base,tile_size:size,pixels:bytesToBase64(pixels)}
}

// Ocean cells displace buried soil and the thin turf cap directly above them.
function openLakes(layers,grids){
  const water=new Uint8Array(width*height)
  const bank=layers.findIndex(l=>['g-moss','g-stone','forest','g-stonebrick'].includes(l.biome))
  layers.forEach((layer,i)=>{
    if(layer.biome==='ocean')grids[i].forEach((v,k)=>{if(v)water[k]=1})
  })
  const ground=grids.filter((_,i)=>layers[i].biome!=='ocean')
  const solid=k=>ground.some(g=>g[k])
  const surface=new Int16Array(width).fill(-1)
  water.forEach((v,k)=>{
    if(!v)return
    for(const g of ground)g[k]=0
    if(water[k-width])return
    const y=Math.floor(k/width)
    if(y>=height/2)surface[k%width]=y
    if(y>1&&!solid(k-2*width))for(const g of ground)g[k-width]=0
  })
  // Add stepping stones only over wide stretches without an existing crossing.
  if(bank<0)return
  for(let x=0;x<width;){
    if(surface[x]<0){x++;continue}
    const start=x
    while(x<width&&surface[x]>=0)x++
    if(x-start<6)continue
    for(let u=start+2;u<x-1;u+=5){
      const y=surface[u]-3
      let clear=true
      for(let col=u-1;col<=u+1;col++)for(let row=y-2;row<surface[col];row++)
        if(solid(row*width+col)||water[row*width+col])clear=false
      if(clear)grids[bank].fill(1,y*width+u-1,y*width+u+2)
    }
  }
}

// Enumerate supported footprints, then give each group a turn before repeating.
function populatePlatforms(plan,assets,terrain,props){
  const used=new Uint8Array(terrain)
  const groups=plan.props.map((group,id)=>{
    const {cols,rows}=assets[id]
    const left=Math.min(group.x,width-cols),right=Math.min(width-cols,left+Math.max(0,group.w-cols))
    const candidates=[]
    for(let x=0;x<=width-cols;x++)for(let y=0;y<height-rows;y++){
      if(group.design==='cascade'){
        if(y>0&&terrain[(y-1)*width+x]===2&&terrain[(y+rows)*width+x]===1)
          candidates.push({x,y,score:Math.abs(group.x-x)+Math.abs(group.y-y)})
        continue
      }
      if(terrain[(y+rows)*width+x+Math.floor(cols/2)]!==2)continue
      const distance=Math.max(group.y-y,0,y-group.y-Math.max(0,group.h-rows))
      const landmark=group.design==='portal'||group.design==='ancient'
      const feet=(y+rows)*width+x
      const unsupported=landmark&&(terrain[feet]!==2||terrain[feet+cols-1]!==2)
      const score=(unsupported?2000:0)+(group.design==='ancient'?x*.6:0)+30*Math.max(left-x,0,x-right)+distance+pickVariant(plan.seed+id,y*width+x,65536)/65536
      candidates.push({x,y,score})
    }
    return {id,cols,rows,count:group.count,candidates:candidates.sort((a,b)=>b.score-a.score)}
  })
  for(let n=0;n<40;n++)for(const {id,cols,rows,count,candidates} of groups){
    if(n>=count)continue
    while(candidates.length){
      const {x,y}=candidates.pop()
      let clear=true
      for(let v=y;v<y+rows;v++)for(let u=x;u<x+cols;u++)if(used[v*width+u])clear=false
      if(!clear)continue
      for(let v=y;v<y+rows;v++)used.fill(1,v*width+x,v*width+x+cols)
      props.push({id:'prop-'+props.length,assetId:id,x,y})
      break
    }
  }
}

// Temporary indices are replaced with user-owned document IDs in one transaction.
export function buildScene(plan,size){
  validateScene(plan)
  if(![8,16,32,64].includes(size))throw Error('Invalid scene')
  const top=plan.perspective==='topdown'
  const terrain=new Uint8Array(width*height)
  const tilesets=[],layers=[],assets=[],props=[]
  const moon=!top&&plan.sky==='moonforest'
  const forest=moon||!top&&plan.layers.some(l=>['forest','g-moss','g-grass','grassland'].includes(l.biome))
  const pad=moon?3:0
  const surfaces={forest:'turf','g-grass':'turf',grassland:'turf','g-moss':'turf','g-dirt':'soil',ocean:'pool','g-stonebrick':'block'}
  const grids=plan.layers.map((l,i)=>makeGrid(l.regions,top&&i===0))
  if(!top)openLakes(plan.layers,grids)
  for(const [i,layer] of plan.layers.entries()){
    const {biome,colors,name}=layer
    const grid=grids[i]
    grid.forEach((v,k)=>{if(v)terrain[k]=top?(i>0&&layer.blocks?2:1):(biome==='ocean'?1:2)})
    const definition={mode:'procedural',biomeId:biome,label:name,colors,proceduralParams:{
      ...BIOME_MAP[biome].proceduralParams,seed:(plan.seed+i)>>>0,
      ...(forest&&surfaces[biome]?{sideArt:surfaces[biome]}:{}),
      ...(moon?{moonlit:true}:{}),
      art:{...directionDefaults,variation:85},
    }}
    tilesets.push({name,tile_size:size,definition})
    const tileset={name,tileSize:size,definition,blocks:top&&i>0&&layer.blocks}
    if(!top&&biome==='ocean')tileset.liquid=true
    if(!i)tileset.profile={profileId:'ai',profileVersion:1,generatorVersion:1,
      seed:plan.seed,perspective:plan.perspective,spawn:[plan.startX,plan.startY+pad]}
    const pixels=pad?new Uint8Array(width*(height+pad)):grid
    if(pad)pixels.set(grid,pad*width)
    layers.push({id:'terrain-'+i,kind:'autotile',name,tileset,...encodeGrid(pixels)})
  }
  if(!top){
    layers[0].tileset.profile.backdrop=moon?'moonforest':plan.sky==='night'?'night':forest?'woodland':'hills'
    assets.push(...plan.props.map((g,i)=>makeAsset(g,size,true,moon,plan.seed+i)))
    populatePlatforms(plan,assets,terrain,props)
  }
  const used=new Uint8Array(width*height)
  if(top)for(const [i,group] of plan.props.entries()){
    const asset=makeAsset(group,size)
    const id=assets.length
    const {cols,rows}=asset
    const x0=Math.min(width-cols,group.x),y0=Math.min(height-rows,group.y)
    const dx=Math.max(1,Math.min(width-cols-x0+1,group.w-cols+1))
    const dy=Math.max(1,Math.min(height-rows-y0+1,group.h-rows+1))
    let count=0
    for(let k=0;k<group.count*15+20&&count<group.count;k++){
      const rand=n=>pickVariant(plan.seed+7919*i,k*5+n,65536)
      const x=x0+(!k&&group.count===1?0:rand(1)%dx)
      const y=y0+(!k&&group.count===1?0:rand(2)%dy)
      let clear=true
      for(let v=y;v<y+rows;v++)for(let u=x;u<x+cols;u++){
        const cell=v*width+u
        if(used[cell]||v===y+rows-1&&terrain[cell]===2)clear=false
      }
      if(!clear)continue
      for(let v=y;v<y+rows;v++)used.fill(1,v*width+x,v*width+x+cols)
      props.push({id:'prop-'+props.length,assetId:id,x,y})
      count++
    }
    assets.push(asset)
  }
  if(!props.length)throw Error('Invalid scene')
  props.sort((a,b)=>(a.y+assets[a.assetId].rows)-(b.y+assets[b.assetId].rows))
  if(pad)for(const p of props)p.y+=pad
  const level={name:plan.name,width,height:height+pad,tile_size:size,layers,placed_props:props,seamless_edges:false,grid:''}
  const world=playWorld({width,height:level.height,layers:readLevelLayers(level),placedProps:props},assets)
  const start=spawn(world)
  if(!start)throw Error('Invalid scene')
  layers[0].tileset.profile.spawn=[Math.floor(start.x),Math.ceil(start.y)-1]
  return {level,tilesets,assets}
}
