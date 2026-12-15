import {api,connected} from './api.js'
const list=kind=>connected?api('items/'+kind):Promise.resolve([])
const remove=(kind,id)=>api('items/'+kind+'/'+encodeURIComponent(id),undefined,'DELETE')

export const listAssets=()=>list('assets')
export const listLevels=()=>list('levels')
export const listStamps=()=>list('stamps')
export const listTilesets=()=>list('tilesets')
export const removeAsset=id=>remove('assets',id)
export const removeLevel=id=>remove('levels',id)
export const removeStamp=id=>remove('stamps',id)
export const removeTileset=id=>remove('tilesets',id)
export const addAsset=({name,cols,rows,tileSize,pixelsB64})=>
  api('items/assets',{name,cols,rows,tile_size:tileSize,pixels:pixelsB64})
export const saveTileset=({name,tileSize,definition})=>
  api('items/tilesets',{name,tile_size:tileSize,definition})
export const saveStamp=({id,name,width,height,tileSize,payload})=>
  api('items/stamps',{id,name,width,height,tile_size:tileSize,payload})
export const saveLevel=({id,name,width,height,tileSize,layers,placedProps,seamlessEdges})=>
  api('items/levels',{id,name,width,height,tile_size:tileSize,layers,grid:'',placed_props:placedProps,seamless_edges:seamlessEdges})

export const saveScene=payload=>api('scenes',payload)
export const mergeRows=(existing,rows)=>[...new Map([...existing,...rows].map(row=>[row.id,row])).values()]
