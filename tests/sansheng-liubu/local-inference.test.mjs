import test from 'node:test'
import assert from 'node:assert/strict'
import {dshAgent,runDshAgent} from '../../src/engine-b/host-agent.mjs'

function invoke(stream,options={},overrides={}) {
  const model='local-test',provider='bionic'
  const agent={...dshAgent({model,provider}),...overrides}
  return runDshAgent({get:()=>({models:[{provider,model}],stream})},agent,'演练',options)
}
test('本机模型明确触发预填充保护时丢弃残文并给出建议',async()=>{
  const result=await invoke(async function*(){
    yield {type:'text-delta',text:'未完'}
    yield {type:'finish',reason:{kind:'error',failure:{message:'HTTP 400 oMLX prefill memory guard rejected this prompt'}}}
  })
  assert.equal(result.ok,false)
  assert.equal(result.output,'')
  assert.match(result.error,/内存保护/)
  assert.equal(result.retryable,false)
})
test('普通请求错误不推测内存不足，不回显请求正文',async()=>{
  const result=await invoke(async function*(){throw Object.assign(new Error('模拟正文'),{status:400})})
  assert.match(result.error,/400/)
  assert.doesNotMatch(result.error,/内存保护|模拟正文/)
})
test('本机模型超时与主动取消分开提示',async()=>{
  const failed=await invoke(async function*(){throw new DOMException('aborted','TimeoutError')})
  assert.match(failed.error,/超时/)
  assert.doesNotMatch(failed.error,/取消/)
  const cancelled=await invoke(async function*(){throw new DOMException('aborted','AbortError')})
  assert.match(cancelled.error,/取消/)
  assert.doesNotMatch(cancelled.error,/超时/)
})
test('本机模型正常结束保留完整正文',async()=>{
  const result=await invoke(async function*(){yield {type:'text-delta',text:'已完成'};yield {type:'finish',reason:'stop'}})
  assert.equal(result.output,'已完成')
  assert.ok(result.ok)
})

test('持续输出刷新静默时限，正文完整',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const result=await invoke(async function*(){
    for(const text of ['甲','乙','丙']){
      t.mock.timers.tick(60)
      yield {type:'text-delta',text}
    }
  },{timeoutMs:300},{idleTimeoutMs:100})
  assert.equal(result.output,'甲乙丙')
})
test('静默超时或超出总时限后拒收迟到的输出',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  for (const waits of [[101],[70,70,70]]) {
    const result=await invoke(async function*(){
      for(const ms of waits){
        t.mock.timers.tick(ms)
        yield {type:'text-delta',text:'未完成'}
      }
    },{timeoutMs:200},{idleTimeoutMs:100})
    assert.equal(result.ok,false)
    assert.match(result.error,/超时/)
  }
})
test('隔离拟旨隐藏宿主目录，仍拒绝绝对路径', async()=>{
  const {runCourt}=await import('../../src/engine-b/court-runner.mjs')
  const workspace='/tmp/example-court-only'
  const edict={id:'demo',brief:'拟定模拟排班',mode:'standard',workspace}
  const prompts=[]
  const answers=[JSON.stringify({steps:[{ministry:'personnel',deliverable:workspace+'/01.md',after:[]}]}),'{"verdict":"approve"}']
  const llm={async *stream(o){
    prompts.push(o.messages[0].content[0].text)
    yield {type:'text-delta',text:answers.shift()}
  }}
  const store={getEdict:async()=>edict,saveEdict:async()=>{},state:{agents:[],rules:{maxRetries:0,maxReviewRounds:1}}}
  const agent=dshAgent({model:'local-test',provider:'bionic'})
  await assert.rejects(runCourt({ctx:{get:()=>llm},store,agent},'demo'),/相对产出路径/)
  assert.ok(!prompts[0].includes(workspace))
  assert.match(prompts[0],/相对路径/)
  assert.equal(edict.workspace,workspace)
})
test('本机拟旨仅兼容明确的部门字段，歧义或未知部门不送审',async()=>{
  const {runCourt}=await import('../../src/engine-b/court-runner.mjs')
  for (const [fields,valid] of [[{minist:'revenue'},true],[{minist:'revenue',ministry:'war'},false],[{minist:'other'},false],[{},false]]) {
    const edict={id:'demo',brief:'模拟费用核算',mode:'standard'}
    const prompts=[]
    const llm={async *stream(o){
      const prompt=o.messages[0].content[0].text
      prompts.push(prompt)
      yield {type:'text-delta',text:prompt.includes('封驳：')?'{"verdict":"reject","issues":["模拟退回"]}':JSON.stringify({steps:[{...fields,deliverable:'02.md',after:[]}]})}
    }}
    const store={getEdict:async()=>edict,saveEdict:async()=>{},state:{agents:[],rules:{maxRetries:0,maxReviewRounds:1}}}
    const agent=dshAgent({model:'local-test',provider:'bionic'})
    const running=runCourt({ctx:{get:()=>llm},store,agent},'demo')
    if(valid){
      await running
      assert.equal(edict.plan.steps[0].ministry,'revenue')
      assert.ok(!Object.hasOwn(edict.plan.steps[0],'minist'))
      assert.ok(prompts.some(p=>p.includes('封驳：')))
    }else{
      await assert.rejects(running,/约定格式/)
      assert.ok(!prompts.some(p=>p.includes('封驳：')))
    }
  }
})
test('指定文件写入后无工具回奏，不接受二次写入',async t=>{
  const {mkdtempSync,readFileSync,rmSync}=await import('node:fs')
  const {tmpdir}=await import('node:os')
  const {join}=await import('node:path')
  const {workspaceTools}=await import('../../src/engine-b/host-agent.mjs')
  const dir=mkdtempSync(join(tmpdir(),'court-report-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const tools=workspaceTools(dir,{outputFile:'01.md'})
  for(const tool of tools.filter(t=>['write_file','edit_file'].includes(t.name))){
    assert.deepEqual(tool.parameters.properties.path.enum,['01.md'])
    const rejected=await tool.execute({path:'02.md',content:'越界'})
    assert.equal(rejected.ok,false)
    assert.match(rejected.text,/01[.]md/)
  }
  for(const repeat of [false,true]){
    const requests=[]
    const result=await invoke(async function*(o){
      requests.push(o)
      if(requests.length===1||repeat)yield {type:'block-end',block:{type:'tool-call',id:'w',name:'write_file',arguments:JSON.stringify({path:'01.md',content:requests.length===1?'排班原文':'二次写入'})}}
      else yield {type:'text-delta',text:'已提交排班。'}
    },{tools})
    assert.equal(requests.length,2)
    assert.equal(requests[1].tools,undefined)
    assert.match(requests[1].messages[0].content[0].text,/排班原文/)
    assert.ok(!JSON.stringify(requests[1].messages).includes(dir))
    assert.equal(result.ok,!repeat)
    assert.equal(readFileSync(join(dir,'01.md'),'utf8'),'排班原文')
  }
})
