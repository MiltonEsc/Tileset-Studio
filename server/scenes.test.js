import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {sceneFixture} from '../scripts/sceneFixture.mjs'
import {saveScene} from './scenes.js'

test('a failure after writing props and tilesets rolls the whole scene back',async()=>{
  const calls=[]
  const client={
    query(sql,args){
      calls.push(sql.split(' ')[0])
      if(args?.[1]==='levels'&&sql.startsWith('insert'))throw Error('Simulated level write failure')
      return {rowCount:0,rows:[{id:randomUUID(),content:args?.[3]}]}
    },
    release(){calls.push('release')},
  }
  await assert.rejects(saveScene({connect:async()=>client},randomUUID(),{
    requestId:randomUUID(),plan:sceneFixture,size:16,
  }),/Simulated level write failure/)
  assert.equal(calls.filter(v=>v==='insert').length,12)
  assert.deepEqual(calls.slice(-2),['ROLLBACK','release'])
  assert.ok(!calls.includes('COMMIT'))
})
test('the server rejects invalid plans before opening a transaction',async()=>{
  const db={connect:()=>assert.fail('unexpected connection')}
  await assert.rejects(saveScene(db,randomUUID(),{requestId:randomUUID(),plan:{},size:32}),{status:400})
})

test('a scene rejects an invalid background before reserving any documents',async()=>{
  const {platformExample}=await import('../src/core/platformExample.js')
  const db={connect:()=>assert.fail('unexpected connection')}
  for(const background of ['not-png','iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=']){
    await assert.rejects(saveScene(db,randomUUID(),{requestId:randomUUID(),plan:platformExample,size:32,background}),{status:400})
  }
})
