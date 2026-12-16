import {postprocessAssetCanvas} from './aiAsset.js'
import {generateImage} from './aiTile.js'
import {bytesToBase64} from '../lib/serialize.js'
import {sheetSlots,readableProp} from './sceneArtwork.js'

export function extractProps(image,bundle,slots){
  const artwork=[]
  const side=image.width/2
  if(image.height!==image.width||!Number.isInteger(side)||side<32)return artwork
  const source=document.createElement('canvas')
  source.width=source.height=image.width
  source.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(image.data),image.width,image.height),0,0)
  slots.forEach((index,i)=>{
    const cell=document.createElement('canvas')
    cell.width=cell.height=side
    const ctx=cell.getContext('2d')
    ctx.drawImage(source,(i%2)*side,(i>>1)*side,side,side,0,0,side,side)
    const raw=ctx.getImageData(0,0,side,side).data
    // Reject artwork crossing a cut line, or a sheet rendered as a full scene.
    let dirty=0
    for(let p=0;p<side;p++)for(const k of [p,side*(side-1)+p,p*side,p*side+side-1]){
      const j=4*k
      if(raw[j+3]&&!(raw[j]>170&&raw[j+1]<100&&raw[j+2]>170))dirty++
    }
    if(dirty>side*.05)return
    const a=bundle.assets[index],w=a.cols*a.tile_size,h=a.rows*a.tile_size
    const pixels=postprocessAssetCanvas(cell,w,h,true)
    if(!readableProp(pixels,w,h))return
    for(let j=0;j<pixels.length;j+=4)if(!pixels[j+3])pixels.fill(0,j,j+3)
    const encoded=bytesToBase64(pixels)
    if(!artwork.some(row=>row.pixels===encoded))artwork.push({index,pixels:encoded})
  })
  return artwork
}

export async function drawPropSheet(plan,bundle,signal){
  const slots=sheetSlots(bundle)
  if(!slots.length)return []
  const positions=['top left','top right','bottom left','bottom right']
  const items=positions.map((at,i)=>{
    const prop=plan.props[slots[i]],asset=bundle.assets[slots[i]]
    return at+': '+(prop?prop.name+' in '+prop.palette.join(' ')+' aspect '+asset.cols+':'+asset.rows:'blank')
  })
  const prompt=[
    'Original detailed pixel art sprites for '+plan.name+', '+plan.perspective+' game. A precise 2 by 2 contact sheet.',
    'Use four equal 512px square cells. Solid flat #FF00FF background everywhere. No grid lines, text, labels, scenery, shadows or ground. Never use magenta inside sprites.',
    'One complete isolated sprite centered in each assigned quadrant with 12% empty margins. Bold stepped outlines, grouped shading, crisp highlights, one consistent light source.',
    ...items,
  ].join('\n')
  const image=await generateImage({prompt,signal,quality:'low'})
  return extractProps(image,bundle,slots)
}
