import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply, callApi, createHarness, tempHome } from './harness.mjs'
import { readerTools } from '../../src/reader.mjs'
import { draftTool } from '../../src/access.mjs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const h=createHarness()
apply(h.ctx)
const panel={socket:{remoteAddress:'127.0.0.1'},headers:{origin:'http://localhost:8080',host:'localhost:8080','x-sansheng-panel':'1'}}
const call=(body,extra=panel)=>callApi(h,'POST','/sansheng-api/libu/access',body,extra)
const request=async body=>{
  const res=await call(body)
  assert.equal(res.status,200,res.body.error)
  return res.body
}
const list=()=>request({action:'list'})
const grant=(reader,extra={})=>({action:'grant',reader,revision:'',edicts:[],allowDraft:true,expiresAt:new Date(Date.now()+86400000).toISOString(),confirm:true,...extra})
const args={requestId:'book-1',brief:'请拟一份模拟书展通知'}
test('接入管理只允许同源本机面板请求，禁止过期和缺失授权',async()=>{
  for(const extra of [{},{...panel,socket:{remoteAddress:'192.0.2.10'}},{...panel,headers:{...panel.headers,origin:'https://example.com'}}])
    assert.equal((await call({action:'list'},extra)).status,403)
  for(const extra of [{confirm:false},{expiresAt:'2020-01-01'},{edicts:['missing']},{reader:'../visitor'},{allowDraft:false}])
    assert.equal((await call(grant('visitor',extra))).status,400)
})
test('可视授权仅限指定奏折，撤销即时生效，旧窗口不能恢复授权',async()=>{
  const {body}=await callApi(h,'POST','/sansheng-api/libu/edict',{brief:'模拟书展',mode:'standard'})
  const edictId=body.edict.id
  const row=await request(grant('observer',{edicts:[edictId],allowDraft:false}))
  const query=()=>readerTools(tempHome,'observer')[1].execute({edictId})
  assert.equal((await query()).status,'queued')
  await assert.rejects(draftTool(tempHome,'observer').execute(args))
  await request({...row,action:'revoke',confirm:true})
  await assert.rejects(query())
  assert.equal((await call(grant('observer',{revision:row.revision}))).status,400)
})
test('代拟去重、拒绝额外执行指令，采纳只返回正文，不创建奏折',async()=>{
  const count=async()=>(await callApi(h,'GET','/sansheng-api/libu/edicts')).body.edicts.length
  const before=await count()
  const tool=draftTool(tempHome,'visitor')
  await request(grant('visitor'))
  const [a,b]=await Promise.all([tool.execute(args),tool.execute(args)])
  assert.deepEqual(a,b)
  for(const extra of [{brief:''},{brief:'拟'.repeat(8001)},{confirm:true},{brief:'更换正文'}])
    await assert.rejects(tool.execute({...args,...extra}))
  const rows=(await list()).requests.filter(row=>row.id===a.id)
  assert.equal(rows.length,1)
  const action={action:'accept',id:a.id,revision:rows[0].revision,confirm:true}
  assert.equal((await request(action)).brief,args.brief)
  assert.equal((await call(action)).status,400)
  assert.equal(await count(),before)
})
test('失效授权的待审稿不可采纳，允许人工退回',async()=>{
  const row=await request(grant('retired'))
  const {id}=await draftTool(tempHome,'retired').execute(args)
  const {revision}=(await list()).requests.find(r=>r.id===id)
  await request({...row,action:'revoke',confirm:true})
  await request(grant('retired',{revision:(await list()).grants.find(g=>g.reader==='retired').revision}))
  assert.equal((await call({id,revision,action:'accept',confirm:true})).status,400)
  await request({id,revision,action:'reject',confirm:true})
  assert.ok(!(await list()).requests.some(r=>r.id===id))
})
test('仅明确启用的 MCP 进程提供第三个工具，仍须获得投递授权',async()=>{
  await request(grant('scribe'))
  function run(reader){
    const input=[
      {id:1,method:'initialize',params:{protocolVersion:'2025-11-25',clientInfo:{name:'demo',version:'1'},capabilities:{}}},
      {method:'notifications/initialized'},{id:2,method:'tools/list'},
      {id:3,method:'tools/call',params:{name:'sansheng_draft_submit',arguments:args}}
    ].map(r=>JSON.stringify({jsonrpc:'2.0',...r})).join('\n')+'\n'
    const r=spawnSync(process.execPath,[fileURLToPath(new URL('../../src/mcp.mjs',import.meta.url))],{input,encoding:'utf8',timeout:4000,
      env:{SANSHENG_READER:reader,DSH_HOME:tempHome,SANSHENG_DRAFTS:'1'}})
    assert.equal(r.status,0,r.stderr)
    return r.stdout.trim().split('\n').map(x=>JSON.parse(x).result)
  }
  const [,catalog,result]=run('scribe')
  assert.equal(catalog.tools.length,3)
  assert.equal(catalog.tools[2].annotations.readOnlyHint,false)
  assert.equal(JSON.parse(result.content[0].text).received,true)
  assert.ok(run('unapproved')[2].isError)
})

test('损坏记录单独提示，已采纳正文可从历史恢复，不重复创建',async()=>{
  const {writeFile}=await import('node:fs/promises')
  const {join}=await import('node:path')
  await request(grant('restore'))
  const tool=draftTool(tempHome,'restore')
  const {id}=await tool.execute(args)
  await writeFile(join(tempHome,'sansheng-inbox','broken.json'),'{')
  const rows=await list()
  assert.equal(rows.damaged,1)
  const item=rows.requests.find(r=>r.id===id)
  await request({action:'accept',id,revision:item.revision,confirm:true})
  assert.equal((await tool.execute(args)).id,id)
  const result=await list()
  assert.equal(result.history.find(r=>r.id===id).brief,args.brief)
  assert.equal(result.requests.filter(r=>r.id===id).length,0)
})

test('所有者会话生效时才可访问面板，拒绝缺失、访客和已断开的身份',async()=>{
  const route=h.routes.find(r=>r.kind==='prefix')
  assert.equal(route.auth,'required')
  const controller=new AbortController()
  const owner={principal:{kind:'owner'},signal:controller.signal}
  const read=peer=>callApi({routes:[{kind:'prefix',handler:(req,res)=>route.handler(req,res,peer)}]},'GET','/sansheng-api/state')
  assert.equal((await read(owner)).status,200)
  controller.abort()
  for(const peer of [undefined,{},owner,{principal:{kind:'owner'}},{principal:{kind:'guest'},signal:new AbortController().signal}]){
    const r=await read(peer)
    assert.equal(r.status,403)
    assert.deepEqual(Object.keys(r.body).sort(),['error','ok'])
  }
})
