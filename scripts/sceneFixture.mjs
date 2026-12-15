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

export const platformFixture={
  name:'Bosque al atardecer',seed:492,perspective:'platforms',startX:1,startY:19,
  layers:[
    layer('Tierra','g-dirt',true,[box(0,21,48,3),box(42,17,6,4)]),
    layer('Césped','g-grass',true,[box(0,20,48,1)]),
    layer('Musgo','g-moss',true,[box(10,15,5,2),box(18,14,4,2),box(27,14,4,2),box(32,12,4,2)]),
    layer('Lago','ocean',true,[box(18,21,14,2)]),
  ],
  props:[
    prop('Pino','fir',6,0,17,46,4,green),
    prop('Roble','oak',3,3,18,44,3,green),
    prop('Farol','lamp',5,0,19,47,2,amber),
    {...sceneFixture.props[6],count:8,x:8,y:15,w:37,h:6},
    prop('Hierba','grass',16,0,20,48,1,green),
    prop('Flores','crop',6,0,20,48,1,amber),
    prop('Valla','fence',2,1,20,45,1,amber),
  ],
}
