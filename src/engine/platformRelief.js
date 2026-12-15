import {BITS} from '../constants/bitmaskTable.js'

// Side-view materials use the same Blob-47 masks and seeded variants as other biomes.
const daySoil=[0x231b32,0x3c2032,0x5b2831,0x77372e,0x92452b,0xaf592d,0xd27a36,0xfca64c,0xffda72]
const dayLeaf=[0x122238,0x123a3c,0x0b603e,0x118342,0x36ab32,0x6fce26,0xa9e831,0xe1ff57,0xfffe9c]
const dayPool=[0x122047,0x123675,0x09548f,0x006db2,0x0085cd,0x05a2e2,0x20caf8,0x87f8fa,0xf2ffff]
export function platformRelief(mask,size,kind,roll,frame,colors,moonlit=false){
  const soil=moonlit?[0x0b0922,0x180d33,0x24114a,0x321653,0x451e70,0x622b89,0x934bba,0xe76ef6,0xffbafe]:daySoil
  const leaf=moonlit?[0x110d39,0x10204b,0x103268,0x105b74,0x008c93,0x00d0bd,0x16fce4,0x69ffff,0xe2ffff]:dayLeaf
  const pool=moonlit?[0x090c32,0x131750,0x142478,0x183caa,0x164fc3,0x1c8cdd,0x18dfee,0x89fffc,0xf2ffff]:dayPool
  // Carry the chosen hue through the midtones without tinting shadows and glints.
  const tint=parseInt(colors?.primary?.slice(1),16)
  const hue=Number.isFinite(tint)?[tint>>16,tint>>8&255,tint&255]:null
  const data=new Uint8ClampedArray(size*size*4)
  const unit=Math.min(size,32)
  const top=!(mask&BITS.T),base=!(mask&BITS.B),left=!(mask&BITS.L),right=!(mask&BITS.R)
  const noise=(x,y,n)=>roll(107+x*71+y*227,n)
  const stones=[]
  for(let i=0;i<(base?6:roll(271,3));i++){
    const foot=base&&i<4
    const r=foot?4+roll(i+3,3):2+roll(i+11,3)
    stones.push({x:foot?4+i*8:4+roll(i+20,24),y:foot?30-roll(i+30,3):5+roll(i+41,21),r})
  }
  function sample(x,y){
    const edge=Math.min(left?x:32,right?31-x:32)
    const d=base?31-y:32
    const n=noise(x,y,16),grain=noise(x>>1,y>>1,5)
    if(kind==='pool'){
      const wave=Math.round(1.2*Math.cos((x+frame*2)*Math.PI/16)+.5*Math.cos(x*Math.PI/4)+Math.sin(x*Math.PI/31)*(roll(303,4)-2))
      if(top&&y<2+wave)return null
      if(top&&y<=4+wave)return pool[y===2+wave||n<5?8:6]
      if(!edge||!d)return pool[0]
      if(d<9&&grain===0)return pool[n>4?3:4]
      const line=(y+Math.round(Math.sin(x*.4)))%8
      return pool[Math.max(1,Math.min(6,4+(top&&y<12?1:0)-(d<9?2:d<16?1:0)+(line===1&&grain===1?1:0)+(n===2&&grain===1?1:0)))]
    }
    if(kind==='block'){
      const s=Math.min(x,y,31-x,31-y)
      if(!s)return soil[1]
      if(s<4)return soil[(x===s||y===s)?(s===1?8:6):2]
      if(s===5&&n<11)return soil[3]
      if(Math.abs(x-16)+Math.abs(y-16)<7)return soil[y<14?6:y<19?3:2]
      return soil[4+(grain===1?1:0)-(n<2?1:0)]
    }
    const turf=kind==='turf'&&top
    if(edge+Math.min(d,top?y:32)<3)return null
    if(turf){
      const tip=(moonlit&&noise(x>>1,51,7)===1?22:15)+Math.round(2*Math.cos(x*Math.PI/4))+noise(x>>1,48,4)
      if(y<=tip+2){
        if(y>tip)return soil[1]
        if(y===tip||!edge)return leaf[1]
        if(y<2)return leaf[y?7:6]
        if(y<5)return leaf[n<5?8:6]
        const blade=noise(x>>1,38,4)
        return leaf[Math.max(2,Math.min(7,Math.floor(6.2-4.3*(y-4)/(tip-3))+(blade===1?1:0)+(n<2?1:0)))]
      }
    }
    if(!edge||!d)return soil[0]
    if(edge<2||d<2)return soil[1]
    const bed=d<10?2:turf&&y<22?3:4
    for(const rock of stones){
      const dx=x-rock.x,dy=(y-rock.y)*1.21
      const dist=Math.max(Math.abs(dx),Math.abs(dy),.73*(Math.abs(dx)+Math.abs(dy)))
      if(dist>rock.r+.6)continue
      if(dist>rock.r)return soil[1]
      return soil[Math.min(7,Math.max(2,4+Math.round((-dx-2*dy)/rock.r)+(n===0?1:0)))]
    }
    const field=noise(x>>2,y>>2,12)
    return soil[Math.max(1,bed+(field<2?-1:field===6?1:0)+(grain===1&&n<6?1:0)+(n===1?1:0))]
  }
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const v=sample(Math.floor(i*unit/size)*32/unit|0,Math.floor(j*unit/size)*32/unit|0)
    if(v===null)continue
    const k=(j*size+i)*4
    data[k]=v>>16;data[k+1]=v>>8&255;data[k+2]=v&255;data[k+3]=255
    if(hue && (kind!=='turf'||leaf.includes(v))){
      for(let c=0;c<3;c++){
        const a=data[k+c]/255
        data[k+c]+=.65*a*(1-a)*(hue[c]-data[k+c])
      }
    }
  }
  return new ImageData(data,size,size)
}
