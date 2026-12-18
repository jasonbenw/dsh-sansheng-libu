import { documentJob } from "./documents.mjs"
import { realpath, open, writeFile } from 'node:fs/promises'
import { join, resolve, sep, basename } from 'node:path'
import { createHash } from 'node:crypto'
import { constants } from 'node:fs'

export function editions(edict) {
  return [...(edict.attempts||[]),edict].map((a,index)=>({
    index, status:a.status, verdict:a.recheck?.verdict||'unknown',
    notes:[...(a.review?.issues||[]),...(a.recheck?.issues||[]),a.decision?.note].filter(Boolean),
    files:[...(a.artifacts||[]).filter(f=>f?.name&&f.hash).map(({name,size,hash,seq})=>{
      const matches=(a.steps||[]).filter(s=>s.seq===seq)
      const step=matches.length===1&&matches[0].status==='done'&&matches[0].deliverable===name?matches[0]:null
      return {name,size,hash,...(Number.isSafeInteger(seq)&&seq>0?{seq}:{}),...(step?{ministry:step.ministry}:{})}
    }),...revisionsAt(edict,index)]
  })).filter(row=>row.files.length||row.notes.length||row.verdict!=='unknown')
}

// 只按本轮已登记凭据读取，客户端不提供工作目录和文件路径。
export async function deliveryFile(root,edict,index,hash,seq=null) {
  try {
    if(!/^[a-zA-Z0-9-]{1,64}$/.test(edict.id)||!Number.isSafeInteger(index)||index<0||!/^[0-9a-f]{64}$/.test(hash))throw Error()
    const round=[...(edict.attempts||[]),edict][index]
    if(seq!==null&&(!Number.isSafeInteger(seq)||seq<1))throw Error()
    const matches=[...(round.artifacts||[]),...revisionsAt(edict,index)].filter(a=>a.hash===hash&&(seq===null||a.seq===seq))
    if(matches.length!==1)throw Error()
    const proof=matches[0]
    const base=join(await realpath(root),'runs',edict.id)
    const workspace=await realpath(round.workspace)
    if(!workspace.startsWith(base+sep)||!/^run-[^/\\]+$/.test(workspace.slice(base.length+1)))throw Error()
    const path=resolve(workspace,proof.name)
    if(!path.startsWith(workspace+sep)||await realpath(path)!==path)throw Error()
    const handle=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK)
    try{
      const stat=await handle.stat()
      if(!stat.isFile()||stat.size!==proof.size||stat.size>10000000)throw Error()
      const data=await handle.readFile()
      if(createHash('sha256').update(data).digest('hex')!==hash)throw Error()
      return {name:basename(proof.name),data}
    } finally {await handle.close()}
  } catch {throw new Error('成果缺失、已变动或不属于本轮，请回到奏折核对')}
}

export function revisionsAt(e,index=(e.attempts||[]).length){
  return (e.revisions||[]).filter(f=>f.index===index)
}

// 原件凭据、人工版本和历次退回分开保存。只接收正文，不接受客户端文件路径。
export async function appendRevision(root,e,body){
  const index=(e.attempts||[]).length
  const list=revisionsAt(e,index)
  const {text,seq,parentHash}=body
  if(body.index!==index||body.count!==list.length)throw Error('版本已更新，请重新核对当前稿件')
  if(typeof text!=='string'||!text.trim()||text.length>100000||text.includes('\0'))throw Error('候选稿须为十万字以内的非空正文')
  const sources=[...e.artifacts,...list].filter(f=>f.seq===seq&&f.hash===parentHash)
  if(sources.length!==1||!Number.isSafeInteger(seq))throw Error('请选择本轮已核验的文件')
  const parent=sources[0]
  const original=e.artifacts.find(f=>f.seq===seq)
  if(!original||!e.steps.some(s=>s.seq===seq&&s.deliverable===original.name))throw Error('原件与办理步骤不匹配')
  const input=await deliveryFile(root,e,index,parentHash,seq)
  const fmt=parent.name.split('.').pop().toLowerCase()
  const office=['docx','pdf'].includes(fmt)
  if(!office&&!['txt','md','log','csv','json'].includes(fmt))throw Error('此文件不支持正文修订')
  const prior=office?(await documentJob({action:'read',format:fmt,bytes:input.data.toString('base64')})).text:new TextDecoder('utf-8',{fatal:true}).decode(input.data)
  if(text.trim()===prior.trim())throw Error('正文尚未修改')
  const ext=office?'docx':fmt==='md'?'md':'txt'
  const preserve=fmt==='docx'&&body.preserve!==false
  const data=office?Buffer.from((await documentJob({action:'write',format:ext,text,
    ...(preserve?{bytes:input.data.toString('base64')}:{})})).bytes,'base64'):Buffer.from(text)
  if(!office&&data.length>256*1024)throw Error('候选稿超出文本预览上限，请缩短正文')
  const hash=createHash('sha256').update(data).digest('hex')
  if([...e.artifacts,...list].some(f=>f.seq===seq&&f.hash===hash))throw Error('已有相同版本，请直接选择')
  const revision=list.length+1
  const name='修订'+revision+'-'+basename(original.name).replace(/\.[^.]+$/,'').slice(0,50)+'-'+hash.slice(0,8)+'.'+ext
  const file={name,seq,index,revision,preserve,parentHash,parentRevision:parent.revision||0,originalHash:original.hash,hash,size:data.length,at:Date.now()}
  const workspace=await realpath(e.workspace)
  if(!workspace.startsWith(join(await realpath(root),'runs',e.id)+sep))throw Error('办理目录已变化')
  await writeFile(join(workspace,name),data,{flag:'wx',mode:0o600})
  e.revisions=[...(e.revisions||[]),file]
  return file
}
