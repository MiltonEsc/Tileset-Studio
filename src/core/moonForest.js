// Backdrop in logical pixels. The seeded forest is baked once per preview, not per frame.
export function moonForest(ctx,W,H,rand){
  const fill=(ink,x,y,w,h)=>{
    ctx.fillStyle=ink
    ctx.fillRect(Math.floor(x),Math.floor(y),Math.ceil(w),Math.ceil(h))
  }
  const oval=(ink,x,y,w,h)=>{
    for(let i=-h;i<=h;i++){
      const dx=Math.round(w*Math.sqrt(1-(i/h)**2))
      fill(ink,x-dx,y+i,2*dx+1,1)
    }
  }
  function glow(x,y,r,color){
    const light=ctx.createRadialGradient(x,y,0,x,y,r)
    light.addColorStop(0,color);light.addColorStop(1,'transparent')
    fill(light,x-r,y-r,r*2,r*2)
  }
  const sky=ctx.createLinearGradient(0,0,0,H)
  for(const [at,c] of [[0,'#080b27'],[.26,'#1a3670'],[.48,'#465292'],[.66,'#7459b2'],[1,'#100e32']])sky.addColorStop(at,c)
  fill(sky,0,0,W,H)
  const mx=Math.round(W*.61),my=Math.round(H*.26)
  glow(mx,my,124,'#11fff6')
  oval('#6ffbfc',mx,my,28,28)
  oval('#ccfff8',mx,my-1,26,25)
  for(let i=0;i<22;i++)oval('#7ef5ed44',mx+rand(34)-17,my+rand(30)-15,rand(5)+1,rand(3)+1)
  for(let i=0;i<180;i++)fill('#92ffff88',rand(W),rand(H*.49),1,1)
  function branch(x,y,length,dx,dy,r,ink){
    for(let i=0;i<length;i++){
      const width=Math.max(1,Math.round(r*(1-i/length)))
      fill(ink,x+i*dx-width,y+dy*i+3*Math.sin(i*.12),2*width,width*2)
    }
  }
  for(let plane=0;plane<3;plane++){
    const ink=['#333977','#202557','#111538'][plane]
    const edge=['#415599','#293c79','#202957'][plane]
    const step=[19,45,107][plane]
    for(let x=-10;x<W+30;x+=step+rand(step)){
      if(Math.abs(x-mx)<60+plane*18)continue
      const r=[3,7,15][plane]+rand(4)
      const bend=rand(35)
      const root=H*(.59+.12*plane)+rand(24)
      for(let y=0;y<root;y++){
        const t=x+Math.sin(y*.029+bend)*r*.67
        const w=r*(.65+Math.pow(y/root,6)*1.5)
        fill(ink,t-w,y,w*2,1)
        fill(edge,t+(t<mx?w-2:-w),y,2,1)
      }
      for(let j=0;j<6;j++){
        const sign=j%2?1:-1,by=rand(H*.52)
        branch(x,by,40+plane*12,sign,-.74,r,ink)
        for(let k=0;k<8;k++)oval(ink,x+sign*(rand(39)+8),by-35+rand(15),6+rand(16),4+rand(8))
      }
      for(let i=0;i<6;i++)oval(ink,x-24+rand(54),root-7+rand(18),rand(19)+7,rand(12)+5)
    }
    const haze=ctx.createLinearGradient(0,H*.28,0,H*.87)
    haze.addColorStop(0,'#563daa00');haze.addColorStop(.72,'#a96bff42');haze.addColorStop(1,'#33276600')
    fill(haze,0,0,W,H)
  }
  for(let n=0;n<15;n++){
    const x=mx-65+rand(126),dx=(x-mx)/110
    for(let y=my+20;y<H*.78;y++)fill('#4eedff08',x+(y-my)*dx,y,3+(y-my)*.075,1)
  }
  // Near canopy, trailing vines and luminous pollen.
  for(let i=0;i<90;i++){
    const x=rand(W),y=rand(23)+Math.abs(x-mx)*.065
    if(Math.abs(x-mx)<45)continue
    const end=y+12+rand(64)
    if(i%3===0)for(let j=y;j<end;j++){
      const u=x+Math.sin(j*.12)*2
      fill('#101135',u,j,1,1)
      if(rand(9)===0)fill('#186077',u-1,j,3,2)
    }
    oval('#090e29',x,y-17,rand(30)+19,rand(16)+14)
  }
  for(let i=0;i<112;i++){
    const x=rand(W),y=rand(H*.67)+H*.19
    glow(x,y,rand(6)+3,i%4?'#09facc88':'#fa56ffa0')
    fill(i%4?'#b9ffef':'#ffc1ff',x,y,1+(i%8===0?1:0),1)
  }
}
