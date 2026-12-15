import { palettes } from './palette.js'
import { encodeGrid } from './materialGrid.js'
import { meadowProject } from './meadow.js'
import { pickVariant } from './tileVariants.js'

export const profiles = {
  meadow:['Plataformas · Pradera','Platforms · Meadow'],
  forest:['Pixel art moderno · Bosque','Modern pixel art · Forest'],
  retro:['RPG retro · Pueblo','Retro RPG · Village'],
  rural:['RPG rural · Granja','Rural RPG · Farm'],
}

export function sceneProject(id,size,seed) {
  if(id==='meadow') return meadowProject(size,seed)
  const width=48,height=24,grid=new Uint16Array(width*height).fill(1)
  const props=[]
  const place=(key,x,y)=>props.push({id:'p'+props.length,assetId:'studio.v1.'+key,x,y})
  const plot=(x,y,w,h,value)=>{
    for(let j=y;j<y+h;j++) grid.fill(value,j*width+x,j*width+x+w)
  }
  const pond=(cx,cy,rx,ry)=>{
    for(let y=0;y<height;y++) for(let x=0;x<width;x++){
      const d=Math.hypot((x-cx)/rx,(y-cy)/ry)
      if(d<1+.048*Math.sin(x*2+y)) grid[y*width+x]=4
    }
  }
  const profile={profileId:id,profileVersion:1,generatorVersion:1,seed,perspective:'topdown',spawn:[22,12]}
  plot(21,0,3,height,2)
  plot(0,11,width,3,2)
  if(id==='forest') {
    profile.effects={lighting:true,hour:22,water:true,economy:false}
    grid.fill(1)
    pond(34,7,8,5)
    pond(9,19,6,3.5)
    for(let x=0;x<width;x++) {
      const y=Math.round(13+2.4*Math.sin(x/5))
      plot(x,y,1,3,2)
    }
    plot(21,5,3,10,2)
    place('inn',20,2)
    const trees=[]
    for(let i=0;i<210;i++) {
      const x=pickVariant(i+seed,23,46),y=pickVariant(i+77,seed,21)
      if((x>=17 && x<=24 && y<14) || grid[(y+3)*width+x+1]!==1 || grid[(y+2)*width+x+1]!==1) continue
      if(trees.some(t=>Math.abs(t.x-x)<3 && Math.abs(t.y-y)<3)) continue
      trees.push({x,y})
      place(pickVariant(seed+x,y+1,5)<2?'oak':'fir',x,y)
    }
    for(const [x,y] of [[4,14],[13,12],[19,5],[24,10],[30,11],[39,14],[44,11]]) place('lamp',x,y)
  }
  if(id==='retro') {
    profile.palette=palettes.orchard
    pond(40,18,6,4)
    for(const [x,y] of [[5,3],[13,4],[27,3],[36,4],[6,16],[27,16]]) {
      place(x%2?'farm':'inn',x,y)
      if(y<11) plot(x+2,y+4,1,11-y-4,2)
      if(y>13) plot(x+2,14,1,y-14,2)
      place('lamp',x+5,y+3)
    }
    for(const x of [1,10,18,24,33,42]) place('oak',x,1)
    for(const [x,y] of [[3,8],[30,8],[14,16],[41,7]]) for(let j=0;j<3;j++)
      for(let i=0;i<5;i++) if(pickVariant(seed+i,j+x,7)) place('grass',x+i,y+j)
  }
  if(id==='rural') {
    pond(36,6,7,4)
    plot(11,7,2,5,2)
    place('farm',9,4)
    for(const x of [4,13,29,37]) {
      plot(x,16,6,5,2)
      for(let j=0;j<5;j+=2) for(let i=0;i<6;i++) place('crop',x+i,16+j)
      for(let i=0;i<6;i+=2) place('fence',x+i,15)
    }
    for(const [x,y] of [[2,1],[5,4],[15,1],[17,6],[25,3],[26,7],[43,1],[44,6],[1,18],[44,18],[25,17]]) place('oak',x,y)
    place('lamp',19,10); place('lamp',24,12)
  }
  if(id!=='forest') for(let x=0;x<46;x+=4) {
    if(x>=18 && x<=24) continue
    if(pickVariant(seed,x,3) && (x<3 || x>=44)) place('fir',x,20)
  }
  const tileset={name:profiles[id][0],tileSize:size,definition:{mode:'procedural',biomeId:'g-grass'},profile}
  return {width,height,tile_size:size,layers:[{id:'ground',kind:'autotile',name:'Terreno',tileset,...encodeGrid(grid)}],
    placed_props:props.sort((a,b)=>a.y-b.y),seamless_edges:false}
}
