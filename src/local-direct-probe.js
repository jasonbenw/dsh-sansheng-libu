/**
 * 本机模型直连探测。
 *
 * 背景：宿主 llm 路由在请求里会附带系统提示、工具 schema 和 pi-ai 默认模板，
 * 实测在 Bionic 上产生约 15K token 的 prefill。本机 8K~16K 上下文的
 * 视觉模型扛不住，表现为「30~90 秒没有任何输出」。
 *
 * 探测只需要确认「模型能不能出字」，所以这里绕开宿主路由，
 * 直接按 OpenAI 兼容协议向本机服务发一个最小请求：
 *   - 一条 user 消息
 *   - 不带 tools
 *   - 极短的 max_tokens
 * 这样 prefill 只有几十 token，能在几秒内得到结论。
 */

/** 本机 provider → 直连探测配置 */
const DIRECT_PROBES = {
  bionic: {
    url: 'http://127.0.0.1:1235/v1/chat/completions',
    headers: { 'content-type': 'application/json', authorization: 'Bearer local-bionic' },
  },
}

const DIRECT_TIMEOUT_MS = 45000

/** 从 OpenAI 兼容响应里取文本（同时兼容只给 reasoning_content 的推理模型）。 */
function extractDirectText(payload) {
  const choices = payload?.choices ?? []
  for (const choice of choices) {
    const message = choice?.message ?? {}
    if (typeof message.content === 'string' && message.content.trim() !== '') return message.content.trim()
    const reasoning = message.reasoning_content
    if (typeof reasoning === 'string' && reasoning.trim() !== '') return reasoning.trim()
    const delta = choice?.delta ?? {}
    if (typeof delta.content === 'string' && delta.content.trim() !== '') return delta.content.trim()
    if (typeof delta.reasoning_content === 'string' && delta.reasoning_content.trim() !== '') return delta.reasoning_content.trim()
  }
  return ''
}

/**
 * 直连本机服务探测一个模型。
 * @returns {Promise<{ok: boolean, ms: number, sample?: string, reason?: string}>}
 */
export async function probeDirect(provider, model) {
  const config = DIRECT_PROBES[provider]
  if (config === undefined) return { provider, model, ok: false, ms: 0, reason: '该 provider 不支持直连探测' }
  const started = Date.now()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), DIRECT_TIMEOUT_MS)
  try {
    const response = await fetch(config.url, {
      method: 'POST',
      headers: config.headers,
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: 'say hi' }],
        max_tokens: 16,
        stream: false,
        // gemma 是 tool-use 训练模型，不显式关掉工具能力时它会自行编造
        // tool calls 并长时间空转，表现为探测/对话迟迟没有正文。
        tools: [],
        tool_choice: 'none',
      }),
      signal: controller.signal,
    })
    const payload = await response.json().catch(() => ({}))
    if (!response.ok) {
      const message = payload?.error?.message ?? `HTTP ${response.status}`
      return { provider, model, ok: false, ms: Date.now() - started, reason: `不可用：${String(message).slice(0, 180)}` }
    }
    const text = extractDirectText(payload)
    if (text === '') return { provider, model, ok: false, ms: Date.now() - started, reason: '空回复（模型未产出任何内容）' }
    return { provider, model, ok: true, ms: Date.now() - started, sample: text.slice(0, 80) }
  } catch (error) {
    const reason = error?.name === 'AbortError'
      ? `不可用：${DIRECT_TIMEOUT_MS / 1000} 秒内无响应`
      : `不可用：${String(error?.message ?? error).slice(0, 180)}`
    return { provider, model, ok: false, ms: Date.now() - started, reason }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * 优先走直连探测；直连不可用时回落到宿主路由探测。
 */
export async function probeModel(llm, provider, model) {
  const direct = await probeDirect(provider, model)
  if (direct.ok) return direct
  // 直连失败不一定是模型不可用（可能端口变了），再试一次宿主路由
  const { probeOneViaHost } = await import('./local-models.js')
  const viaHost = await probeOneViaHost(llm, provider, model)
  if (viaHost.ok) return { ...viaHost, note: '直连失败，经宿主路由成功' }
  return { provider, model, ...direct, note: viaHost.reason }
}
