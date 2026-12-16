import { dutyGuide, DEFAULT_ROLES, DEFAULT_LOCAL_PROVIDER } from './domain.js'

const roleIds = {
  zhongshu:'zhongshu', menxia:'menxia', personnel:'libu_hr', revenue:'hubu',
  rites:'libu', war:'bingbu', justice:'xingbu', works:'gongbu',
}
export function ministryDuty(id,roles) {
  const role=DEFAULT_ROLES.find(r=>r.id===roleIds[id])
  if(!role)return ''
  if(roles[role.id]?.enabled===false)return '已停用，不可派单'
  return role.duty+' '+role.guide.output
}
export async function skillCatalog(ctx,builtins,custom=[]) {
  const all = new Map(builtins.map(s=>[s.name,{...s,source:'内置'}]))
  for(const s of custom) all.set(s.name,{...s,source:'自定义'})
  let warning=''
  try {
    const host=ctx.get?.('skills')
    const rows=await host?.list?.({cwd:process.cwd()})
    for(const s of rows||[]) {
      if(!s || typeof s.name!=='string' || !/^[\p{L}\p{N}][\p{L}\p{N}_.:-]{0,99}$/u.test(s.name) || all.has(s.name)) continue
      const content=typeof s.content==='string'?s.content.trim():''
      all.set(s.name,{name:s.name,description:String(s.description||'').slice(0,500),source:'宿主',content})
    }
  } catch {warning='宿主技能目录暂不可用，内置技能仍可使用'}
  return {all,warning}
}

export function skillInstructions(config, catalog) {
  const selected = [...new Set(config.skills||[])]
  let size=0
  return selected.map(name=>{
    const entry=catalog.all.get(name)
    if(!entry?.content) throw new Error('技能无法读取正文，请刷新或取消勾选：'+name)
    size+=entry.content.length
    if(size>24000) throw new Error('所选技能正文合计超过 24000 字符，请减少勾选')
    return '【'+name+'】\n'+entry.content
  }).join('\n')
}

export function roleRouter({roles,models,catalog,body,agent,used}) {
  const snapshots=structuredClone(roles)
  return roleId=>{
    const key=roleIds[roleId]
    const role=DEFAULT_ROLES.find(r=>r.id===key)
    const config=snapshots[key]
    if(!role||!config||config.enabled===false) throw new Error((role?.name||roleId)+' 未启用，无法执行')
    const configured=body.useRoles===true
    const override=roleId==='menxia' && body.reviewModel
    const model=override || (configured?(config.courtModel||config.model):body.model)
    if(configured && !override && !config.courtModel && config.provider!==DEFAULT_LOCAL_PROVIDER) throw new Error(role.name+' 未选择本机模型，请调整官员配置或本次指定本机模型')
    if(!model || !models.includes(model)) throw new Error(role.name+' 的模型不可用，请重新选择')
    const instructions=skillInstructions(config,catalog)
    const profile=[role.name+' · '+(config.prompt||role.prompt), dutyGuide(role), instructions].filter(Boolean).join('\n')
    const binding={ name:role.name, provider:agent.provider||DEFAULT_LOCAL_PROVIDER, model, skills:[...(config.skills||[])],
      versions:Object.fromEntries((config.skills||[]).map(name=>[name,catalog.all.get(name)?.version||catalog.all.get(name)?.source])) }
    let started
    return {...agent,model,roleId,profile,beforeCall:async()=>{
      await agent.beforeCall()
      started=Date.now()
      used[key]??={...binding,meter:{calls:0,ms:0,tokens:0,unknown:0}}
    },account:(data,...args)=>{
      const meter=used[key]?.meter
      if(meter&&started!==undefined){
        meter.calls++
        meter.ms+=Math.max(0,Date.now()-started)
        if(!data)meter.unknown++
        else meter.tokens+=(data.input||0)+(data.output||0)
        started=undefined
      }
      agent.account?.(data,...args)
    }}
  }
}

export function saveSkill(state,body,catalog) {
  const name=String(body.name??'').trim()
  const description=String(body.description??'').trim()
  const content=String(body.content??'').trim()
  if(!/^[\p{L}\p{N}][\p{L}\p{N}_.-]{0,59}$/u.test(name)) throw new Error('技能名限 1 至 60 字，可用中文、字母、数字、点、横线和下划线')
  if(!description||description.length>300) throw new Error('请填写不超过 300 字的用途')
  if(!content||content.length>8000) throw new Error('请填写不超过 8000 字的技能说明')
  state.customSkills??=[]
  const old=state.customSkills.find(s=>s.name===name)
  if(!old&&catalog.all.has(name)) throw new Error('内置或宿主已有同名技能，请换名')
  if((old?.version||0)!==body.version) throw new Error('技能版本已更新或名称重复，请刷新后再编辑')
  const next={name,description,content,updatedAt:Date.now(),version:body.version+1}
  if(old){
    const {history=[],...version}=old
    Object.assign(old,next,{history:[...history,version]})
  } else state.customSkills.push(next)
  return {name,version:next.version}
}
