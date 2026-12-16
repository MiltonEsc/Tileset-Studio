import {moonProp} from './moonProps.js'

export const frameCount=24
export const frameMs=80

// Compatibility for saved moon forests that predate explicit design keys.
export function motionKind(a){
  if(!a)return null
  if(a.design)return a.design
  const name=a.name?.toLowerCase()||''
  if(a.cols===4&&a.rows===5&&/portal/.test(name))return 'portal'
  if(a.cols===2&&a.rows===4&&/cascada|waterfall/.test(name))return 'cascade'
  if(/farol|lamp/.test(name))return 'lamp'
  if(/cristal|crystal/.test(name))return 'crystal'
  if(/hongo|mushroom/.test(name))return 'mushroom'
  return null
}

const strips=new Map()
export function motionStrip(kind){
  if(kind!=='portal'&&kind!=='cascade')return null
  if(strips.has(kind))return strips.get(kind)
  const canvas=document.createElement('canvas')
  const ctx=canvas.getContext('2d')
  for(let i=0;i<frameCount;i++){
    const {cols,rows,pixels}=moonProp(kind,16,i)
    const w=cols*16,h=rows*16
    if(!i){canvas.width=w*frameCount;canvas.height=h}
    ctx.putImageData(new ImageData(pixels,w,h),w*i,0)
  }
  strips.set(kind,canvas)
  return canvas
}

const lights={portal:'#813fff',cascade:'#2fcfff',lamp:'#49ebff',crystal:'#bc62ff',mushroom:'#22ffe9'}
export function animateScene(canvas,width,height,placed,assets,profile){
  const ctx=canvas.getContext('2d')
  ctx.clearRect(0,0,canvas.width,canvas.height)
  if(profile?.profileId!=='ai'||profile.motion===false||profile.perspective!=='platforms')return
  const scale=Math.min(16,Math.floor(4096/Math.max(width,height)))
  if(scale<1)return
  canvas.width=width*scale
  canvas.height=height*scale
  ctx.scale(scale/16,scale/16)
  ctx.imageSmoothingEnabled=false
  const forest=profile.backdrop==='moonforest'
  const items=[]
  for(const p of placed){
    const a=assets[p.assetId],kind=motionKind(a)
    if(!Object.hasOwn(lights,kind))continue
    const strip=motionStrip(kind)
    if(strip&&(a.cols*16!==strip.width/frameCount||a.rows*16!==strip.height))continue
    if(!strip&&!forest&&kind!=='lamp')continue
    items.push({p,kind,w:a.cols*16,h:a.rows*16,strip})
  }
  if(!items.length&&!forest&&!profile.particles?.length)return
  const source=profile.sourceImage
  const particles=forest?Array.from({length:42},(_,i)=>({
    x:(profile.seed*7+i*211)%(width*16),y:height*16*(.26+(i*37%53)/100),i,
  })):source?.size&&Array.isArray(profile.particles)?profile.particles.slice(0,64).map(({x,y,color},i)=>({
    x:x*source.width*16/(1000*source.size),y:y*source.height*16/(1000*source.size),i,
    color:/^#[0-9a-f]{6}$/i.test(color)?color:null,
  })):[]
  function glow(x,y,r,color,strength){
    const gradient=ctx.createRadialGradient(x,y,0,x,y,r)
    gradient.addColorStop(0,color)
    gradient.addColorStop(1,color+'00')
    ctx.globalAlpha=strength
    ctx.fillStyle=gradient
    ctx.fillRect(x-r,y-r,r*2,r*2)
    ctx.globalAlpha=1
  }
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)')
  let last=-1,raf
  function draw(time){
    raf=requestAnimationFrame(draw)
    if(document.hidden||!canvas.getClientRects().length)return
    const frame=reduced.matches?0:Math.floor(time/frameMs)%frameCount
    if(last===frame)return
    last=frame
    const phase=frame*2*Math.PI/frameCount
    ctx.clearRect(0,0,width*16,height*16)
    for(const {p,kind,w,h,strip} of items){
      ctx.save()
      ctx.translate(p.x*16+w/2,p.y*16+h/2)
      ctx.rotate((p.rotation||0)*Math.PI/180)
      ctx.scale(p.flipX?-1:1,p.flipY?-1:1)
      if(strip)ctx.drawImage(strip,frame*w,0,w,h,-w/2,-h/2,w,h)
      const pulse=Math.sin(phase*2+p.x)*.1+.31
      const color=kind==='lamp'&&!forest?'#ffad46':lights[kind]
      if(kind==='cascade')glow(0,h*.45,w*.8,color,pulse)
      else if(kind==='lamp')glow(w*.16,-h*.06,29,color,pulse+.19)
      else glow(0,0,w*.85,color,pulse)
      ctx.restore()
    }
    for(const {x,y,i,color} of particles){
      const u=Math.round(x+7*Math.cos(phase+i)),v=Math.round(y+4*Math.sin(phase*2+i))
      glow(u,v,5,color||'#28ffff',.4+.3*Math.cos(i+phase))
      ctx.fillStyle=color||'#bdfffb'
      ctx.fillRect(u,v,1,1)
    }
  }
  draw(performance.now())
  return ()=>cancelAnimationFrame(raf)
}
