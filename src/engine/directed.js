import {deposits} from './relief.js'
import {BITS} from '../constants/bitmaskTable.js'

// Two coordinated ramps and an accent. All pixels select an existing swatch.
const blend=(a,b,f)=>a.map((c,i)=>Math.round(c+(b[i]-c)*f))
const hex=s=>[1,3,5].map(i=>parseInt(s.slice(i,i+2),16))
export function inks(base,art,forest){
  const count=art.budget/2-1
  const make=stops=>Array.from({length:count},(_,i)=>{
    const p=i/(count-1)*(stops.length-1)
    const j=Math.floor(p)
    const c=blend(stops[j],stops[Math.min(j+1,stops.length-1)],p-j)
    return blend(stops[3],c,.48+.0052*art.intensity)
  })
  const soil=forest?['#301d31','#532538','#703443','#904738','#ae5b3e','#cc8250','#efb773'].map(hex):base
  const main=make(base),ground=make(soil),accent=hex(art.accent)
  return {main,ground,accent,shine:blend(accent,[255,255,220],.53)}
}

// A periodic fracture field. Sites near the perimeter are shared by variants.
// Warping and a chamfered metric break the rectilinear courses of the old stone.
export function rockField(s,art,roll,stable){
  const cols=art.rockSize>72?2:3,rows=art.rockSize<35?4:art.rockSize>78?2:3
  const sites=[]
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    const n=j*cols+i
    sites.push([(i+.2+stable(410+n,60)/100)*s/cols,
      (j+.15+stable(510+n,70)/100)*s/rows,roll(610+n,3),
      (roll(630+n,100)/100-.5)*s/cols,(roll(650+n,100)/100-.5)*s/rows])
  }
  // Interior outcrops leave the periodic boundary untouched.
  const outcrop=roll(320,3)
  const cx=s*(.32+roll(321,36)/100),cy=s*(.32+roll(322,36)/100)
  const field=new Float32Array(s*s)
  const tau=2*Math.PI/s,phaseX=roll(8,6),phaseY=roll(9,6)
  for(let y=0;y<s;y++)for(let x=0;x<s;x++){
    let best=Infinity,second=Infinity,face=0
    const warp=Math.sin(Math.PI*x/(s-1))*Math.sin(Math.PI*y/(s-1))
    const xx=x+s*.018*Math.sin(2*tau*y)+s*.063*warp*Math.sin(tau*y+phaseX)
    const yy=y+s*.012*Math.cos(3*tau*x)+s*.072*warp*Math.cos(tau*x+phaseY)
    for(const [x0,y0,tint,ox,oy] of sites){
      const cx=x0+ox*warp,cy=y0+oy*warp
      const dx=xx-cx-s*Math.round((xx-cx)/s),dy=yy-cy-s*Math.round((yy-cy)/s)
      const a=Math.abs(dx),b=Math.abs(dy)*1.2
      const dist=Math.max(a,b)+.42*Math.min(a,b)
      if(dist<best){
        second=best;best=dist
        const slope=dy*1.2+(art.light==='left'?dx:-dx)*.6
        const tintShift=(tint-1)*warp
        face=slope< -s*(.12+tintShift*.04)? .67+tintShift*.13 : slope>s*.105?.23:.45+tintShift*.105
      }else if(dist<second)second=dist
    }
    if(outcrop&&warp>.1){
      const dx=xx-cx,dy=yy-cy
      const a=Math.abs(dx),b=Math.abs(dy)*1.3
      const distance=Math.max(a,b)+.4*Math.min(a,b)
      if(distance<best){
        second=best;best=distance
        face=dy+(art.light==='left'?dx:-dx)*.5<0?.66:.31
      }else second=Math.min(second,distance)
    }
    const gap=second-best
    field[y*s+x]=gap<Math.max(.75,s*.022)?.09:gap<s*.048&&face>.6?.84:gap<s*.07&&face<.38?.15:face
  }
  return field
}

export function detail(data,s,mask,type,art,inks,roll,field,canopy){
  const {ground,main,accent,shine}=inks
  const unit=Math.max(1,Math.floor(s/24))
  const tone=(p,n)=>p[Math.round(n*(p.length-1))]
  const put=(x,y,c)=>{
    if(x<=0||y<=0||x>=s-1||y>=s-1)return
    const i=(y*s+x)*4
    if(data[i+3])data.set(c,i)
  }
  const top=!(mask&BITS.T)
  const meadow=type==='meadow'
  const crown=top&&type==='grass'
  const depth=Math.floor(s*(.18+.23*art.height/100))
  const light=art.light==='left'?-1:1
  const edge=Math.max(1,Math.round(s/20))
  const dark=tone(ground,.1)
  if(field){
    for(let y=0;y<s;y++)for(let x=0;x<s;x++){
      const i=(y*s+x)*4
      if(!data[i+3])continue
      let f=field[y*s+x]
      if(top&&y<edge)f=.92
      if(!(mask&BITS.B)&&y>=s-edge)f=.06
      if(!(mask&BITS.L)&&x<edge)f=light<0?.74:.12
      if(!(mask&BITS.R)&&x>=s-edge)f=light>0?.74:.12
      data.set(tone(main,f),i)
    }
  }
  if(!field&&!meadow&&['grass','dirt','mud','gravel','ash'].includes(type)){
    deposits(s,roll,light,put,[tone(ground,.19),tone(ground,.37),tone(ground,.76)])
    for(let i=0;i<Math.ceil(s/8);i++){
      if(roll(710+i,100)>=art.stones)continue
      const w=Math.max(3,Math.round(s*(.09+.17*art.rockSize/100)*(1+roll(720+i,50)/100)))
      const h=Math.max(2,Math.round(w*.56))
      const x=1+roll(730+i,s-w-2),y=2+roll(740+i,s-h-3)
      for(let j=0;j<h;j++)for(let k=0;k<w;k++){
        if(Math.min(k,w-k-1)+Math.min(j,h-j-1)<Math.floor(h/3))continue
        const side=light<0?k:w-1-k
        put(x+k,y+j,tone(ground,j===h-1?.12:j===0||side===0?.86:side>w*.68?.28:.61))
      }
    }
    if(crown || type==='dirt'&&top){
      for(let i=0;i<Math.round(art.roots*s/850);i++){
        let x=2+roll(760+i,s-4)
        const start=crown?canopy.roots[x]:1
        const len=Math.floor(s*(.18+roll(770+i,32)/100))
        for(let j=0;j<len;j++){
          if(j%(unit*2)===0)x+=roll(800+i*80+j,3)-1
          put(x,start+j,dark)
          if(j<len*.64)put(x+light,start+j,tone(ground,.64))
          if(j===Math.floor(len*.5))for(let d=1;d<4*unit;d++)put(x-light*d,start+j+d,dark)
        }
      }
    }
  }
  if(crown){
    for(let x=1;x<s-1;x++){
      const d=canopy.roots[x],tip=canopy.tips[x]
      const slope=canopy.roots[x+light]-d
      const lit=slope<0?.08:slope>0?-.09:0
      for(let y=1;y<=d+3*unit;y++){
        if(y>d){
          put(x,y,y<=d+unit?dark:tone(ground,.28))
          continue
        }
        const f=(y-tip)/Math.max(1,d-tip)
        put(x,y,tone(main,y<tip+unit?.96:f<.36?.74+lit:f<.77?.52+lit:.22))
      }
    }
  }
  if(crown||meadow){
    for(let i=0;i<Math.round(art.vegetation*s/350);i++){
      const x=2+roll(900+i,s-4)
      const y=meadow?3+roll(970+i,s-4):Math.max(3,canopy.roots[x]-1-roll(970+i,3))
      const h=2+Math.round((1+roll(1000+i,5))*unit*art.height/100)
      for(let k=0;k<h;k++){
        const bend=Math.floor(k/2)
        put(x,y-k,tone(main,.86))
        put(x-light*(1+bend),y-k,tone(main,.34))
        put(x+light*(1+bend),y+1-k,tone(main,.68))
      }
    }
  }
  if(art.decoration==='none'||!art.density||(!top&&!meadow&&type==='grass'))return
  const freq=art.density/100*Math.max(1,s/24)
  for(let i=0;i<Math.ceil(freq);i++){
    // Decide per tile (its mask), not once for the whole set: otherwise every
    // surface gets the same decorations in the same place, or none at all.
    if(roll(1120+i+mask*7,100)>=(freq-i)*100)continue
    const x=3+roll(1150+i+mask*13,s-6)
    const y=crown?Math.max(6,depth-2):4+roll(1200+i,s-5)
    const stamp={
      flowers:['..2..','.212.','..2..','.030.','..0..'],
      mushrooms:['.111.','12111','00000','..2..','..3..'],
      crystals:['..2..','.211.','.2101','12101','01110'],
    }[art.decoration]
    const k=s>=64?2:1
    stamp.forEach((row,j)=>[...row].forEach((v,a)=>{
      if(v==='.')return
      for(let b=0;b<k;b++)for(let c=0;c<k;c++)
        put(x+(a-2)*k+b,y+(j-3)*k+c,[dark,accent,shine,tone(main,.55)][Number(v)])
    }))
  }
}
