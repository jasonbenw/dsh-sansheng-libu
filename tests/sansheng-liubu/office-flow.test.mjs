import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {mkdir} from 'node:fs/promises'
import {deliveryBundle,deliveryFile} from '../../src/delivery.mjs'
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

test('原件连续修订、历史校验、拒绝过期版本和核对后签收',async()=>{
  const brief='模拟书展候选稿'
  const {plan}=await api('plan',{brief,template})
  const {edict}=await api('edict',{brief,mode:'express',template,planId:plan.id})
  const edictId=edict.id
  answers.push(file('成果.md'),'办妥',ok)
  const run=await api('run',{edictId,confirm:true,model:'演示'})
  const original=run.edict.artifacts[0]
  const input={edictId,index:0,count:0,seq:original.seq,parentHash:original.hash,text:'模拟书展，五月一日，展厅二。'}
  assert.equal((await callApi(h,'POST','/sansheng-api/libu/revision',input)).body.ok,false)
  for(const extra of [{index:1},{text:' '},{seq:99},{parentHash:'a'.repeat(64)},{text:'甲'.repeat(100001)}])
    assert.equal((await api('revision',{...input,...extra})).ok,false)
  const a=await api('revision',input)
  assert.equal(a.ok,true,a.error)
  assert.equal((await api('revision',input)).ok,false)
  const b=await api('revision',{...input,parentHash:a.file.hash,count:1,text:'模拟书展，六月一日，展厅二。'})
  assert.equal(b.ok,true,b.error)
  assert.equal(b.file.parentRevision,1)
  const list=(await api('delivery?id='+edictId)).editions[0].files
  assert.deepEqual(list.map(f=>f.hash),[original.hash,a.file.hash,b.file.hash])
  const sign={edictId,note:'已核对',decision:'accept',index:0,revisionCount:2,finalFile:b.file,reviewedHash:b.file.hash}
  for(const extra of [{reviewedHash:a.file.hash},{revisionCount:1},{index:1},{finalFile:null}])
    assert.equal((await api('decision',{...sign,...extra})).ok,false)
  const path=join(run.edict.workspace,b.file.name)
  await writeFile(path,'变动')
  assert.equal((await api('decision',sign)).ok,false)
  await writeFile(path,'模拟书展，六月一日，展厅二。')
  const accepted=await api('decision',sign)
  assert.equal(accepted.ok,true,accepted.error)
  assert.equal(accepted.edict.decision.finalFile.hash,b.file.hash)
  assert.equal(accepted.edict.artifacts.length,1)
  assert.equal(accepted.edict.revisions.length,2)
  await verifyBundleResponse(edictId,0,b.file)
  assert.equal((await api('revision',{...input,count:2})).ok,false)
  assert.equal((await api('delivery?verify=1&id='+edictId)).verified,3)
})

test('退回重办保留旧候选稿，禁止跨轮提交或误签，新轮可选择原件',async()=>{
  const brief='书展重办测试'
  const {plan}=await api('plan',{brief,template})
  const {edict}=await api('edict',{brief,mode:'express',template,planId:plan.id})
  const edictId=edict.id
  const run=async()=>{
    answers.push(file('成果.md'),'办妥',ok)
    const res=await api('run',{edictId,confirm:true,model:'演示'})
    assert.equal(res.edict?.status,'awaiting-approval',res.error||res.edict?.note)
    return res.edict.artifacts[0]
  }
  const original=await run()
  const data={edictId,index:0,count:0,seq:original.seq,parentHash:original.hash,text:'首次修改'}
  const first=await api('revision',data)
  assert.ok(first.ok,first.error)
  assert.ok((await api('decision',{edictId,note:'退回后重办',decision:'reject'})).ok)
  const next=await run()
  const history=await api('delivery?id='+edictId)
  assert.equal(history.currentIndex,1)
  assert.equal(history.editions[0].files[1].hash,first.file.hash)
  assert.equal(history.editions[1].files.length,1)
  assert.equal((await api('revision',data)).ok,false)
  const sign={edictId,note:'采用原件',decision:'accept',index:0,revisionCount:1,finalFile:original}
  assert.equal((await api('decision',sign)).ok,false)
  const second=await api('revision',{...data,index:1,parentHash:next.hash,text:'重办修订'})
  assert.ok(second.ok,second.error)
  const accepted=await api('decision',{...sign,index:1,finalFile:next})
  assert.ok(accepted.ok,accepted.error)
  assert.equal(accepted.edict.decision.finalFile.hash,next.hash)
  assert.equal(accepted.edict.revisions.length,2)
  await verifyBundleResponse(edictId,1,next)
})

test('奏册与签收区连续读取文档时依次处理，失败后继续，已取消的排队请求跳过',async()=>{
  const src=readFileSync(new URL('../../client.js',import.meta.url),'utf8')
  let calls=0,active=0
  const read=new Function('api',src.slice(src.indexOf('    let documentReads='),src.indexOf('    function DocumentEditor('))+';return extractDocument')(async()=>{
    assert.equal(active++,0)
    calls++
    await new Promise(resolve=>setTimeout(resolve,3))
    active--
    if(calls===1)throw Error('模拟损坏')
    return {text:'模拟正文'}
  })
  const controller=new AbortController()
  const run=signal=>read(new Uint8Array([1]),'docx',signal)
  const result=Promise.allSettled([run(),run(controller.signal),run(),run()])
  controller.abort()
  const values=await result
  assert.deepEqual(values.map(x=>x.status),['rejected','rejected','fulfilled','fulfilled'])
  assert.equal(calls,3)
})

test('逐处取舍按修订快照处理增删、替换、空行和跨段偏移',()=>{
  const src=readFileSync(new URL('../../client.js',import.meta.url),'utf8')
  const {lineChanges,revisionGroups,applyChoices}=new Function(src.slice(src.indexOf('    function lineChanges('),src.indexOf('    function Difference('))+';return {lineChanges,revisionGroups,applyChoices}')()
  const before='甲\n保留\n删\n中间\n尾\n\n结束'
  const after='新增\n甲\n保留\n中间\n新尾\n\n结束'
  const groups=revisionGroups(lineChanges(before,after).rows)
  assert.equal(groups.length,3)
  assert.equal(applyChoices(after,groups,new Set([0,2])),'甲\n保留\n中间\n尾\n\n结束')
  assert.equal(applyChoices(after,groups,new Set([0,1,2])),before)
  assert.equal(applyChoices(after,groups,new Set([1])),'新增\n甲\n保留\n删\n中间\n新尾\n\n结束')
  assert.equal(applyChoices(after,groups,new Set()),after)
})

test('原格式 Word 按文字片段替换并回读，无法对应段落时不静默重排',async t=>{
  const {documentJob}=await import('../../src/documents.mjs')
  const write={action:'write',format:'docx'}
  let bytes
  try{({bytes}=await documentJob({...write,text:'书展\n时间\t五月\n第二场'}))}
  catch(err){if(err.message.includes('缺少 Python'))return t.skip('缺少 Python 3');throw err}
  const text='书展 & 交流\n时间\t六月\n第三场 <模拟>'
  const saved=await documentJob({...write,text,bytes})
  assert.equal(saved.preserved,true)
  assert.equal((await documentJob({action:'read',format:'docx',bytes:saved.bytes})).text,text)
  for(const change of ['书展\n新增段落\n时间\t五月\n第二场','书展\n时间 五月\n第二场'])
    await assert.rejects(documentJob({...write,bytes,text:change}),/无法保留原格式/)
  assert.equal((await documentJob({action:'read',format:'docx',bytes})).text,'书展\n时间\t五月\n第二场')
  assert.ok((await documentJob({...write,text:'书展\n新增段落'})).bytes)
})

test('原格式保留样式和附件，外部关系、签名和已有修订不直接套用',async t=>{
  const {documentJob}=await import('../../src/documents.mjs')
  const python=spawnSync('python3',['-I','-S','-c','pass'])
  if(python.status!==0)return t.skip('缺少 Python 3')
  const make=flag=>spawnSync('python3',['-I','-S','-c',String.raw`
import sys,io,zipfile
ns='http://schemas.openxmlformats.org/wordprocessingml/2006/main'
flag=sys.argv[1]
head='<w:document xmlns:w="'+ns+'"><w:body><w:tbl><w:tr><w:tc><w:p>'
tail='</w:p></w:tc></w:tr></w:tbl></w:body></w:document>'
runs='<w:r><w:t>甲</w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>乙</w:t></w:r>'
if flag=='tracked':runs='<w:ins>'+runs+'</w:ins>'
out=io.BytesIO()
with zipfile.ZipFile(out,'w') as z:
 z.writestr('word/document.xml',head+runs+tail)
 z.writestr('word/header1.xml','<header/>')
 z.writestr('word/media/sample.png',b'fixture')
 if flag=='signed':z.writestr('_xmlsignatures/sig1.xml','<Signature/>')
 if flag=='external':z.writestr('word/_rels/document.xml.rels','<Relationships><Relationship TargetMode="External" Target="https://example.invalid"/></Relationships>')
sys.stdout.buffer.write(out.getvalue())`,flag]).stdout.toString('base64')
  const revise=bytes=>documentJob({action:'write',format:'docx',text:'甲丙',bytes})
  const result=await revise(make('local'))
  const check=spawnSync('python3',['-I','-S','-c',String.raw`
import sys,io,zipfile
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as z:
 assert z.read('word/header1.xml')==b'<header/>'
 assert z.read('word/media/sample.png')==b'fixture'
 assert '<w:b/></w:rPr><w:t>丙</w:t>' in z.read('word/document.xml').decode()
`],{input:Buffer.from(result.bytes,'base64')})
  assert.equal(check.status,0)
  for(const flag of ['signed','external','tracked'])await assert.rejects(revise(make(flag)),/无法保留原格式/)
})

test('同时读取、导出和提交候选稿时不抢占文档服务',async()=>{
  const src=readFileSync(new URL('../../client.js',import.meta.url),'utf8')
  const queue=new Function(src.slice(src.indexOf('    let documentReads='),src.indexOf('    async function extractDocument('))+';return queueDocument')()
  const log=[]
  const jobs=['读取','导出','提交'].map(name=>queue(async()=>{
    log.push(name)
    await new Promise(resolve=>setTimeout(resolve,3))
    log.push(name+'结束')
  }))
  await Promise.all(jobs)
  assert.deepEqual(log,['读取','读取结束','导出','导出结束','提交','提交结束'])
})

test('Word 普通正文增删、连续改字、删除标题保护',async t=>{
  const {documentJob}=await import('../../src/documents.mjs')
  const write={action:'write',format:'docx'}
  let original
  try{original=await documentJob({...write,text:'书展标题\n入场须知\n开放时间\n闭馆时间'})}
  catch(e){if(e.message.includes('缺少 Python'))return t.skip('缺少 Python 3');throw e}
  const read=async bytes=>(await documentJob({action:'read',format:'docx',bytes})).text
  const text='书展标题\n入场须知\n新增 <模拟> & 提示\n开放时间\n闭馆时间\n补充'
  const first=await documentJob({...write,bytes:original.bytes,text})
  assert.equal(await read(first.bytes),text)
  const shorter='书展标题\n新增 <模拟> & 提示\n开放时间\n补充'
  const second=await documentJob({...write,bytes:first.bytes,text:shorter})
  assert.equal(await read(second.bytes),shorter)
  assert.equal(await read(original.bytes),'书展标题\n入场须知\n开放时间\n闭馆时间')
  await assert.rejects(documentJob({...write,bytes:first.bytes,text:text.slice(5)}),/无法保留原格式/)
})

test('分页拒绝无效页码，中文文字层需核验实际像素',async()=>{
  const {documentJob,missingInk}=await import('../../src/documents.mjs')
  for(const page of [0,-1,2.5,5001])await assert.rejects(documentJob({action:'preview',format:'pdf',page}),/预览页码/)
  const xml='<page width="100" height="100">'+[0,20,40,60].map(x=>'<word xMin="'+x+'" yMin="5" xMax="'+(x+10)+'" yMax="20">样例</word>').join('')+'</page>'
  const pgm=value=>Buffer.concat([Buffer.from('P5\n100 100\n255\n'),Buffer.alloc(10000,value)])
  assert.equal(missingInk(xml,pgm(255)),true)
  assert.equal(missingInk(xml,pgm(40)),false)
  assert.equal(missingInk('<page width="100" height="100"/>',pgm(255)),false)
})

test('签收第三稿时核对完整来源，第一稿损坏不能入阁',async()=>{
  const brief='模拟书展核对版本链'
  const {plan}=await api('plan',{brief,template})
  const {edict}=await api('edict',{brief,mode:'express',template,planId:plan.id})
  const edictId=edict.id
  answers.push(file('成果.md'),'办妥',ok)
  const run=await api('run',{edictId,confirm:true,model:'演示'})
  const versions=[run.edict.artifacts[0]]
  for(let count=0;count<3;count++){
    const previous=versions.at(-1)
    const result=await api('revision',{edictId,index:0,count,seq:previous.seq,parentHash:previous.hash,text:'人工核对稿第'+(count+1)+'版'})
    assert.ok(result.ok,result.error)
    versions.push(result.file)
  }
  const sign={edictId,decision:'accept',note:'版本核对',finalFile:versions[3],reviewedHash:versions[3].hash,index:0,revisionCount:3}
  const path=join(run.edict.workspace,versions[1].name)
  await writeFile(path,'旧稿损坏')
  assert.equal((await api('decision',sign)).ok,false)
  await writeFile(path,'人工核对稿第1版')
  assert.ok((await api('decision',sign)).ok)
})

const proofCode=readFileSync(new URL('../../client.js',import.meta.url),'utf8')
const {proofLayout,proofHits}=new Function(proofCode.slice(proofCode.indexOf('    function proofText('),proofCode.indexOf('    function Difference('))+';return {proofLayout,proofHits}')()
function proofPages(...pages){
  return proofLayout(pages.map(s=>'<page width="200" height="100">'+Array.from(s,(char,i)=>
    '<word xMin="'+i*10+'" yMin="10" xMax="'+(i+1)*10+'" yMax="20">'+char+'</word>').join('')+'</page>').join(''))
}
test('定位按前后文区分重复段落，无法区分时不猜页码',()=>{
  const layout=proofPages('甲开幕乙','丙开幕丁')
  assert.deepEqual(proofHits(layout,'丙\n开幕\n丁',{text:'开幕',line:2,end:2}).map(w=>w.page),[2,2])
  assert.deepEqual(proofHits(layout,'开幕',{text:'开幕',line:1,end:1}),[])
  assert.deepEqual(proofHits(layout,'缺失',{text:'缺失',line:1,end:1}),[])
})
test('跨页高亮只取变化文字，归一化坐标支持缩放',()=>{
  const layout=proofPages('三层','四时')
  const hits=proofHits(layout,'三层四时',{text:'三层四时',line:1,end:1},{text:'二层三时'})
  assert.deepEqual(hits.map(w=>[w.page,w.x,w.width,w.height]),[[1,0,5,10],[2,0,5,10]])
})
test('原稿删除、空白变更和无文字层的处理',()=>{
  const row={text:'停办',line:1,end:1}
  assert.equal(proofHits(proofPages('原稿','停办'),'停办',row)[0].page,2)
  assert.deepEqual(proofHits(proofPages('停办'),'停办',row,{text:'停 办'}),[])
  assert.deepEqual(proofHits(proofLayout(''),'停办',row),[])
})

function progressFixture(fail=false){
  const storage=new Map()
  const window={dispatchEvent(){},localStorage:{
    getItem:k=>storage.get(k),setItem:(k,v)=>{if(fail)throw Error('受限');storage.set(k,v)}
  }}
  const source=proofCode.slice(proofCode.indexOf('    const reviewStore='),proofCode.indexOf('    function useReview('))
  return {storage,...new Function('window',source+';return {reviewScope,saveReview,readReview,nextUnread}')(window)}
}
test('核对同处两侧只记一次，跳过已查看并支持取消',()=>{
  const {saveReview,readReview,nextUnread}=progressFixture()
  saveReview('a',3,2,'删',4,true)
  saveReview('a',3,2,'增',5,true)
  const data=readReview('a',3)
  assert.deepEqual([...data.seen],[2])
  assert.deepEqual([data.side,data.page,nextUnread(3,data)],['增',5,0])
  for(const i of [0,1])saveReview('a',3,i,'增',1,true)
  assert.equal(nextUnread(3,readReview('a',3)),-1)
  saveReview('a',3,0,'增',1,false)
  assert.equal(nextUnread(3,readReview('a',3)),0)
})
test('核对按任务、轮次、步骤、文件和对照稿隔离，限制近期记录',()=>{
  const {reviewScope,saveReview,readReview,storage}=progressFixture()
  const f={index:0,seq:1,hash:'新版'}
  const scope=reviewScope('任务',f,'原稿')
  for(const g of [{index:1},{seq:2},{hash:'修订稿'}])assert.notDeepEqual(scope,reviewScope('任务',{...f,...g},'原稿'))
  assert.notDeepEqual(scope,reviewScope('其他',f,'原稿'))
  assert.notDeepEqual(scope,reviewScope('任务',f,'前稿'))
  for(let i=0;i<42;i++)saveReview(String(i),2,0,'删',1,true)
  assert.equal(readReview('0',2).seen.size,0)
  assert.equal(readReview('41',2).seen.size,1)
  assert.equal(JSON.parse([...storage.values()][0]).length,40)
})
test('本地存储损坏或禁用时仍可核对，剔除越界记录',()=>{
  const {storage,readReview}=progressFixture()
  storage.set('sansheng.review.1','{')
  assert.equal(readReview('a',2).last,-1)
  storage.set('sansheng.review.1',JSON.stringify([{key:'a',seen:[0,-1,2,'1'],last:9}]))
  assert.deepEqual([...readReview('a',2).seen],[0])
  const fallback=progressFixture(true)
  fallback.saveReview('b',1,0,'增',1,true)
  assert.equal(fallback.readReview('b',1).temporary,true)
  assert.equal(fallback.readReview('b',1).seen.size,1)
})

test('逐页记录只计算高亮页，跳读、重复翻页和重打开不会漏算',()=>{
  const {saveReview,readReview,nextUnread}=progressFixture()
  const view=n=>saveReview('a',3,1,'增',n,true,[1,3,4])
  view(1);view(4);view(4);view(2)
  const state=readReview('a',3)
  assert.equal(state.seen.size,0)
  assert.equal(nextUnread(3,state),1)
  assert.deepEqual(state.pending[1].done,[1,4])
  view(3)
  const done=readReview('a',3)
  assert.equal(done.seen.size,1)
  assert.equal(done.pending[1],undefined)
  assert.equal(nextUnread(3,done),2)
})
test('手工完成或撤销清除相应页进度，不影响另一处',()=>{
  const {saveReview,readReview}=progressFixture()
  for(const i of [0,1])saveReview('a',2,i,'删',3,true,[3,4])
  saveReview('a',2,0,'删',1,true)
  assert.equal(readReview('a',2).seen.size,1)
  saveReview('a',2,0,'删',1,false)
  const state=readReview('a',2)
  assert.equal(state.seen.size,0)
  assert.deepEqual(Object.keys(state.pending),['1'])
})
test('分页变化不合并不同布局，受限存储也支持逐页核对',()=>{
  const {saveReview,readReview}=progressFixture(true)
  saveReview('a',1,0,'增',1,true,[1,2])
  saveReview('a',1,0,'增',3,true,[1,3])
  assert.deepEqual(readReview('a',1).pending[0].done,[3])
  saveReview('a',1,0,'增',1,true,[1,3])
  assert.equal(readReview('a',1).seen.size,1)
})
test('页眉页脚隔开跨页修改时仅标记正文',()=>{
  const layout=proofPages('甲乙尾','头丙丁')
  layout.words[2].y=94
  layout.words[3].y=1
  layout.words[3].height=4
  const hits=proofHits(layout,'甲乙丙丁',{text:'甲乙丙丁',line:1,end:1})
  assert.deepEqual(hits.map(w=>w.page),[1,1,2,2])
  assert(hits.every(w=>w.y===10))
})

async function bundleSample(id){
  const workspace=join(tempHome,'runs',id,'run-2')
  await mkdir(workspace,{recursive:true})
  async function make(seq,name,content){
    const data=Buffer.from(content)
    await writeFile(join(workspace,name),data)
    return {seq,name,hash:createHash('sha256').update(data).digest('hex'),size:data.length}
  }
  const a=await make(1,'通知.md','初稿')
  const b=await make(2,'活动表.csv','模拟附件')
  const draft={...await make(1,'第一次修订.md','签收版本'),index:1,revision:1,parentHash:a.hash,originalHash:a.hash}
  const later={...await make(1,'第二次修订.md','未采用'),index:1,revision:2,parentHash:draft.hash,originalHash:a.hash}
  const e={id,status:'done',workspace,artifacts:[a,b],attempts:[{artifacts:[{name:'旧轮次.txt'}]}],
    revisions:[{index:0,name:'旧轮修订.txt'},draft,later],decision:{decision:'accept',finalFile:draft}}
  return {e,request:{edictId:id,index:1,seq:1,name:draft.name,hash:draft.hash}}
}
test('完整交付包以签收文件为准，保留原件及其他修订，排除旧轮次',async()=>{
  const {e,request}=await bundleSample('demo-archive')
  const bytes=await deliveryBundle(tempHome,e,{...request,mode:'archive'})
  const result=spawnSync('python3',['-I','-c',`
import io,sys,zipfile
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as z:
 assert z.testzip() is None
 assert len(z.namelist())==5
 assert z.read('01-最终定稿/003-第一次修订.md').decode()=='签收版本'
 assert z.read('02-附件/002-活动表.csv').decode()=='模拟附件'
 assert z.read('03-修订记录/001-通知.md').decode()=='初稿'
 assert z.read('03-修订记录/004-第二次修订.md').decode()=='未采用'
 assert '源自' in z.read('交付清单.txt').decode()
`],{input:bytes})
  assert.equal(result.status,0,result.stderr?.toString())
})
test('不接受未签收、错轮、过期定稿、断链和内容被替换的交付包',async()=>{
  const {e,request}=await bundleSample('demo-changed')
  for(const extra of [{index:0},{edictId:'other'},{seq:2},{hash:e.artifacts[0].hash},{name:'任意文件'}])
    await assert.rejects(deliveryBundle(tempHome,e,{...request,...extra}))
  for(const extra of [{status:'review'},{decision:{decision:'reject'}},{artifacts:[]},{artifacts:Array(101).fill(e.artifacts[0])}])
    await assert.rejects(deliveryBundle(tempHome,{...e,...extra},request))
  await writeFile(join(e.workspace,'活动表.csv'),'附件变动')
  await assert.rejects(deliveryBundle(tempHome,e,request),/缺失|变动/)
})
test('分组保留同名不同步骤附件，不把未采用修订当成定稿',()=>{
  const group=new Function(proofCode.slice(proofCode.indexOf('    function packageGroups('),proofCode.indexOf('    function SignedDelivery('))+';return packageGroups')()
  const a={seq:1,name:'通知',hash:'a'},b={...a,seq:2},c={...a,revision:1,originalHash:'a',hash:'c'}
  const d={...c,revision:2,hash:'d'}
  assert.deepEqual(group([a,b,c,d],c),{attachments:[b],history:[d,a]})
  assert.deepEqual(group([a,b,c,d],a),{attachments:[b],history:[d,c]})
})

async function verifyBundleResponse(edictId,index,file){
  const pack={edictId,index,seq:file.seq,name:file.name,hash:file.hash}
  assert.equal((await callApi(h,'POST','/sansheng-api/libu/bundle',pack)).status,403)
  assert.equal((await api('bundle',{...pack,index:index+1})).ok,false)
  const res={writeHead(status,headers){this.status=status;this.headers=headers},end(data){this.data=data}}
  await h.routes.find(r=>r.kind==='prefix').handler({...panel,method:'POST',url:'/sansheng-api/libu/bundle',
    async *[Symbol.asyncIterator](){yield Buffer.from(JSON.stringify(pack))}},res,{principal:{kind:'owner'},signal:new AbortController().signal})
  assert.equal(res.headers['content-type'],'application/zip',String(res.data).slice(0,80))
  assert.equal(res.headers['x-sansheng-bundle'],'external')
  assert.equal(res.headers['x-sansheng-word'],'review-v4')
  assert.equal(res.headers['content-length'],res.data.length)
  assert.equal(res.data.readUInt32LE(0),0x04034b50)
}

function unpackDelivery(bytes){
  const result=spawnSync('python3',['-I','-c',`
import io,sys,json,zipfile
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as z:
 assert z.testzip() is None
 print(json.dumps([[n,z.read(n).decode()] for n in z.namelist()]))
`],{input:bytes})
  assert.equal(result.status,0,result.stderr?.toString())
  return JSON.parse(result.stdout)
}
test('默认交付包只有签收文件和本轮附件，去掉历史稿、清单和内部编号',async()=>{
  const {e,request}=await bundleSample('external-only')
  const expected=[['01-定稿/通知.md','签收版本'],['02-附件/活动表.csv','模拟附件']]
  for(const opts of [request,{...request,mode:'external'}]){
    assert.deepEqual(unpackDelivery(await deliveryBundle(tempHome,e,opts)),expected)
  }
  for(const mode of [null,'internal','',true]){
    await assert.rejects(deliveryBundle(tempHome,e,{...request,mode}),/交付方式/)
  }
})
test('签收原件后只交付原件和附件，不采纳后续修订',async()=>{
  const {e,request}=await bundleSample('external-original')
  const original=e.artifacts[0]
  e.decision.finalFile=original
  const bytes=await deliveryBundle(tempHome,e,{...request,hash:original.hash,name:original.name})
  assert.deepEqual(unpackDelivery(bytes),[['01-定稿/通知.md','初稿'],['02-附件/活动表.csv','模拟附件']])
})
test('不同步骤同名附件分别保留，客户端无法指定额外材料',async()=>{
  const {e,request}=await bundleSample('external-duplicate')
  e.artifacts.push({...e.artifacts[1],seq:3})
  const files=unpackDelivery(await deliveryBundle(tempHome,e,{...request,files:['内部记录.txt']}))
  assert.equal(files.length,3)
  assert.equal(new Set(files.map(([name])=>name)).size,3)
  assert.equal(files.filter(([n,v])=>n.startsWith('02-附件/')&&v==='模拟附件').length,2)
})

// 模拟书展，横向及纵向合并、重复数字、空单元格、批注和页眉页脚。
function complexWord(t){
  const sample=spawnSync('python3',['-I','-S','-c',String.raw`
import io, zipfile,sys
w='http://schemas.openxmlformats.org/wordprocessingml/2006/main'
r='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
def para(s):
 return '<w:p><w:r><w:t>'+s+'</w:t></w:r></w:p>'
def cell(s,prop=''):
 return '<w:tc><w:tcPr>'+prop+'</w:tcPr>'+ (para(s) if s else '<w:p/>')+'</w:tc>'
def row(s):
 return '<w:tr>'+s+'</w:tr>'
table='<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/><w:tblBorders>'+''.join('<w:'+side+' w:val="single" w:sz="6" w:color="54877C"/>' for side in ['top','left','bottom','right','insideH','insideV'])+'</w:tblBorders></w:tblPr><w:tblGrid>'+3*'<w:gridCol w:w="3000"/>'+'</w:tblGrid>'
table+=row(cell('春季书展排期','<w:gridSpan w:val="3"/><w:shd w:fill="C8E2DA"/>'))
table+=row(cell('展区')+cell('场次')+cell('人数'))
table+=row(cell('主会场','<w:vMerge w:val="restart"/>')+cell('上午场')+cell('120'))
table+=row(cell('','<w:vMerge/>')+cell('下午场')+cell('120'))
table+=row(cell('阅读区')+cell('全天')+cell(''))+'</w:tbl>'
body='<w:p><w:r><w:rPr><w:b/><w:sz w:val="36"/></w:rPr><w:t>春季书展执行方案</w:t></w:r></w:p>'
body+='<w:p><w:commentRangeStart w:id="7"/><w:r><w:t>开幕时间</w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>上午九点</w:t></w:r><w:commentRangeEnd w:id="7"/><w:r><w:commentReference w:id="7"/></w:r></w:p>'
body+=table+para('各展区提前十五分钟开放。')
body+='<w:sectPr><w:headerReference w:type="default" r:id="rId2"/><w:footerReference w:type="default" r:id="rId3"/></w:sectPr>'
out=io.BytesIO()
with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED) as z:
 z.writestr('word/document.xml',f'<w:document xmlns:w="{w}" xmlns:r="{r}"><w:body>{body}</w:body></w:document>')
 z.writestr('word/comments.xml',f'<w:comments xmlns:w="{w}"><w:comment w:id="7" w:author="礼部"><w:p><w:r><w:annotationRef/></w:r><w:r><w:t>请核对开幕时间。</w:t></w:r></w:p></w:comment></w:comments>')
 z.writestr('word/header1.xml',f'<w:hdr xmlns:w="{w}">'+para('书展筹备组 · 模拟材料')+'</w:hdr>')
 z.writestr('word/footer1.xml',f'<w:ftr xmlns:w="{w}">'+para('内部核阅')+'</w:ftr>')
 parts=[('comments','comments'),('header','header1'),('footer','footer1')]
 def rel(items):
  return '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+''.join(f'<Relationship Id="rId{i+1}" Type="{r}/{typ}" Target="{path}.xml"/>' for i,(typ,path) in enumerate(items))+'</Relationships>'
 z.writestr('word/_rels/document.xml.rels',rel(parts))
 z.writestr('_rels/.rels',rel([('officeDocument','word/document')]))
 z.writestr('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+''.join(f'<Override PartName="/word/{path}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.{typ}+xml"/>' for typ,path in parts+[('document.main','document')])+'</Types>')
sys.stdout.buffer.write(out.getvalue())
`])
  if(sample.error?.code==='ENOENT'){t.skip('未安装 Python');return null}
  assert.equal(sample.status,0)
  return sample.stdout
}
test('复杂 Word 只改指定单元格，保留合并、批注锚点、样式与页眉页脚',async t=>{
  const original=complexWord(t)
  if(!original)return
  const {documentJob}=await import('../../src/documents.mjs')
  const base={format:'docx',bytes:original.toString('base64')}
  const meta=await documentJob({...base,action:'layout'})
  assert.equal(meta.tables[0][0][0].width,3)
  assert.equal(meta.tables[0][2][0].height,2)
  assert.equal(meta.tables[0][3][1].start,11)
  assert.equal(meta.comments[0].line,1)
  assert.equal(meta.comments[0].editable,true)
  const {text}=await documentJob({...base,action:'read'})
  const lines=text.split('\n')
  lines[11]='160';lines[14]='80'
  const comments=[{id:'7',text:'已核对，九点开幕。'}]
  const out=await documentJob({...base,action:'write',text:lines.join('\n'),comments})
  const check=spawnSync('python3',['-I','-S','-c',String.raw`
import zipfile,sys,io,base64,json
a,b=[zipfile.ZipFile(io.BytesIO(base64.b64decode(s))) for s in json.load(sys.stdin)]
assert a.namelist()==b.namelist()
for key in a.namelist():
 if key not in ['word/document.xml','word/comments.xml']:assert a.read(key)==b.read(key)
xml=b.read('word/document.xml').decode()
assert xml.count('120')==1 and '160' in xml and '80' in xml
for tag in ['w:gridSpan','w:vMerge','w:commentRangeStart','w:commentRangeEnd','w:commentReference','w:b/']:
 assert xml.count(tag)==a.read('word/document.xml').decode().count(tag)
assert b.read('word/comments.xml').decode()==a.read('word/comments.xml').decode().replace('请核对开幕时间。','已核对，九点开幕。')
`],{input:JSON.stringify([base.bytes,out.bytes])})
  assert.equal(check.status,0)
  assert.equal((await documentJob({...base,action:'read',bytes:out.bytes})).text,lines.join('\n'))
  for(const changes of [[{id:'8',text:'缺失'}],comments.concat(comments),[{id:'7',text:'不能\n增段'}]]){
    await assert.rejects(documentJob({...base,action:'write',text,comments:changes}),/无法保留原格式/)
  }
  await assert.rejects(documentJob({...base,action:'write',text:text+'\n另起一段'}),/无法保留原格式/)
})
test('原格式候选稿支持只修批注、继承后再修正文，过期轮次拒绝提交',async t=>{
  const data=complexWord(t)
  if(!data)return
  const {appendRevision}=await import('../../src/delivery.mjs')
  const {documentJob}=await import('../../src/documents.mjs')
  const workspace=join(tempHome,'runs','word-demo','run-1')
  await mkdir(workspace,{recursive:true})
  const hash=createHash('sha256').update(data).digest('hex'),name='书展.docx'
  await writeFile(join(workspace,name),data)
  const e={id:'word-demo',workspace,artifacts:[{name,hash,seq:1,size:data.length}],steps:[{seq:1,deliverable:name}]}
  const {text}=await documentJob({action:'read',format:'docx',bytes:data.toString('base64')})
  const body={index:0,count:0,seq:1,parentHash:hash,text,comments:[{id:'7',text:'时间待确认'}]}
  const rev=await appendRevision(tempHome,e,body)
  assert.equal(rev.commentCount,1)
  await assert.rejects(appendRevision(tempHome,e,body),/版本已更新/)
  const next=await appendRevision(tempHome,e,{...body,count:1,parentHash:rev.hash,text:text.replace('九点','十点'),comments:[]})
  assert.equal(next.originalHash,hash)
  assert.equal(next.parentRevision,1)
  const final=await deliveryFile(tempHome,e,0,next.hash,1)
  assert.equal((await documentJob({action:'layout',format:'docx',bytes:final.data.toString('base64')})).comments[0].text,'时间待确认')
  const request={edictId:e.id,index:0,seq:next.seq,name:next.name,hash:next.hash}
  await assert.rejects(deliveryBundle(tempHome,e,request),/未签收/)
  e.status='done'
  e.decision={decision:'accept',finalFile:next}
  async function checked(mode){
    const result=await deliveryBundle(tempHome,e,{...request,mode})
    if(mode==='records'||mode==='archive')return result
    assert.equal(result.issues.length,1)
    assert.match(result.issues[0].where,/页脚/)
    const key=result.issues[0].id
    await assert.rejects(deliveryBundle(tempHome,e,{...request,mode,choices:{[key]:'请勿外传'}}),/复查/)
    return deliveryBundle(tempHome,e,{...request,mode,choices:{[key]:'公开版'}})
  }
  const single=await checked('final')
  const cleanHash=createHash('sha256').update(single).digest('hex')
  assert.notEqual(cleanHash,next.hash)
  const clean={format:'docx',bytes:single.toString('base64')}
  assert.deepEqual((await documentJob({...clean,action:'layout'})).comments,[])
  assert.equal((await documentJob({...clean,action:'read'})).text,text.replace('九点','十点'))
  for(const mode of ['external','archive','records']){
    const bytes=await checked(mode)
    const result=spawnSync('python3',['-I','-c',`
import io,sys,json,hashlib,zipfile
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as z:
 assert z.testzip() is None
 print(json.dumps([hashlib.sha256(z.read(n)).hexdigest() for n in z.namelist() if n.endswith('.docx')]))
`],{input:bytes})
    assert.equal(result.status,0)
    assert.deepEqual(JSON.parse(result.stdout).sort(),mode==='external'?[cleanHash]:[hash,rev.hash,next.hash].sort())
  }
  assert.deepEqual(readFileSync(join(workspace,name)),data)
})

test('对外副本清理现代批注、页眉锚点和批注专用图，保留共享图、域和合并表格',async t=>{
  const data=complexWord(t)
  if(!data)return
  const {externalWord}=await import('../../src/documents.mjs')
  const variant=flag=>{
    const result=spawnSync('python3',['-I','-c',`
import io,sys,zipfile
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as z:
 parts={n:z.read(n) for n in z.namelist()}
def add(name,tag,body):
 parts[name]=parts[name].replace(b'</'+tag+b'>',body+b'</'+tag+b'>')
add('word/header1.xml',b'w:hdr',b'<w:p><w:commentRangeStart w:id="7"></w:commentRangeStart><w:commentRangeEnd w:id="7"/></w:p>')
add('word/document.xml',b'w:body',b'<w:p><w:fldSimple w:instr="PAGE"><w:r><w:t>8</w:t></w:r></w:fldSimple></w:p>')
if sys.argv[1]=='tracked':
 add('word/footer1.xml',b'w:ftr',b'<w:del><w:r><w:delText>internal</w:delText></w:r></w:del>')
for name in ['commentsExtended','commentsIds','commentsExtensible','people']:
 parts['word/'+name+'.xml']=b'<private>internal</private>'
 add('word/_rels/document.xml.rels',b'Relationships',('<Relationship Type="urn:example/'+name+'" Target="'+name+'.xml"/>').encode())
 add('[Content_Types].xml',b'Types',('<Override PartName="/word/'+name+'.xml" ContentType="application/'+name+'+xml"/>').encode())
parts['word/media/only.png']=b'internal'
parts['word/media/shared.png']=b'public'
parts['word/_rels/comments.xml.rels']=b'<Relationships><Relationship Type="img" Target="media/only.png"/><Relationship Type="img" Target="media/shared.png"/></Relationships>'
add('word/_rels/document.xml.rels',b'Relationships',b'<Relationship Type="img" Target="media/shared.png"/>')
parts['docProps/core.xml']=b'<core><creator>internal</creator><lastModifiedBy>internal</lastModifiedBy><title>public</title></core>'
out=io.BytesIO()
with zipfile.ZipFile(out,'w') as z:
 for n,b in parts.items():z.writestr(n,b)
sys.stdout.buffer.write(out.getvalue())
`,flag],{input:data})
    assert.equal(result.status,0)
    return result.stdout
  }
  const original=variant('normal')
  const clean=await externalWord(original)
  const check=spawnSync('python3',['-I','-c',`
import io,sys,zipfile
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as z:
 assert z.testzip() is None
 assert not any('comment' in n.lower() or 'people' in n.lower() for n in z.namelist())
 assert all(b'internal' not in z.read(n) and b'comment' not in z.read(n).lower() for n in z.namelist())
 assert z.read('word/media/shared.png')==b'public'
 assert b'public' in z.read('docProps/core.xml')
 assert all(s in z.read('word/document.xml') for s in [b'fldSimple',b'gridSpan',b'vMerge'])
`],{input:clean})
  assert.equal(check.status,0,check.stderr.toString())
  await assert.rejects(externalWord(variant('tracked')),/未处理/)
  await assert.rejects(externalWord(Buffer.from('不完整')),/无法确认/)
})

test('对外附件也清理，内部历史跨轮保留，旧文件变动不伪造完整归档',async t=>{
  const data=complexWord(t)
  if(!data)return
  const {e,request}=await bundleSample('archive-history')
  async function put(dir,name,seq,data){
    await writeFile(join(dir,name),data)
    return {name,seq,hash:createHash('sha256').update(data).digest('hex'),size:data.length}
  }
  const dir=join(tempHome,'runs',e.id,'run-1')
  await mkdir(dir,{recursive:true})
  const old=await put(dir,'初稿.docx',1,data)
  const revised=await put(dir,'旧修订.txt',1,Buffer.from('历史正文'))
  e.attempts[0]={workspace:dir,artifacts:[old]}
  e.revisions[0]={...revised,index:0,revision:1,parentHash:old.hash,originalHash:old.hash}
  e.artifacts.push(await put(e.workspace,'附表.DOCX',3,data))
  for(const mode of ['external','records']){
    let bytes=await deliveryBundle(tempHome,e,{...request,mode})
    if(mode==='external'){
      assert.match(bytes.issues[0].file,/附件/)
      const choices={[bytes.issues[0].id]:null}
      bytes=await deliveryBundle(tempHome,e,{...request,mode,choices})
    }
    const check=spawnSync('python3',['-I','-c',`
import io,sys,zipfile,hashlib
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as z:
 docs=[n for n in z.namelist() if n.lower().endswith('.docx')]
 if sys.argv[1]=='external':
  assert docs==['02-附件/附表.DOCX']
  assert len(z.namelist())==3
  with zipfile.ZipFile(io.BytesIO(z.read(docs[0]))) as doc:assert 'word/comments.xml' not in doc.namelist()
 else:
  assert len(docs)==2 and all(hashlib.sha256(z.read(n)).hexdigest()==sys.argv[2] for n in docs)
  assert z.read('04-历史轮次/第1轮/002-旧修订.txt').decode()=='历史正文'
  assert sys.argv[2] in z.read('交付清单.txt').decode()
`,mode,old.hash],{input:bytes})
    assert.equal(check.status,0,check.stderr.toString())
  }
  await writeFile(join(dir,old.name),'变动')
  await assert.rejects(deliveryBundle(tempHome,e,{...request,mode:'records'}),/变动/)
  e.artifacts.push(await put(e.workspace,'损坏.docx',4,Buffer.from('损坏')))
  await assert.rejects(deliveryBundle(tempHome,e,request),/损坏.docx/)
})

test('跨字体页眉与单元格按位置修改，不串改重复项，域结果只能人工核对',async t=>{
  const sample=complexWord(t)
  if(!sample)return
  const {externalWord,reviewCopy}=await import('../../src/documents.mjs')
  const demo=spawnSync('python3',['-I','-c',`
import sys,io,zipfile
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as z:
 parts={n:z.read(n).decode() for n in z.namelist()}
p='word/document.xml'
parts[p]=parts[p].replace('120','请勿外传').replace('</w:body>','<w:p><w:fldSimple w:instr="REF demo"><w:r><w:t>内部传阅</w:t></w:r></w:fldSimple></w:p></w:body>')
p='word/header1.xml'
parts[p]=parts[p].replace('书展筹备组','内部</w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>资料')
out=io.BytesIO()
with zipfile.ZipFile(out,'w') as z:
 for n,v in parts.items():z.writestr(n,v)
sys.stdout.buffer.write(out.getvalue())
`],{input:sample})
  assert.equal(demo.status,0)
  const original=await externalWord(demo.stdout)
  const opts={scope:'demo',format:'docx',choices:{}}
  const {issues,data}=await reviewCopy(original,opts)
  assert.equal(data.length,0)
  assert.equal(issues.length,5)
  assert.match(issues[0].where,/表 1 第 3 行第 3 格/)
  assert.match(issues[1].where,/表 1 第 4 行第 3 格/)
  assert.ok(issues[2].locked)
  assert.match(issues[3].where,/页眉/)
  opts.choices=Object.fromEntries(issues.map(({id},i)=>[id,['120','160',null,'书展',''][i]]))
  const edited=await reviewCopy(original,opts)
  assert.deepEqual(edited.issues,[])
  const check=spawnSync('python3',['-I','-c',`
import sys,io,zipfile
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as z:
 body=z.read('word/document.xml').decode()
 assert '请勿外传' not in body and '120' in body and '160' in body and '内部传阅' in body
 assert 'gridSpan' in body and 'vMerge' in body and 'fldSimple' in body
 head=z.read('word/header1.xml').decode()
 assert '书展' in head and '<w:b/>' in head and '资料' not in head
 assert '内部核阅' not in z.read('word/footer1.xml').decode()
`],{input:edited.data})
  assert.equal(check.status,0,check.stderr.toString())
  opts.choices[issues[2].id]='改域'
  await assert.rejects(reviewCopy(original,opts),/无法完成/)
})

test('文本检查只报告类别与位置，允许逐处保留，改动必须复查且不能沿用其他版本',async()=>{
  const {reviewCopy}=await import('../../src/documents.mjs')
  const demo=Buffer.from('演示@example.invalid\n内部资料\nexample@example.invalid')
  const opts={format:'txt',scope:'demo',choices:{}}
  const {issues}=await reviewCopy(demo,opts)
  assert.ok(issues.some(i=>i.kind==='电子邮箱'))
  assert.ok(!JSON.stringify(issues).includes('example.invalid'))
  assert.match(issues.at(-1).where,/第 3 行/)
  const {e,request}=await bundleSample('review-stale')
  await assert.rejects(deliveryBundle(tempHome,e,{...request,choices:{[issues[0].id]:null}}),/范围已变化/)
  const bytes=Buffer.from('模拟材料')
  await writeFile(join(e.workspace,'示例.pdf'),bytes)
  e.artifacts.push({seq:3,name:'示例.pdf',size:bytes.length,hash:createHash('sha256').update(bytes).digest('hex')})
  const report=await deliveryBundle(tempHome,e,request)
  assert.equal(report.issues[0].locked,true)
  assert.match(report.issues[0].kind,/未自动检查/)
  const choices={[report.issues[0].id]:null}
  assert.ok(Buffer.isBuffer(await deliveryBundle(tempHome,e,{...request,choices})))
})

test('对外文件名和正文分开改，复查后不带原标识，已签收文件不动',async()=>{
  const {e,request}=await bundleSample('review-name')
  const data=Buffer.from('请勿外传\n演示')
  const name='内部核阅.txt'
  await writeFile(join(e.workspace,name),data)
  e.artifacts.push({seq:3,name,size:data.length,hash:createHash('sha256').update(data).digest('hex')})
  const {issues}=await deliveryBundle(tempHome,e,request)
  assert.deepEqual(issues.map(i=>i.where),['文件名','第 1 行'])
  const choices={[issues[0].id]:'公告',[issues[1].id]:''}
  const files=unpackDelivery(await deliveryBundle(tempHome,e,{...request,choices}))
  assert.ok(files.some(([n,s])=>n==='02-附件/公告.txt'&&s==='\n演示'))
  assert.deepEqual(readFileSync(join(e.workspace,name)),data)
  await assert.rejects(deliveryBundle(tempHome,e,{...request,choices:{...choices,[issues[0].id]:'a/b'}}),/文件名无效/)
})

function mixedExhibit(t){
  if(['pdftoppm','pdftotext','pdfinfo','pdfimages','python3'].some(tool=>spawnSync(tool,['--version'],{input:''}).error?.code==='ENOENT')){
    t.skip('缺少本地 PDF 工具或 Python')
    return
  }
  const result=spawnSync('python3',['-I','-S','-c',String.raw`
import sys,subprocess,zlib
def stream(data,opts=b''):
 return b'<< '+opts+b' /Length '+str(len(data)).encode()+b' >>\nstream\n'+data+b'\nendstream'
def build(blocks,image=None):
 objs=[b'<< /Type /Catalog /Pages 2 0 R >>',b'<< /Type /Pages /Count %d /Kids ['%len(blocks)+b' '.join(b'%d 0 R'%(5+2*i) for i in range(len(blocks)))+b'] >>',b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',image or b'null']
 for block in blocks:
  objs.extend([b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 480 300] /Resources << /Font << /F1 3 0 R >> '+(b'/XObject << /Img 4 0 R >>' if image else b'')+b' >> /Contents %d 0 R >>'%(len(objs)+2),stream(block)])
 doc=b'%PDF-1.5\n'
 refs=[]
 for i,obj in enumerate(objs):
  refs.append(len(doc))
  doc+=b'%d 0 obj\n'%(i+1)+obj+b'\nendobj\n'
 offset=len(doc)
 doc+=b'xref\n0 %d\n0000000000 65535 f \n'%(1+len(objs))+b''.join(b'%010d 00000 n \n'%r for r in refs)
 return doc+b'trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n'%(len(objs)+1,offset)
title=b'0.09 0.28 0.26 rg 30 217 420 52 re f 1 1 1 rg BT /F1 18 Tf 48 237 Td (Spring Book Fair    /    Exhibit A) Tj ET 0.14 0.22 0.19 rg '
text=title+b'BT /F1 14 Tf 48 174 Td (Contact:) Tj 100 0 Td (review@example.invalid) Tj ET'
scan=build([title+b'BT /F1 20 Tf 48 174 Td (Scanned exhibit) Tj ET'])
bitmap=subprocess.run(['pdftoppm','-scale-to','480','-singlefile','-'],input=scan,stdout=subprocess.PIPE,check=True).stdout.split(b'\n',3)[3]
assert len(bitmap)==480*300*3
image=stream(zlib.compress(bitmap),b'/Type /XObject /Subtype /Image /Width 480 /Height 300 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode')
draw=b'q 480 0 0 300 0 0 cm /Img Do Q '
sys.stdout.buffer.write(build([title,text,draw,draw+b'BT /F1 12 Tf 430 22 Td (4) Tj ET'],image))
`])
  assert.equal(result.status,0,result.stderr.toString())
  return result.stdout
}

test('PDF 分页区分普通文字、命中、整页扫描和带页码图片，不回显原文',async t=>{
  const bytes=mixedExhibit(t)
  if(!bytes)return
  const {inspectPdf}=await import('../../src/documents.mjs')
  const issues=await inspectPdf(bytes)
  assert.deepEqual(issues.map(x=>x.page),[2,3,4])
  assert.equal(issues[0].kind,'电子邮箱')
  assert.ok(!JSON.stringify(issues).includes('example.invalid'))
  const [x,y,w,h]=issues[0].boxes.at(-1)
  assert.ok(x>29&&x<32&&y>35&&y<42&&w>27&&h>3)
  assert.match(issues[1].kind,/扫描/)
  assert.match(issues[2].kind,/图片/)
  assert.equal(await inspectPdf(Buffer.from('%PDF-损坏')),null)
})

test('PDF 原页仅限签收轮次，逐页确认后对外与内部文件一致，过期选择不能复用',async t=>{
  const bytes=mixedExhibit(t)
  if(!bytes)return
  const {reviewDeliveryPage}=await import('../../src/delivery.mjs')
  const {e,request}=await bundleSample('pdf-proof')
  const workspace=join(tempHome,'runs',e.id,'run-1')
  await mkdir(workspace,{recursive:true})
  const old=Buffer.from('第一轮示例')
  const first={seq:1,name:'初稿.txt',size:old.length,hash:createHash('sha256').update(old).digest('hex')}
  await writeFile(join(workspace,first.name),old)
  e.attempts[0]={workspace,artifacts:[first]}
  const edit=Buffer.from('第一轮修订')
  await writeFile(join(workspace,'第一稿.txt'),edit)
  e.revisions[0]={index:0,seq:1,revision:1,name:'第一稿.txt',parentHash:first.hash,originalHash:first.hash,
    hash:createHash('sha256').update(edit).digest('hex'),size:edit.length}
  const exhibit={seq:3,name:'展位.pdf',size:bytes.length,hash:createHash('sha256').update(bytes).digest('hex')}
  e.artifacts.push(exhibit)
  await writeFile(join(e.workspace,exhibit.name),bytes)
  const {issues}=await deliveryBundle(tempHome,e,request)
  assert.equal(issues.length,3)
  assert.ok(issues.every(x=>x.locked&&x.hash===exhibit.hash&&x.seq===3))
  const proof={edictId:e.id,index:1,seq:exhibit.seq,hash:exhibit.hash,finalHash:request.hash,page:3}
  const sheet=await reviewDeliveryPage(tempHome,e,proof)
  assert.equal(sheet.page,3)
  assert.equal(sheet.pages,4)
  assert.ok(sheet.image.length>1000)
  for(const extra of [{index:0},{seq:2},{page:0},{page:5},{hash:request.hash},{finalHash:exhibit.hash}])
    await assert.rejects(reviewDeliveryPage(tempHome,e,{...proof,...extra}))
  await assert.rejects(reviewDeliveryPage(tempHome,{...e,status:'running'},proof))
  const choices={[issues[0].id]:null}
  assert.equal((await deliveryBundle(tempHome,e,{...request,choices})).issues.length,2)
  for(const issue of issues)choices[issue.id]=null
  for(const mode of ['external','records']){
    const zip=await deliveryBundle(tempHome,e,{...request,mode,choices:mode==='external'?choices:{}})
    const read=spawnSync('python3',['-I','-S','-c',`
import sys,io,zipfile
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as z:
 (name,)=[n for n in z.namelist() if n.endswith('.pdf')]
 sys.stdout.buffer.write(z.read(name))
`],{input:zip})
    assert.deepEqual(read.stdout,bytes)
  }
  await writeFile(join(e.workspace,exhibit.name),'已变更')
  await assert.rejects(reviewDeliveryPage(tempHome,e,proof),/变动/)
  await assert.rejects(deliveryBundle(tempHome,e,{...request,choices}),/变动/)
})

test('PDF 永久脱敏重建全页像素，移除文字层和旧图，内部归档字节不变',async t=>{
  const src=mixedExhibit(t)
  if(!src)return
  const {reviewDeliveryPage}=await import('../../src/delivery.mjs')
  const workspace=join(tempHome,'runs','redact','run-1')
  await mkdir(workspace,{recursive:true})
  const f={seq:1,name:'展位.pdf',size:src.length,hash:createHash('sha256').update(src).digest('hex')}
  await writeFile(join(workspace,f.name),src)
  const e={id:'redact',workspace,status:'done',artifacts:[f],decision:{decision:'accept',finalFile:f}}
  const request={edictId:e.id,seq:1,hash:f.hash,name:f.name,index:0}
  await assert.rejects(reviewDeliveryPage(tempHome,e,{...request,finalHash:f.hash,page:3,action:'review-scan'}),/确认/)
  const {issues}=await deliveryBundle(tempHome,e,request)
  assert.equal(issues.length,3)
  const choices=Object.fromEntries(issues.map(x=>[x.id,null]))
  const masks=Object.fromEntries(issues.map(x=>[x.id,x.boxes.length?x.boxes:[[6,30,68,21]]]))
  const ready={...request,choices,masks,renderCopy:true}
  for(const extra of [{renderCopy:false},{masks:{}},{mode:'records'},{choices:{}},{masks:{...masks,['a'.repeat(64)]:[[1,1,2,2]]}}])
    await assert.rejects(deliveryBundle(tempHome,e,{...ready,...extra}),/脱敏/)
  for(const bad of [[],[[99,0,4,2]],[[0,0,0,5]],[[1,3,null,4]],[[1,3,NaN,2]],[[3,2,2,-1]]])
    await assert.rejects(deliveryBundle(tempHome,e,{...ready,masks:{[issues[0].id]:bad}}),/脱敏范围/)
  const extract=zip=>{
    const result=spawnSync('python3',['-I','-S','-c',[
      'import zipfile,sys,io',
      'with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as z:',
      ' (name,)=[n for n in z.namelist() if n.endswith(".pdf")]',
      ' sys.stdout.buffer.write(z.read(name))'
    ].join('\n')],{input:zip})
    assert.equal(result.status,0)
    return result.stdout
  }
  const external=await deliveryBundle(tempHome,e,ready)
  assert.ok(external.includes(Buffer.from('定稿-脱敏副本.pdf')))
  const copy=extract(external)
  assert.ok(!copy.includes(Buffer.from('example.invalid')))
  assert.ok(!copy.includes(Buffer.from('/Font')))
  const verify=spawnSync('python3',['-I','-S','-c',[
    'import sys,re,zlib',
    'data=sys.stdin.buffer.read()',
    'assert data.count(b"%%EOF")==1 and data.count(b"/Subtype /Image")==4',
    'assert not any(key in data for key in [b"/Annots",b"/EmbeddedFile",b"/Metadata",b"/Prev ",b"/AcroForm"])',
    'images=re.findall(rb"/Width (\\d+) /Height (\\d+) .*?/FlateDecode /Length (\\d+) >>\\nstream\\n",data)',
    'assert len(images)==4',
    'for i,m in enumerate(re.finditer(rb"/Width (\\d+) /Height (\\d+) .*?/FlateDecode /Length (\\d+) >>\\nstream\\n",data)):',
    ' w,h,n=map(int,m.groups()); pixels=zlib.decompress(data[m.end():m.end()+n])',
    ' assert len(pixels)==3*w*h and any(pixels)',
    ' if i:',
    '  for row in range(int(.39*h),int(.42*h)):',
    '   assert not any(pixels[(row*w+int(w*.32))*3:(row*w+int(w*.61))*3])'
  ].join('\n')],{input:copy})
  assert.equal(verify.status,0,verify.stderr.toString())
  assert.deepEqual(extract(await deliveryBundle(tempHome,e,{...request,mode:'records'})),src)
  assert.deepEqual(readFileSync(join(workspace,f.name)),src)
  const text=spawnSync('pdftotext',['-','-'],{input:copy})
  assert.equal(text.status,0)
  assert.equal(text.stdout.toString().trim(),'')
})
