// Blend toward the closest reference hue at similar luminance. Keep contours, alpha
// and light/dark ordering instead of reducing an entire scene to eight flat colors.
export function validColors(colors){
  return Array.isArray(colors)&&colors.length>0&&colors.length<=8&&
    colors.every(c=>typeof c==='string'&&/^#[a-f0-9]{6}$/i.test(c))
}

const luminance=(r,g,b)=>(r+2*g+b)/4
export function harmonize(bytes,colors,weight=.55){
  if(!validColors(colors))return
  const tones=colors.map(hex=>{
    const c=parseInt(hex.slice(1),16),r=c>>16,g=c>>8&255,b=c&255
    return [r,g,b,luminance(r,g,b)]
  })
  const cache=new Map()
  for(let i=0;i<bytes.length;i+=4){
    if(!bytes[i+3])continue
    const r=bytes[i],g=bytes[i+1],b=bytes[i+2],key=r*65536+g*256+b
    let output=cache.get(key)
    if(!output){
      const lum=luminance(r,g,b)
      let best,score=Infinity
      for(const tone of tones){
        const cost=(r-tone[0])**2+(g-tone[1])**2+(b-tone[2])**2+4*(lum-tone[3])**2
        if(cost<score){score=cost;best=tone}
      }
      output=[r,g,b].map((value,j)=>Math.max(0,Math.min(255,
        Math.round(value+weight*(best[j]+lum-best[3]-value)))))
      cache.set(key,output)
    }
    bytes.set(output,i)
  }
}
