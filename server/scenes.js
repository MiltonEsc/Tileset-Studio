import {imageLevel} from '../src/core/imageLevel.js'
import {applyArtwork,applyTerrainArt} from '../src/core/sceneArtwork.js'
import {buildScene} from '../src/core/sceneBundle.js'
import {repairBundle} from '../src/core/harness/repair.js'
import {randomUUID} from 'node:crypto'

const fields='id,content,created_at,updated_at'
const format=({content,...row})=>({...content,...row})

// A retry with the same request id returns the original resources, even
// when a first response was lost after COMMIT. Never update a user level.
export async function saveScene(db,owner,{requestId,plan,size,background,artwork,colors,source,terrain}={}){
  let bundle
  try{
    if(typeof requestId!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(requestId))throw Error()
    bundle=source?imageLevel(source,size):applyArtwork(buildScene(plan,size),artwork,colors)
    if(!source)repairBundle(bundle)
    if(!source&&terrain!==undefined)applyTerrainArt(bundle,terrain)
    if(background!==undefined){
      const {layers,width,height}=bundle.level
      const profile=layers[0].tileset.profile
      if(!profile.backdrop||typeof background!=='string'||background.length>900000||
        !/^iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(background))throw Error()
      const bytes=Buffer.from(background,'base64')
      if(bytes.readUInt32BE(16)!==width*12||bytes.readUInt32BE(20)!==height*12||
        bytes.toString('ascii',bytes.length-8,bytes.length-4)!=='IEND')throw Error()
      profile.backgroundPng=background
    }
  }catch{throw Object.assign(Error('Invalid scene'),{status:400})}
  const client=await db.connect()
  try{
    await client.query('BEGIN')
    await client.query('select pg_advisory_xact_lock(hashtext($1))',[requestId])
    const previous=await client.query('select '+fields+' from documents where owner=$1 and kind=$2 and id=$3',
      [owner,'levels',requestId])
    if(previous.rowCount){
      const level=format(previous.rows[0])
      if(level.sceneId!==requestId)throw Object.assign(Error('ID in use'),{status:409})
      const read=async kind=>(await client.query('select '+fields+' from documents where owner=$1 and kind=$2 and content->>\'sceneId\'=$3',
        [owner,kind,requestId])).rows.map(format)
      const assets=await read('assets'),tilesets=await read('tilesets')
      await client.query('COMMIT')
      return {level,assets,tilesets}
    }
    const insert=async(kind,content,id=randomUUID())=>{
      const result=await client.query('insert into documents(owner,kind,id,content) values($1,$2,$3,$4) returning '+fields,
        [owner,kind,id,{...content,sceneId:requestId}])
      return format(result.rows[0])
    }
    const assets=[],tilesets=[]
    for(const row of bundle.assets)assets.push(await insert('assets',row))
    for(const row of bundle.tilesets)tilesets.push(await insert('tilesets',row))
    bundle.level.layers[0].tileset.profile.assetIds=assets.map(a=>a.id)
    tilesets.forEach((t,i)=>{bundle.level.layers[i].tileset.savedId=t.id})
    for(const prop of bundle.level.placed_props)prop.assetId=assets[prop.assetId].id
    const level=await insert('levels',bundle.level,requestId)
    await client.query('COMMIT')
    return {level,assets,tilesets}
  }catch(error){
    await client.query('ROLLBACK')
    throw error
  }finally{client.release()}
}
