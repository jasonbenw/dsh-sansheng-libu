import {test} from 'node:test'
import assert from 'node:assert/strict'
import {checkLink} from '../../src/model-link.mjs'
import {apply,createHarness,callApi} from './harness.mjs'
const host={provider:'demo',model:'同名',confirm:true,confirmHost:true}
const local={provider:'bionic',model:'同名',confirm:true}
const models=[host,local]
const stop={type:'finish',reason:'stop'}
const reply={type:'text-delta',text:'链路畅通'}
const service=(...parts)=>({models,async *stream(){yield* parts}})
test('固定测试语独立调用，不带业务资料、技能、工具或历史，不写奏折',async()=>{
  const h=createHarness(),get=h.ctx.get,requests=[]
  h.ctx.get=k=>k==='llm'?{models,async *stream(o){requests.push(o);yield reply;yield stop}}:get(k)
  apply(h.ctx)
  const edicts=async()=> (await callApi(h,'GET','/sansheng-api/libu/edicts')).body.edicts
  const before=await edicts()
  for(const body of [host,local]){
    const r=await callApi(h,'POST','/sansheng-api/libu/test-link',{...body,brief:'模拟业务',skills:['模拟技能']})
    assert.equal(r.body.check.status,'pass')
    const req=requests.at(-1)
    assert.equal(req.provider,body.provider)
    assert.equal(req.tools,undefined)
    assert.equal(req.messages.length,1)
    assert.doesNotMatch(JSON.stringify(req),/模拟业务|模拟技能/)
  }
  assert.equal(requests.length,2)
  assert.deepEqual(await edicts(),before)
})
test('无确认、同名错渠道和不可用模型不发请求',async()=>{
  let calls=0
  const llm={models,async *stream(){calls++}}
  await assert.rejects(checkLink(llm,{...host,confirmHost:false}))
  await assert.rejects(checkLink(llm,{...local,confirm:false}))
  assert.equal((await checkLink(llm,{...host,provider:'未知'})).status,'missing')
  assert.equal((await checkLink(undefined,host)).status,'unavailable')
  assert.equal(calls,0)
})
test('区分空答、异常、断流、正文不符、超时，不回显原始报错',async()=>{
  for(const [parts,status] of [[[stop],'incomplete'],[[reply],'incomplete'],[[reply,{type:'finish',reason:'error'}],'incomplete'],[[{...reply,text:'其他'},stop],'unexpected']])
    assert.equal((await checkLink(service(...parts),host)).status,status)
  const r=await checkLink({models,async *stream(){throw Error('不公开的内容')}},host)
  assert.equal(r.status,'error')
  assert.doesNotMatch(r.message,/不公开/)
  assert.equal((await checkLink({models,async *stream(o){await new Promise(r=>o.signal.addEventListener('abort',r))}},host,10)).status,'timeout')
})

test('只提供宿主模型时，丞相判断、六部工具、独立复核走同一服务，禁止无确认或混用',async()=>{
  const h=createHarness(),get=h.ctx.get,requests=[]
  const steps=['personnel','revenue','rites','war','justice','works'].map((ministry,i)=>({ministry,title:'任务'+i,deliverable:i+'.md',after:[]}))
  const yes='{"verdict":"approve"}'
  const responses=['{"route":"独立办差","reason":"需要文件"}',JSON.stringify({steps}),yes,...steps.flatMap((s,i)=>[
    {type:'block-end',block:{type:'tool-call',id:'w'+i,name:'write_file',arguments:JSON.stringify({path:s.deliverable,content:'模拟成果'+i})}},'已完成'+i]),yes]
  h.ctx.get=k=>k==='llm'?{models:[host],async *stream(o){
    requests.push(o)
    const next=responses.shift()
    yield typeof next==='string'?{type:'text-delta',text:next}:next
    yield typeof next==='string'?stop:{type:'finish',reason:'tool-calls'}
  }}:get(k)
  apply(h.ctx)
  const api=async(name,body)=>(await callApi(h,body?'POST':'GET','/sansheng-api/libu/'+name,body)).body
  const config=await api('execution')
  assert.equal(config.models.length,0)
  assert.equal(config.hostModels[0].provider,host.provider)
  const brief='模拟六部联办'
  assert.equal((await api('route',{...host,brief,confirmHost:false})).ok,false)
  assert.equal((await api('route',{...host,brief})).route,'独立办差')
  const {edict}=await api('edict',{brief,mode:'standard'})
  const req={...host,edictId:edict.id,callLimit:24}
  for(const change of [{confirmHost:false},{confirm:false},{provider:'不存在'},{reviewModel:'其他'},{useRoles:true}]){
    assert.equal((await api('run',{...req,...change})).ok,false)
  }
  assert.equal(requests.length,1)
  const result=await api('run',req)
  assert.equal(result.edict?.status,'awaiting-approval',result.error||result.edict?.note)
  assert.equal(result.edict.artifacts.length,6)
  assert.equal(requests.length,16)
  assert.ok(requests.every(o=>o.provider===host.provider&&o.model===host.model))
  assert.ok(Object.values(result.edict.routing).every(r=>r.provider===host.provider))
  assert.equal((await api('decision',{edictId:edict.id,decision:'accept',note:'模拟验收'})).edict.status,'done')
})
