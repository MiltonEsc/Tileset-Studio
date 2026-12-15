import {pickVariant} from './tileVariants.js'

const sizes={portal:[4,5],ancient:[5,7],cascade:[2,4]}
export function moonProp(kind,size,frame=0){
  if(!Object.hasOwn(sizes,kind))return null
  const phase=frame*Math.PI/12
  const [cols,rows]=sizes[kind],w=cols*16,h=rows*16
  const data=new Uint32Array(w*h)
  const dot=(x,y,c)=>{if(x>=0&&x<w&&y>=0&&y<h)data[Math.floor(y)*w+Math.floor(x)]=c}
  const rand=pickVariant
  if(kind==='portal'){
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const dx=x-31.5,dy=(y-42)*.85,r=Math.hypot(dx,dy),a=Math.atan2(dy,dx)
      if(r>31)continue
      const rune=Math.cos(a*16+phase)
      let c
      if(r>23)c=r>30||rune<-.91?0x140d35:r<25?0x28e4fa:
        rune>.82&&r<29?0x7ffffe:dy<0?0x59488b:0x322767
      else if(r>21)c=0xaaffff
      else{
        const ring=Math.cos(r*.67-3*a+phase*2)
        c=ring>.85?0x9c58ee:ring<-.45?0x381980:0x5b2bb2
        if(r<6+Math.sin(phase)||rand(x,y,33)===0)c=0xffc1fc
      }
      dot(x,y,c)
    }
    for(let y=72;y<80;y++)for(let x=9-(y-72);x<w-9+(y-72);x++)
      dot(x,y,y%4===0?0x56aacf:0x292058)
  }else if(kind==='ancient'){
    for(let j=0;j<5;j++){
      for(let y=30;y<h;y++){
        const t=(y-30)/82
        const x=39+Math.sin(y*.09)*6+(j-2)*(4+Math.pow(t,9)*8+Math.pow(1-t,4)*10)
        for(let i=-5;i<6;i++)dot(x+i,y,i===-4?0x5865a3:i>1?0x241442:0x3d2560)
        if(j===2&&y%14<9)dot(x-2,y,0x52eaea)
      }
    }
    const leaves=[0x13113e,0x162464,0x153b86,0x105691,0x107ca0,0x12babe,0x5affdb]
    for(const [cx,cy,r] of [[38,49,22],[17,46,17],[62,45,17],[23,30,20],[54,27,20],[40,21,20],[39,39,16]]){
      for(let j=-r;j<=r;j++)for(let i=-r;i<=r;i++){
        const d=Math.hypot(i,j*1.18)
        if(d>r-rand(i>>1,j>>1,3))continue
        const tone=Math.floor(2.4-j*3/r-i/r)+rand(i>>1,j>>1,3)-1
        dot(cx+i,cy+j,leaves[Math.min(6,Math.max(0,tone))])
      }
      for(let i=-r+3;i<r-3;i+=4){
        const len=rand(i,cy,20)
        for(let j=0;j<len;j++)dot(cx+i,cy+r*.62+j,j===len-1?0x97ffff:0x16768c)
      }
    }
  }else{
    for(let x=0;x<w;x++)for(let y=0;y<h;y++){
      const dx=x+Math.round(Math.sin(y*.09)*.7)
      if(dx<3||dx>w-4)continue
      const n=rand(dx>>1,0,6)
      const flow=(y-2*frame+48)%48
      dot(x,y,y>h-3-rand(x,2+frame%6,5)?0xbfffff:n===0||rand(dx,flow,32)===0||flow===n*6||flow===n*6+1?0x70fffd:n<4?0x218fdc:0x2655ba)
    }
  }
  const pixels=new Uint8ClampedArray(cols*rows*size*size*4)
  for(let y=0;y<rows*size;y++)for(let x=0;x<cols*size;x++){
    const c=data[Math.floor(y*16/size)*w+Math.floor(x*16/size)]
    if(c)pixels.set([c>>16,c>>8&255,c&255,255],(y*cols*size+x)*4)
  }
  return {cols,rows,pixels}
}

// Map the luminance of existing native sprites to coherent nocturnal ramps.
export function moonTint(asset){
  const p=asset.pixels
  const lamp=asset.rows===3||asset.rows===2
  const ramp=lamp?[0x170f34,0x35317c,0x2264bd,0x1dc4ff,0xd8ffff]:
    [0x111032,0x201754,0x273998,0x107ba0,0x16efce,0xc5ffec]
  for(let i=0;i<p.length;i+=4){
    if(!p[i+3])continue
    const c=ramp[Math.min(ramp.length-1,Math.floor((p[i]+p[i+1]*2+p[i+2])/149))]
    p[i]=c>>16;p[i+1]=c>>8&255;p[i+2]=c&255
  }
  return asset
}
