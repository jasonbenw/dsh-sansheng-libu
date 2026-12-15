import { open, realpath } from 'node:fs/promises'
import { constants } from 'node:fs'
import { join, isAbsolute } from 'node:path'
import { DEFAULT_ROLES } from './domain.js'
import { linkedStatus } from './governance.mjs'

export const valid = value => typeof value === 'string' && /^[a-zA-Z0-9-]{1,64}$/.test(value)
const denied = () => { throw new Error('奏折不可读或未获授权') }
const choice = (value, allowed) => allowed.includes(value) ? value : null

// 根目录和身份仅由受信启动器注入。调用参数不能选择台账或身份。
export async function read(root, file, max = 16 * 1024 * 1024) {
  const path = join(root, file)
  if (await realpath(path) !== path) denied()
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const stat = await handle.stat()
    if (!stat.isFile() || stat.size > max) denied()
    return JSON.parse(await handle.readFile('utf8'))
  } finally { await handle.close() }
}

export function activePolicy(p) {
  return p?.version===1 && Array.isArray(p.edicts) && p.edicts.every(valid) &&
    (p.expiresAt===undefined || (typeof p.expiresAt==='string' && Date.parse(p.expiresAt)>Date.now()))
}

export function readerTools(home, reader, extra=[]) {
  const tools = [
    { name:'sansheng_capabilities', description:'查询只读工具和官职', properties:{}, required:[],
      execute:async args => {
        if (args !== undefined && (!args || typeof args !== 'object' || Array.isArray(args) || Object.keys(args).length)) denied()
        return {version:1,roles:DEFAULT_ROLES.map(({id,name,duty})=>({id,name,duty})),
          readOnly:tools.map(t=>t.name),writes:extra.map(t=>t.name),humanOnly:['启动办差','协办裁决','定向整改','御批签收','项目验收']}
      } },
    { name:'sansheng_edict_status', description:'查询已授权奏折的最近保存进度',
      properties:{edictId:{type:'string',pattern:'^[a-zA-Z0-9-]{1,64}$'}},required:['edictId'],
      execute:async args => {
        try {
          const id = args?.edictId
          if (!valid(reader) || !home || !isAbsolute(home) || !valid(id) ||
              Object.keys(args).length !== 1 || !Object.hasOwn(args,'edictId')) denied()
          const root = await realpath(home)
          const policy = await read(root, 'sansheng-readers/'+reader+'.json',65536)
          if (!activePolicy(policy) || !policy.edicts.includes(id)) denied()
          const e = await read(root, 'sansheng-data/edicts/'+id+'/edict.json')
          if (e.id !== id) denied()
          const status = linkedStatus(e, e.sourceTaskId ? (await read(root,'sansheng-liubu.json')).tasks : [])
          const steps = e.steps ?? []
          return {edictId:id,snapshot:true,
            status:choice(status,['queued','running','council','interrupted','stopped','failed','review','awaiting-approval','registered','acceptance','done','superseded']) ?? 'unknown',
            stage:choice(e.stage,['drafting','reviewing','council','executing','rechecking']),
            completed:steps.filter(s=>s.status==='done').length,total:steps.length,
            awaitingAssistance:steps.some(s=>s.assist?.status==='pending'),
            recheck:choice(e.recheck?.verdict,['approve','reject','unknown'])}
        } catch { denied() }
      } }
  ]
  return tools
}
