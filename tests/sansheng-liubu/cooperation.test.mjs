import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {apply,createHarness,callApi} from './harness.mjs'
import {dutyGuide} from '../../src/domain.js'
const yes='{"verdict":"approve"}'
const write=(path,content)=>({type:'block-end',block:{type:'tool-call',name:'write_file',id:path,arguments:JSON.stringify({path,content})}})
const step=(ministry,deliverable,after=[])=>({ministry,deliverable,after,title:deliverable})
const plan=(...steps)=>JSON.stringify({steps})
async function setup(t,mode='standard'){
  const h=createHarness(),old=h.ctx.get,answers=[],requests=[],tools=[]
  h.ctx.get=k=>k==='llm'?{models:[{provider:'模拟宿主',model:'模拟'}],async *stream(o){
    tools.push(o.tools)
    requests.push(o.messages[0].content[0].text)
    const next=answers.shift()
    if(typeof next==='function'){const text=await next();if(text)yield {type:'text-delta',text}}
    else if(typeof next==='string')yield {type:'text-delta',text:next}
    else if(next)yield next
  }}:old(k)
  apply(h.ctx)
  const api=async(path,body)=>(await callApi(h,body?'POST':'GET','/sansheng-api/'+path,body)).body
  const {edict}=await api('libu/edict',{mode,brief:t.name})
  const run=(extra={})=>api('libu/run',{edictId:edict.id,confirm:true,confirmHost:true,provider:'模拟宿主',model:'模拟',...extra})
  const read=async()=> (await api('libu/edicts')).edicts.find(e=>e.id===edict.id)
  return {api,answers,requests,run,read,tools,edictId:edict.id}
}
test('十位官员分工齐全，推荐技能均能读取',async t=>{
  const {api}=await setup(t)
  const {roles}=await api('state'),{skills}=await api('skills')
  assert.equal(roles.length,10)
  assert.equal(new Set(roles.map(r=>r.guide.output)).size,10)
  for(const role of roles){
    assert.match(dutyGuide(role),/接收材料.*\n交付与协作.*\n职责边界/)
    assert.ok(role.guide.recommended.length>0)
    for(const name of role.guide.recommended)assert.ok(skills.some(s=>s.name===name&&s.readable&&s.characters>0))
  }
})
test('首次巡查失败后重新交付，仅登记新文件',async t=>{
  const {answers,run,requests}=await setup(t,'express')
  answers.push(write('成果.md','初稿'),'无法完成',write('成果.md','终稿'),'已重新交付',yes)
  const {edict:e}=await run()
  assert.equal(e.status,'awaiting-approval',e.note)
  assert.equal(e.steps[0].tries,2)
  assert.equal(e.artifacts.length,1)
  assert.equal(await readFile(join(e.workspace,'成果.md'),'utf8'),'终稿')
  assert.match(requests[2],/未完成/)
})
test('失败遗留文件不能冒充新交付，下游受阻，独立分支保留后可续办',async t=>{
  const {answers,run,requests}=await setup(t)
  answers.push(plan(step('revenue','费用.md'),step('rites','通知.md',[1]),step('works','场地.md')),yes,
    write('费用.md','失效稿'),'无法完成','已完成',write('场地.md','已核对'),'已完成')
  const {edict:e}=await run()
  assert.deepEqual(e.steps.map(s=>s.status),['failed','blocked','done'])
  assert.match(e.steps[0].summary,/未写入/)
  assert.match(e.steps[1].summary,/户部/)
  assert.deepEqual(e.artifacts.map(a=>a.seq),[3])
  assert.equal(requests.length,7)
  assert.match(requests[0],/费用|成本/)
  assert.match(requests[0],/分工表及空缺岗位/)
  answers.push(write('费用.md','两百元'),'费用两百元',write('通知.md','模拟通知'),'通知已写',yes)
  const {edict:r}=await run({resume:true})
  assert.equal(r.status,'awaiting-approval',r.note)
  assert.equal(r.steps[1].handoffs[0].hash,r.artifacts.find(a=>a.seq===1).hash)
  assert.equal(r.steps[2].tries,1)
  assert.match(requests[9],/费用两百元/)
  assert.match(requests[9],/职责边界/)
  assert.equal(await readFile(join(r.workspace,'场地.md'),'utf8'),'已核对')
})
test('交付路径别名冲突在派单前拦截',async t=>{
  const {answers,run,requests}=await setup(t)
  answers.push(plan(step('revenue','一.md'),step('rites','./一.md')),yes)
  assert.match((await run()).error,/重复/)
  assert.equal(requests.length,2)
})
test('前序文件变动不得交给下游，恢复亦拒绝',async t=>{
  const {answers,run,requests,read}=await setup(t)
  answers.push(plan(step('personnel','甲.md'),step('war','乙.md'),step('rites','丙.md',[1])),yes,
    write('甲.md','人员'),'分工已出',write('乙.md','执行'),
    async()=>{const e=await read();await writeFile(join(e.workspace,'甲.md'),'变动')},'未提交','未提交')
  await run()
  const e=await read()
  assert.equal(e.steps[2].status,'blocked')
  assert.match(e.steps[2].summary,/变动/)
  const n=requests.length
  assert.equal((await run({resume:true})).ok,false)
  assert.equal(requests.length,n)
})
test('分工建议按材料决定并行准备和合并审查，不自动派单',async t=>{
  const {api,requests}=await setup(t)
  const preview=async brief=>(await api('libu/plan',{brief})).plan.steps
  const steps=await preview('人员排班、费用核算、场地部署、现场调度、风险审查、汇总报告')
  assert.deepEqual(steps.map(s=>s.after),[[],[],[1,2],[1,2,3],[1,2,3,4],[1,2,3,4,5]])
  assert.deepEqual((await preview('人员工时和人工费核算'))[1].after,[1])
  assert.equal(requests.length,0)
})
const request=JSON.stringify({handoff:{to:'justice',reason:'请核验风险口径'}})
const consent=(e,kind='consult')=>({resume:true,round:e.workspace,intervention:{kind,seq:1,to:'justice',reason:'请核验风险口径',note:'按原范围核对'}})
test('主动协办必须人工裁决，答复只供主办参考，不获得文件工具',async t=>{
  const {answers,requests,run,read,tools}=await setup(t,'express')
  answers.push(request)
  const e=(await run()).edict
  assert.equal(e.status,'stopped')
  assert.equal((await read()).steps[0].assist.status,'pending')
  assert.equal((await run({resume:true})).ok,false)
  assert.equal((await run({...consent(e),round:'旧轮次'})).ok,false)
  assert.equal(requests.length,1)
  answers.push('核对意见甲',write('成果.md','办结'),'已完成',yes)
  const r=await run(consent(e))
  assert.equal(r.edict?.status,'awaiting-approval',r.error||r.edict?.note)
  assert.equal(tools[1],undefined)
  assert.match(requests[2],/核对意见甲/)
  assert.equal(r.edict.artifacts.length,1)
  assert.equal(r.edict.steps[0].assist.status,'answered')
  assert.equal((await read()).interventions[0].kind,'consult')
})
test('不予协办后原部门续办，重复请求被拦截',async t=>{
  const {answers,run,requests}=await setup(t,'express')
  answers.push(request,request)
  const e=(await run()).edict
  const r=(await run(consent(e,'decline'))).edict
  assert.equal(r.status,'review')
  assert.equal(r.steps[0].assist.status,'declined')
  assert.equal(requests.length,2)
  assert.equal(r.artifacts.length,0)
})
test('复核退回后仅整改指定分支与全部下游，原验收仍须重走',async t=>{
  const {answers,run,requests,read}=await setup(t)
  const files=['甲.md','乙.md','丙.md','丁.md']
  answers.push(plan(step('personnel',files[0]),step('works',files[1]),step('war',files[2],[1]),step('rites',files[3],[3])),yes,
    ...files.flatMap(f=>[write(f,'初稿'),'已完成']),'{"verdict":"reject","issues":["甲缺分工"]}')
  const e=(await run()).edict
  assert.equal(e.status,'review')
  assert.equal((await run({resume:true})).ok,false)
  const req={round:e.workspace,resume:true,intervention:{kind:'repair',seq:1,note:'补列分工'}}
  assert.equal((await run({...req,intervention:{...req.intervention,seq:99}})).ok,false)
  const n=requests.length
  answers.push(...[0,2,3].flatMap(i=>[write(files[i],'修订稿'),'已改']),yes)
  const r=await run(req)
  assert.equal(r.edict?.status,'awaiting-approval',r.error||r.edict?.note)
  assert.deepEqual(r.edict.interventions[0].redo,[1,3,4])
  const row=await read()
  const prior=row.previousRounds.at(-1).revision
  assert.equal(prior.source,'recheck')
  assert.deepEqual(prior.comments,['甲缺分工'])
  assert.equal(prior.at,e.recheckedAt)
  assert.deepEqual(prior.repair.redo,[1,3,4])
  assert.equal(prior.repair.note,'补列分工')
  assert.equal(row.steps[1].finishedAt,e.steps[1].finishedAt)
  for(const i of [0,2,3])assert.ok(row.steps[i].startedAt>=row.startedAt&&row.steps[i].finishedAt>=row.steps[i].startedAt)
  assert.equal(requests.length-n,7)
  assert.match(requests[n],/甲缺分工/)
  assert.match(requests[n],/补列分工/)
  assert.equal(await readFile(join(r.edict.workspace,files[1]),'utf8'),'初稿')
  assert.equal(r.edict.decision,null)
})
test('会商增邀三部，须独立发言、人工批准、带批示办理',async t=>{
  const {answers,run,requests}=await setup(t,'grand')
  assert.equal((await run({invite:['unknown']})).ok,false)
  answers.push(plan(step('war','方案.md')),yes,'工','户','刑','吏','礼','兵')
  const e=(await run({invite:['personnel','rites','war']})).edict
  assert.equal(e.status,'council')
  assert.equal(e.opinions.length,6)
  assert.equal(e.artifacts.length,0)
  assert.equal((await run({resume:true})).ok,false)
  answers.push(write('方案.md','方案'),'已完成',yes)
  const r=await run({resume:true,approval:'先做小范围试点'})
  assert.equal(r.edict?.status,'awaiting-approval',r.error)
  assert.match(requests[8],/先做小范围试点/)
})
test('暂停后补充批示仅作用于未开始步骤，需确认外发并留痕',async t=>{
  const {answers,run,api,read,requests,edictId}=await setup(t)
  let release,signal
  const started=new Promise(r=>signal=r)
  const wait=new Promise(r=>release=r)
  answers.push(plan(step('works','一.md'),step('war','二.md',[1])),yes,write('一.md','一'),async()=>{signal();await wait;return '已完成'},write('二.md','二'),'已完成',yes)
  const job=run()
  const control=(state,extra={})=>api('libu/control',{edictId,state,...extra})
  try{
    await started
    await control('paused')
    release()
    let e=await read()
    for(let i=0;i<60&&!e.waiting;i++){await new Promise(r=>setTimeout(r,20));e=await read()}
    assert.ok(e.waiting)
    const patch={round:e.workspace,confirm:true,intervention:{kind:'guide',seq:2,note:'保留原有版式'}}
    assert.equal((await control('running',patch)).ok,false)
    assert.equal((await control('running',{...patch,confirmHost:true})).ok,true)
    const r=await job
    assert.equal(r.edict?.status,'awaiting-approval',r.error||r.edict?.note)
    assert.match(requests[4],/保留原有版式/)
    assert.equal((await read()).interventions.length,1)
  }finally{release();await control('stopped');await job}
})
test('外部智能体可发现工具并仅查询指定奏折的非正文进度',async()=>{
  const h=createHarness()
  apply(h.ctx)
  const call=(name,args)=>h.tools.find(t=>t.name===name).execute(args)
  const caps=await call('sansheng_capabilities',{})
  assert.equal(caps.roles.length,10)
  assert.deepEqual([...caps.readOnly,...caps.writes].sort(),h.tools.map(t=>t.name).sort())
  const status=edictId=>call('sansheng_edict_status',{edictId})
  await assert.rejects(status('../未知'),/无效/)
  await assert.rejects(status('missing'),/不存在/)
  const {body}=await callApi(h,'POST','/sansheng-api/libu/edict',{brief:'模拟非公开正文',mode:'standard'})
  const e=await status(body.edict.id)
  assert.equal(e.status,'queued')
  assert.equal(e.awaitingAssistance,false)
  assert.doesNotMatch(JSON.stringify(e),/模拟非公开正文|workspace|brief|note|decision/)
})
