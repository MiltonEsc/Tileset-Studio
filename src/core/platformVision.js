// Look for horizontal bright lips separated by gaps. Require several
// independent runs before trusting this side-view pixel-art heuristic.
export function ledges(d,w,h){
  const lines=[]
  const gap=Math.max(4,Math.round(w/145))
  const lum=i=>(d[i]+2*d[i+1]+d[i+2])/4
  for(let y=4;y<h;y++){
    let start=-1,last=-1,n=0
    for(let x=0;x<w+gap;x++){
      const i=(y*w+x)*4
      if(x<w&&d[i+3]===255&&lum(i)>154&&lum(i)-lum(i-w*12)>35){
        if(start<0)start=x
        last=x;n++
      }
      if(start<0||x-last<gap)continue
      if(last-start>w*.045&&n>(last-start)*.52){
        const match=lines.find(l=>y-l.y<Math.max(8,h*.018)&&l.r>=start&&l.l<=last)
        if(match){
          if(y-match.y>5){start=-1;n=0;continue}
          match.l=Math.min(match.l,start);match.r=Math.max(match.r,last+1)
        }else lines.push({l:start,r:last+1,y})
      }
      start=-1;n=0
    }
  }
  for(const line of lines){
    const {l,r,y}=line
    let best=0
    for(let v=y+Math.floor(h*.035);v<Math.min(h-2,y+h*.18);v++){
      let sum=0
      for(let x=l;x<r;x++){
        const i=(v*w+x)*4
        sum+=Math.max(0,lum(i+w*8)-lum(i))
      }
      if(sum>best){line.end=v+2;best=sum}
    }
    line.strength=Math.round(best/(r-l))
  }
  return lines
}

export function traceTerrain(d,w,h,lines){
  if(lines.length<4||lines.length>48)return
  const floors=lines.filter(l=>l.y>h*.5)
  const length=l=>l.r-l.l
  const peers=l=>floors.filter(q=>Math.abs(q.y-l.y)<h*.008)
  const span=l=>peers(l).reduce((s,q)=>s+length(q),0)
  const floor=floors.sort((a,b)=>span(b)-span(a))[0]
  if(!floor||span(floor)<w*.46)return
  const map=new Uint8Array(w*h)
  const fill=(l,r,t,b,id)=>{
    for(let y=Math.max(0,t);y<Math.min(b,h);y++)map.fill(id,y*w+Math.max(0,l),y*w+Math.min(w,r))
  }
  const pad=Math.max(1,Math.round(w/600))
  const base=floor.y
  const pools=lines.filter(l=>l.y>base+h*.015&&l.y<base+h*.095&&l.strength>25)
  fill(0,w,base-1,h,1)
  for(const l of pools)fill(l.l,l.r,base-1,l.end,3)
  for(const l of lines){
    if(l.y>base-h*.04||!l.end||l.strength<18)continue
    const wall=(l.l<pad||l.r>w-pad)&&l.y>h*.45
    fill(l.l-pad,l.r+pad,l.y-1,wall?base:l.end,wall?1:2)
  }
  return map
}

export function components(d,w,h,map,threshold=34){
  const edge=new Uint8Array(w*h),queue=new Int32Array(w*h)
  const contrast=(i,j)=>Math.max(Math.abs(d[i]-d[j]),Math.abs(d[i+1]-d[j+1]),Math.abs(d[i+2]-d[j+2]))
  for(let y=2;y<h-2;y++)for(let x=2;x<w-2;x++){
    const k=y*w+x,i=4*k
    if(map[k]||map[k+w]||map[k+2*w]||map[k-w]||map[k-2*w]||map[k-2]||map[k+2])continue
    if(contrast(i,i+4)>threshold||contrast(i,i+w*4)>threshold)edge[k]=1
  }
  const boxes=[]
  for(let k=0;k<edge.length;k++)if(edge[k]){
    queue[0]=k;edge[k]=0
    let l=w,r=0,t=h,b=0,end=1
    for(let j=0;j<end;j++){
      const i=queue[j],x=i%w,y=Math.floor(i/w)
      l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y)
      for(let v=i-2*w;v<=i+2*w;v+=w)for(let u=v-2;u<=v+2;u++)if(edge[u]){
        edge[u]=0;queue[end++]=u
      }
    }
    if(end>Math.max(14,w*h*.00006)&&b-t>=6&&r-l>=5)boxes.push({l,t,r,b,end})
  }
  return boxes.sort((a,b)=>b.end-a.end)
}

// When the vision model misses whole ledges, re-anchor its inventory to
// connected strokes in the original resolution, independent of tile size.
export function locatePlatformArt(d,w,h,objects){
  const map=traceTerrain(d,w,h,ledges(d,w,h))
  if(!map)return
  const main=components(d,w,h,map),strong=components(d,w,h,map,65)
  const area=q=>(q.r-q.l)*(q.b-q.t)
  const touches=q=>{
    for(let x=q.l;x<=q.r;x++)if(map[(q.b+3)*w+x])return true
    return false
  }
  const anchors=main.filter(q=>touches(q)&&q.b-q.t>=h*.022)
  if(anchors.length<3)return
  const boxes=[]
  const inside=(a,b)=>a.l>=b.l-3&&a.r<=b.r+3&&a.t>=b.t-3&&a.b<=b.b+3
  for(const anchor of anchors){
    if(anchors.some(q=>q!==anchor&&inside(anchor,q)&&area(q)>area(anchor)))continue
    boxes.push(anchor)
    if(area(anchor)<w*h*.04)continue
    // A bright object enclosed by an arch or attached to a much larger tree.
    for(const q of [...main,...strong]){
      if(!inside(q,anchor)||area(q)<w*h*.0015||area(q)>area(anchor)*.21||
        q.end<area(q)*.09||q.b-q.t<h*.042||q.r-q.l<w*.018)continue
      const insideArch=main.includes(q)&&q.b<anchor.b-h*.04
      const atBase=!main.includes(q)&&q.t>anchor.t+(anchor.b-anchor.t)*.46&&q.r-q.l>w*.05&&q.r-q.l>(q.b-q.t)*.9
      if(insideArch||atBase)boxes.push(q)
    }
  }
  // Include prominent detached ornaments against quiet regions of sky.
  for(const q of components(d,w,h,map,24)){
    if(q.t<h*.25&&q.b<h*.5&&q.r-q.l>w*.15&&q.b-q.t>h*.12&&
      area(q)<w*h*.18&&!anchors.some(a=>inside(q,a)))boxes.push({...q,detached:true})
  }
  const names=objects.slice()
  const result=[]
  for(const q of boxes.sort((a,b)=>area(b)-area(a))){
    if(result.length>=64)break
    if(result.some(r=>area(q)>area(r)*.55&&Math.min(r.r,q.r)-Math.max(r.l,q.l)>(q.r-q.l)*.75&&
      Math.min(r.b,q.b)-Math.max(r.t,q.t)>(q.b-q.t)*.75))continue
    const score=o=>Math.hypot((o.left+o.right)/2000-(q.l+q.r)/2/w,(o.top+o.bottom)/2000-(q.t+q.b)/2/h)
      +.045*Math.abs(Math.log(Math.max(.001,(o.right-o.left)*(o.bottom-o.top)*w*h/(1000000*area(q)))))
    names.sort((a,b)=>score(a)-score(b))
    const label=names.length&&score(names[0])<.21?names.shift().label:'Objeto '+(result.length+1)
    const pad=Math.max(3,Math.round(w*.004))
    const left=Math.max(0,q.l-pad),right=Math.min(w,q.r+pad)
    const top=Math.max(0,q.t-pad),bottom=Math.min(h,q.b+(touches(q)?3:pad))
    result.push({...q,label,left,top,right,bottom})
  }
  return {map,boxes:result}
}
