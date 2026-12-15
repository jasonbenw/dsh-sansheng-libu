import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readerTools } from '../../src/reader.mjs'
import { apply } from '../../index.js'

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(),'court-reader-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  const save = async (path,value) => writeFile(join(root,path),JSON.stringify(value))
  await mkdir(join(root,'sansheng-readers'))
  const grant = (id,extra={})=>save('sansheng-readers/'+id+'.json',{version:1,edicts:[id],...extra})
  const record = async (id,extra={})=>{
    const dir = 'sansheng-data/edicts/'+id
    await mkdir(join(root,dir),{recursive:true})
    await save(dir+'/edict.json',{id,status:'queued',stage:'模拟正文',brief:'模拟正文',steps:[],...extra})
  }
  for (const id of ['alpha','beta']) {await grant(id);await record(id)}
  const query = (reader,id,extra={})=>readerTools(root,reader)[1].execute({edictId:id,...extra})
  return {root,query,save,record,grant}
}

test('不同读者只读自己的授权范围，拒绝替换身份、路径和额外参数',async t=>{
  const {query} = await fixture(t)
  const result = await query('alpha','alpha')
  assert.equal(result.status,'queued')
  assert.doesNotMatch(JSON.stringify(result),/模拟正文|brief|workspace/)
  for(const args of [['beta','alpha'],['alpha','beta'],['alpha','alpha',{reader:'beta'}],
    ['alpha','../beta'],['../alpha','alpha'],[undefined,'alpha'],['none','alpha']])
    await assert.rejects(query(...args),/不可读/)
})

test('授权逐次复查，过期、删除、损坏和符号链接均拒绝',async t=>{
  const {root,grant,query}=await fixture(t)
  const file=join(root,'sansheng-readers/alpha.json')
  for(const extra of [{expiresAt:'2000-01-01T00:00:00Z'},{edicts:['*']},{edicts:[]},{version:2}]) {
    await grant('alpha',extra)
    await assert.rejects(query('alpha','alpha'),/不可读/)
  }
  await writeFile(file,'{')
  await assert.rejects(query('alpha','alpha'),/不可读/)
  await rm(file)
  await assert.rejects(query('alpha','alpha'),/不可读/)
  await symlink('beta.json',file)
  await assert.rejects(query('alpha','beta'),/不可读/)
})

test('工作包交付以关联台账为准，错配编号拒绝，旧转办明确标识',async t=>{
  const {record,query,save}=await fixture(t)
  await record('alpha',{id:'beta'})
  await assert.rejects(query('alpha','alpha'),/不可读/)
  await record('alpha',{sourceTaskId:'task',projectId:'project'})
  await assert.rejects(query('alpha','alpha'),/不可读/)
  for (const [edictId,expected] of [['alpha','acceptance'],['beta','superseded']]) {
    await save('sansheng-liubu.json',{tasks:[{id:'task',projectId:'project',dispatch:{edictId},status:'review',deliverables:[{edictId}]}]})
    assert.equal((await query('alpha','alpha')).status,expected)
  }
})

test('独立 DSH 只读进程不挂载面板和写入工具',async t=>{
  const {root}=await fixture(t)
  const before=[process.env.DSH_HOME,process.env.SANSHENG_READER]
  const tools=[]
  try {
    process.env.DSH_HOME=root
    process.env.SANSHENG_READER='alpha'
    apply({effect:fn=>fn(),tools:{register:t=>tools.push(t)}})
    assert.deepEqual(tools.map(t=>t.name),['sansheng_capabilities','sansheng_edict_status'])
    assert.deepEqual((await tools[0].execute({})).writes,[])
    assert.equal((await tools[1].execute({edictId:'alpha'})).status,'queued')
    await assert.rejects(tools[1].execute({edictId:'beta'}))
  } finally {
    for (const [i,k] of ['DSH_HOME','SANSHENG_READER'].entries())
      if (before[i]===undefined) delete process.env[k]; else process.env[k]=before[i]
  }
})

test('MCP 进程初始化、工具发现、查询、拒绝写入和超长消息恢复',async t=>{
  const {root}=await fixture(t)
  const req=(id,method,params)=>JSON.stringify({jsonrpc:'2.0',id,method,params})
  const call=(id,edictId)=>req(id,'tools/call',{name:'sansheng_edict_status',arguments:{edictId}})
  const input=['{','x'.repeat(65537),req(0,'tools/list'),req(1,'initialize',{protocolVersion:'2025-11-25',clientInfo:{name:'demo',version:'1'},capabilities:{}}),
    req(undefined,'notifications/initialized'),req(2,'tools/list'),call(3,'alpha'),call(4,'beta'),req(5,'tools/call',{name:'sansheng_task_update'}),req(6,'ping')].join('\n')+'\n'
  const r=spawnSync(process.execPath,[fileURLToPath(new URL('../../src/mcp.mjs',import.meta.url))],{
    env:{DSH_HOME:root,SANSHENG_READER:'alpha'},encoding:'utf8',input,timeout:5000})
  assert.equal(r.status,0,r.stderr)
  const rows=r.stdout.trim().split('\n').map(s=>JSON.parse(s))
  assert.deepEqual(rows.slice(0,3).map(r=>r.error.code),[-32700,-32600,-32002])
  assert.equal(rows[4].result.tools.length,2)
  assert.equal(JSON.parse(rows[5].result.content[0].text).status,'queued')
  assert.equal(rows[6].result.isError,true)
  assert.equal(rows[7].error.code,-32602)
  assert.deepEqual(rows[8].result,{})
  assert.doesNotMatch(r.stdout,/模拟正文|workspace/)
})

test('演示入口忽略传入的外部数据目录和身份',async t=>{
  const {root}=await fixture(t)
  const input=[
    {id:1,method:'initialize',params:{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'demo',version:'1'}}},
    {method:'notifications/initialized'},
    ...['edict-demo','alpha'].map((edictId,i)=>({id:i+2,method:'tools/call',params:{name:'sansheng_edict_status',arguments:{edictId}}}))
  ].map(req=>JSON.stringify({jsonrpc:'2.0',...req})).join('\n')+'\n'
  const r=spawnSync(process.execPath,[fileURLToPath(new URL('../../src/demo.mjs',import.meta.url))],{
    env:{DSH_HOME:root,SANSHENG_READER:'alpha',TMPDIR:root},input,encoding:'utf8',timeout:5000})
  assert.equal(r.status,0,r.stderr)
  const rows=r.stdout.trim().split('\n').map(s=>JSON.parse(s))
  assert.equal(JSON.parse(rows[1].result.content[0].text).completed,2)
  assert.equal(rows[2].result.isError,true)
})
