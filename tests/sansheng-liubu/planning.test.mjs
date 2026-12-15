import {test} from 'node:test'
import assert from 'node:assert/strict'
import {apply,createHarness,callApi} from './harness.mjs'
import {performance} from '../../src/planning.mjs'
const h=createHarness()
const old=h.ctx.get
let calls=0,reason='stop',route='项目治理'
const llm={listProviders:()=>[{id:'bionic'},{id:'other'}],listModels:p=>[{id:p==='bionic'?'本机':'远端'}],
  async *stream(o){calls++;assert.equal(o.provider,'bionic');assert.equal(o.model,'本机');assert.equal(o.tools,undefined)
    yield {type:'text-delta',text:JSON.stringify({route,reason:'涉及排期'})}
    yield {type:'finish',reason}
  }}
h.ctx.get=k=>k==='llm'?llm:old(k)
apply(h.ctx)
const post=(path,data)=>callApi(h,'POST','/sansheng-api/libu/'+path,data)
const list=async()=> (await callApi(h,'GET','/sansheng-api/libu/edicts')).body
test('丞相只做判断，不写任务，拒绝未授权、云端、截断、非法路线',async()=>{
 const data={brief:'项目排期',confirm:true,model:'本机'}
 for(const change of [{confirm:false},{model:'远端'},{brief:''}])assert.notEqual((await post('route',{...data,...change})).status,200)
 assert.equal(calls,0)
 assert.equal((await post('route',data)).body.route,'项目治理')
 reason='max-tokens'
 assert.notEqual((await post('route',data)).status,200)
 route='直接执行';reason='stop'
 assert.notEqual((await post('route',data)).status,200)
 assert.equal((await list()).edicts.length,0)
})
test('分拆、计划采纳、过期保护、缓急次序',async()=>{
 const input={brief:'整理模拟纪要',criteria:'列出行动项'}
 const split=await post('split',{brief:'1. 整理模拟纪要\n2. 拟定验收清单'})
 assert.equal(split.body.items.length,2)
 const {plan}= (await post('plan',input)).body
 assert.equal(plan.steps[0].ministry,'rites')
 const data={...input,mode:plan.mode,planId:plan.id,priority:'low'}
 assert.notEqual((await post('edict',{...data,criteria:'变更'})).status,200)
 const row=(await post('edict',data)).body.edict
 assert.equal(row.expressMinistry,'rites')
 const high=(await post('edict',{...input,mode:'grand',priority:'high'})).body.edict
 const first=(await post('edict',{...input,mode:'express',priority:'high'})).body.edict
 const result=await list()
 assert.deepEqual(result.queue,[first.id,high.id,row.id])
 assert.equal(result.edicts.find(x=>x.id===row.id).proposal.id,plan.id)
 assert.ok((await post('plan',{brief:'项目预算与风险，根据附件'})).body.plan.missing.length>=1)
})
test('绩效排除样例与排队任务',()=>{
 const row={status:'done',routing:{libu:{name:'礼部',model:'甲'}},mode:'express'}
 const [s]=performance([row,{...row,sampleId:'样例'},{...row,status:'queued'},{...row,status:'review',attemptCount:1}])
 assert.deepEqual([s.total,s.first,s.reworked],[2,1,1])
})

test('独立办差、待确认与模型故障均不得自动入队',async()=>{
 const before=(await list()).edicts.length
 const data={brief:'整理独立模拟文档',model:'本机',confirm:true}
 for(const v of ['日常问答','独立办差','待确认']){
   route=v
   assert.equal((await post('route',data)).body.route,v)
 }
 const stream=llm.stream
 llm.stream=async function*(){throw new Error('模拟服务故障')}
 try{assert.notEqual((await post('route',data)).status,200)}
 finally{llm.stream=stream}
 assert.equal((await list()).edicts.length,before)
})
test('长文本拒绝静默截断，超过二十条提示分批',async()=>{
 for(const endpoint of ['plan','route','edict','split']){
   const r=await post(endpoint,{brief:'测'.repeat(8001),confirm:true,model:'本机'})
   assert.notEqual(r.status,200)
 }
 assert.notEqual((await post('split',{brief:Array.from({length:21},(_,i)=>(i+1)+'. 模拟任务分派').join('\n')})).status,200)
})

test('独立办差可只填正文，规划不要求验收标准，创建不会调用模型',async()=>{
 const brief='整理模拟会议纪要'
 const before=calls
 const {plan}=(await post('plan',{brief})).body
 assert.deepEqual(plan.missing,[])
 const r=await post('edict',{brief,mode:plan.mode,planId:plan.id})
 assert.equal(r.status,200)
 assert.equal(r.body.edict.status,'queued')
 assert.equal(r.body.edict.criteria,'')
 assert.equal(calls,before)
})
