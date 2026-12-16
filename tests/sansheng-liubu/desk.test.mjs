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
