export const palettes={
  orchard:['#252338','#49334a','#784348','#ad583c','#ed9252','#ffdc83','#fff4cb','#23594b','#478343','#75ac45','#b9d657','#254065','#256c99','#32a3bd','#85d4cc','#c39361'],
  dusk:['#211e38','#473252','#74385a','#ae4353','#ed7258','#ffbb74','#fff1af','#224454','#306069','#418774','#82ab76','#293362','#3a548e','#4c82b1','#92c7bc','#b67968'],
  pocket:['#152c35','#2683ac','#62975a','#bcd763','#f6f1a2','#865641','#d49755','#eac56e'],
}
const lookups=new WeakMap(), mapped=new WeakMap()

export function recolor(data,palette) {
  if(!palette) return data
  if(!lookups.has(palette)) lookups.set(palette,{
    colors:palette.map(hex=>hex.slice(1).match(/../g).map(v=>parseInt(v,16))),
    cache:new Map(),
  })
  const {colors,cache}=lookups.get(palette)
  const result=data.slice()
  for(let i=0;i<data.length;i+=4) {
    if(!data[i+3]) continue
    const r=data[i],g=data[i+1],b=data[i+2],key=(r<<16)|(g<<8)|b
    if(!cache.has(key)) {
      let best=Infinity,match
      for(const color of colors) {
        const d=2*(color[0]-r)**2+3*(color[1]-g)**2+2*(color[2]-b)**2
        if(d<best) {best=d;match=color}
      }
      cache.set(key,match)
    }
    result.set(cache.get(key),i)
  }
  return result
}

export function colorTile(tile,palette) {
  if(!tile || !palette) return tile
  return new ImageData(recolor(tile.data,palette),tile.width,tile.height)
}
export function colorAtlas(atlas,palette) {
  if(!atlas?.tiles || !palette) return atlas
  if(!mapped.has(atlas)) mapped.set(atlas,new WeakMap())
  const cache=mapped.get(atlas)
  if(!cache.has(palette)) {
    const map=tiles=>tiles.map(tile=>colorTile(tile,palette))
    cache.set(palette,{...atlas,palette,tiles:map(atlas.tiles),frames:atlas.frames?.map(map)})
  }
  return cache.get(palette)
}
