import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,mkdirSync,existsSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {createListDelta} from '../../src/list-delta.mjs'
import {lockLedger} from '../../src/ledger-lock.mjs'
import {ProjectStore} from '../../src/store.js'
import {apply,createHarness,callApi,tempHome} from './harness.mjs'

const reader=Function(readFileSync(new URL('../../frontend/refresh.js',import.meta.url),'utf8')+';return createListReader')()
test('任务列表复用原记录，更新、排序、删除与元数据变更',async()=>{
  const delta=createListDelta(2)
  let body={tasks:[{id:'a',v:1},{id:'b',v:2},{id:'c'}],projects:['甲'],extra:true}
  let packet
  const read=reader('/state','tasks',async url=>packet=delta('task',url.split('=').pop(),body,'tasks'))
  const first=await read()
  assert.equal(await read(true),first)
  assert.equal(packet.unchanged,true)
  body={tasks:[body.tasks[1],{id:'a',v:4},{id:'d'}],projects:['甲'],revision:2}
  const after=await read(true)
  assert.equal(after.tasks[0],first.tasks[1])
  assert.deepEqual(after.tasks,body.tasks)
  assert.deepEqual(packet.changes.map(t=>t.id),['a','d'])
  assert.deepEqual(packet.meta,{revision:2})
  assert.equal('extra' in after,false)
  for(const scope of ['projectB','projectC'])assert.ok(delta(scope,after.cursor,body,'tasks').tasks)
  assert.deepEqual((await read(true)).tasks,body.tasks)
  assert.ok(packet.tasks)
})
test('错误增量自动重取全量，较晚到达的旧响应不能替换新游标',async()=>{
  let count=0,finish
  const read=reader('/state','tasks',async url=>{
    count++
    if(count===1)return new Promise(r=>{finish=r})
    if(count===2)return {tasks:[],cursor:'new'}
    if(count===3){assert.ok(url.endsWith('=new'));return {ids:['lost'],base:'new',changes:[],cursor:'invalid'}}
    assert.ok(url.endsWith('='));return {tasks:[{id:'fresh'}],cursor:'reset'}
  })
  const late=read()
  await read()
  finish({tasks:[],cursor:'old'})
  await late
  assert.equal((await read(true)).tasks[0].id,'fresh')
})
test('真实插件接口按项目隔离增量，保留旧客户端全量读取',async()=>{
 const h=createHarness()
 apply(h.ctx)
 const get=async path=>(await callApi(h,'GET','/sansheng-api/'+path)).body
 const initial=await get('state')
 assert.ok(initial.state.tasks)
 assert.ok((await get('state?cursor='+initial.cursor)).state.unchanged)
 const a=await get('libu/edicts?projectId=a&cursor=')
 assert.ok(a.cursor)
 assert.ok((await get('libu/edicts?projectId=a&cursor='+a.cursor)).unchanged)
 assert.ok((await get('libu/edicts?projectId=b&cursor='+a.cursor)).edicts)
 assert.ok((await get('libu/edicts')).edicts)
})
test('写入进程异常结束后可恢复，活跃锁与未知锁不误删',async()=>{
 const file=tempHome+'/recovery.json'
 const store=new ProjectStore(file)
 await store.mutate(s=>s.tasks.push({id:'old'}))
 const child=spawnSync(process.execPath,['--input-type=module','-e',
   "import {lockLedger} from './src/ledger-lock.mjs';await lockLedger(process.argv[1]);process.exit(42)",file])
 assert.equal(child.status,42)
 await store.mutate(s=>s.tasks.push({id:'new'}))
 assert.deepEqual(store.snapshot().tasks.map(t=>t.id),['old','new'])
 const release=await lockLedger(file)
 await assert.rejects(store.mutate(()=>{}),/正在写入/)
 await release()
 mkdirSync(file+'.writing')
 await assert.rejects(store.mutate(()=>{}),/正在写入/)
 assert.ok(existsSync(file+'.writing'))
})
test('台账被移走时停止刷新与写入，恢复原件后可继续',async()=>{
 const {rename}=await import('node:fs/promises')
 const file=tempHome+'/moved.json'
 const store=new ProjectStore(file)
 await store.mutate(d=>d.tasks.push({id:'保持'}))
 await rename(file,file+'.moved')
 await assert.rejects(store.refresh(),/移走/)
 await assert.rejects(store.mutate(()=>{}),/移走/)
 assert.equal(existsSync(file),false)
 await rename(file+'.moved',file)
 await store.refresh()
 await store.mutate(d=>d.tasks.push({id:'继续'}))
 assert.deepEqual(store.snapshot().tasks.map(t=>t.id),['保持','继续'])
})
