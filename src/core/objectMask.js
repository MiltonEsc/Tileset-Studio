// A stroke encloses its interior. Flood the quiet colours from the perimeter,
// then rank connected silhouettes by area and proximity to the selection centre.
export function silhouette(rgba,w,h,threshold=16){
  const n=w*h,state=new Uint8Array(n),queue=new Int32Array(n)
  let end=0
  const different=(a,b)=>Math.max(Math.abs(rgba[a]-rgba[b]),Math.abs(rgba[a+1]-rgba[b+1]),
    Math.abs(rgba[a+2]-rgba[b+2]),Math.abs(rgba[a+3]-rgba[b+3]))>threshold
  for(let i=0;i<n;i++){
    const x=i%w,y=Math.floor(i/w)
    if(x&&different(i*4,i*4-4))state[i]=state[i-1]=2
    if(y&&different(i*4,(i-w)*4))state[i]=state[i-w]=2
    if(!x||!y||x===w-1||y===h-1)queue[end++]=i
  }
  // Close one-pixel gaps in antialiased outlines.
  const edges=state.slice()
  for(let i=w+1;i<(h-1)*w-1;i++){
    if(i%w&&i%w<w-1&&edges[i]===2)state[i-1]=state[i+1]=state[i+w]=state[i-w]=2
  }
  for(let j=0;j<end;j++)if(!state[queue[j]])state[queue[j]]=1
  const visit=i=>{if(state[i]===0){state[i]=1;queue[end++]=i}}
  const neighbors=(i,fn)=>{
    if(i%w)fn(i-1)
    if(i%w<w-1)fn(i+1)
    if(i>=w)fn(i-w)
    if(i<n-w)fn(i+w)
  }
  for(let j=0;j<end;j++){
    const i=queue[j]
    if(state[i]===2)continue
    state[i]=1
    neighbors(i,visit)
  }
  const mask=new Uint8Array(n)
  let winner=[]
  const collect=i=>{if(state[i]!==1){state[i]=1;queue[end++]=i}}
  let best=0
  for(let i=0;i<n;i++){
    if(state[i]===1)continue
    end=0
    collect(i)
    let score=0
    for(let j=0;j<end;j++){
      const k=queue[j],dx=(k%w+.5)/w-.5,dy=(Math.floor(k/w)+.5)/h-.5
      score+=Math.max(0,1-5*(dx*dx+dy*dy))
      neighbors(k,collect)
    }
    if(score>best){
      best=score
      winner=queue.slice(0,end)
    }
  }
  for(const i of winner)mask[i]=1
  // Undo the dilation, so the sprite carries less of the surrounding sky.
  const closed=mask.slice()
  for(let i=0;i<n;i++)if(closed[i])neighbors(i,j=>{if(!closed[j])mask[i]=0})
  // Prune isolated hairline connections to unrelated scenery.
  const core=mask.slice()
  for(let pass=0;pass<2;pass++){
    closed.set(core)
    for(const i of winner)if(closed[i])neighbors(i,j=>{if(!closed[j])core[i]=0})
  }
  if(core.includes(1)){
    // Drop tiny fragments disconnected from the main mass by erosion.
    state.fill(1)
    for(const i of winner)if(core[i])state[i]=0
    for(const i of winner)if(!state[i]){
      end=0
      collect(i)
      for(let j=0;j<end;j++)neighbors(queue[j],collect)
      if(end<winner.length*.006)for(let j=0;j<end;j++)core[queue[j]]=0
    }
    if(!core.includes(1))return mask
    for(let pass=0;pass<3;pass++){
      closed.set(core)
      for(const i of winner)if(closed[i])neighbors(i,j=>{core[j]=1})
    }
    for(const i of winner)mask[i]&=core[i]
  }
  return mask
}

// Solve the discrete Laplace equation over the hidden pixels. A coarse
// solution initializes each finer grid, keeping work bounded even on large props.
export function diffuse(rgb,holes,w,h){
  if(w>4||h>4){
    const cw=Math.ceil(w/2),ch=Math.ceil(h/2)
    const low=new Float32Array(cw*ch*3),counts=new Uint8Array(cw*ch)
    const parent=i=>Math.floor(i/w/2)*cw+((i%w)>>1)
    for(let i=0;i<holes.length;i++)if(!holes[i]){
      const p=parent(i)
      counts[p]++
      for(let c=0;c<3;c++)low[p*3+c]+=rgb[i*3+c]
    }
    for(let i=0;i<counts.length;i++){
      if(counts[i])for(let c=0;c<3;c++)low[i*3+c]/=counts[i]
      counts[i]=Number(!counts[i])
    }
    diffuse(low,counts,cw,ch)
    for(let i=0;i<holes.length;i++)if(holes[i]){
      const p=parent(i)
      for(let c=0;c<3;c++)rgb[i*3+c]=low[p*3+c]
    }
  }else{
    const mean=[0,0,0]
    let count=0
    for(let i=0;i<holes.length;i++)if(!holes[i]){
      count++
      for(let c=0;c<3;c++)mean[c]+=rgb[i*3+c]
    }
    for(let i=0;i<holes.length;i++)if(holes[i]){
      for(let c=0;c<3;c++)rgb[i*3+c]=mean[c]/count
    }
  }
  for(let step=0;step<12;step++)for(let i=0;i<holes.length;i++)if(holes[i]){
    const a=i%w?3:0,b=i%w<w-1?3:0,d=i>=w?w*3:0,e=i<holes.length-w?w*3:0
    for(let k=i*3;k<i*3+3;k++)rgb[k]=(rgb[k-a]+rgb[k+b]+rgb[k-d]+rgb[k+e])*.25
  }
}

export function separateObject(data,width,height,area,size,extractOnly=false){
  const stride=area.cols*size
  if(area.box!==undefined&&(!Array.isArray(area.box)||area.box.length!==4))throw Error('Invalid selection')
  const [dx,dy,w,h]=area.box??[0,0,Math.min(width-area.x*size,stride),Math.min(height-area.y*size,area.rows*size)]
  const left=area.x*size+dx,top=area.y*size+dy
  if(![dx,dy,w,h].every(Number.isInteger)||dx<0||dy<0||w<3||h<3||dx+w>stride||dy+h>area.rows*size||
    left+w>width||top+h>height||!Number.isInteger(area.threshold??16)||(area.threshold??16)<4||(area.threshold??16)>96)
    throw Error('Invalid selection')
  const original=new Uint8Array(w*h*4),sprite=new Uint8Array(stride*area.rows*size*4)
  for(let y=0;y<h;y++){
    const start=((top+y)*width+left)*4
    original.set(data.subarray(start,start+w*4),y*w*4)
  }
  const mask=silhouette(original,w,h,area.threshold)
  const rgb=new Float32Array(w*h*3)
  let selected=0,known=0
  for(let i=0;i<mask.length;i++){
    if(original[i*4+3]!==255)mask[i]=0
    if(mask[i]){
      selected++
      const dest=((Math.floor(i/w)+dy)*stride+i%w+dx)*4
      sprite.set(original.subarray(i*4,i*4+4),dest)
    }else if(original[i*4+3]){
      known++
      for(let c=0;c<3;c++)rgb[i*3+c]=original[i*4+c]
    }
  }
  if(!selected||selected===mask.length)throw Error('NO_OUTLINE')
  if(extractOnly)return sprite
  if(known){
    const holes=mask.slice()
    for(let i=0;i<mask.length;i++)if(mask[i]){
      const start=i%w,rowStart=Math.floor(i/w)
      while(i%w<w-1&&mask[i+1])i++
      for(let j=-9;j<=9;j++){
        const row=rowStart+j
        if(row>=0&&row<h)holes.fill(1,row*w+Math.max(0,start-9),row*w+Math.min(w,i%w+10))
      }
    }
    diffuse(rgb,holes.includes(0)?holes:mask,w,h)
  }
  for(let i=0;i<mask.length;i++)if(mask[i]){
    const dest=((top+Math.floor(i/w))*width+left+i%w)*4
    for(let c=0;c<3;c++)data[dest+c]=Math.round(rgb[i*3+c])
    if(!known)data[dest+3]=0
  }
  return sprite
}
