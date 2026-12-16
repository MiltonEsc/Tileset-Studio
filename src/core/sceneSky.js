import {harmonize} from './referenceTones.js'
import {moonForest} from './moonForest.js'
// One low-resolution illustration per scene, independent of camera zoom.
export function sceneSky(profile,w,h,size=12){
  if(!['woodland','hills','night','moonforest'].includes(profile?.backdrop))return null
  const trees=profile.backdrop==='woodland'
  const c=document.createElement('canvas')
  const W=c.width=w*12,H=c.height=h*12
  const ctx=c.getContext('2d')
  let seed=profile.seed>>>0
  const rand=n=>Math.floor(((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)*n)
  const rect=(color,x,y,a,b)=>{
    ctx.fillStyle=color
    ctx.fillRect(Math.floor(x),Math.floor(y),Math.ceil(a),Math.ceil(b))
  }
  const sky=ctx.createLinearGradient(0,0,0,H*.62)
  ;['#27214e','#664282','#c26691','#fc9c78','#ffda91'].forEach((color,i)=>sky.addColorStop(i/4,color))
  if(profile.backdrop==='moonforest')moonForest(ctx,W,H,rand)
  else if(profile.backdrop==='night'){
    const dark=ctx.createLinearGradient(0,0,0,H)
    dark.addColorStop(0,'#050e1e')
    dark.addColorStop(1,'#0b1b31')
    rect(dark,0,0,W,H)
  }else{
    for(let y=0;y<H;y+=4)rect(sky,0,y,W,4)
    for(let i=0;i<90;i++){
      const x=rand(W),y=rand(H*.32)
      rect('#ffe1c5',x,y,1,1)
      if(i%12===0){
        rect('#ffcfbd88',x-1,y,3,1)
        rect('#ffcfbd88',x,y-1,1,3)
      }
    }
    const sx=W*(.52+rand(23)/100),sy=H*.35
    for(const r of [42,32,23])for(let j=-r;j<=r;j++){
      const d=Math.round(Math.sqrt(r*r-j*j))
      rect(r===23?'#fff1b0':'#ffcc791e',sx-d,sy+j,d*2,1)
    }
    for(let i=0;i<19;i++){
      const x=rand(W),y=H*.1+rand(H*.32)
      for(let k=0;k<6;k++)rect('#ffaf963b',x+rand(45)-22,y+rand(6),rand(41)+6,1+rand(3))
    }
    for(let i=0;i<4;i++){
      const color=['#a15a80','#714676','#443561','#28284c'][i]
      const offset=rand(80)
      for(let x=0;x<W;x++){
        const t=x+offset
        const y=H*(.48+i*.091+.047*Math.sin(t/29)+.022*Math.sin(t/12)+.009*Math.sin(t/4))
        rect(color,x,y,1,H)
        if(!trees||i<1||rand(9)!==0)continue
        const length=6+rand(9+i*10)
        rect(color,x,y-length,1,length+3)
        for(let j=1;j<length;j++){
          const d=Math.floor(j*.19*(.6+(j%5)*.12))
          rect(color,x-d,y-length+j,d*2+1,1)
        }
      }
    }
  }
  if(profile.referenceColors){
    const sky=ctx.getImageData(0,0,W,H)
    harmonize(sky.data,profile.referenceColors,.42)
    ctx.putImageData(sky,0,0)
  }
  if(size===12)return c
  const out=document.createElement('canvas')
  out.width=w*size
  out.height=h*size
  const target=out.getContext('2d')
  target.imageSmoothingEnabled=false
  target.drawImage(c,0,0,out.width,out.height)
  return out
}

export function snapshotSky(level){
  const profile=level.layers[0]?.tileset?.profile
  const sky=sceneSky(profile,level.width,level.height)
  if(!sky)return undefined
  const background=sky.toDataURL('image/png').split(',')[1]
  profile.backgroundPng=background
  return background
}

export async function loadSky(profile,width,height,size=12){
  if(!profile?.backgroundPng)return sceneSky(profile,width,height,size)
  const image=new Image()
  image.src='data:image/png;base64,'+profile.backgroundPng
  try{await image.decode()}catch{return sceneSky(profile,width,height,size)}
  const c=document.createElement('canvas')
  c.width=width*size
  c.height=height*size
  const ctx=c.getContext('2d')
  ctx.imageSmoothingEnabled=false
  ctx.drawImage(image,0,0,c.width,c.height)
  return c
}
