import { crc32 } from 'node:zlib'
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
  const comments=body.comments??[]
  if(!Array.isArray(comments)||comments.length&&(fmt!=='docx'||body.preserve===false))throw Error('批注须保留 Word 原格式')
  if(!comments.length&&text.trim()===prior.trim())throw Error('正文尚未修改')
  const ext=office?'docx':fmt==='md'?'md':'txt'
  const preserve=fmt==='docx'&&body.preserve!==false
  const data=office?Buffer.from((await documentJob({action:'write',format:ext,text,comments,
    ...(preserve?{bytes:input.data.toString('base64')}:{})})).bytes,'base64'):Buffer.from(text)
  if(!office&&data.length>256*1024)throw Error('候选稿超出文本预览上限，请缩短正文')
  const hash=createHash('sha256').update(data).digest('hex')
  if([...e.artifacts,...list].some(f=>f.seq===seq&&f.hash===hash))throw Error('已有相同版本，请直接选择')
  const revision=list.length+1
  const name='修订'+revision+'-'+basename(original.name).replace(/\.[^.]+$/,'').slice(0,50)+'-'+hash.slice(0,8)+'.'+ext
  const file={name,seq,index,revision,preserve,...(comments.length?{commentCount:comments.length}:{}),parentHash,parentRevision:parent.revision||0,originalHash:original.hash,hash,size:data.length,at:Date.now()}
  const workspace=await realpath(e.workspace)
  if(!workspace.startsWith(join(await realpath(root),'runs',e.id)+sep))throw Error('办理目录已变化')
  await writeFile(join(workspace,name),data,{flag:'wx',mode:0o600})
  e.revisions=[...(e.revisions||[]),file]
  return file
}

// 仅生成普通 UTF-8 ZIP，原样存储文件以保留交付字节。总量有界，不在磁盘留下副本。
function deliveryZip(entries){
  const chunks=[],directory=[]
  let offset=0
  for(const {path,data} of entries){
    const name=Buffer.from(path)
    const local=Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50)
    local.writeUInt16LE(20,4)
    local.writeUInt16LE(0x800,6)
    local.writeUInt16LE(33,12) // 固定 DOS 日期，避免导出本机文件时间。
    local.writeUInt32LE(crc32(data),14)
    local.writeUInt32LE(data.length,18)
    local.writeUInt32LE(data.length,22)
    local.writeUInt16LE(name.length,26)
    const header=Buffer.alloc(46)
    header.writeUInt32LE(0x02014b50)
    header.writeUInt16LE(20,4)
    local.copy(header,6,4)
    header.writeUInt32LE(offset,42)
    chunks.push(local,name,data)
    directory.push(header,name)
    offset+=local.length+name.length+data.length
  }
  const end=Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(entries.length,8)
  end.writeUInt16LE(entries.length,10)
  end.writeUInt32LE(directory.reduce((n,b)=>n+b.length,0),12)
  end.writeUInt32LE(offset,16)
  return Buffer.concat([...chunks,...directory,end])
}

export async function deliveryBundle(root,e,request){
  const mode=request.mode===undefined?'external':request.mode
  if(!['external','archive'].includes(mode))throw Error('请选择有效的交付方式')
  const index=(e.attempts||[]).length,final=e.decision?.finalFile
  if(e.status!=='done'||e.decision?.decision!=='accept'||!final||e.id!==request.edictId||
     index!==request.index||final.hash!==request.hash||final.seq!==request.seq||final.name!==request.name)
    throw Error('定稿未签收或版本已变化，请重新打开成果')
  const originals=e.artifacts||[],revisions=revisionsAt(e,index),files=[...originals,...revisions]
  if(files.length>100||files.some(f=>!Number.isSafeInteger(f.size)||f.size<0)||files.reduce((n,f)=>n+f.size,0)>50000000)
    throw Error('超过 100 份或 50 MB，请分开下载')
  const matches=files.filter(f=>f.seq===final.seq&&f.hash===final.hash&&f.name===final.name)
  if(matches.length!==1)throw Error('无法唯一确认定稿，请核对交付记录')
  const signed=matches[0]
  const origin=originals.filter(f=>f.seq===signed.seq&&f.hash===(signed.originalHash||signed.hash))
  if(origin.length!==1||originals.some(f=>f.revision)||revisions.some(f=>!f.revision))
    throw Error('无法确认定稿来源，请核对原件')
  const entries=[],lines=['交付清单 · 第 '+(index+1)+' 轮','仅「01-最终定稿」为签收版本。修订记录含历史稿，请勿作为定稿发送。','']
  const known=new Map()
  for(const [i,f] of files.entries()){
    const key=f.seq+':'+f.hash
    if(known.has(key)||!Number.isSafeInteger(f.seq)||f.seq<1)throw Error('交付记录有误，请核对文件来源')
    const revision=i>=originals.length
    const parent=revision&&known.get(f.seq+':'+f.parentHash)
    if(revision&&(!parent||parent.original!==f.originalHash||!Number.isSafeInteger(f.revision)||f.revision<1))
      throw Error('修订来源不完整，请核对版本记录')
    const history=revision||(signed.revision&&f.seq===signed.seq&&f.hash===signed.originalHash)
    const folder=f===signed?'01-最终定稿':history?'03-修订记录':'02-附件'
    const {name,data}=await deliveryFile(root,e,index,f.hash,f.seq)
    const safe=name.replace(/[\x00-\x1f\x7f<>:"/\\|?*\u202a-\u202e\u2066-\u2069]/g,'_').replace(/[. ]+$/,'')
    if(!safe||Buffer.byteLength(safe)>220)throw Error('文件名过长或无效，请单独下载')
    if(mode==='external'){
      // 用签收原件的名称，保留实际文件类型，不导出内部序号、版本来源和清单。
      if(f!==signed&&history){
        known.set(key,{original:revision?parent.original:f.hash})
        continue
      }
      let out=safe
      if(f===signed&&revision){
        const original=basename(origin[0].name)
        const ext=safe.match(/\.[^.]+$/)?.[0]
        if(!ext)throw Error('无法确认定稿格式')
        out=original.replace(/\.[^.]+$/,'').replace(/[\x00-\x1f\x7f<>:"/\\|?*\u202a-\u202e\u2066-\u2069]/g,'_')+ext
      }
      if(Buffer.byteLength(out)>220||/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(out))throw Error('文件名无法安全导出，请单独下载')
      const dir=f===signed?'01-定稿/':'02-附件/'
      let path=dir+out,n=1
      while(entries.some(item=>item.path.normalize().toLowerCase()===path.normalize().toLowerCase()))
        path=dir+(++n)+'-'+out
      entries.push({path,data})
      known.set(key,{original:revision?parent.original:f.hash})
      continue
    }
    const path=folder+'/'+String(i+1).padStart(3,'0')+'-'+safe
    entries.push({path,data})
    known.set(key,{path,original:revision?parent.original:f.hash})
    lines.push(path+' · 第 '+f.seq+' 步'+(revision?' · 修订 '+f.revision+'，源自 '+parent.path:' · 原件'))
  }
  entries.sort((a,b)=>a.path.localeCompare(b.path))
  if(mode==='archive')entries.push({path:'交付清单.txt',data:Buffer.from('\ufeff'+lines.join('\r\n'))})
  return deliveryZip(entries)
}
