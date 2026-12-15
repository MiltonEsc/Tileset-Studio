import {platformExample} from '../src/core/platformExample.js'
import {directScene} from '../src/core/sceneDirection.js'
const box=(x,y,w,h)=>({x,y,w,h,shape:'box'})
export const description='Bosque mágico bioluminiscente con plataformas flotantes, árboles ancestrales, cascadas, hongos, cristales, flores, helechos, faroles y portal.'
export const nightPlan={
  ...platformExample,name:'Santuario de la luna turquesa',seed:9724,startX:2,startY:18,
  layers:[
    {name:'Terrazas violetas',biome:'g-moss',blocks:true,regions:[box(0,19,6,3),box(9,18,5,4),box(17,20,8,2),box(27,19,7,3),box(38,17,6,5)],
      colors:{border:'#1a0029',shadow:'#00001a',primary:'#2e004f',highlight:'#00ffee',secondary:'#006666'}},
    {name:'Agua lunar',biome:'ocean',blocks:false,regions:[box(6,21,3,2),box(14,21,2,2),box(35,21,3,2)],
      colors:{border:'#001922',shadow:'#002233',primary:'#004466',highlight:'#66ffff',secondary:'#33ffff'}},
  ],
  props:['portal','árbol ancestral','árbol ancestral','roca musgosa','roca musgosa','hongo bioluminiscente','hongo bioluminiscente','cristal mágico','cristal mágico','flor fluorescente'].map((name,i)=>({
    ...platformExample.props[3],name,x:[46,0,27,8,16,20,35,11,16,35][i],y:17,count:1,
  })),
}
export const moonPlan=directScene(nightPlan,description)
