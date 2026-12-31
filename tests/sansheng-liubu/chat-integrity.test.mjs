import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createHarness,callApi,tempHome,apply} from './harness.mjs'
import {initialState,publicState} from '../../src/domain.js'
import {ProjectStore} from '../../src/store.js'

test('台账多实例冲突拒绝覆盖，刷新后可续写，留存前一版',async()=>{
 const file=tempHome+'/parallel.json'
 const a=new ProjectStore(file),b=new ProjectStore(file)
 await Promise.all([a.ready,b.ready])
 await a.mutate(d=>d.tasks.push({id:'A'}))
 await assert.rejects(b.mutate(d=>d.tasks.push({id:'B'})),/另一窗口/)
 await b.refresh()
 await b.mutate(d=>d.tasks.push({id:'B'}))
 await a.refresh()
 assert.deepEqual(a.snapshot().tasks.map(t=>t.id),['A','B'])
 assert.deepEqual(JSON.parse(fs.readFileSync(file+'.previous')).tasks,[{id:'A'}])
 await assert.rejects(a.mutate(d=>{d.tasks=[];throw Error('模拟取消')}))
 assert.equal(a.snapshot().tasks.length,2)
 await a.mutate(d=>d.chats.push({id:'discard',messages:[{text:'不保留测试原文'}]}))
 await a.mutate(d=>{d.chats=[]})
 assert.doesNotMatch(fs.readFileSync(file+'.previous','utf8'),/不保留测试原文/)
})

test('密奏按轮隔离、确认、附件、失败重试和重复回包',async()=>{
 const d=initialState()
 d.projects=['aa','bb'].map(id=>({id,title:id,phase:'executing',review:{status:'approved'},changes:[],milestones:[],risks:[],history:[]}))
 for(const role of ['chengxiang','shangshu'])Object.assign(d.config.roles[role],{provider:'mock',model:'simulation',followDefault:false})
 fs.writeFileSync(tempHome+'/sansheng-liubu.json',JSON.stringify(d))
 const h=createHarness(),sessions=[],prompts=[],nodes=[]
 const agent={model:{select:async()=>{}},session:{surface:{nodes},eventAt:()=>({type:'assistant/message',data:{content:[{type:'reasoning',text:'中间段'},{type:'text',text:'最终答复'}]}})},followup(x){nodes.push(nodes.length+1);prompts.push(x.content[0].text)}}
 Object.assign(h.ctx.agents,{get:id=>{sessions.push(id);return agent}})
 apply(h.ctx)
 const post=async(path,body)=>callApi(h,'POST','/sansheng-api/chat/'+path,body)
 const body={message:'模拟提问',projectId:'aa',files:[{name:'附件.txt',path:'chat/aa/1234-abcd.txt',quote:'模拟编号 166'}]}
 const preview=await post('preview',body)
 assert.equal(preview.status,200,preview.body.error)
 assert.equal(prompts.length,0)
 const send={...body,token:preview.body.result.token,requestId:'unique-123',confirm:true}
 for(const patch of [{confirm:false},{token:'已过期'},{message:'替换问题'},{files:[{...body.files[0],quote:''}]}]){
  assert.equal((await post('send',{...send,...patch})).status,400)
 }
 for(let n=0;n<2;n++){
  const r=await post('send',send)
  assert.equal(r.status,200,r.body.error)
  assert.equal(r.body.result.reply,'最终答复')
  assert.equal(r.body.state.chats,undefined)
 }
 assert.equal(prompts.length,1)
 assert.equal(prompts[0].split('模拟提问').length,2)
 assert.match(prompts[0],/模拟编号 166/)
 const other={message:'另一问题',projectId:'bb'}
 const token=(await post('preview',other)).body.result.token
 assert.equal((await post('send',{...other,confirm:true,token,requestId:'unique-234'})).status,200)
 assert.equal(new Set(sessions).size,2)
 assert.doesNotMatch(prompts[1],/模拟编号/)
 for(let n=0;n<2;n++)assert.equal((await post('send',{message:'无项目',mode:'slow'})).status,400)
 assert.equal((await post('list',{})).body.result.count,2)
 const slow={...body,mode:'slow'}
 const ticket=(await post('preview',slow)).body.result.token
 const r=await post('send',{...slow,confirm:true,token:ticket,requestId:'unique-345'})
 assert.equal(r.status,200,r.body.error)
 assert.equal(r.body.state.tasks[0].attachments[0].chars,8)
 assert.match(prompts.at(-1),/模拟编号 166/)
 assert.equal(publicState(d).chats,undefined)
 const pending=new Map()
 h.ctx.agents.get=id=>{
   if(!pending.has(id)){
     const events=[]
     pending.set(id,{model:agent.model,session:{surface:{nodes:[]},eventAt:n=>events[n-1]},
       followup(x){this.input=x.content[0].text},
       finish(text){
         events.push({type:'assistant/message',data:{content:[{type:'text',text}]}},{type:'turn/end'})
         this.session.surface.nodes.push(1,2)
       }})
   }
   return pending.get(id)
 }
 const start=async (projectId,message,requestId)=>{
   const b={projectId,message}
   const token=(await post('preview',b)).body.result.token
   return post('send',{...b,token,requestId,confirm:true})
 }
 const waitFor=async n=>{
   for(let i=0;i<100&&[...pending.values()].filter(a=>a.input).length<n;i++)await new Promise(r=>setTimeout(r,10))
   assert.equal(pending.size,n)
 }
 const first=start('aa','先问','parallel1')
 await waitFor(1)
 const second=start('bb','后问','parallel2')
 await waitFor(2)
 assert.equal((await start('aa','先问','parallel1')).status,400)
 const [a,b]=pending.values()
 b.finish('乙')
 assert.equal((await second).body.result.reply,'乙')
 a.finish('甲')
 assert.equal((await first).body.result.reply,'甲')
 const empty=start('aa','模拟空答','parallel3')
 await waitFor(3)
 Array.from(pending.values())[2].finish('')
 assert.match((await empty).body.error,/正式答复/)
})
