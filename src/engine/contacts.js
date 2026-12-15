import {rockField} from './directed.js'
import {pickVariant} from '../core/tileVariants.js'

// Each profile starts and ends on the same terrace. Only interior knots
// depend on the grain, so neighbouring cells can use different profiles.
export function contactProfile(s,grain){
  const band=new Float32Array(s)
  const unit=Math.max(1,s/16)
  const phase=pickVariant(grain,888,32)*Math.PI/16
  for(let i=1;i<s-1;i++){
    const t=i/(s-1)
    const wave=1.38*Math.sin(phase+5*t)+.52*Math.sin(phase*3+14*t)
    const chip=pickVariant(Math.floor(i/unit),grain+15,5)*.17-.34
    band[i]=Math.round(unit*Math.sin(Math.PI*t)*(wave+chip))
  }
  return band
}

export function stoneSurface(s,grain){
  const roll=(n,max)=>pickVariant(4242+n*137,grain+31,max)
  const stable=(n,max)=>pickVariant(4242+n*137,31,max)
  const field=rockField(s,{light:'left',rockSize:53},roll,stable)
  const colors=[[48,43,65],[65,61,80],[85,81,101],[106,104,121],
    [130,130,144],[158,159,167],[191,190,180]]
  const pixels=new Uint8ClampedArray(s*s*4)
  for(let i=0;i<field.length;i++){
    pixels.set(colors[Math.round(field[i]*6)],i*4)
    pixels[i*4+3]=255
  }
  return pixels
}
