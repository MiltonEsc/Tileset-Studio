// Draws a generated level bundle ({level, assets}) at native resolution, the
// same way the creation dialog previews it. Browser-only (canvas).
import {nativeBounds} from './imageLevel.js'
import {sceneSky} from './sceneSky.js'
import {readLevelLayers} from './materialGrid.js'
import {computeIndexMap} from './autotile.js'
import {tilesFromDefinition} from './tilesetDefinition.js'
import {variantAtlas,visualIndex} from './tileVariants.js'
import {composeNativeSheet} from './composeSheet.js'
import {base64ToBytes} from '../lib/serialize.js'

// `sky`: an already decoded backdrop (e.g. a generated one); else the preset sky.
export function drawBundle(canvas,bundle,sky){
  const {level,assets}=bundle
  const {width,height,tile_size:s}=level
  const ctx=canvas.getContext('2d')
  const [cw,ch]=nativeBounds(level.layers[0].tileset.profile,width,height,s)
  ctx.canvas.width=cw
  ctx.canvas.height=ch
  ctx.imageSmoothingEnabled=false
  sky=sky||sceneSky(level.layers[0].tileset.profile,width,height)
  if(sky)ctx.drawImage(sky,0,0,width*s,height*s)
  for(const layer of readLevelLayers(level)){
    if(!layer.visible)continue
    if(layer.kind==='manual'){
      const tiles=tilesFromDefinition(layer.tileset.definition,s)
      const tile=document.createElement('canvas')
      tile.width=tile.height=s
      const paint=tile.getContext('2d')
      layer.manualTiles.forEach((slot,i)=>{
        if(slot>=0){paint.putImageData(tiles[slot],0,0);ctx.drawImage(tile,(i%width)*s,Math.floor(i/width)*s)}
      })
      continue
    }
    const atlas=variantAtlas({tileSize:s,tiles:tilesFromDefinition(layer.tileset.definition,s)})
    const sheet=composeNativeSheet(atlas.tiles,s)
    computeIndexMap(layer.grid,width,height).forEach((id,i)=>{
      if(!id)return
      const x=i%width,y=Math.floor(i/width),slot=visualIndex(atlas,id,-1,x,y)
      ctx.drawImage(sheet,slot%8*s,Math.floor(slot/8)*s,s,s,x*s,y*s,s,s)
    })
  }
  const sprites=assets.map(a=>{
    const c=document.createElement('canvas')
    c.width=a.cols*a.tile_size
    c.height=a.rows*a.tile_size
    c.getContext('2d').putImageData(new ImageData(base64ToBytes(a.pixels),c.width,c.height),0,0)
    return c
  })
  for(const p of level.placed_props)ctx.drawImage(sprites[p.assetId],p.x*s,p.y*s)
  return canvas
}

// A small PNG of the level for the model to look at (base64, no data: prefix).
export function bundlePng(bundle,maxSide=1024){
  const full=drawBundle(document.createElement('canvas'),bundle)
  const scale=Math.min(1,maxSide/Math.max(full.width,full.height))
  const c=document.createElement('canvas')
  c.width=Math.max(1,Math.round(full.width*scale))
  c.height=Math.max(1,Math.round(full.height*scale))
  const ctx=c.getContext('2d')
  ctx.imageSmoothingEnabled=false
  ctx.drawImage(full,0,0,c.width,c.height)
  return c.toDataURL('image/png').split(',')[1]
}
