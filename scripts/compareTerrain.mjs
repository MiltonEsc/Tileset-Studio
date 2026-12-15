import fs from 'node:fs'
import assert from 'node:assert/strict'

export async function compareTerrain(page,size,url,baseline,output,labels){
  const path=name=>'docs/art-engine/'+name+size+'.png'
  const old='data:image/png;base64,'+fs.readFileSync(path(baseline),'base64')
  assert.notEqual(old,url)
  const pair=await page.evaluate(async ({old,url,size,labels})=>{
    const c=document.createElement('canvas'),ctx=c.getContext('2d')
    const width=Math.max(640,size*20)
    c.width=width*2+8;c.height=width/2+42
    ctx.fillStyle='#0f1620';ctx.fillRect(0,0,c.width,c.height)
    ctx.font='bold 16px Arial';ctx.fillStyle='#d7ebfd';ctx.imageSmoothingEnabled=false
    for(const [i,src] of [old,url].entries()){
      const img=new Image()
      img.src=src;await img.decode()
      const x=i*(width+8)
      ctx.fillText(labels[i]+'   /   '+size+' px',x+16,26)
      ctx.drawImage(img,x,42,width,width/2)
    }
    return c.toDataURL()
  },{old,url,size,labels})
  fs.writeFileSync(path(output),Buffer.from(pair.split(',')[1],'base64'))
}
