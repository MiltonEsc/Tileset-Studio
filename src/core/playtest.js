// Position is the centre of the player's feet, in map cells.
export const STEP = 1/120
const half = 0.29
const epsilon = 0.00001

export function playWorld({layers,width,height,placedProps=[]},assets={}) {
  const profile=layers.find(l=>l.tileset?.profile)?.tileset.profile
  const top=profile?.perspective==='topdown'
  const solid=new Uint8Array(width*height)
  for (const layer of layers) {
    if (layer.back) continue // scenery: never solid
    if (!top && layer.tileset?.liquid && !layer.collision) continue
    if (!layer.visible && layer.visible!==undefined && !layer.collision) continue
    for (let i=0;i<solid.length;i++) {
      const value=layer.grid[i]
      if(top&&value&&typeof layer.tileset?.blocks==='boolean'&&!layer.collision){
        solid[i]=Number(layer.tileset.blocks)
        continue
      }
      if (layer.collision ? value || layer.manualTiles[i]>=0 :
        top ? value===4 : layer.kind!=='manual' && value) solid[i]=1
    }
  }
  if (top) for (const p of placedProps) {
    const asset=assets[p.assetId]
    if (!asset?.base) continue
    for (let dx=0;dx<asset.base;dx++) {
      const x=p.x+Math.floor((asset.cols-asset.base)/2)+dx
      const y=p.y+asset.rows-1
      if (x>=0 && x<width && y>=0 && y<height) solid[y*width+x]=1
    }
  }
  const blocked=(x,y)=>x<0 || y<0 || x>=width || y>=height || !!solid[y*width+x]
  const fits=(x,y)=>{
    const head=Math.floor(y-(top ? 0.38 : 0.9)+epsilon)
    for (let j=head;j<=Math.floor(y-epsilon);j++)
      if (blocked(Math.floor(x-half),j) || blocked(Math.floor(x+half),j)) return false
    return true
  }
  return {width,height,top,blocked,fits,profile}
}

export function spawn(world,cave=false) {
  const {top,width,height,profile,fits}=world
  const target=cave ? [10,21] : profile?.spawn || [Math.floor(width/2),Math.floor(height/2)]
  let best=null, score=Infinity
  for (let y=0;y<height;y++) for(let x=0;x<width;x++) {
    const fx=x+0.5, fy=y+(top ? 0.72 : 1)
    if (!fits(fx,fy) || (!top && fits(fx,fy+0.01))) continue
    const cost=(x-target[0])**2+(y-target[1])**2
    if (cost<score) {
      score=cost
      best={x:fx,y:fy,vy:0,grounded:!top,facing:1}
    }
  }
  return best
}

export function advance(world,p,dx,dy,jump) {
  const speed=5.6*STEP/Math.max(1,Math.hypot(dx,world.top ? dy : 0))
  if (dx) p.facing=Math.sign(dx)
  if (world.fits(p.x+dx*speed,p.y)) p.x+=dx*speed
  if (world.top) {
    if (world.fits(p.x,p.y+dy*speed)) p.y+=dy*speed
    return
  }
  if (jump && p.grounded) p.vy=-17.8
  p.vy=Math.min(22,p.vy+28*STEP)
  const next=p.y+p.vy*STEP
  if (world.fits(p.x,next)) p.y=next
  else {
    p.y=p.vy>0 ? Math.round(p.y) : Math.round(p.y-0.9)+0.9
    p.vy=0
  }
  p.grounded=p.vy===0 && !world.fits(p.x,p.y+0.01)
}
