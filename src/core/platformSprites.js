import {pickVariant} from './tileVariants.js'

const bark=[0x261829,0x492031,0x793428,0xaa5128,0xd67936,0xffb443,0xffed77]
const pine=[0x081e30,0x07383a,0x085a45,0x0d7942,0x28a43b,0x64cd26,0xacdf32,0xebff73]
const slate=[0x172134,0x30334c,0x475069,0x657482,0x93a299,0xc4cdb0,0xf6efc3]
const footprints={fir:[4,6],lamp:[2,3],rock:[2,1],grass:[1,1],flowers:[1,1]}

// Draw at 24 logical pixels per cell, then sample nearest-neighbour into the native asset.
export function platformSprite(key,size,compact=false,seed=0){
  if(!Object.hasOwn(footprints,key))return null
  const [cw,rh]=footprints[key],w=cw*24,h=rh*24
  const [cols,rows]=compact&&key==='fir'?[3,4]:compact&&key==='lamp'?[1,2]:[cw,rh]
  const source=new Uint32Array(w*h)
  const dot=(x,y,c)=>{if(x>=0&&x<w&&y>=0&&y<h)source[(y|0)*w+(x|0)]=c}
  const box=(x,y,a,b,c)=>{for(let j=y;j<y+b;j++)for(let i=x;i<x+a;i++)dot(i,j,c)}
  const noise=(x,y,n)=>pickVariant(x^seed,y,n)
  const shade=(ramp,k)=>ramp[Math.max(0,Math.min(ramp.length-1,k|0))]
  function tuft(x,y,len,t){
    for(let i=0;i<len;i++){
      const dx=Math.round(t*i*i/len)
      const width=Math.ceil((len-i)/6)
      for(let j=-width;j<=width;j++)dot(x+dx+j,y-i,shade(pine,2+i*4/len+(j<0?1:0)))
    }
  }
  function stone(x,y,r){
    for(let j=-r;j<=r;j++)for(let i=-r;i<=r;i++){
      const d=Math.max(Math.abs(i),Math.abs(j),.72*(Math.abs(i)+Math.abs(j)))
      if(d>r)continue
      const k=j<-.55*r?6:i<-.4*r?4:i+j*.6<.25*r?3:2
      dot(x+i,y+j,slate[d>r-.9?0:k-(noise(i,j,9)===1?1:0)])
    }
  }
  if(key==='rock'){
    stone(21+noise(8,2,5),12,10+noise(2,0,2));stone(37,17,5+noise(5,2,2));stone(10,19,3+noise(5,1,2))
    tuft(5,23,9,-.4);tuft(32,23,8,.6)
  }
  if(key==='fir'){
    for(let y=80;y<h;y++){
      const radius=7+Math.max(0,y-135)
      for(let x=-radius;x<=radius;x++){
        const groove=noise(x>>1,y>>3,5)===0?1:0
        dot(48+x,y,shade(bark,Math.abs(x)===radius?0:3.2-x/radius*1.7-groove))
      }
    }
    // Each tier is built from overlapping drooping boughs with lit, serrated tips.
    for(let tier=4;tier>=0;tier--){
      const r=10+tier*8,origin=3+tier*18,len=25+tier*4
      for(let y=0;y<len+10;y++)for(let x=-r;x<=r;x++){
        const u=Math.abs(x)/r,branch=Math.cos((x+2*tier+noise(tier,8,7))*Math.PI/8)
        const start=len*(.82*u+.12*Math.sin(u*4)) + noise(x>>1,tier,3)
        const end=len-5+branch*3+6*(1-u)+noise(x,tier,3)
        if(y<start||y>end)continue
        const light=(end-y)/(end-start+1)
        const detail=noise(x>>1,(y+Math.abs(x))>>1,6)===0?1:0
        const k=(y>end-2?0:2.2+light*2+branch*.8+detail+(x<0 ? .8 : 0)+(end-y<6?1:0))
        dot(48+x,origin+y,shade(pine,k))
      }
      for(let m=-2;m<=2;m++){
        const dx=Math.floor(m*r*.32),span=Math.ceil(r*.23),cy=origin+len-13+Math.abs(m)*2
        for(let i=-span;i<=span;i++){
          const y0=cy+Math.floor(Math.abs(i)*.65)
          for(let j=0;j<9-Math.abs(i)*.48;j++){
            dot(48+dx+i,y0+j,shade(pine,5.2-j*.5-i/span+(m<0 ? .8 : 0)+noise(i,j,2)))
          }
        }
      }
    }
    for(let i=0;i<18;i++)dot(48-(i>>3),i+1,pine[i<8?7:5])
    tuft(34,143,7,-.65);tuft(63,143,6,.55)
  }
  if(key==='lamp'){
    for(let x=0;x<8;x++)box(6+x,14,1,57,bark[[0,4,3,3,2,2,1,0][x]])
    for(const y of [14,64]){
      box(3,y,14,8,bark[0]);box(4,y+1,12,5,bark[3]);box(5,y+1,10,2,bark[5])
    }
    box(2,20,32,6,bark[0]);box(3,21,29,3,bark[4])
    for(let x=0;x<27;x++){
      const y=17-Math.floor(Math.sin(x/13)*11)
      box(10+x,y,2,6,bark[0]);box(10+x,y+1,2,3,bark[3]);dot(10+x,y+1,bark[5])
    }
    for(let y=10;y<54;y++)for(let x=9;x<48;x++){
      const radius=Math.hypot(x-32,y-33)
      if(radius<21&&!source[y*w+x])dot(x,y,radius<15?0x492728:radius<18?0x301f25:0x191826)
    }
    box(31,11,3,10,bark[0])
    for(let y=0;y<6;y++)box(31-2*y,18+y,3+4*y,2,bark[y===5?4:1])
    box(23,25,19,18,bark[0]);box(25,26,15,15,bark[4])
    box(26,26,13,13,0xff9a16);box(27,27,11,11,0xffdc31);box(29,28,6,10,0xfffee7)
    for(const x of [27,37])box(x,26,1,14,bark[2])
    box(21,42,23,4,bark[0]);box(23,42,19,2,bark[4])
  }
  if(key==='grass'||key==='flowers'){
    for(const t of [-1,-.55,.93,.55,-.18,.18])tuft(12,23,(key==='grass'?15:9)+noise(Math.round(t*20),4,4)-Math.round(6*Math.abs(t)),t)
    if(key==='flowers'){
      tuft(5,23,6,-.65);tuft(18,23,6,.65)
      box(10,16,2,7,pine[4])
      for(const [x,y] of [[7,13],[10,10],[13,13],[10,16]]){
        box(x-1,y,3,3,0xffc58d);box(x-1,y-1,3,3,0xfffbe0)
      }
      box(9,12,3,3,0xce6223);box(9,12,3,2,0xffdb33)
    }
  }
  const pixels=new Uint8ClampedArray(cols*rows*size*size*4)
  for(let y=0;y<rows*size;y++)for(let x=0;x<cols*size;x++){
    const c=source[Math.floor((y+.5)*h/(size*rows))*w+Math.floor((x+.5)*w/(size*cols))]
    if(c)pixels.set([c>>16,c>>8&255,c&255,255],4*(y*cols*size+x))
  }
  return {cols,rows,pixels}
}
