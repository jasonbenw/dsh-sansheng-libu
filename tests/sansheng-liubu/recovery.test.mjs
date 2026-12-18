import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {apply,createHarness,callApi} from './harness.mjs'


const ok='{"verdict":"approve"}'
const file=path=>({type:'block-end',block:{type:'tool-call',id:'写入',name:'write_file',arguments:JSON.stringify({path,content:'模拟文件'+path})}})
const harness=createHarness()
const original=harness.ctx.get
const responses=[]
const calls=[]
harness.ctx.get=name=>name==='llm'?{models:[{provider:'bionic',model:'模拟'}],async *stream(opts){
  calls.push(opts.model)
  const out=responses.shift()
  yield typeof out==='string'?{type:'text-delta',text:out}:out
}}:original(name)
apply(harness.ctx)
const api=async(path,body)=>(await callApi(harness,body?'POST':'GET','/sansheng-api/libu/'+path,body)).body

test('达到调用上限停止，新目录接续已核验步骤，签收后存入史馆并撤回',async()=>{
  responses.push(JSON.stringify({steps:[{ministry:'war',title:'前置',deliverable:'甲.md',after:[]},{ministry:'works',title:'汇总',deliverable:'乙.md',after:[1]}]}),ok,file('甲.md'),'完成甲')
  const {edict}=await api('edict',{brief:'生成两个文件',criteria:'甲乙齐备'})
  const run={edictId:edict.id,confirm:true,model:'模拟',callLimit:4}
  assert.equal((await api('run',{...run,callLimit:0})).ok,false)
  assert.equal((await api('run',{...run,model:'云端'})).ok,false)
  const first=await api('run',run)
  assert.equal(first.edict?.status,'stopped',first.error||first.edict?.note)
  assert.equal(calls.length,4)
  assert.equal(first.edict.steps[0].status,'done')
  assert.equal(first.edict.usage.unknown,4)
  responses.push(file('乙.md'),'完成乙',ok)
  const second=await api('run',{...run,resume:true})
  assert.equal(second.edict?.status,'awaiting-approval',second.error||second.edict?.note)
  assert.notEqual(second.edict.workspace,first.edict.workspace)
  assert.equal(await readFile(join(second.edict.workspace,'甲.md'),'utf8'),'模拟文件甲.md')
  assert.equal(calls.length,7)
  const note={edictId:edict.id,category:'任务',content:'先核验上游文件',confirm:true}
  assert.equal((await api('lesson',note)).ok,false)
  assert.equal((await api('decision',{edictId:edict.id,decision:'accept',note:'人工检查通过'})).ok,true)
  const saved=await api('lesson',note)
  assert.equal(saved.ok,true,saved.error)
  assert.equal((await api('lessons')).lessons.length,1)
  assert.equal((await api('lessons?projectId=另一项目')).lessons.length,0)
  assert.equal((await api('withdraw',{id:saved.lesson.id,confirm:true})).ok,true)
  assert.equal((await api('lessons')).lessons.length,0)
  assert.equal((await api('treasury')).totals.unknownCost,7)
})
test('模拟文件在复核后变动，禁止签收',async()=>{
  responses.push(file('成果.md'),'完成',ok)
  const {edict}=await api('edict',{brief:'文件验证',criteria:'真实生成',mode:'express'})
  const {edict:result}=await api('run',{edictId:edict.id,model:'模拟',confirm:true})
  assert.equal(result.status,'awaiting-approval')
  await writeFile(join(result.workspace,'成果.md'),'修改过的内容')
  assert.equal((await api('decision',{edictId:edict.id,decision:'accept',note:'签收'})).ok,false)
})
test('大朝会完成三方意见后停止，未批准不写文件，明确批准后执行',async()=>{
  responses.push(JSON.stringify({steps:[{ministry:'war',title:'报告',deliverable:'报告.md',after:[]}]}),ok,'技术意见','资源意见','风险意见')
  const {edict}=await api('edict',{brief:'项目会商',criteria:'产出报告',mode:'grand'})
  const req={edictId:edict.id,model:'模拟',confirm:true}
  const first=await api('run',req)
  assert.equal(first.edict?.status,'council',first.error||first.edict?.note)
  assert.equal(first.edict.opinions.length,3)
  assert.equal(first.edict.artifacts.length,0)
  assert.equal((await api('run',{...req,resume:true})).ok,false)
  responses.push(file('报告.md'),'完成',ok)
  const second=await api('run',{...req,resume:true,approval:'批准在隔离目录中形成报告'})
  assert.equal(second.edict?.status,'awaiting-approval',second.error||second.edict?.note)
  assert.equal(second.edict.artifacts.length,1)
  assert.equal((await api('edicts')).edicts.find(e=>e.id===edict.id).attemptCount,0)
})
test('从准奏、工作包、回写、回奏到验收的状态一一对应',async()=>{
  const post=async(p,data)=>(await callApi(harness,'POST','/sansheng-api/'+p,data)).body
  const {result:p}=await post('project/create',{title:'状态模拟',objective:'联动完整执行过程验证',scope:'验证各阶段和交付成果',outOfScope:'发布',acceptance:'交付可读的模拟说明文档',milestones:[{name:'签收',date:'2026-12-12'}],manager:'甲方',startDate:'2026-12-01',endDate:'2026-12-15',plan:'拟定计划，形成阶段成果，并由项目经理确认交付物及验收结论。'})
  assert.ok((await post('project/review',{id:p.id,decision:'approve'})).ok)
  const {result:t}=await post('task/create',{projectId:p.id,title:'说明文档',acceptance:'文件存在'})
  const {edict}=await api('from-task',{taskId:t.id,mode:'express'})
  const status=async()=>(await api('edicts?projectId='+p.id)).edicts.find(e=>e.id===edict.id).status
  responses.push(file('成果.md'),'完成',ok)
  const job=await api('run',{edictId:edict.id,model:'模拟',confirm:true})
  assert.equal(await status(),'awaiting-approval')
  assert.equal((await api('to-deliverable',{edictId:edict.id,taskId:t.id})).ok,true)
  assert.equal(await status(),'registered')
  assert.equal((await post('task/update',{id:t.id,status:'review'})).ok,true)
  assert.equal(await status(),'acceptance')
  const path=join(job.edict.workspace,'成果.md')
  const original=await readFile(path)
  await writeFile(path,'变更')
  assert.equal((await post('task/update',{id:t.id,status:'done'})).ok,false)
  assert.equal(await status(),'acceptance')
  await writeFile(path,original)
  assert.equal((await post('task/update',{id:t.id,status:'done'})).ok,true)
  assert.equal(await status(),'done')
})
test('同单互斥，暂停后继续及停止生效',async()=>{
  let notify,release
  const started=new Promise(r=>{notify=r})
  const wait=new Promise(r=>{release=r})
  const previous=harness.ctx.get
  harness.ctx.get=name=>name==='llm'?{models:[{provider:'bionic',model:'模拟'}],async *stream(){
    notify()
    await wait
    yield {type:'text-delta',text:'无法完成'}
  }}:previous(name)
  try {
    const {edict}=await api('edict',{brief:'并发验证',criteria:'受控暂停',mode:'express'})
    const req={edictId:edict.id,confirm:true,model:'模拟'}
    const running=api('run',req)
    await started
    assert.equal((await api('run',req)).ok,false)
    for (const state of ['paused','running','stopped']) assert.equal((await api('control',{edictId:edict.id,state})).ok,true)
    release()
    assert.equal((await running).edict.status,'stopped')
  } finally {release();harness.ctx.get=previous}
})

test('六部依次办理、文件回读、复核、人工退回、重办与签收',async()=>{
  const ministries=['personnel','revenue','rites','war','justice','works']
  const steps=ministries.map((ministry,i)=>({ministry,title:'模拟办理'+(i+1),deliverable:'模拟'+i+'.md',after:i?[i]:[]}))
  const {edict}=await api('edict',{brief:'六部联办模拟材料',mode:'standard'})
  const edictId=edict.id
  const detail=async()=> (await api('edicts')).edicts.find(v=>v.id===edictId)
  for(const decision of ['reject','accept']){
    if(decision==='reject')responses.push(JSON.stringify({summary:'初次分工',steps}),'{"verdict":"reject","issues":["补充模拟分工"]}')
    responses.push(JSON.stringify({summary:'模拟联办分工',steps}),ok,...steps.flatMap(s=>[file(s.deliverable),'已完成'+s.title]),ok)
    const result=await api('run',{edictId,confirm:true,model:'模拟',callLimit:24})
    assert.equal(result.edict?.status,'awaiting-approval',result.error||result.edict?.note)
    const row=await detail()
    assert.equal(row.recheck.verdict,'approve')
    assert.deepEqual(row.steps.map(s=>s.ministry),ministries)
    if(decision==='reject')assert.equal(row.vetoes[0].issues[0],'补充模拟分工')
    for(const s of row.steps){
      assert.equal(s.status,'done')
      assert.ok(s.startedAt>=row.startedAt&&s.finishedAt>=s.startedAt&&row.recheckedAt>=s.finishedAt)
      assert.ok(row.reviewedAt>=row.draftedAt&&row.draftedAt>=row.startedAt)
      assert.equal(await readFile(join(row.workspace,s.deliverable),'utf8'),'模拟文件'+s.deliverable)
    }
    if(decision==='accept'){
      const previous=row.previousRounds.at(-1).revision
      assert.equal(previous.source,'decision')
      assert.deepEqual(previous.comments,['请重新核对'])
      assert.ok(previous.at>0)
      assert.equal(row.previousRounds.at(-1).note,'请重新核对')
      assert.ok(row.previousRounds.at(-1).reports.includes('补充模拟分工'))
      assert.ok(row.previousRounds.at(-1).reports.includes('初次分工'))
    }
    assert.equal((await api('decision',{edictId,decision,note:decision==='reject'?'请重新核对':'已检查六份成果'})).ok,true)
    assert.equal((await detail()).status,decision==='reject'?'review':'done')
  }
})

test('仅无结论可重试复核，签收仍须通过，文件变化或明确驳回不能复用',async()=>{
  for (const mode of ['重核','修改','驳回']){
    const {edict}=await api('edict',{brief:'模拟复核'+mode,mode:'express'})
    const req={edictId:edict.id,model:'模拟',confirm:true}
    responses.push(file('成果.md'),'完成',...(mode==='驳回'?['{"verdict":"reject","issues":["需要修改"]}']:['无结论','仍无结论']))
    const first=(await api('run',req)).edict
    assert.equal(first.status,'review')
    assert.equal((await api('decision',{edictId:edict.id,decision:'accept',note:'签收'})).ok,false)
    if(mode==='修改')await writeFile(join(first.workspace,'成果.md'),'变动后的内容')
    const before=calls.length
    if(mode==='重核')responses.push(ok)
    const next=await api('run',{...req,resume:true})
    if(mode==='重核'){
      assert.equal(next.edict.status,'awaiting-approval')
      assert.equal(next.edict.artifacts[0].hash,first.artifacts[0].hash)
      assert.equal(calls.length,before+1)
    }else{
      assert.equal(next.ok,false)
      assert.equal(calls.length,before)
    }
  }
})
