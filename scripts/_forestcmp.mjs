import fs from 'node:fs'
globalThis.ImageData ??= class { constructor(d,w,h){this.data=d;this.width=w;this.height=h} }
const {generateAllBiomeTiles}=await import('../src/core/proceduralGen.js')
const {BIOME_MAP}=await import('../src/constants/biomes.js')
const {generateLayeredPlatformTiles}=await import('../src/core/platformProcedural.js')
const {encodePng}=await import('../src/core/pngDecode.js')
const {computeIndexMap}=await import('../src/core/autotile.js')
const f=BIOME_MAP.forest
const art=(o)=>({version:1,vegetation:65,height:60,roots:50,stones:45,rockSize:60,light:'left',intensity:65,decoration:'none',density:25,accent:'#ffcc42',budget:16,variation:80,...o})
const sets={
  'forest plano':generateAllBiomeTiles(f,32),
  'forest flores':generateAllBiomeTiles({...f,proceduralParams:{...f.proceduralParams,art:art({decoration:'flowers',height:100,vegetation:90})}},32),
  'capas h100':generateLayeredPlatformTiles({coverColors:f.colors,bodyColors:{primary:'#8a5a3a',secondary:'#6e452c',border:'#2e1a10',highlight:'#b07a50',shadow:'#4a2c1c'},body:'brick',art:{height:100,vegetation:90,decoration:'flowers'},seed:7},32),
}
const W=10,H=6,S=32,g=new Uint8Array(W*H)
for(let y=2;y<6;y++)for(let x=0;x<10;x++)if(!(y<4&&x>6))g[y*W+x]=1
const ids=computeIndexMap(g,W,H),names=Object.keys(sets)
const out=new Uint8Array(W*S*names.length*H*S*4);for(let i=0;i<out.length;i+=4)out.set([20,26,40,255],i)
names.forEach((n,k)=>{const t0=sets[n];ids.forEach((id,c)=>{if(!id)return;const t=t0[id].data,cx=k*W*S+(c%W)*S,cy=Math.floor(c/W)*S
 for(let y=0;y<S;y++)for(let x=0;x<S;x++){if(t[(y*S+x)*4+3])out.set(t.subarray((y*S+x)*4,(y*S+x)*4+4),((cy+y)*W*S*names.length+cx+x)*4)}})})
fs.writeFileSync('node_modules/forestcmp.png',encodePng(W*S*names.length,H*S,out));console.log(names.join(' | '))
