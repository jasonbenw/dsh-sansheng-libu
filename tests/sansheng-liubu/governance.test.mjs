import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,writeFileSync,symlinkSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {runCourt} from '../../src/engine-b/court-runner.mjs'
import {workspaceTools} from '../../src/engine-b/host-agent.mjs'
import {checkResult,source} from '../../src/governance.mjs'

const yes='{"verdict":"approve"}',no='{"verdict":"reject","issues":["缺少依据"]}'
const plan=(...deps)=>JSON.stringify({steps:deps.map((after,i)=>({ministry:'war',title:'步骤'+i,after}))})
async function simulate(answers,autonomous=false){
  const prompts=[]
  const llm={async *stream(opts){prompts.push(opts.messages[0].content[0].text);yield {type:'text-delta',text:answers.shift()||'无法解析'}}}
  const store={getEdict:async()=>({id:'demo',brief:'模拟验证',mode:'standard',autonomous}),saveEdict:async()=>{},state:{agents:[{adapter:'dsh',id:'dsh',model:'mock',provider:'mock',name:'模拟'}],rules:{maxRetries:0,maxReviewRounds:1}}}
  const result=await runCourt({ctx:{get:()=>llm},store},'demo')
  return {result,prompts}
}
test('自主模式最后一次封驳停止执行',async()=>{
  const {result,prompts}=await simulate([plan([]),no],true)
  assert.equal(result.status,'review')
  assert.equal(prompts.length,2)
})
test('最终复核无法解析须人工处理',async()=>{
  const {result}=await simulate([plan([]),yes,'完成'])
  assert.equal(result.status,'review')
  assert.equal(result.recheck.verdict,'unknown')
})
test('失败阻断直接和间接依赖，独立分支继续',async()=>{
  const {result}=await simulate([plan([],[1],[2],[]),yes,'无法完成','独立完成',yes])
  assert.deepEqual(result.steps.map(x=>x.status),['failed','blocked','blocked','done'])
  assert.equal(result.status,'review')
})
test('前序产出进入下游提示，复核明确通过才呈批',async()=>{
  const {result,prompts}=await simulate([plan([],[1]),yes,'甲组交接凭据示例','乙组已核对',yes])
  assert.match(prompts[3],/甲组交接凭据示例/)
  assert.equal(result.status,'awaiting-approval')
})
test('非法自依赖不得静默消除',async()=>{
  await assert.rejects(simulate([plan([1]),yes]),/依赖编号/)
})
test('不能把空内容、缺少文件的结果当成交付物',()=>{
  const e={status:'awaiting-approval',recheck:{verdict:'approve'},mode:'express',steps:[{seq:1,status:'done'}]}
  assert.throws(()=>checkResult(e),/真实结果/)
  assert.throws(()=>checkResult({...e,result:'完成'}),/交付文件/)
})
test('工作包版本、项目和前置关系须有效',()=>{
  const t={id:'t',projectId:'p',dispatch:{edictId:'e'},dependencies:['x']}
  const state={tasks:[t],projects:[{id:'p',phase:'executing',review:{status:'approved'}}]}
  assert.throws(()=>source(state,'t'),/前置/)
  t.dependencies=[]
  const e={...source(state,'t'),id:'e',sourceTaskId:'t'}
  assert.throws(()=>source(state,'t',{...e,projectId:'q'}),/版本/)
  t.title='任务已变更'
  assert.throws(()=>source(state,'t',e),/版本/)
})
test('工作目录空缺或链接越界拒绝写入，审查方只有读权限',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'court-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  symlinkSync(tmpdir(),join(dir,'外部'))
  assert.throws(()=>workspaceTools(''),/工作目录/)
  assert.deepEqual(workspaceTools(dir,{readOnly:true}).map(x=>x.name),['read_file','list_dir'])
  const tools=workspaceTools(dir)
  assert.ok(!tools.some(x=>x.name==='run_command'))
  const write=tools.find(x=>x.name==='write_file')
  assert.equal((await write.execute({path:'外部/测试.txt',content:'测试'})).ok,false)
  assert.equal((await write.execute({path:'输出.txt',content:'测试'})).ok,true)
})
test('复核同时给出通过与阻断项时不得放行',async()=>{
  const {result}=await simulate([plan([]),yes,'完成','{"verdict":"approve","issues":["未交付"]}','{"verdict":"approve","issues":["未交付"]}'])
  assert.equal(result.status,'review')
})
test('每步只能写本步骤声明的文件',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'output-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const write=workspaceTools(dir,{outputFile:'本步.md'}).find(x=>x.name==='write_file')
  assert.equal((await write.execute({path:'上游.md',content:'模拟'})).ok,false)
  assert.equal((await write.execute({path:'本步.md',content:'模拟'})).ok,true)
})
