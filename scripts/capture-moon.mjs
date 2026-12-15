// Render the same canvas layer at the exact sprite cadence, without a real-time screen recording.
import {chromium} from 'playwright'
import {crc32} from 'node:zlib'
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const browser=await chromium.launch()
const dir='docs/art-engine/'
const uint=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b}
const chunk=(id,...parts)=>{
  const body=Buffer.concat([Buffer.from(id),...parts])
  return Buffer.concat([uint(body.length-4),body,uint(crc32(body))])
}
try{
  const page=await browser.newPage()
  await page.goto('http://localhost:3000')
  const {frames,frameMs}=await page.evaluate(async image=>{
    const {animateScene,frameCount,frameMs}=await import('/src/core/sceneMotion.js')
    const {moonPlan}=await import('/scripts/moonFixture.mjs')
    const {buildScene}=await import('/src/core/sceneBundle.js')
    const {level,assets}=buildScene(moonPlan,32)
    const art=new Image()
    art.src=image
    await art.decode()
    const c=document.createElement('canvas')
    c.width=768;c.height=432
    const ctx=c.getContext('2d')
    ctx.imageSmoothingEnabled=false
    const fx=document.body.appendChild(document.createElement('canvas'))
    let step
    const original=window.requestAnimationFrame
    window.requestAnimationFrame=fn=>{step=fn;return 0}
    const cleanup=animateScene(fx,48,27,level.placed_props,assets,level.layers[0].tileset.profile)
    const frames=[]
    for(let n=0;n<frameCount;n++){
      step(n*frameMs)
      ctx.drawImage(art,0,0,768,432)
      ctx.drawImage(fx,0,0)
      frames.push(c.toDataURL().split(',')[1])
    }
    cleanup()
    window.requestAnimationFrame=original
    return {frames,frameMs}
  },'data:image/png;base64,'+readFileSync(dir+'moon-map.png').toString('base64'))
  assert.equal(new Set(frames).size,frames.length)
  const chunks=[]
  let sequence=0
  frames.forEach((raw,i)=>{
    const png=Buffer.from(raw,'base64')
    if(!i)chunks.push(png.subarray(0,33),chunk('acTL',uint(frames.length),uint(0)))
    chunks.push(chunk('fcTL',uint(sequence++),png.subarray(16,24),uint(0),uint(0),Buffer.from([0,frameMs,3,232,0,0])))
    for(let p=8;p<png.length;){
      const end=p+12+png.readUInt32BE(p)
      if(png.toString('ascii',p+4,p+8)==='IDAT'){
        chunks.push(!i?png.subarray(p,end):chunk('fdAT',uint(sequence++),png.subarray(p+8,end-4)))
      }
      p=end
    }
  })
  chunks.push(chunk('IEND'))
  writeFileSync(dir+'moon-animation.png',Buffer.concat(chunks))
  console.log(frames.length,'different frames at',frameMs,'ms')
}finally{await browser.close()}
