// Renders the platform designs captured by check-gpt-live.mjs (specs.json) on a test map.
//   node scripts/render-platform-specs.mjs <dir with specs.json>  →  <dir>/grid.png
import fs from 'node:fs'
globalThis.ImageData ??= class { constructor(d,w,h){this.data=d;this.width=w;this.height=h} }
const {parsePlatformSpec}=await import('../src/core/artSpec.js')
const {tilesFromDefinition}=await import('../src/core/tilesetDefinition.js')
const {encodePng}=await import('../src/core/pngDecode.js')
const {computeIndexMap}=await import('../src/core/autotile.js')
const dir=process.argv[2]
const specs=JSON.parse(fs.readFileSync(dir+'/specs.json')).map(s=>{const p=parsePlatformSpec(s.text);console.log(s.model,p.label,p.proceduralParams.layered.body,p.proceduralParams.art.decoration,JSON.stringify(p.colors));return p})
const W=20,H=10,S=32,g=new Uint8Array(W*H)
const fill=(x0,y0,w,h)=>{for(let y=y0;y<y0+h;y++)for(let x=x0;x<x0+w;x++)g[y*W+x]=1}
fill(0,6,8,4);fill(8,7,6,3);fill(15,5,5,5);fill(3,2,5,2);fill(10,3,4,1)
const ids=computeIndexMap(g,W,H),cols=2,rows=Math.ceil(specs.length/cols)
const out=new Uint8Array(W*S*cols*H*S*rows*4);for(let i=0;i<out.length;i+=4)out.set([20,26,40,255],i)
specs.forEach((sp,k)=>{const tiles=tilesFromDefinition({mode:'procedural',...sp},S),ox=(k%cols)*W*S,oy=Math.floor(k/cols)*H*S
 ids.forEach((id,c)=>{if(!id)return;const t=tiles[id].data,cx=ox+(c%W)*S,cy=oy+Math.floor(c/W)*S
  for(let y=0;y<S;y++)for(let x=0;x<S;x++){if(t[(y*S+x)*4+3])out.set(t.subarray((y*S+x)*4,(y*S+x)*4+4),((cy+y)*W*S*cols+cx+x)*4)}})})
fs.writeFileSync(dir+'/grid.png',encodePng(W*S*cols,H*S*rows,out))
