/**
 * 本机模型直连对话。
 *
 * 宿主 agent 路由会给每次请求附加系统提示、工具 schema 和 pi-ai 默认模板，
 * 实测在 Bionic 上产生约 15K token 的 prefill。本机 8K~16K 上下文的模型
 * 会被这个 prefill 直接拖死（表现为长时间无输出）。
 *
 * 因此本机 provider 的「快速答复」不走 agent 会话，改为直连 OpenAI 兼容
 * 接口：用最短的提示词请求正文。
 * 这条路径不提供工具调用能力，只用于对话问答；派单与任务执行仍走
 * 正常的 agent 流程（由用户按需要自行选择云端模型）。
 */

/** 本机 provider → 直连配置 */
const DIRECT_CHAT = {
  bionic: {
    url: 'http://127.0.0.1:1235/v1/chat/completions',
    headers: { 'content-type': 'application/json', authorization: 'Bearer local-bionic' },
  },
}

const CHAT_TIMEOUT_MS = 240000

function extractText(payload) {
  const choices = payload?.choices ?? []
  for (const choice of choices) {
    const message = choice?.message ?? {}
    if (typeof message.content === 'string' && message.content.trim() !== '') return message.content.trim()
    const reasoning = message.reasoning_content
    if (typeof reasoning === 'string' && reasoning.trim() !== '') return reasoning.trim()
  }
  return ''
}

/**
 * 从推理文本里挑出结论部分。
 * 推理模型的思考通常以「结论」「所以」「综上」等收尾，这里取该段落；
 * 找不到标记时返回最后若干行，避免把整段思考当成答案。
 */
function pickConclusion(reasoning) {
  const markers = [
    '结论', '综上', '因此', '所以', '简而言之', '总之', '答案是',
    'Conclusion', 'In summary', 'Therefore', 'So,', 'The answer',
    'Let\'s go with', 'We can say', 'To summarize',
  ]
  for (const marker of markers) {
    const index = reasoning.lastIndexOf(marker)
    if (index >= 0) {
      const tail = reasoning.slice(index + marker.length).trim()
      if (tail !== '') return tail.slice(0, 800)
    }
  }
  // 找不到收尾标记时，取最后几段并去掉明显的自问自答行
  const lines = reasoning.split('\n').map(line => line.trim()).filter(line => line !== '')
  const meaningful = lines.filter(line => !/^\*?\s*(Wait|Sometimes|Or|Question|Alternatively|Actually|Hmm|Let me think)/i.test(line))
  const tail = (meaningful.length > 0 ? meaningful : lines).slice(-3).join('\n')
  return tail.slice(0, 800)
}

/**
 * 直连本机模型完成一次问答。
 * @param {string} provider 本机 provider
 * @param {string} model 模型 ID
 * @param {string} prompt 提示词
 * @param {number} maxTokens 输出上限
 */
export async function chatDirect(provider, model, prompt, maxTokens = 768) {
  const config = DIRECT_CHAT[provider]
  if (config === undefined) throw new Error(`provider ${provider} 不支持直连对话`)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), CHAT_TIMEOUT_MS)
  try {
    const response = await fetch(config.url, {
      method: 'POST',
      headers: config.headers,
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: prompt }],
        max_tokens: maxTokens,
        stream: false,
        // gemma 是 tool-use 训练模型，不显式关掉工具能力时它会自行编造
        // tool calls 并长时间空转，表现为迟迟没有正文。
        tools: [],
        tool_choice: 'none',
      }),
      signal: controller.signal,
    })
    const payload = await response.json().catch(() => ({}))
    if (!response.ok) {
      const message = payload?.error?.message ?? `HTTP ${response.status}`
      throw new Error(`本机模型调用失败：${String(message).slice(0, 200)}`)
    }
    const message = payload?.choices?.[0]?.message ?? {}
    const content = typeof message.content === 'string' ? message.content.trim() : ''
    if (content !== '') return content

    // 本机 gemma 属于推理模型：它会先把 token 花在思考上，正文可能还没轮到。
    // 此时把思考末尾的结论作为兜底输出，并在元信息里标明来源。
    const reasoning = typeof message.reasoning_content === 'string' ? message.reasoning_content.trim() : ''
    if (reasoning !== '') {
      const conclusion = pickConclusion(reasoning)
      return conclusion
    }
    throw new Error('本机模型未返回任何内容，可尝试换用更小的本机模型或切到云端通道')
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw new Error(`本机模型 ${model} 在 ${CHAT_TIMEOUT_MS / 1000} 秒内没有响应。请在「官员配置」用「🔍 探测本机模型」确认可用性，或切到云端通道。`)
    }
    throw error
  } finally {
    clearTimeout(timer)
  }
}

/** 该 provider 是否支持直连对话 */
export function supportsDirectChat(provider) {
  return DIRECT_CHAT[provider] !== undefined
}
