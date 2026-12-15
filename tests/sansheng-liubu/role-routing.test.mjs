import {test} from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {apply,createHarness,callApi,tempHome} from './harness.mjs'
import {ProjectStore} from '../../src/store.js'
import {skillCatalog,skillInstructions} from '../../src/role-routing.mjs'

const h=createHarness()
const original=h.ctx.get
let calls=[],answers=[]
const models=['拟制','执行','复核','临时']
const llm={
  listProviders:()=>[{id:'bionic'},{id:'other'}],
  listModels:p=>p==='bionic'?models:['远程'],
  async *stream(opts){
    calls.push([opts.provider,opts.model,opts.messages[0].content[0].text])
    const value=answers.shift()
    yield typeof value==='string'?{type:'text-delta',text:value}:value
  }
}
const host={list:async()=>[
  {name:'宿主核对',content:'模拟宿主独有规则'},
  {name:'仅有目录',description:'没有正文'},
  {name:'pmp-risk',content:'不可覆盖内置'}
]}
h.ctx.get=n=>n==='llm'?llm:n==='skills'?host:original(n)
apply(h.ctx)
const api=async(p,body)=>(await callApi(h,body?'POST':'GET','/sansheng-api/'+p,body)).body
const configure=roles=>api('role/config',{roles})
const skill={name:'交付复查',description:'模拟用途',content:'校对交付版本甲',version:0}
const yes='{"verdict":"approve"}'
const write=path=>({type:'block-end',block:{type:'tool-call',id:'write',name:'write_file',arguments:JSON.stringify({path,content:'模拟成果'})}})
async function run(options={},mode='express'){
  const {edict}=await api('libu/edict',{brief:'模拟交付',criteria:'形成说明',mode})
  return api('libu/run',{edictId:edict.id,confirm:true,useRoles:true,...options})
}
test('内置与宿主技能合并去重，只读目录不可假装执行',async()=>{
  const {skills}=await api('skills')
  assert.equal(skills.filter(s=>s.source==='内置').length,7)
  assert.equal(skills.find(s=>s.name==='仅有目录').readable,false)
  assert.ok(!skills.find(s=>s.name==='宿主核对').content)
  assert.equal((await configure({bingbu:{skills:['仅有目录']}})).ok,false)
  assert.equal((await api('role/skill',{...skill,name:'pmp-risk'})).ok,false)
  const {models}=await api('models')
  assert.equal(models.find(m=>m.provider==='other').local,false)
})
test('中文技能创建、版本冲突、输入边界、持久化和限定回显',async()=>{
  for(const data of [{content:''},{content:'甲'.repeat(8001)},{name:'../路径'}]) assert.equal((await api('role/skill',{...skill,...data})).ok,false)
  assert.equal((await api('role/skill',skill)).result.version,1)
  assert.equal((await api('role/skill',skill)).ok,false)
  assert.equal((await api('role/skill',{...skill,version:1,content:'校对交付版本乙'})).result.version,2)
  assert.ok(!(await api('state')).state.customSkills)
  const config=await configure({
    zhongshu:{provider:'bionic',model:'拟制',skills:['pmp-wbs']},
    bingbu:{provider:'bionic',model:'执行',skills:['交付复查','宿主核对'],prompt:'兵部角色限定'},
    menxia:{provider:'bionic',model:'复核',skills:['pmp-risk']},
    libu:{provider:'other',model:'远程',skills:[]},
    shangshu:{provider:'',model:'',followDefault:true}
  })
  assert.equal(config.ok,true,config.error)
  const s=new ProjectStore(join(tempHome,'sansheng-liubu.json'))
  await s.ready
  assert.equal(s.snapshot().customSkills[0].history[0].content,skill.content)
  assert.deepEqual(s.snapshot().config.roles.bingbu.skills,['交付复查','宿主核对'])
  assert.equal(s.snapshot().config.roles.libu.provider,'other')
  assert.equal(s.snapshot().config.roles.shangshu.provider,'')
})
test('常朝按角色分别选择本地模型，技能正文仅进入绑定会话',async()=>{
  calls=[]
  answers=[JSON.stringify({steps:[{ministry:'war',title:'交付',deliverable:'结论.md',after:[]}]}),yes,write('结论.md'),'已完成',yes]
  const r=await run({},'standard')
  assert.equal(r.edict?.status,'awaiting-approval',r.error||r.edict?.note)
  assert.deepEqual(calls.map(c=>c[1]),['拟制','复核','执行','执行','复核'])
  assert.match(calls[2][2],/校对交付版本乙/)
  assert.match(calls[2][2],/模拟宿主独有规则/)
  assert.match(calls[2][2],/兵部角色限定/)
  assert.doesNotMatch(calls[1][2],/校对交付版本乙|不可覆盖内置/)
  assert.equal(r.edict.routing.bingbu.versions['交付复查'],2)
  assert.equal(r.edict.routing.menxia.model,'复核')
})
test('统一覆盖与单独复核不会改写长期模型',async()=>{
  calls=[]
  answers=[write('成果.md'),'完成',yes]
  const r=await run({useRoles:false,model:'临时',reviewModel:'拟制'})
  assert.equal(r.edict?.status,'awaiting-approval',r.error)
  assert.deepEqual(calls.map(c=>c[1]),['临时','临时','拟制'])
  assert.equal((await api('state')).state.config.roles.bingbu.model,'执行')
})
test('停用、远程或本机模型失效均停止，不静默改道',async()=>{
  calls=[]
  for(const patch of [{enabled:false},{enabled:true,provider:'other',model:'远程'},{provider:'bionic',model:'未加载'}]){
    assert.equal((await configure({bingbu:patch})).ok,true)
    assert.equal((await run()).ok,false)
  }
  assert.equal(calls.length,0)
})
test('宿主工具失败时仍可使用内置说明，缺失绑定则明确停止',async()=>{
  const catalog=await skillCatalog({get:()=>({list:async()=>{throw Error('模拟故障')}})},[{name:'内置',content:'保留'}])
  assert.match(catalog.warning,/暂不可用/)
  assert.match(skillInstructions({skills:['内置']},catalog),/保留/)
  assert.throws(()=>skillInstructions({skills:['失效']},catalog),/无法读取/)
})
test('官员配置并发保存冲突不可覆盖，旧页面不能按过期配置执行',async()=>{
  const before=(await api('state')).state.config.roleRevision
  const patch={roleRevision:before,roles:{bingbu:{provider:'bionic',model:'执行',enabled:true}}}
  assert.equal((await api('role/config',patch)).ok,true)
  assert.equal((await api('role/config',patch)).ok,false)
  assert.equal((await run({roleRevision:before})).ok,false)
})
test('模型不可用时可临时指定本机复核，保留原远程选项',async()=>{
  await configure({menxia:{provider:'other',model:'远程'}})
  calls=[]
  assert.equal((await run()).ok,false)
  assert.equal(calls.length,0)
  answers=[write('成果.md'),'完成',yes]
  const r=await run({reviewModel:'临时'})
  assert.equal(r.edict?.status,'awaiting-approval',r.error)
  assert.deepEqual(calls.map(c=>c[0]),['bionic','bionic','bionic'])
  assert.equal((await api('state')).state.config.roles.menxia.model,'远程')
})
test('同一官员保留治理侧远程选择，编排侧单独保存本机模型，覆盖只影响本轮',async()=>{
  const saved=await configure({menxia:{provider:'other',model:'远程',courtModel:'复核'},bingbu:{provider:'other',model:'远程',courtModel:'执行'}})
  assert.ok(saved.ok,saved.error)
  for(const [opts,expected] of [[{},['执行','执行','复核']],[{useRoles:false,model:'临时'},['临时','临时','临时']],[{},['执行','执行','复核']]]){
    answers=[write('成果.md'),'完成',yes]
    calls=[]
    const r=await run(opts)
    assert.equal(r.edict?.status,'awaiting-approval',r.error)
    assert.deepEqual(calls.map(c=>c[1]),expected)
    assert.ok(calls.every(c=>c[0]==='bionic'))
  }
  const reopened=new ProjectStore(join(tempHome,'sansheng-liubu.json'))
  await reopened.ready
  const role=reopened.snapshot().config.roles.bingbu
  assert.equal(role.model,'远程')
  assert.equal(role.courtModel,'执行')
})
test('编排专用模型失效不能回退到其他模型',async()=>{
  await configure({bingbu:{provider:'bionic',model:'执行',courtModel:'已移除'}})
  calls=[]
  assert.equal((await run()).ok,false)
  assert.equal(calls.length,0)
})
