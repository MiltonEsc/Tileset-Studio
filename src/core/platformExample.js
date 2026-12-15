import {BIOME_MAP} from '../constants/biomes.js'

const box=(x,y,w,h)=>({shape:'box',x,y,w,h})
const layer=(name,biome,...regions)=>({name,biome,blocks:biome!=='ocean',regions,colors:BIOME_MAP[biome].colors})
const prop=(name,design,count,x,y,w,h)=>({name,design,count,x,y,w,h,
  palette:['#1c1736','#8d327c','#fc5bce','#fff6f2']})

export const platformExample={
  name:'Sendero de las luciérnagas',seed:1691,perspective:'platforms',sky:'night',startX:1,startY:19,
  layers:[
    layer('Pradera','forest',box(0,20,17,4),box(22,20,5,4),box(32,20,16,4)),
    layer('Islas verdes','g-moss',box(9,15,5,2),box(18,14,4,2),box(26,14,5,2),box(33,12,4,2)),
    layer('Lecho de tierra','g-dirt',box(17,23,5,1),box(27,23,5,1)),
    layer('Pozas','ocean',box(17,21,5,2),box(27,21,5,2)),
    layer('Bloques de arcilla','g-stonebrick',box(15,19,2,1),box(24,19,3,1),box(42,17,6,3)),
  ],
  props:[
    prop('Abeto','fir',1,2,14,4,6),
    prop('Farol del camino','lamp',1,13,17,2,3),
    prop('Rocas','rock',1,6,19,2,1),
    prop('Cristal rosa','crystal',1,37,19,1,1),
    prop('Margaritas','flowers',7,0,10,39,10),
    prop('Helechos','grass',9,0,10,42,10),
  ],
}
