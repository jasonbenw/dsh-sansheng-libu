const main=['works','revenue','justice']
const optional=['personnel','rites','war']

export function councilFor(e,body) {
  if(e.mode!=='grand')return []
  if(body.resume)return e.councilRoles||main
  const extra=body.invite??[]
  if(!Array.isArray(extra)||extra.some(k=>!optional.includes(k))||new Set(extra).size!==extra.length)
    throw new Error('请选择不重复的参议部门')
  return [...main,...extra]
}

export function prepareIntervention(e,body) {
  const change=body.intervention
  const pending=e.steps?.find(s=>s.assist?.status==='pending')
  if(!change){
    if(body.resume && pending)throw new Error('请先裁决协办申请')
    return null
  }
  const {kind,seq,note}=change
  const step=e.steps?.find(s=>s.seq===seq)
  if(!body.resume||!step||!Number.isInteger(seq)||body.round!==e.workspace||
    !['stopped','failed','running','review'].includes(e.status))throw new Error('办理状态已变化，请刷新核对')
  if(typeof note!=='string'||!note.trim()||note.length>1000)throw new Error('请填写不超过一千字的处理意见')
  const entry={kind,seq,note:note.trim(),at:Date.now()}
  if(kind==='repair'){
    if(e.status!=='review'||!(e.decision?.decision==='reject'||e.recheck?.verdict==='reject')||
      !e.steps.every(s=>s.status==='done')||pending)throw new Error('仅已完成且被退回的成果可以定向整改')
    const redo=new Set([seq])
    for(const s of e.steps)if(s.after?.some(n=>redo.has(n)))redo.add(s.seq)
    entry.redo=[...redo]
    entry.basis=e.decision?.note||e.recheck.issues?.join('；')||'复核退回'
  }else if(kind==='guide'){
    if(pending||step.status==='done')throw new Error('只能补充未完成差事的要求')
  }else if(['consult','decline'].includes(kind)){
    if(step!==pending||change.to!==pending.assist.to||change.reason!==pending.assist.reason)
      throw new Error('协办申请已变化')
    entry.to=change.to
  }else throw new Error('不支持的干预方式')
  return entry
}

export function applyIntervention(steps,entry) {
  if(!entry)return
  for (const s of steps){
    if(entry.redo?.includes(s.seq)){
      s.status='pending'
      s.summary=''
      s.handoffs=[]
      delete s.assist
      s.direction='第'+entry.seq+'步整改，重新核对本步相关内容。原退回意见：'+entry.basis+'。人工要求：'+entry.note
    }else if(s.seq===entry.seq){
      if(entry.kind==='guide')s.direction=[s.direction,entry.note].filter(Boolean).join('\n')
      else s.assist={...s.assist,status:entry.kind==='consult'?'approved':'declined',note:entry.note}
    }
  }
}
