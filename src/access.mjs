import { mkdir, realpath, readdir, rename, writeFile, link, unlink } from 'node:fs/promises'
import { join, isAbsolute } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { read, valid, activePolicy } from './reader.mjs'

const readers = 'sansheng-readers'
const inbox = 'sansheng-inbox'
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const ensure = (ok, message='请核对接入配置') => { if (!ok) throw new Error(message) }
const editable = file => file.endsWith('.json') && valid(file.slice(0,-5))
async function directory(root, name) {
  const path = join(root,name)
  await mkdir(path,{recursive:true,mode:0o700})
  ensure(await realpath(path) === path)
  return path
}
async function save(path,value,create=false) {
  const tmp = path+'.'+randomUUID()
  await writeFile(tmp,JSON.stringify(value,null,2),{mode:0o600,flag:'wx'})
  if (!create) return rename(tmp,path)
  try { await link(tmp,path) } finally { await unlink(tmp) }
}
async function policy(root,reader) {
  try { return await read(root,readers+'/'+reader+'.json',65536) }
  catch(e) { if (e.code==='ENOENT') return null; throw e }
}
function present(reader,p) {
  ensure(p?.version===1 && Array.isArray(p.edicts) && p.edicts.every(valid))
  return {reader,revision:hash(p),edicts:p.edicts,expiresAt:p.expiresAt||'',allowDraft:p.allowDraft===true,
    active:activePolicy(p) && (p.edicts.length>0 || p.allowDraft===true)}
}

// 仅可信宿主使用。外部进程只能调用末尾的投递工具。
let tail=Promise.resolve()
export function manage(home,body) {
  const job=tail.then(async()=>{
    const root=await realpath(home)
    const policies=await directory(root,readers)
    const drafts=await directory(root,inbox)
    const {action,reader,revision}=body
    if(action==='list'){
      const grants=[],requests=[],invalid=[],history=[]
      let damaged=0
      for(const file of (await readdir(policies)).filter(editable)){
        const id=file.slice(0,-5)
        try {grants.push(present(id,await policy(root,id)))} catch {invalid.push(id)}
      }
      for(const file of (await readdir(drafts)).filter(editable)){
        try {
          const row=await read(root,inbox+'/'+file,65536)
          ensure(valid(row.reader)&&row.id+'.json'===file&&typeof row.brief==='string'&&Number.isFinite(row.created))
          const item={id:row.id,reader:row.reader,created:row.created,brief:row.brief,revision:hash(row)}
          if(row.status==='pending')requests.push(item)
          else if(row.status==='accepted')history.push({...item,decided:row.decided})
        } catch { damaged++ }
      }
      return {grants,invalid,damaged,history:history.sort((a,b)=>b.decided-a.decided).slice(0,10),requests:requests.sort((a,b)=>b.created-a.created)}
    }
    ensure(body.confirm===true,'请先确认')
    if(action==='accept'||action==='reject'){
      ensure(valid(body.id))
      const file=inbox+'/'+body.id+'.json'
      const row=await read(root,file,65536)
      ensure(row.id===body.id&&row.status==='pending'&&hash(row)===revision,'代拟内容已变更，请刷新')
      if(action==='accept'){
        const p=await policy(root,row.reader)
        ensure(activePolicy(p)&&p.allowDraft===true&&hash(p)===row.grant,'授权已变更，请退回重拟')
      }
      await save(join(root,file),{...row,status:action==='accept'?'accepted':'rejected',decided:Date.now()})
      return {id:row.id,brief:action==='accept'?row.brief:undefined}
    }
    ensure(valid(reader)&&['grant','revoke'].includes(action))
    const old=await policy(root,reader)
    ensure((old?hash(old):'')===revision,'授权已变化，请刷新')
    let p={version:1,edicts:[],allowDraft:false,revision:randomUUID()}
    if(action==='grant'){
      const {edicts,allowDraft,expiresAt}=body
      ensure(Array.isArray(edicts)&&edicts.length<=200&&edicts.every(valid)&&new Set(edicts).size===edicts.length)
      ensure(typeof allowDraft==='boolean'&&(allowDraft||edicts.length),'请选择奏折或允许代拟')
      ensure(typeof expiresAt==='string'&&Date.parse(expiresAt)>Date.now(),'请选择未来的到期时间')
      for(const id of edicts)ensure((await read(root,'sansheng-data/edicts/'+id+'/edict.json')).id===id,'奏折不存在')
      Object.assign(p,{edicts,allowDraft,expiresAt:new Date(expiresAt).toISOString()})
    }else ensure(old,'找不到授权')
    await save(join(policies,reader+'.json'),p,!old)
    return present(reader,p)
  })
  tail=job.catch(()=>{})
  return job
}

export function draftTool(home,reader) {
  return {name:'sansheng_draft_submit',description:'向用户投递待审正文。相同请求编号仅投递一次，不下旨、不调用模型。',
    properties:{requestId:{type:'string',pattern:'^[a-zA-Z0-9-]{1,64}$'},brief:{type:'string',minLength:1,maxLength:8000}},
    required:['requestId','brief'],write:true,
    execute:async args=>{
      try {
        ensure(valid(reader)&&isAbsolute(home)&&valid(args.requestId)&&Object.keys(args).length===2)
        ensure(typeof args.brief==='string'&&args.brief.trim()&&args.brief.length<=8000)
        const root=await realpath(home)
        const p=await policy(root,reader)
        ensure(activePolicy(p)&&p.allowDraft===true)
        const prefix=hash(reader).slice(0,16)
        const id=prefix+hash([reader,args.requestId]).slice(0,48)
        const dir=await directory(root,inbox)
        const row={id,reader,brief:args.brief.trim(),status:'pending',created:Date.now(),grant:hash(p)}
        const result={id,received:true}
        try{
          const files=await readdir(dir)
          if(!files.includes(id+'.json')){
            let count=0
            for(const file of files.filter(name=>name.startsWith(prefix)&&editable(name))){
              if((await read(root,inbox+'/'+file,65536)).status==='pending' && ++count>=100)throw new Error()
            }
          }
          await save(join(dir,id+'.json'),row,true)
        }catch(e){
          if(e.code!=='EEXIST')throw e
          const old=await read(root,inbox+'/'+id+'.json',65536)
          ensure(old.brief===row.brief&&old.grant===row.grant)
        }
        return result
      } catch {throw new Error('未获代拟授权、编号冲突或投递失败')}
    }}
}
