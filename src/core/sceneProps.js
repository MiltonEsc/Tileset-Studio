// Indexed pixel art. The 1–4 ramp is tinted independently from stems, bark and spots.
const art={
  mushroom:[
    '................',
    '.....kkkkk......',
    '....k34433k.....',
    '...k3ww3332k....',
    '..k34ww33322k...',
    '..k33333ww32k...',
    '.kww3333ww322k..',
    '.kw3332233221k..',
    '.k22211111111k..',
    '..kkccbbbbbkk...',
    '....kkbbakk.....',
    '.....kccaak.....',
    '.....kwcbak.....',
    '...g.kwwcbk.g...',
    '....gkccbakg....',
    '.....kkkkkk.....',
  ],
  crystal:[
    '................',
    '........4.......',
    '.......4w2......',
    '......4ww32.....',
    '.....4443321....',
    '.....4w43221..4.',
    '.4...4w43221.432',
    '.432.44332214321',
    '.4w3214332114321',
    '..4331433211321.',
    '..4321433213211.',
    '...32133221321..',
    '..11w212212211..',
    '.12332112114321.',
    '..112111112211..',
    '....11111111....',
  ],
  flowers:[
    '................',
    '........33......',
    '.......3443.....',
    '......34wy33....',
    '..ww...3y32.....',
    '.wyyw...2g...4..',
    '..ww...h.g..4y4.',
    '...g.h..gg...3..',
    '.h.g.g...g..g.h.',
    '..hgg..wwg.g.h..',
    '...gg.wyywg.hg..',
    '.hh.g..wwg.gg.h.',
    '..gggh.ggggggh..',
    '...fggggfgfgf...',
    '....fffgffgf....',
    '......ffff......',
  ],
  bush:[
    '................',
    '................',
    '................',
    '.......kkk......',
    '.....kk443k.....',
    '...kk344333kk...',
    '..k44333y2334k..',
    '..k43323334432k.',
    '.k332234323332k.',
    'k44334332y32221k',
    'k33y32322323321k',
    'k2322333y223211k',
    '.k122322221211k.',
    '..k1112112111k..',
    '...kkkkkkkkkk...',
    '................',
  ],
  log:[
    '................',
    '................',
    '................',
    '..........kk....',
    '.........kcbk...',
    '........kbakk...',
    '..kkkkkkbakkkk..',
    '.kccckggg33322k.',
    'kcyycckghg22221k',
    'kcybbyk3aaa2211k',
    'kcybcyk32222221k',
    'kccyybk21112211k',
    '.kbbbk11111111k.',
    '..kkkkkkkkkkkk..',
    '................',
    '................',
  ],
}

export const woodlandKeys=Object.keys(art)
const aliases=[
  [/\b(hongos?|setas?|mushrooms?|toadstools?)\b/,'mushroom'],
  [/\b(cristal(?:es)?|crystals?|gemas?|gems?)\b/,'crystal'],
  [/\b(flor(?:es)?|flowers?|wildflowers?|margaritas?)\b/,'flowers'],
  [/\b(arbustos?|matorral(?:es)?|bush(?:es)?|shrubs?)\b/,'bush'],
  [/\b(troncos?|logs?)\b/,'log'],
]
export function woodlandType(name){
  return aliases.find(([re])=>re.test(name.toLowerCase()))?.[1]
}

const fixed={k:'251b31',a:'6d3840',b:'af613a',c:'f1ac60',y:'ffdc63',w:'fff4d2',f:'183c39',g:'418344',h:'94d64d'}
const defaults={mushroom:'f1463d',crystal:'9154f5',flowers:'fa589a',bush:'64ab3f',log:'bd7136'}
const rgb=hex=>[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16))

export function woodlandPixels(key,size,accent){
  const chars=art[key]
  const ink=rgb('201635'),light=rgb('fff9cf')
  const base=rgb(defaults[key])
  const tone=accent&&key!=='log'&&key!=='bush'?accent:base
  const main=tone.map(v=>Math.max(28,Math.min(238,Math.round(v*222/Math.max(1,...tone)))))
  const mix=(a,b,t)=>a.map((v,i)=>Math.round(v*(1-t)+b[i]*t))
  const palette=Object.fromEntries(Object.entries(fixed).map(([k,v])=>[k,rgb(v)]))
  Object.assign(palette,{1:mix(ink,main,.24),2:mix(ink,main,.61),3:main,4:mix(main,light,.56)})
  const pixels=new Uint8ClampedArray(size*size*4)
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const code=chars[Math.floor(y*16/size)][Math.floor(x*16/size)]
    if(code!=='.')pixels.set([...palette[code],255],4*(y*size+x))
  }
  return pixels
}

export function usableSprite(rows,minColors=2){
  const flat=rows.join('').replaceAll('.','')
  return flat.length>=6&&flat.length<=220&&new Set(flat).size>=minColors
}

// Only propose corrections for single-cell scene assets with flat or filled masks.
export function propRepair(asset){
  const {name,cols,rows,tileSize}=asset
  const key=woodlandType(name)
  if(!key||cols!==1||rows!==1||![8,16,32,64].includes(tileSize))return null
  const pixels=asset.pixels,counts=new Map()
  let opaque=0,accent,max=0
  for(let i=0;i<pixels.length;i+=4){
    if(!pixels[i+3])continue
    opaque++
    const code=pixels[i]*65536+pixels[i+1]*256+pixels[i+2]
    const count=(counts.get(code)||0)+1
    counts.set(code,count)
    if(count>max){
      max=count
      accent=Array.from(pixels.subarray(i,i+3))
    }
  }
  if(opaque<=tileSize*tileSize*.85&&counts.size>=3)return null
  return {name:name+' · Pixel',cols,rows,tileSize,pixels:woodlandPixels(key,tileSize,accent)}
}
