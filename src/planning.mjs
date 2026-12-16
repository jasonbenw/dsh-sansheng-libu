import {createHash} from 'node:crypto'
import {DEFAULT_ROLES} from './domain.js'

const offices=[
  ['personnel','libu_hr',/人力|资源分配|职责|人员|排班|人手|岗位|干系人/g,'pmp-charter','职责分工表'],
  ['revenue','hubu',/预算|成本|费用|报价|资金|单价|核算/g,'pmp-cost','成本测算表'],
  ['works','gongbu',/排期|进度|里程碑|项目计划|建设方案|部署|架构|界面|原型|环境配置/g,'pmp-schedule','实施计划'],
  ['war','bingbu',/开发|代码|修复|接口|编程|故障|现场调度|执行清单/g,'pmp-wbs','实现方案'],
  ['justice','xingbu',/风险|测试|审查|质量|合规|验收/g,'pmp-quality','核验清单'],
  ['rites','libu',/纪要|报告|汇报|通知|需求|文档|产品设计|研究|摘要|周报|说明/g,'pmp-charter','书面材料']
]
export function performance(rows){
  const stats=new Map()
  for(const row of rows){
    if(row.sampleId||!['done','failed','review'].includes(row.status))continue
    for(const [key,route] of Object.entries(row.routing||{})){
      const id=JSON.stringify([key,route.provider||'bionic',route.model,row.mode])
      const item=stats.get(id)||{key,provider:route.provider||'bionic',model:route.model,name:route.name,mode:row.mode,total:0,signed:0,first:0,reworked:0,
        failed:0,returned:0,calls:0,ms:0,tokens:0,unknown:0,unmetered:0,examples:[]}
      item.total++
      if(row.status==='failed')item.failed++
      if(row.status==='review')item.returned++
      if(route.meter?.calls){
        for(const k of ['calls','ms','tokens','unknown'])item[k]+=route.meter[k]||0
      }else item.unmetered++
      if(row.status!=='done'&&item.examples.length<5)item.examples.push({id:row.id,
        reason:String(row.decision?.note||row.recheck?.issues?.[0]||row.review?.issues?.[0]||row.note||'未记录原因').slice(0,180)})
      if(row.status==='done'){item.signed++; if(!row.attemptCount)item.first++}
      if(row.attemptCount)item.reworked++
      stats.set(id,item)
    }
  }
  return [...stats.values()]
}

export function planFor(brief,criteria,config,catalog,models,rows){
  const missing=[]
  if(!brief.trim()) missing.push('补充任务目标')
  if(/材料如下[：:]?$|根据附件$/.test(brief.trim())) missing.push('请粘贴必要的输入材料')
  const hits=offices.map(([ministry,key,re,skill,output])=>{
    const words=[...new Set(brief.match(re)||[])]
    return {ministry,key,words,skill:words.includes('风险')?'pmp-risk':skill,output}
  }).filter(x=>x.words.length)
  if(!hits.length) hits.push({ministry:'rites',key:'libu',words:[],skill:'pmp-charter',output:'任务说明与待确认事项'})
  const mode=/会商|决策|争议|跨部门|重大|评审|预算|风险/.test(brief)?'grand':hits.length===1&&hits[0].words.length&&brief.length<120?'express':'standard'
  const stats=performance(rows)
  const steps=hits.map(({ministry,key,words,skill,output},i)=>{
    const r=config.roles[key]
    const name=DEFAULT_ROLES.find(x=>x.id===key).name
    const model=r.courtModel||(r.provider==='bionic'?r.model:'')
    const selected=r.skills||[]
    const relevant=[...catalog.all.values()].filter(s=>s.content&&words.some(w=>(s.name+' '+s.description).includes(w)))
    const skills=[...new Set([skill,...relevant.sort((a,b)=>Number(selected.includes(b.name))-Number(selected.includes(a.name))).map(s=>s.name)])].slice(0,3)
    const warning=!r.enabled?'官员已停用':selected.some(n=>!catalog.all.get(n)?.content)?'已绑定技能不可用':!models.includes(model)?'缺少可用本机模型':''
    const summary=stats.find(s=>s.key===key&&s.provider==='bionic'&&s.mode===mode&&s.model===model)
    const history=summary&&{signed:summary.signed,total:summary.total}
    // 独立准备分开办，实施、审查和汇总承接相关成果。只影响待采纳的建议。
    const needs={personnel:[],revenue:/人工费|工时|人力成本/.test(brief)?['personnel']:[],
      works:['personnel','revenue'],war:['personnel','revenue','works']}
    const after=hits.slice(0,i).flatMap((h,n)=>!needs[ministry]||needs[ministry].includes(h.ministry)?[n+1]:[])
    return {ministry,key,name,model,warning,output,words,seq:i+1,after,skills:skills.map(n=>({name:n,bound:selected.includes(n)})),history}
  })
  const result={mode,steps,missing,estimate:mode==='grand'?6+steps.length:mode==='standard'?3+steps.length:2}
  return {...result,id:createHash('sha256').update(JSON.stringify([brief,criteria,result])).digest('hex')}
}

// 模板只约束本次分工，不写官员配置。执行时再次核对技能正文。
export function templatePlan(brief,template,config,catalog){
  const {name,mode,review,steps}=template||{}
  if(typeof name!=='string'||!name.trim()||name.length>40||!['standard','grand','express'].includes(mode)||
    typeof review!=='string'||!review.trim()||review.length>500||!Array.isArray(steps)||!steps.length||
    steps.length>6||(mode==='express'&&steps.length!==1))throw new Error('请检查模板名称、复核要求和部门数量，急递仅限一部')
  const seen=new Set()
  const rows=steps.map((s,i)=>{
    const office=offices.find(o=>o[0]===s?.ministry)
    if(!office||seen.has(s.ministry))throw new Error('请选择不同的六部承办')
    const [ministry,key,,,output]=office
    seen.add(ministry)
    const role=config.roles[key]
    if(!role?.enabled)throw new Error('模板官员未启用，请先核对官职')
    if(!Array.isArray(s.skills)||new Set(s.skills).size!==s.skills.length)throw new Error('模板技能清单无效')
    const skills=s.skills.map(name=>{
      const entry=catalog.all.get(name)
      if(typeof name!=='string'||!role.skills?.includes(name)||!entry?.content)throw new Error('模板技能未绑定或不可用，请重新选取')
      return {name,bound:true,digest:createHash('sha256').update(entry.content).digest('hex')}
    })
    if(skills.reduce((n,v)=>n+catalog.all.get(v.name).content.length,0)>24000)throw new Error('模板技能正文过长，请减少选择')
    return {ministry,key,output,seq:i+1,after:i?[i]:[],skills,name:DEFAULT_ROLES.find(r=>r.id===key).name,words:['按模板顺序']}
  })
  const result={templateName:name.trim(),review:review.trim(),mode,steps:rows,missing:brief.trim()?[]:['请填写圣意'],estimate:mode==='express'?2:rows.length+(mode==='grand'?6:3)}
  return {...result,id:createHash('sha256').update(JSON.stringify([brief.trim(),config.roleRevision,result])).digest('hex')}
}
