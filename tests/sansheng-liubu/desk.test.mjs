import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {mkdir,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {apply,createHarness,callApi,tempHome} from './harness.mjs'
import {deliveryFile,editions} from '../../src/delivery.mjs'
const src=readFileSync(new URL('../../client.js',import.meta.url),'utf8')
const extract=(name,end)=>new Function(src.slice(src.indexOf('    function '+name+'('),src.indexOf('    function '+end+'('))+';return '+name)()
const pending=extract('pendingRows','DeliveryCenter')
const parse=extract('parseSkillFile','SkillEditor')
const make=(id,extra={})=>({id,brief:'模拟书展',mode:'standard',status:'failed',...extra})
test('大量同类记录折叠，最新在前，保留每个编号和不同的编排设置',()=>{
  const original=Array.from({length:200},(_,i)=>make(String(i),{createdAt:i,autonomous:i%2===0}))
  const rows=pending(original,[])
  assert.equal(rows.length,1)
  assert.equal(rows[0].items[0].id,'199')
  assert.equal(rows[0].items.length,200)
  assert.equal(original[0].id,'0')
})
test('相同标题不同项目、模型、标准、交付物和待审批事项分别保留',()=>{
  const rows=[{}, {mode:'grand'},{criteria:'另核对'},{model:'other'},{projectId:'b'},{artifacts:[{}]},{status:'review'},{status:'review'},{status:'queued'}]
  assert.equal(pending(rows.map((r,i)=>make(String(i),r)),[]).length,rows.length)
})
test('同一工作包和转办合为一项，保留两种处理入口，忽略已办工作包',()=>{
  const task={id:'t',projectId:'p',blocked:true,dispatch:{edictId:'e'}}
  const e=make('e',{projectId:'p',sourceTaskId:'t'})
  const rows=pending([e,e],[task,task,{...task,id:'other',status:'done'}])
  assert.equal(rows.length,1)
  assert.equal(rows[0].task,task)
  assert.equal(rows[0].items.length,1)
})
test('技能导入只填草稿，同名沿用本地版本并拒绝冲突与额外字段',()=>{
  const data={format:'sansheng-skill-1',name:'整理',description:'模拟',content:'列清单',version:9}
  const check=(d={},skills=[])=>parse(JSON.stringify({...data,...d}),skills)
  assert.equal(check().version,0)
  assert.equal(check({},[{name:'整理',source:'自定义',version:2}]).version,2)
  assert.throws(()=>check({},[{name:'整理',source:'宿主'}]))
  for(const d of [{content:''},{content:'字'.repeat(8001)},{name:'../a'},{script:'无效'},{description:undefined}])assert.throws(()=>check(d))
  assert.throws(()=>parse('{',[]))
})
test('安装向导读取实际文件与服务，查询不存在的成果不返回文件',async()=>{
  const h=createHarness()
  apply(h.ctx)
  const {body}=await callApi(h,'GET','/sansheng-api/libu/setup')
  assert.equal(body.mounted,true)
  assert.equal(body.tools,true)
  assert.deepEqual(body.missing,[])
  assert.equal((await callApi(h,'GET','/sansheng-api/libu/delivery?id=missing')).status,400)
})
test('成果按轮次和已登记文件核验，内容变化或跨目录拒绝下载',async()=>{
  const root=join(tempHome,'example')
  const workspace=join(root,'runs','edict-a','run-example')
  await mkdir(workspace,{recursive:true})
  const hash=createHash('sha256').update('abc').digest('hex')
  const proof={name:'成果.md',hash,size:3}
  const e={id:'edict-a',attempts:[{workspace,artifacts:[proof],recheck:{verdict:'reject',issues:['缺时间']}}],recheck:{verdict:'approve'},artifacts:[]}
  await writeFile(join(workspace,proof.name),'abc')
  assert.equal(editions(e).length,2)
  assert.equal((await deliveryFile(root,e,0,hash)).data.toString(),'abc')
  await assert.rejects(deliveryFile(root,e,1,hash))
  await writeFile(join(workspace,proof.name),'xyz')
  await assert.rejects(deliveryFile(root,e,0,hash))
  await writeFile(join(workspace,'..','outside'),'abc')
  proof.name='../outside'
  await assert.rejects(deliveryFile(root,e,0,hash))
})

const filterDesk=extract('deskRows','PendingDesk')
test('御案先列急件，候旨遵守队列，筛选不改变原记录',()=>{
  const rows=pending([make('f'),make('a',{status:'awaiting-approval',priority:2}),make('q',{status:'queued'}),make('r',{status:'queued',priority:2})],[],['q','r'])
  assert.deepEqual(filterDesk(rows,{}).map(r=>r.id),['a','f','q','r'])
  assert.deepEqual(filterDesk(rows,{urgent:true,filter:'待批阅'}).map(r=>r.id),['a'])
  assert.deepEqual(filterDesk(rows,{filter:'需恢复'}).map(r=>r.id),['f'])
  assert.equal(rows[0].id,'f')
})
test('检索同组旧编号只呈现命中项，阻塞工作包可按编号查找',()=>{
  const rows=pending([make('old',{createdAt:1}),make('new',{createdAt:2})],[{id:'work',title:'复核',blocked:true,priority:'high'}])
  assert.deepEqual(filterDesk(rows,{query:' OLD '})[0].items.map(e=>e.id),['old'])
  assert.equal(filterDesk(rows,{filter:'需恢复',query:'work',urgent:true})[0].task.id,'work')
  assert.equal(filterDesk(rows,{query:'未知'}).length,0)
  assert.equal(rows[0].items.length,2)
})
test('史馆区分已签收和待签收，支持查复盘原文、风险应对与变更影响',()=>{
  const history=new Function('signed',src.slice(src.indexOf('    function historyRows('),src.indexOf('    function HistoryDesk('))+';return historyRows')(extract('signed','Ceremony'))
  const search=(q,k='全部')=>history({risks:[{response:'避雨'}],changes:[{impact:'改期'}]},[make('a',{status:'done'}),make('b',{status:'done',decision:{decision:'accept'}})],[{content:'封面',edictId:'b'}],q,k)
  assert.deepEqual(search('模拟').map(x=>x.row.id),['b'])
  assert.equal(search('封面','经验').length,1)
  assert.equal(search('避雨','变更').length,0)
  assert.equal(search('改期')[0].type,'变更')
})
test('待回奏直达当前工作包，不带出其他在办或跨项目工作包',()=>{
  const t={id:'t',status:'working',projectId:'p',dispatch:{edictId:'e'}}
  const e=make('e',{sourceTaskId:'t',status:'registered',projectId:'p'})
  assert.deepEqual(pending([e],[t,{...t,id:'u'}]).map(r=>r.task),[t])
  assert.equal(pending([e],[{...t,projectId:'other'}])[0].task,null)
})


test('御案优先列待批阅，同类按急件排序，队列仍保持原顺序',()=>{
  const rows=pending([
    make('fail',{priority:2}),make('normal',{status:'council'}),
    make('urgent',{status:'awaiting-approval',priority:2}),
    make('q1',{status:'queued'}),make('q2',{status:'queued',priority:2})
  ],[],['q1','q2'])
  assert.deepEqual(filterDesk(rows,{}).map(r=>r.id),['urgent','normal','fail','q1','q2'])
  assert.deepEqual(filterDesk(rows,{filter:'候旨'}).map(r=>r.id),['q1','q2'])
  assert.deepEqual(filterDesk(rows,{filter:'待批阅'}).map(r=>r.id),['urgent','normal'])
  assert.ok(rows.every(row=>!Object.hasOwn(row,'review')))
})

test('御案可跟进在办事项，批阅、恢复和候旨优先，关联工作包只出现一次',()=>{
  const linked={id:'t',projectId:'p',status:'working',dispatch:{edictId:'active'}}
  const active=make('active',{status:'running',sourceTaskId:'t',projectId:'p',priority:2})
  const rows=pending([active,active,make('approve',{status:'awaiting-approval'}),
    make('failed'),make('queue',{status:'queued'}),make('finished',{status:'done'})],[linked])
  assert.deepEqual(filterDesk(rows,{}).map(r=>r.id),['approve','failed','queue','active'])
  assert.deepEqual(filterDesk(rows,{filter:'在办'}).map(r=>r.task),[linked])
  assert.deepEqual(filterDesk(rows,{filter:'待处理'}).map(r=>r.id),['approve','failed'])
  assert.deepEqual(filterDesk(rows,{filter:'需恢复'}).map(r=>r.id),['failed'])
  const paused=pending([{...active,control:'paused'}],[linked])
  assert.equal(filterDesk(paused,{filter:'待处理'}).length,1)
})

test('同轮同内容按步骤精确取件，歧义与错误步骤拒绝读取',async()=>{
  const root=join(tempHome,'folio')
  const workspace=join(root,'runs','edict-f','run-proof')
  await mkdir(workspace,{recursive:true})
  const hash=createHash('sha256').update('abc').digest('hex')
  const artifacts=[1,2].map(seq=>({seq,name:seq+'.md',size:3,hash}))
  for(const f of artifacts)await writeFile(join(workspace,f.name),'abc')
  const steps=artifacts.map(f=>({seq:f.seq,ministry:f.seq===1?'rites':'works',status:'done',deliverable:f.name}))
  const e={id:'edict-f',workspace,steps,artifacts}
  assert.equal(editions(e)[0].files[1].ministry,'works')
  assert.equal((await deliveryFile(root,e,0,hash,2)).name,'2.md')
  for(const seq of [undefined,0,3,-1,1.5])await assert.rejects(deliveryFile(root,e,0,hash,seq))
  await writeFile(join(workspace,'2.md'),'def')
  await assert.rejects(deliveryFile(root,e,0,hash,2))
  assert.equal((await deliveryFile(root,e,0,hash,1)).name,'1.md')
  steps[0].status='failed'
  assert.equal(editions(e)[0].files[0].ministry,undefined)
})

test('册内对照仅关联本部门同一步骤同文件，排除同名误配和过期台账',()=>{
  const stepProof=extract('stepProof','folioEditions')
  const versions=extract('folioEditions','fileURL')
  const step={status:'done',seq:2,ministry:'works',deliverable:'说明.md'}
  const file={name:step.deliverable,seq:2,ministry:'works',hash:'b'.repeat(64),size:11}
  assert.equal(stepProof({artifacts:[file]},step),file)
  assert.equal(stepProof({artifacts:[file,file]},step),null)
  assert.equal(stepProof({artifacts:[file]},{...step,status:'running'}),null)
  const editions=[{ministry:'rites'},{seq:1},{name:'另一份.md'},{hash:'a'.repeat(64)},{}].map((patch,index)=>({index,files:[{...file,...patch}]}))
  const res=versions({currentIndex:4,editions},file,step)
  assert.deepEqual(res.history.map(v=>v.index),[3])
  assert.equal(versions({currentIndex:3,editions},file,step),null)
  editions[4].files.push(file)
  assert.equal(versions({currentIndex:4,editions},file,step),null)
})
