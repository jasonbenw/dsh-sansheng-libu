// 仅标准输入输出，不启动网络服务，不调用模型。
import { readerTools } from './reader.mjs'
import { once } from 'node:events'
import { createRequire } from 'node:module'
const {version} = createRequire(import.meta.url)('../package.json')
import { draftTool } from './access.mjs'
const {DSH_HOME,SANSHENG_READER,SANSHENG_DRAFTS} = process.env
const extra = SANSHENG_DRAFTS==='1' ? [draftTool(DSH_HOME,SANSHENG_READER)] : []
const tools = [...readerTools(DSH_HOME,SANSHENG_READER,extra),...extra]
const versions = ['2025-11-25','2025-06-18','2025-03-26','2024-11-05']
let phase = 'start'
const object = x => x !== null && typeof x === 'object' && !Array.isArray(x)
const error = (id,code,message) => ({jsonrpc:'2.0',id,error:{code,message}})

async function respond(line) {
  let req
  try { req = JSON.parse(line) } catch { return error(null,-32700,'无法解析请求') }
  if (!object(req) || req.jsonrpc !== '2.0' || typeof req.method !== 'string' ||
      ('id' in req && typeof req.id !== 'string' && !Number.isSafeInteger(req.id)))
    return error(null,-32600,'请求无效')
  const {method,id,params={}} = req
  if (id === undefined) {
    if (method === 'notifications/initialized' && phase === 'pending') phase = 'ready'
    return
  }
  const ok = result => ({jsonrpc:'2.0',id,result})
  if (!object(params)) return error(id,-32602,'参数无效')
  if (method === 'ping') return ok({})
  if (method === 'initialize' && phase === 'start') {
    if (typeof params.protocolVersion !== 'string' || !object(params.capabilities) ||
        typeof params.clientInfo?.name !== 'string' || typeof params.clientInfo.version !== 'string')
      return error(id,-32602,'初始化参数无效')
    phase = 'pending'
    return ok({protocolVersion:versions.includes(params.protocolVersion)?params.protocolVersion:versions[0],
      capabilities:{tools:{}},serverInfo:{name:'dsh-sansheng-libu',version}})
  }
  if (phase !== 'ready') return error(id,-32002,'请先完成初始化')
  if (method === 'tools/list') return ok({tools:tools.map(({name,description,properties,required,write})=>({
    name,description,inputSchema:{type:'object',properties,required,additionalProperties:false},
    annotations:{readOnlyHint:!write,destructiveHint:false,openWorldHint:false}
  }))})
  if (method !== 'tools/call') return error(id,-32601,'方法不可用')
  const tool = tools.find(t=>t.name===params.name)
  if (!tool || ('arguments' in params && !object(params.arguments))) return error(id,-32602,'工具或参数不可用')
  try {
    const value = await tool.execute(params.arguments ?? {})
    return ok({content:[{type:'text',text:JSON.stringify(value)}]})
  } catch { return ok({isError:true,content:[{type:'text',text:'参数无效、未获授权或操作失败'}]}) }
}

async function send(response) {
  if (response && !process.stdout.write(JSON.stringify(response)+'\n')) await once(process.stdout,'drain')
}
let buffer = '', overflow = false
process.stdin.setEncoding('utf8')
for await (const chunk of process.stdin) {
  const parts = chunk.split('\n')
  for (const [i,part] of parts.entries()) {
    if (!overflow) {
      buffer += part
      overflow = Buffer.byteLength(buffer) > 65536
    }
    if (i === parts.length-1) break
    if (overflow) await send(error(null,-32600,'请求过长'))
    else if (buffer.trim()) await send(await respond(buffer))
    buffer = ''
    overflow = false
  }
}
