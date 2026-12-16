import { realpath, open } from 'node:fs/promises'
import { join, resolve, sep, basename } from 'node:path'
import { createHash } from 'node:crypto'
import { constants } from 'node:fs'

export function editions(edict) {
  return [...(edict.attempts||[]),edict].map((a,index)=>({
    index, status:a.status, verdict:a.recheck?.verdict||'unknown',
    notes:[...(a.review?.issues||[]),...(a.recheck?.issues||[]),a.decision?.note].filter(Boolean),
    files:(a.artifacts||[]).filter(f=>f?.name&&f.hash).map(({name,size,hash})=>({name,size,hash}))
  })).filter(row=>row.files.length||row.notes.length||row.verdict!=='unknown')
}

// 只按本轮已登记凭据读取，客户端不提供工作目录和文件路径。
export async function deliveryFile(root,edict,index,hash) {
  try {
    if(!/^[a-zA-Z0-9-]{1,64}$/.test(edict.id)||!Number.isSafeInteger(index)||index<0||!/^[0-9a-f]{64}$/.test(hash))throw Error()
    const round=[...(edict.attempts||[]),edict][index]
    const proof=round.artifacts.find(a=>a.hash===hash)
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
