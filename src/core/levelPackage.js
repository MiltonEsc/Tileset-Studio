import {motionKind,motionStrip,frameMs,frameCount} from './sceneMotion.js'
import {loadSky} from './sceneSky.js'
import { GODOT_ANIMATION } from './runtimeImporter.js'
import { zipSync, strToU8 } from 'fflate'
import { buildLevelModel, tiledMap, genericJson, GODOT_IMPORTER, UNITY_IMPORTER } from './exportLevel.js'
import { playWorld } from './playtest.js'

export function packageIssues({level,layerTiles,assetsById={}}) {
  const missing=[]
  level.layers.forEach((layer,i)=>{
    if(!layerTiles[i]?.tiles?.length) missing.push(layer.name || layer.id)
  })
  for(const id of new Set((level.placedProps||[]).map(p=>p.assetId))) {
    const a=assetsById[id]
    if(!a?.pixels?.length || a.pixels.length!==a.cols*a.rows*a.tileSize**2*4) missing.push(String(id))
  }
  return missing
}

// A uniform, centre-aligned slot also works as a native Tiled tile object.
// Other importers use the tight crop. Source art is never resampled.
export function objectLayout(assets) {
  if (!assets.length) return null
  const w=Math.max(...assets.map(a=>a.cols*a.tileSize))
  const h=Math.max(...assets.map(a=>a.rows*a.tileSize))
  const columns=Math.ceil(Math.sqrt(assets.length*h/w))
  const width=columns*w,height=Math.ceil(assets.length/columns)*h
  if(width>16384 || height>16384) throw Error('Object atlas exceeds 16384 px')
  const crops=assets.map((a,id)=>{
    const cw=a.cols*a.tileSize,ch=a.rows*a.tileSize
    return {id,asset:String(a.id),left:id%columns*w+(w-cw)/2,top:Math.floor(id/columns)*h+(h-ch)/2,
      width:cw,height:ch,base:a.base||0}
  })
  return {image:'objects.png',width,height,columns,slotWidth:w,slotHeight:h,crops}
}

function objectCanvas(layout,assets) {
  const canvas=document.createElement('canvas')
  canvas.width=layout.width
  canvas.height=layout.height
  const ctx=canvas.getContext('2d')
  for(const crop of layout.crops) {
    ctx.putImageData(new ImageData(new Uint8ClampedArray(assets[crop.id].pixels),crop.width,crop.height),crop.left,crop.top)
  }
  return canvas
}

// Run-length encode the same solid cells used for playtesting.
export function collisionRuns(level,assetsById) {
  const world=playWorld(level,assetsById)
  const runs=[]
  for(let y=0;y<world.height;y++) {
    let x=0
    while(x<world.width) {
      if(!world.blocked(x,y)){x++;continue}
      const start=x
      while(x<world.width && world.blocked(x,y)) x++
      runs.push({x:start,y,width:x-start,height:1})
    }
  }
  return runs
}

export function packageMaps(model,layout,colliders) {
  const map=tiledMap(model,'level')
  const data=genericJson(model,'level')
  data.colliders=colliders
  data.objectAtlas=layout
  if(layout) {
    const crops=new Map(layout.crops.map(c=>[c.asset,c]))
    const firstgid=1+model.tilesets.reduce((sum,ts)=>sum+ts.tileCount,0)
    map.tilesets.push({firstgid,name:'objects',image:layout.image,imagewidth:layout.width,imageheight:layout.height,
      tilewidth:layout.slotWidth,tileheight:layout.slotHeight,tilecount:layout.crops.length,
      columns:layout.columns,objectalignment:'center',spacing:0,margin:0})
    const props=map.layers.find(l=>l.type==='objectgroup')
    props.draworder='index'
    data.props=data.props.map((p,order)=>{
      const crop=crops.get(p.asset)
      const scaleX=p.cols*model.tileSize/crop.width,scaleY=p.rows*model.tileSize/crop.height
      const obj=props.objects[order]
      obj.gid=((firstgid+crop.id) | (p.flipX?0x80000000:0) | (p.flipY?0x40000000:0))>>>0
      obj.x+=obj.width/2
      obj.y+=obj.height/2
      obj.width=layout.slotWidth*scaleX
      obj.height=layout.slotHeight*scaleY
      return {...p,crop:crop.id,order,anchorX:.5,anchorY:.5,scaleX,scaleY}
    })
  }
  if(colliders.length) map.layers.push({
    id:map.nextlayerid++,name:'Collision',type:'objectgroup',visible:false,opacity:1,x:0,y:0,
    objects:colliders.map(c=>({id:map.nextobjectid++,type:'solid',visible:true,
      x:c.x*model.tileSize,y:c.y*model.tileSize,width:c.width*model.tileSize,height:c.height*model.tileSize,rotation:0})),
  })
  return {data,map}
}

async function pixels(canvas) {
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
  if(!blob) throw Error('PNG encoding failed')
  return new Uint8Array(await blob.arrayBuffer())
}

export async function createPackage(ctx) {
  const missing=packageIssues(ctx)
  if(missing.length) throw Error(missing.join(', '))
  const model=buildLevelModel(ctx)
  const assets=[...new Set(model.props.map(p=>p.asset))].map(id=>ctx.assetsById[id])
  const layout=objectLayout(assets)
  const {data,map}=packageMaps(model,layout,collisionRuns(ctx.level,ctx.assetsById))
  const files={}
  const profile=ctx.level.layers.find(l=>l.tileset?.profile)?.tileset.profile
  const sky=await loadSky(profile,model.width,model.height,model.tileSize)
  if(sky){
    data.background='background.png'
    files[data.background]=await pixels(sky)
    map.layers.unshift({id:map.nextlayerid++,type:'imagelayer',name:'Sky',image:data.background,
      x:0,y:0,opacity:1,visible:true})
  }
  const json=obj=>strToU8(JSON.stringify(obj))
  for(const ts of model.tilesets) {
    files[data.tilesets[ts.id].image]=await pixels(ts.canvas)
  }
  if(layout) files[layout.image]=await pixels(objectCanvas(layout,assets))
  const motion=[]
  if(profile?.profileId==='ai'&&profile.perspective==='platforms'){
    for(const a of assets){
      const kind=motionKind(a),strip=motionStrip(kind)
      if(!strip)continue
      const file=kind+'.png'
      if(!files[file])files[file]=await pixels(strip)
      motion.push({asset:a.id,image:file,frameMs,frameCount,width:strip.width/frameCount,height:strip.height})
    }
    data.motion=motion
  }
  files['level.json']=json(data)
  files['level.tmj']=json(map)
  files['level_animation.gd']=strToU8(GODOT_ANIMATION)
  files['level_importer.gd']=strToU8(GODOT_IMPORTER)
  files['LevelImporter.cs']=strToU8(UNITY_IMPORTER)
  files['manifest.json']=json({
    format:'tileset-studio-package',version:1,width:model.width,height:model.height,tileSize:model.tileSize,
    files:Object.keys(files),tiled:'level.tmj',godot:'level_importer.gd',unity:'LevelImporter.cs',level:'level.json',
    units:{positions:'cells',crops:'px',rotation:'clockwise degrees',anchors:'normalized',time:'ms'},
    motion,tilesets:data.tilesets,objectAtlas:layout,props:data.props,colliders:data.colliders,
    effects:'Base art only. Lighting and water reflections are editor effects.',
  })
  return zipSync(files,{level:1,mtime:new Date(2000,0,1)})
}
