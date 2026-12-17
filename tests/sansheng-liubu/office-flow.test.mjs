import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {deliveryFile} from '../../src/delivery.mjs'
import {readFileSync} from 'node:fs'
import {writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {apply,callApi,createHarness,tempHome} from './harness.mjs'
import {performance,templatePlan} from '../../src/planning.mjs'
const h=createHarness(), original=h.ctx.get,answers=[],calls=[]
h.ctx.get=k=>k==='llm'?{models:[{provider:'bionic',model:'演示'}],async *stream(opts){
  calls.push(opts)
  const reply=answers.shift()
  if(!reply)throw Error('未配置演示响应')
  yield {type:'usage',usage:{input:3,output:2}}
  yield typeof reply==='string'?{type:'text-delta',text:reply}:reply
}}:original(k)
apply(h.ctx)
const panel={socket:{remoteAddress:'127.0.0.1'},headers:{origin:'http://localhost:8080',host:'localhost:8080','x-sansheng-panel':'1'}}
const api=async(path,body)=>(await callApi(h,body?'POST':'GET','/sansheng-api/libu/'+path,body,panel)).body
const reader='library'
const access=body=>api('access',body)
function client(name,args){
  const input=[{id:1,method:'initialize',params:{protocolVersion:'2025-11-25',clientInfo:{name:'demo',version:'1'},capabilities:{}}},
    {method:'notifications/initialized'},{id:2,method:'tools/call',params:{name,arguments:args}}]
    .map(x=>JSON.stringify({jsonrpc:'2.0',...x})).join('\n')+'\n'
  const r=spawnSync(process.execPath,[fileURLToPath(new URL('../../src/mcp.mjs',import.meta.url))],{input,encoding:'utf8',timeout:5000,
    env:{SANSHENG_READER:reader,DSH_HOME:tempHome,SANSHENG_DRAFTS:'1'}})
  assert.equal(r.status,0)
  const result=JSON.parse(r.stdout.trim().split('\n').at(-1)).result
  return result.isError?null:JSON.parse(result.content[0].text)
}
const template={name:'通知拟写',mode:'express',steps:[{ministry:'rites',skills:['pmp-charter']}],review:'核对展览地点和日期'}
const file=path=>({type:'block-end',block:{type:'tool-call',id:'写入',name:'write_file',arguments:JSON.stringify({path,content:'模拟书展，四月一日，展厅一。'})}})
const ok='{"verdict":"approve"}'
test('跨智能体代拟、人工采纳、模板预览、独立办差、授权状态、签收、面板核验与撤销',async()=>{
  const grant={action:'grant',reader,revision:'',edicts:[],allowDraft:true,expiresAt:new Date(Date.now()+3600000).toISOString(),confirm:true}
  const auth=await access(grant)
  const draft=client('sansheng_draft_submit',{requestId:'book-2',brief:'模拟书展通知'})
  assert.ok(draft?.received)
  const {revision}=(await access({action:'list'})).requests.find(t=>t.id===draft.id)
  const {brief}=await access({action:'accept',confirm:true,id:draft.id,revision})
  const preview=await api('plan',{brief,template})
  assert.ok(preview.ok,preview.error)
  const create={brief,mode:'express',template,planId:preview.plan.id}
  assert.equal((await api('edict',{...create,template:{...template,review:'变更'}})).ok,false)
  const result=await api('edict',create)
  assert.ok(result.ok,result.error)
  assert.equal(calls.length,0)
  const edictId=result.edict.id
  const query=()=>client('sansheng_edict_status',{edictId})
  assert.equal(query(),null)
  const updated=await access({...grant,revision:auth.revision,edicts:[edictId]})
  assert.equal(query().status,'queued')
  answers.push(file('成果.md'),'办妥',ok)
  const run=await api('run',{edictId,confirm:true,model:'演示'})
  assert.equal(run.edict?.status,'awaiting-approval',run.error||run.edict?.note)
  assert.deepEqual(run.edict.routing.libu.skills,['pmp-charter'])
  assert.ok(JSON.stringify(calls.at(-1).messages).includes(template.review))
  assert.equal(query().status,'awaiting-approval')
  const chosen=run.edict.artifacts[0]
  assert.equal((await api('decision',{edictId,decision:'accept',note:'人工核对',finalFile:{...chosen,name:'错误稿'}})).ok,false)
  const accepted=await api('decision',{edictId,decision:'accept',note:'人工核对',finalFile:chosen})
  assert.equal(accepted.edict.decision.finalFile.hash,chosen.hash)
  const status=query()
  assert.equal(status.status,'done')
  assert.equal(status.completed,1)
  assert.ok(!JSON.stringify(status).includes('模拟书展'))
  assert.deepEqual(Object.keys(status).sort(),['awaitingAssistance','completed','edictId','recheck','snapshot','stage','status','total'])
  const {data}=await deliveryFile(join(tempHome,'sansheng-data'),run.edict,0,run.edict.artifacts[0].hash)
  assert.match(data.toString(),/模拟书展/)
  const stats=(await api('edicts')).performance.find(s=>s.key==='libu')
  assert.deepEqual([stats.calls,stats.tokens,stats.signed],[2,10,1])
  assert.ok(stats.ms>=0)
  const check=()=>api('delivery?verify=1&id='+edictId)
  assert.deepEqual(await check(),{ok:true,verified:1,failed:0})
  await access({...updated,action:'revoke',confirm:true})
  assert.equal(query(),null)
  await writeFile(join(run.edict.workspace,'成果.md'),'模拟变动')
  assert.equal((await check()).failed,1)
})
test('模板拒绝未绑定技能、无效部门、重复部门、空规则和未预览执行',async()=>{
  for(const t of [{review:''},{steps:[]},{steps:[{ministry:'unknown',skills:[]}]},{steps:[{ministry:'rites',skills:['未绑定']}]},{mode:'standard',steps:[...template.steps,...template.steps]}])
    assert.equal((await api('plan',{brief:'模拟',template:{...template,...t}})).ok,false)
  assert.equal((await api('edict',{brief:'模拟',template})).ok,false)
})
test('模板顺序限定为前序交接，技能版本变化后旧预览失效',()=>{
  const roles={libu:{enabled:true,skills:['pmp-charter']},gongbu:{enabled:true,skills:[]}}
  const plan=content=>templatePlan('模拟',{...template,mode:'standard',steps:[...template.steps,{ministry:'works',skills:[]}]},{roles},{all:new Map([['pmp-charter',{content}]])})
  assert.deepEqual(plan('甲').steps.map(s=>s.after),[[],[1]])
  assert.notEqual(plan('甲').id,plan('乙').id)
})
test('同一官员按模型拆分，旧记录缺失用量单列，样例排除',()=>{
  const a={id:'a',status:'review',routing:{libu:{model:'甲'}},recheck:{issues:['缺日期']}}
  const rows=performance([a,{...a,sampleId:'demo'},{...a,id:'b',status:'failed',routing:{libu:{model:'乙',meter:{calls:1,ms:20,tokens:0,unknown:1}}}}])
  assert.deepEqual(rows.map(r=>[r.total,r.returned,r.failed,r.unmetered,r.unknown]),[[1,1,0,1,0],[1,0,1,0,1]])
  assert.equal(rows[0].examples[0].reason,'缺日期')
})
test('常朝模板两部交接，偏离顺序停止，重新拟制后按约定交付',async()=>{
  const steps=[{ministry:'works',skills:[]},{ministry:'rites',skills:[]}]
  const spec={...template,mode:'standard',steps,name:'两部交接'}
  const brief='模拟书展安排和通知'
  const {plan}=await api('plan',{brief,template:spec})
  const {edict}=await api('edict',{brief,template:spec,mode:spec.mode,planId:plan.id})
  const body={edictId:edict.id,confirm:true,model:'演示'}
  const output=seq=>JSON.stringify({steps:seq.map((s,i)=>({ministry:s.ministry,title:'环节'+i,after:i?[i]:[],deliverable:i?'通知.md':'安排.md'}))})
  answers.push(output([...steps].reverse()))
  const failed=await api('run',body)
  assert.match(failed.error||failed.edict?.note,/偏离/)
  assert.equal((await api('edicts')).edicts.find(e=>e.id===edict.id).artifacts.length,0)
  answers.push(output(steps),ok,file('安排.md'),'安排完成',file('通知.md'),'通知完成',ok)
  const result=await api('run',body)
  assert.equal(result.edict?.status,'awaiting-approval',result.error||result.edict?.note)
  assert.deepEqual(result.edict.routing.gongbu.skills,[])
  assert.equal(result.edict.artifacts.length,2)
  const verify=()=>api('delivery?verify=1&id='+edict.id)
  assert.equal((await verify()).verified,2)
  await writeFile(join(result.edict.workspace,'通知.md'),'模拟变动')
  assert.deepEqual(await verify(),{ok:true,verified:1,failed:1})
})
test('模型缺失、协办待裁决和核验失败进入恢复中心，换轮后旧标记失效',()=>{
  const src=readFileSync(new URL('../../client.js',import.meta.url),'utf8')
  const filter=new Function(src.slice(src.indexOf('    function deskRows('),src.indexOf('    function PendingDesk('))+';return deskRows')()
  const rows=[{id:'a',status:'queued'},{id:'b',status:'awaiting-approval',updatedAt:12},{id:'c',status:'council',steps:[{assist:{status:'pending'}}]}].map(e=>({id:e.id,queued:e.status==='queued',items:[e]}))
  const check=extra=>filter(rows,{filter:'需恢复',...extra}).map(r=>r.id)
  assert.deepEqual(check({unavailable:true,damaged:{b:12}}),['b','c','a'])
  assert.deepEqual(check({damaged:{b:11}}),['c'])
})
