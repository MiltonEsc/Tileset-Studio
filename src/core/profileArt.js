import { generateProp } from './proceduralProps.js'
import { pickVariant } from './tileVariants.js'

const ink=0x32243a, bark=0x784039, sun=0xffdb79
function asset(key,name,cols,rows,base,draw) {
  const w=cols*16,h=rows*16
  const pixels=new Uint8ClampedArray(w*h*4)
  function box(x,y,a,b,c) {
    for(let j=Math.max(y,0);j<Math.min(h,y+b);j++)
      for(let i=Math.max(0,x);i<Math.min(w,x+a);i++)
        pixels.set([c>>16,(c>>8)&255,c&255,255],(j*w+i)*4)
  }
  function oval(x,y,rx,ry,c) {
    for(let dy=-ry;dy<=ry;dy++) {
      const dx=Math.round(rx*Math.sqrt(1-(dy/ry)**2))
      box(x-dx,y+dy,2*dx+1,1,c)
    }
  }
  draw(box,oval,pixels)
  return {id:'studio.v1.'+key,name,cols,rows,tileSize:16,base,pixels}
}

function tree(pine) {
  const colors=pine ? [0x123c42,0x15615b,0x248772,0x58b176] : [0x235243,0x36763b,0x68a833,0xb3d54b]
  return asset(pine?'fir':'oak',pine?'Pino':'Roble',3,4,1,(box,oval)=>{
    oval(24,57,16,4,0x395e37)
    box(19,32,11,28,ink);box(21,34,7,25,bark);box(22,43,2,15,0xba7141)
    box(16,58,16,3,ink);box(18,58,11,2,bark)
    if (pine) {
      for(let tier=3;tier>=0;tier--) for(let y=0;y<=18;y++) {
        const r=Math.floor(y*(.55+tier*.17))
        const cy=2+tier*10+y
        box(24-r,cy,2*r+1,3,ink)
        box(24-r,cy,2*r+1,1,colors[1])
        box(24-r,cy,r,1,colors[2]);box(24+r,cy,1,1,colors[0])
        if(y%4===0) box(24-r,cy,Math.floor(r*.6)+1,2,colors[3])
      }
    } else {
      const tufts=[[23,36,14],[11,31,10],[36,31,10],[14,20,12],[32,19,12],[23,12,11],[22,27,10]]
      for(const [x,y,r] of tufts) oval(x,y,r+1,r,ink)
      for(const [x,y,r] of tufts) {
        oval(x,y,r,r-1,colors[0]);oval(x-1,y-2,r-1,r-3,colors[1])
        oval(x-2,y-4,r-3,r-5,colors[2])
        for(let j=0;j<13;j++){
          const dx=pickVariant(j,x,14)-7,dy=pickVariant(y,j,11)-7
          box(x+dx,y+dy,3,2,colors[dy<0&&dx<3?3:2])
        }
      }
      for(const [x,y] of [[11,24],[29,16],[22,31],[36,33],[13,37]]) {
        box(x,y,3,4,0x922a35);box(x,y,3,2,0xf46135);box(x,y,1,1,sun)
      }
    }
  })
}

function house(blue) {
  return asset(blue?'inn':'farm',blue?'Posada':'Casa',5,4,5,(box)=>{
    const roof=blue?[0x37365c,0x47628d,0x6c9eac]:[0x782e36,0xb74434,0xe36b37]
    box(8,28,64,35,ink);box(10,30,60,30,0xffce83);box(10,37,60,5,0xbd754a)
    for(const x of [10,28,49,67]) box(x,39,3,22,bark)
    for(const x of [15,54]) {
      box(x,44,11,12,ink);box(x+1,45,9,9,0x4c7b88)
      box(x+2,45,7,4,0x91c3bb);box(x+5,44,1,11,ink);box(x,49,11,1,ink)
      box(x-1,55,13,2,bark)
    }
    box(33,42,14,19,ink);box(35,44,10,17,bark);box(37,45,6,6,sun);box(42,54,2,2,sun)
    box(32,61,16,3,0xb6865e)
    box(55,4,10,20,ink);box(56,6,7,15,bark);box(54,4,12,3,ink)
    for(let y=0;y<31;y++){
      const x=16-Math.floor(y*.46)
      box(x-2,6+y,84-x*2,4,ink)
      box(x,6+y,80-2*x,1,roof[y%6===5?0:y%6===0?2:1])
      for(let i=17+(Math.floor(y/6)%2)*4;i<64;i+=8) box(i,6+y,1,1,roof[0])
    }
    box(14,5,52,3,ink);box(15,6,50,1,roof[2])
  })
}

export const sceneProps = [
  tree(false),tree(true),house(false),house(true),
  asset('crop','Cultivo',1,1,0,(box,oval)=>{
    oval(8,12,6,2,0x734033)
    for(const x of [3,8,13]) {
      box(x-1,4,2,9,0x365124);box(x-3,6,3,3,0x80b32d)
      box(x,4,3,3,0xcce249);box(x-1,9,3,3,0xff993d)
    }
  }),
  asset('grass','Hierba alta',1,1,0,(box)=>{
    for(let i=0;i<12;i++) {
      const x=1+pickVariant(i,10,14), y=7+pickVariant(i,3,9)
      const dir=i%2?1:-1
      for(let k=0;k<6;k++) box(x+dir*Math.floor((6-k)/3),y-6+k,2,2,k<2?0xc6db46:k<4?0x509434:0x23594b)
    }
  }),
  asset('fence','Valla',2,1,2,(_,__,data)=>data.set(generateProp('fence',32,16,
    {main:'#c18346',light:'#ffdb8e',dark:'#613634'},{posts:3,rails:2,thickness:3}))),
  asset('lamp','Farol',1,2,1,(box,oval)=>{
    oval(8,30,6,1,0x344035);box(6,9,4,22,ink);box(7,9,1,20,bark)
    box(3,4,10,11,ink);box(5,6,6,7,0xffac38);box(6,6,3,6,0xffffb7)
    box(2,4,12,2,ink);box(5,2,6,2,ink);box(7,0,2,2,sun)
  }),
]
export const propByKey=Object.fromEntries(sceneProps.map(a=>[a.id,a]))
