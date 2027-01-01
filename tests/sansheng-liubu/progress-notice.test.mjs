import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const code=readFileSync(new URL('../../frontend/progress.js',import.meta.url),'utf8')
const {handlingAdvice,activitySummary}=Function(code+';return {handlingAdvice,activitySummary}')()
test('异常提示区分权限、模型上限、文件变化、断线与未明结果',()=>{
 for(const [reason,expect] of [['401',/权限/],['429',/额度/],['原件缺失',/核验/],['超时',/重复提交/],['版本已变化',/保留草稿/],['',/办理记录/]]){
  const help=handlingAdvice(reason+' 私有测试字段')
  assert.match(help,expect)
  assert.doesNotMatch(help,/私有测试字段/)
 }
 assert.match(handlingAdvice('','interrupted'),/中断/)
})
test('按卡片合并提醒并排除已读，摘要无项目、文件或正文',()=>{
 const s=activitySummary([
  {fresh:true,items:[{status:'running',brief:'模拟正文'},{status:'failed'}]},
  {fresh:true,task:{blocked:true,title:'模拟项目'},items:[]},
  {fresh:false,items:[{status:'interrupted'}]},
  {fresh:true,items:[{status:'done',name:'模拟文件'}]}
 ])
 assert.deepEqual(s,{count:3,urgent:2,label:'3 项新进展，其中 2 项需关注'})
 assert.equal(activitySummary([]).count,0)
})
test('后台提醒不重复、不播报历史，关闭时取消待发通知',()=>{
 let timer,cleanup,notify=[]
 const React={useRef:current=>({current}),useEffect:fn=>{const x=fn();if(x)cleanup=x},useCallback:f=>f}
 const window={Notification:class {static permission='granted';constructor(title,options){notify.push(options.body)}},focus(){}}
 const doc={hidden:true}
 const hook=Function('React','window','document','setTimeout','clearTimeout',code+';return useProgressAlerts')(React,window,doc,f=>(timer=f,1),()=>{timer=null})
 const run=hook(true,()=>{},()=>{})
 const send=n=>run('a',{item:[n,true]},[{fresh:true,items:[{status:'done'}]}])
 send(1);assert.ok(!timer)
 send(2);send(3);timer();timer=null
 send(3);assert.ok(!timer)
 assert.deepEqual(notify,['御案有 1 项新进展，点击核对'])
 doc.hidden=false;send(4);assert.ok(!timer)
 doc.hidden=true;send(5);cleanup();assert.equal(timer,null)
})
