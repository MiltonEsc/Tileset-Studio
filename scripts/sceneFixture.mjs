import {BIOME_MAP} from '../src/constants/biomes.js'
const box=(x,y,w,h,shape='box')=>({x,y,w,h,shape})
const layer=(name,biome,blocks,regions)=>({name,biome,blocks,regions,colors:BIOME_MAP[biome].colors})
const prop=(name,design,count,x,y,w,h,palette)=>({name,design,count,x,y,w,h,palette})
const green=['#142f36','#175741','#599241','#a6d961']
const blue=['#211945','#383581','#5278d2','#a5f6ea']
const amber=['#342236','#88442f','#ce823e','#ffe188']
export const sceneFixture={
  name:'Bosque de los luceros',seed:4242,perspective:'topdown',startX:19,startY:14,
  layers:[
    layer('Pradera verde','g-grass',false,[box(0,0,48,24)]),
    layer('Orilla dorada','g-sand',false,[box(28,3,17,13,'oval'),box(34,10,12,9,'oval')]),
    layer('Lago azul','ocean',true,[box(29,4,15,11,'oval'),box(35,11,10,7,'oval')]),
    layer('Camino al albergue','g-dirt',false,[box(0,13,13,3),box(10,12,10,3),box(18,11,10,3),box(17,7,3,15),box(15,20,5,4),box(25,13,3,8),box(25,19,23,2)]),
  ],
  props:[
    prop('Posada índigo','inn',1,16,4,5,4,blue),
    prop('Granja','farm',1,5,8,5,4,amber),
    prop('Pino azul','fir',16,0,0,48,7,green),
    prop('Roble','oak',14,0,16,48,8,green),
    prop('Farol de miel','lamp',8,9,8,17,6,amber),
    prop('Maleza','grass',30,0,0,26,24,green),
    prop('Cristal lunar',[
      '................','.......4........','......444.......','.....43334......',
      '....4333324.....','....4333224.....','....4333224.....','....4332224.....',
      '....4322214.....','....4222214.....','.....42114......','......414.......',
      '.......1........','....1111111.....','................','................',
    ],16,26,2,22,21,blue),
  ],
}
