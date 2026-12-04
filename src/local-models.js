/**
 * 本机模型可用性探测。
 *
 * 目的：宿主虽然能枚举出 Bionic 通道的模型，但 LM Studio 兼容服务里的
 * 某些模型可能处于 not-loaded 或加载失败状态。若不探测，插件会把省部
 * 默认指向一个实际无法推理的模型，表现为对话 180 秒超时。
 *
 * 这里做一次轻量健康检查：向宿主已注册的 provider 发一个极短的流式请求，
 * 带上短超时；只有真实拿到首个内容块才认为该模型可用。
 */

// 本机小模型（尤其 12B 视觉模型）首次 prefill 可能超过一分钟，
// 因此探测窗口放宽到 120 秒，并在超时但已见到内容块时视为「可用但慢」。
const PROBE_TIMEOUT_MS = 90000
const PROBE_PROMPT = 'say hi'

/**
 * 从流式块里取出文本内容。
 * 宿主的 StreamChunk 形如 { type: 'text-delta', index, text }，
 * 也可能直接给字符串或 content 数组，这里都兼容。
 */
function extractChunkText(chunk) {
  if (chunk === null || chunk === undefined) return ''
  if (typeof chunk === 'string') return chunk.trim()
  if (chunk.type === 'text-delta' && typeof chunk.text === 'string') return chunk.text.trim()
  const candidates = [
    chunk?.text,
    chunk?.content,
    // 推理模型（如 gemma-4）只输出 reasoning_content，没有 content
    chunk?.reasoning_content,
    chunk?.delta?.text,
    chunk?.delta?.content,
    chunk?.delta?.reasoning_content,
    chunk?.message?.content,
  ]
  for (const item of candidates) {
    if (typeof item === 'string' && item.trim() !== '') return item.trim()
    if (Array.isArray(item)) {
      const joined = item.map(block => (typeof block === 'string' ? block : block?.text ?? '')).join('').trim()
      if (joined !== '') return joined
    }
  }
  return ''
}

/** 对单个模型做一次最小推理探测。 */
export async function probeOneViaHost(llm, provider, model) {
  const started = Date.now()
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS)
    try {
      const stream = llm.stream({
        provider,
        model,
        // 宿主的 RequestMessage.content 必须是 ContentBlock[]，不是裸字符串。
        messages: [{ role: 'user', content: [{ type: 'text', text: PROBE_PROMPT }] }],
        // 推理模型会把 token 花在 reasoning 上，maxTokens 太小会导致正文一个字都吐不出来。
        maxTokens: 64,
        stream: true,
        // 探测时关闭推理：推理模型会先花大量 token 思考，容易在探测窗口内一个字都吐不出来。
        reasoningEffort: provider === 'bionic' ? 'off' : 'disabled',
        signal: controller.signal,
      })
      const seen = new Set()
      const failures = []
      let gotText = false
      for await (const chunk of stream) {
        seen.add(chunk?.type ?? typeof chunk)
        if (chunk?.type === 'finish') {
          const reason = chunk?.reason
          if (reason !== null && typeof reason === 'object') {
            const failure = reason.failure
            failures.push(failure?.message ?? failure?.code ?? reason.kind ?? 'unknown')
          } else if (reason !== undefined) {
            failures.push(String(reason))
          }
        }
        const text = extractChunkText(chunk)
        if (text !== '') {
          gotText = true
          return { provider, model, ok: true, ms: Date.now() - started, sample: text.slice(0, 80) }
        }
      }
      return {
        provider, model, ok: false, ms: Date.now() - started,
        reason: failures.length > 0
          ? `不可用：${failures.join('；')}`
          : `空回复（块类型：${[...seen].join(',') || '无'}）`,
      }
    } finally {
      clearTimeout(timer)
    }
  } catch (error) {
    const reason = String(error?.message ?? error).slice(0, 200)
    return { provider, model, ok: false, ms: Date.now() - started, reason }
  }
}

// 探测结果缓存：本机推理很慢，短时间内重复探测没有意义。
const PROBE_CACHE_TTL_MS = 60000
const probeCache = new Map()

/**
 * 探测指定 provider 下的模型可用性。
 * 结果会缓存 60 秒，避免反复压本机引擎。
 * @param {object} llm 宿主的 llm 服务
 * @param {string[]} models 待探测的模型 ID
 * @param {string} provider 目标 provider
 * @param {boolean} force 跳过缓存强制重测
 */
export async function probeLocalModels(llm, provider, models, force = false) {
  if (llm === undefined || llm === null) return []
  const key = `${provider}::${models.join(',')}`
  const cached = probeCache.get(key)
  if (!force && cached !== undefined && Date.now() - cached.at < PROBE_CACHE_TTL_MS) {
    return cached.results
  }
  const results = []
  for (const model of models) {
    results.push(await probeOneViaHost(llm, provider, model))
  }
  probeCache.set(key, { at: Date.now(), results })
  return results
}
