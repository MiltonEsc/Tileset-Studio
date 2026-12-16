import {decompose} from './decomposition.js'
import {separateObject} from './objectMask.js'
import {bytesToBase64,base64ToBytes} from '../lib/serialize.js'
import {encodeGrid} from './materialGrid.js'

// A horizontal run of bright, saturated pixels with a sharp upward edge is a
// candidate ledge. This mask never changes any of the reference pixels.
export function detectSurfaces(data,w,h,s){
  const cols=Math.ceil(w/s),rows=Math.ceil(h/s)
  const mask=new Uint8Array(cols*rows)
  const stride=w*4
  const brightness=i=>(data[i]+2*data[i+1]+data[i+2])/4
  for(let y=Math.max(3,s>>1);y<h;y++){
    let start=-1,last=-1
    for(let x=0;x<=w+6;x++){
      const i=y*stride+4*x
      if(x<w&&data[i+3]>128&&brightness(i)>135&&brightness(i)-brightness(i-stride*3)>38){
        if(start<0)start=x
        last=x
      }
      if(start<0||x-last<6)continue
      if(last-start>=Math.max(18,s*1.55)){
        const row=Math.round(y/s)
        for(let u=Math.round(start/s);u<Math.round((last+1)/s)&&row<rows;u++){
          if(!mask[(row-1)*cols+u])mask[row*cols+u]=1
        }
      }
      start=-1
    }
  }
  return mask
}

function valid(value){if(!value)throw Error('Invalid image level')}
export function imageLevel({name,width:w,height:h,pixels,regions=[],surfaces=true,segmented=false,inventory,plate},size){
  valid(typeof name==='string'&&name.trim()&&name.length<=80)
  valid([32,64].includes(size)&&[w,h].every(v=>Number.isInteger(v)&&v>0&&v<=4096))
  const width=Math.ceil(w/size),height=Math.ceil(h/size),n=width*height
  valid(n<=1728&&w*h<=4194304&&typeof pixels==='string'&&pixels.length===4*Math.ceil(w*h*4/3))
  valid(typeof segmented==='boolean'&&Array.isArray(regions)&&regions.length<=16&&typeof surfaces==='boolean')
  const data=base64ToBytes(pixels)
  valid(data.length===w*h*4)
  const mask=surfaces?detectSurfaces(data,w,h,size):new Uint8Array(n)
  const layers=[],tilesets=[],assets=[],props=[]
  valid(!inventory||(!regions.length&&surfaces))
  const planes=inventory&&decompose(data,w,h,size,inventory,plate,assets,props,mask)
  const taken=new Uint8Array(n)
  function read(x,y,cols,rows,plane=data){
    const out=new Uint8Array(cols*rows*size*size*4)
    const left=x*size,top=y*size
    for(let v=0;v<rows*size&&v+top<h;v++){
      const start=((v+top)*w+left)*4
      out.set(plane.subarray(start,start+Math.min(cols*size,w-left)*4),v*cols*size*4)
    }
    return bytesToBase64(out)
  }
  for(const [i,{x,y,cols,rows,label}] of regions.entries()){
    valid([x,y,cols,rows].every(Number.isInteger)&&x>=0&&y>=0&&cols>0&&rows>0&&x+cols<=width&&y+rows<=height)
    valid(typeof label==='string'&&label.length<=64&&cols*rows<=100)
    for(let v=y;v<y+rows;v++)for(let u=x;u<x+cols;u++){
      valid(!taken[v*width+u])
      taken[v*width+u]=1
    }
    assets.push({name:label.trim()||'Prop '+(i+1),cols,rows,tile_size:size,design:'cutout',pixels:segmented?bytesToBase64(separateObject(data,w,h,regions[i],size)):read(x,y,cols,rows)})
    props.push({id:'region-'+i,assetId:i,x,y})
  }
  const blank=encodeGrid(new Uint8Array(n))
  let span=8,depth=6,best=Infinity
  for(let x=1;x<=48;x++){
    const y=Math.floor(48/x)
    const cost=Math.ceil(width/x)*Math.ceil(height/y)+Math.abs(x/y-1.6)/100
    if(cost<best){best=cost;span=x;depth=y}
  }
  for(let top=0;top<height;top+=depth)for(let left=0;left<width;left+=span){
    const tiles=[],manual=new Uint8Array(n)
    for(let y=top;y<Math.min(height,top+depth);y++)for(let x=left;x<Math.min(width,left+span);x++){
      const cell=y*width+x
      if(segmented||!taken[cell])manual[cell]=tiles.push(read(x,y,1,1))
    }
    if(!tiles.length)continue
    const label=name+' · '+(layers.length+1)
    const definition={mode:'manual-sheet',sourceTileSize:size,tiles,label}
    if(planes)definition.label='Fondo '+label
    tilesets.push({name:definition.label,tile_size:size,definition})
    layers.push({id:'art-'+layers.length,kind:'manual',name:(planes?'Fondo ':'Arte ')+(layers.length+1)+' ('+(left+1)+','+(top+1)+')',
      tileset:{name:label,tileSize:size,definition},...blank,manualTilesB64:bytesToBase64(manual)})
  }
  if(planes)planes.forEach((plane,index)=>{
    if(!plane)return
    const cells=new Set()
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(plane[(y*w+x)*4+3])
      cells.add(Math.floor(y/size)*width+Math.floor(x/size))
    const sorted=[...cells].sort((a,b)=>a-b)
    for(let start=0;start<sorted.length;start+=48){
      const manual=new Uint8Array(n)
      const tiles=sorted.slice(start,start+48).map((cell,i)=>{
        manual[cell]=i+1
        return read(cell%width,Math.floor(cell/width),1,1,plane)
      })
      const title=['','Suelo','Plataformas','Agua'][index]+' '+(start/48+1)
      const label=title+' - '+name
      const definition={mode:'manual-sheet',sourceTileSize:size,tiles,label}
      tilesets.push({name:label,tile_size:size,definition})
      layers.push({id:'plane-'+index+'-'+start,name:title,kind:'manual',
        tileset:{name:label,tileSize:size,definition},...blank,manualTilesB64:bytesToBase64(manual)})
    }
  })
  valid(layers.length>0)
  let floor=-1
  for(let x=0;x<width&&floor<0;x++)for(let y=1;y<height;y++)if(mask[y*width+x]){floor=y*width+x;break}
  const spawn=floor<0?[0,height-1]:[floor%width,Math.floor(floor/width)-1]
  layers[0].tileset.profile={profileId:'ai',perspective:'platforms',profileVersion:1,generatorVersion:1,
    motion:!!inventory?.particles.length,...(inventory?{particles:inventory.particles}:{}),spawn,sourceImage:{size,width:w,height:h,cols:width,rows:height}}
  if(surfaces){
    const definition={mode:'procedural',biomeId:'forest'}
    layers.push({id:'surfaces',kind:'autotile',name:'Colisiones',visible:false,collision:true,
      tileset:{name:'Colisiones',tileSize:size,definition},...encodeGrid(mask)})
  }
  return {level:{name,width,height,tile_size:size,layers,placed_props:props,grid:'',seamless_edges:false},tilesets,assets}
}

export function nativeBounds(profile,width,height,size){
  const src=profile?.sourceImage
  const same=src&&src.cols===width&&src.rows===height&&Math.ceil(src.width/size)===width&&Math.ceil(src.height/size)===height
  return same?[src.width,src.height]:[width*size,height*size]
}
