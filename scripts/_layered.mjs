import fs from 'node:fs'
globalThis.ImageData ??= class { constructor(d,w,h){this.data=d;this.width=w;this.height=h} }
const {generateLayeredPlatformTiles}=await import('../src/core/platformProcedural.js')
const {encodePng}=await import('../src/core/pngDecode.js')
const {computeIndexMap}=await import('../src/core/autotile.js')
const P=(primary,secondary,border,highlight,shadow)=>({primary,secondary,border,highlight,shadow})
const specs={
  bosque:{coverColors:P('#5fbf3a','#3f8f2a','#1a3d10','#b5e85a','#2a5a1a'),bodyColors:P('#8a5a3a','#6e452c','#2e1a10','#b07a50','#4a2c1c'),body:'dirt',art:{decoration:'flowers',accent:'#ffd84a'}},
  nieve:{coverColors:P('#eef6ff','#c9dcef','#4a6280','#ffffff','#9db4cc'),bodyColors:P('#7b8796','#5f6a78','#262d38','#a9b4c0','#454e5a'),body:'stone',art:{vegetation:30,height:40,roots:0}},
  desierto:{coverColors:P('#f2c75a','#d9a63a','#7a4a12','#fff0a0','#b0802a'),bodyColors:P('#d97a3a','#b85f2a','#5a2a10','#f2a060','#8a4420'),body:'sandpebble',art:{vegetation:25,height:30,roots:0}},
  castillo:{coverColors:P('#6fae3a','#4f8a2a','#1f3d12','#a8d860','#335a1c'),bodyColors:P('#8f8f98','#6f6f78','#2a2a33','#b8b8c2','#50505a'),body:'brick',art:{vegetation:45,height:35,roots:20}},
  volcan:{coverColors:P('#5a5550','#45403c','#1a1716','#807870','#302c2a'),bodyColors:P('#2a2226','#1c1619','#0a0809','#ff7a2a','#140f11'),body:'lava',art:{vegetation:15,height:25,roots:0}},
  cueva:{coverColors:P('#7a5ad0','#5a3fb0','#22164a','#b9a0ff','#3d2a80'),bodyColors:P('#4a3a6a','#3a2c56','#15102a','#7a64a8','#2a1f42'),body:'cobble',art:{vegetation:40,height:35,roots:0,decoration:'crystals',accent:'#5ad8ff'}},
}
const W=20,H=10,S=32,g=new Uint8Array(W*H)
const fill=(x0,y0,w,h)=>{for(let y=y0;y<y0+h;y++)for(let x=x0;x<x0+w;x++)g[y*W+x]=1}
fill(0,6,8,4);fill(8,7,6,3);fill(15,5,5,5);fill(3,2,5,2);fill(10,3,4,1)
const ids=computeIndexMap(g,W,H)
const names=Object.keys(specs),cols=2,rows=Math.ceil(names.length/cols)
const out=new Uint8Array(W*S*cols*H*S*rows*4)
for(let i=0;i<out.length;i+=4)out.set([20,26,40,255],i)
names.forEach((n,k)=>{const tiles=generateLayeredPlatformTiles({...specs[n],seed:7},S),ox=(k%cols)*W*S,oy=Math.floor(k/cols)*H*S
  ids.forEach((id,c)=>{if(!id)return;const t=tiles[id].data,cx=ox+(c%W)*S,cy=oy+Math.floor(c/W)*S
    for(let y=0;y<S;y++)for(let x=0;x<S;x++){const a=t[(y*S+x)*4+3];if(a)out.set(t.subarray((y*S+x)*4,(y*S+x)*4+4),((cy+y)*W*S*cols+cx+x)*4)}})})
fs.writeFileSync('node_modules/layered.png',encodePng(W*S*cols,H*S*rows,out))
console.log(names.join(', '))
