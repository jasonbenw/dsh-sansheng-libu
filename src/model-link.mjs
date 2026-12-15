import {listHostModels} from './engine-b/host-agent.mjs'

export async function checkLink(llm, body, timeoutMs=90000) {
  const {provider,model}=body
  if (body.confirm!==true || !provider || !model || (provider!=='bionic' && body.confirmHost!==true))
    throw new Error('请先确认测试目标和调用范围')
  const start=Date.now()
  const controller=new AbortController()
  let timer
  const result=(status,message)=>({status,message,ms:Date.now()-start})
  async function run(){
    if(typeof llm?.stream!=='function')return result('unavailable','宿主未提供模型调用服务')
    const rows=await listHostModels(llm)
    if(!rows.some(r=>r.provider===provider&&r.model===model))return result('missing','所选模型不可用，请刷新模型列表')
    if(controller.signal.aborted)return
    let text='',ended=false
    for await(const part of llm.stream({provider,model,signal:controller.signal,maxTokens:64,
      messages:[{role:'user',content:[{type:'text',text:'这是连通性测试。请只回复四个字：链路畅通'}]}]})){
      if(controller.signal.aborted)return
      if((ended&&part?.type!=='usage')||part?.type==='tool-call-delta'||part?.block?.type==='tool-call')
        return result('incomplete','模型响应格式异常，未调用任何工具')
      if(part?.type==='text-delta')text+=part.text||''
      if(part?.type==='block-end' && part.block?.type==='text' && !text)text=part.block.text||''
      if(part?.type==='error')return result('error','模型调用失败，请检查宿主配置和服务状态')
      if(part?.type==='finish'){
        ended=(part.reason?.kind??part.reason)==='stop'
        if(!ended)return result('incomplete','模型未正常结束，请检查模型状态或输出限制')
      }
    }
    if(!ended||!text.trim())return result('incomplete','未收到完整正文，请检查宿主返回格式')
    return text.trim().replace(/[。！!]/g,'')==='链路畅通'
      ? result('pass','文本链路畅通，已收到预期回复')
      : result('unexpected','模型有响应，但回复与测试要求不符')
  }
  try {
    return await Promise.race([run(),new Promise(resolve=>{
      timer=setTimeout(()=>{resolve(result('timeout','测试超时，请检查宿主连接和模型负载'));controller.abort()},timeoutMs)
    })])
  } catch {
    return result('error','调用失败，请检查宿主授权、模型配置和服务状态')
  } finally { clearTimeout(timer) }
}
