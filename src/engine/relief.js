// Staggered deposits share the same palette as the ground. Each silhouette
// has a stepped shoulder, a short lit face and an occluded underside.
export function deposits(s,roll,light,put,tones){
  const unit=Math.max(1,Math.round(s/32))
  const count=2+roll(1400,3)
  for(let i=0;i<count;i++){
    const w=Math.min(s-3,Math.max(4,Math.round(s*(.22+roll(1410+i,35)/100))))
    const h=Math.max(2,Math.round(s*(.08+roll(1420+i,13)/100)))
    const x=1+roll(1430+i,s-w-1)
    const y=1+roll(1440+i,s-h-1)
    const shift=roll(1450+i,3)-1
    for(let k=0;k<w;k++){
      const t=k/w
      const side=light<0?k:w-1-k
      const cut=Math.max(0,Math.floor(h*.45)-Math.min(k,w-1-k))
      const top=cut+Math.round(t*shift*unit)
      const bottom=h-cut-(t>.55&&i%2?unit:0)
      for(let j=top;j<bottom;j++){
        const highlight=(j===top&&side<w*.55||side===0)&&i%2===0
        put(x+k,y+j,tones[highlight?2:j===bottom-1||side>w*.72?0:1])
      }
    }
  }
}

// Broad lobes and short tufts return to the nominal depth at both joins.
export function turfProfile(s,roll,height){
  const depth=Math.floor(s*(.18+.23*height/100))
  const phase=roll(91,32)*Math.PI/16
  const freq=2+roll(92,3)
  const roots=new Int16Array(s),tips=new Int16Array(s)
  for(let x=0;x<s;x++){
    const t=x/(s-1),fade=Math.sin(Math.PI*t)
    const lobe=Math.sin(t*freq*Math.PI+phase)
    const leaf=Math.sin(t*13*Math.PI+phase)
    roots[x]=depth+Math.round(fade*s*(.064*lobe+.032*leaf))
    tips[x]=1+Math.round(fade*s*(.05-.025*lobe+.021*leaf))
  }
  return {roots,tips}
}
