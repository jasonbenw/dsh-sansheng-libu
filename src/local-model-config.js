/**
 * 本机模型加载配置管理。
 *
 * Bionic（LM Studio 兼容服务）默认按 `autoFitMinContextLength` 给模型分配
 * 极大上下文（本机实测 120K），导致：
 *   - 引擎按 32K 上下文预留内存，触发 `Prefill throttled ... usage 7.48GB`，
 *     请求反复驱逐重试，表现为长时间无输出；
 *   - `parallel` 被压到 1，多个请求互相排队。
 *
 * 用 `/api/v1/models/load` 以较小的 `context_length` 重新加载后，
 * 实测上下文降到 8192 后引擎自动把 parallel 提到 4，推理从 70 秒以上
 * 降到 3.5 秒。
 *
 * 这里把这套「卸载 → 以目标上下文重新加载」做成插件能力：
 * 插件启动或用户点「优化本机模型」时调用一次。
 */

/** 目标上下文长度：8K 足够本机议事使用，同时把内存需求压到可控范围。 */
export const TARGET_CONTEXT_LENGTH = 8192

const LOAD_URL = 'http://127.0.0.1:1235/api/v1/models/load'
const UNLOAD_URL = 'http://127.0.0.1:1235/api/v1/models/unload'
const MODELS_URL = 'http://127.0.0.1:1235/api/v1/models'
const TIMEOUT_MS = 180000

async function request(url, options = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const response = await fetch(url, {
      ...options,
      headers: { 'content-type': 'application/json', ...(options.headers ?? {}) },
      signal: controller.signal,
    })
    const payload = await response.json().catch(() => ({}))
    return { ok: response.ok, status: response.status, payload }
  } finally {
    clearTimeout(timer)
  }
}

/** 读取当前已加载的本机模型实例及其运行配置。 */
export async function readLoadedInstances() {
  const result = await request(MODELS_URL)
  if (!result.ok) return []
  const rows = []
  for (const model of result.payload?.models ?? []) {
    for (const instance of model.loaded_instances ?? []) {
      rows.push({
        id: instance.id,
        key: model.key,
        config: instance.config ?? {},
        reasoning: model.capabilities?.reasoning ?? null,
      })
    }
  }
  return rows
}

/**
 * 把指定的本机模型以目标上下文重新加载。
 * @param {string} modelKey 例如 google/gemma-4-12b
 * @param {number} contextLength 目标上下文长度
 */
export async function reloadWithContext(modelKey, contextLength = TARGET_CONTEXT_LENGTH) {
  const instances = await readLoadedInstances()
  const target = instances.find(row => row.key === modelKey || row.id === modelKey)
  if (target === undefined) {
    return { ok: false, reason: `本机没有已加载的模型 ${modelKey}`, changed: false }
  }
  const current = Number(target.config?.context_length ?? 0)
  if (current === contextLength) {
    return { ok: true, changed: false, contextLength: current, parallel: target.config?.parallel ?? 1, reason: '上下文已是目标值' }
  }

  const unload = await request(UNLOAD_URL, {
    method: 'POST',
    body: JSON.stringify({ instance_id: target.id }),
  })
  if (!unload.ok) {
    return { ok: false, changed: false, reason: `卸载失败：${unload.payload?.error?.message ?? unload.status}` }
  }
  // 等待引擎释放显存
  await new Promise(resolve => setTimeout(resolve, 3000))

  const load = await request(LOAD_URL, {
    method: 'POST',
    body: JSON.stringify({ model: modelKey, context_length: contextLength }),
  })
  if (!load.ok) {
    return { ok: false, changed: false, reason: `重新加载失败：${load.payload?.error?.message ?? load.status}` }
  }
  const after = await readLoadedInstances()
  const refreshed = after.find(row => row.key === modelKey || row.id === modelKey)
  return {
    ok: true,
    changed: true,
    contextLength: refreshed?.config?.context_length ?? contextLength,
    parallel: refreshed?.config?.parallel ?? 1,
    previousContextLength: current,
  }
}

/**
 * 对所有已加载的本机 LLM 应用目标上下文。
 * @returns {Promise<{ok: boolean, results: object[]}>}
 */
export async function optimizeLocalModels(contextLength = TARGET_CONTEXT_LENGTH) {
  const instances = await readLoadedInstances()
  const results = []
  for (const instance of instances) {
    if (String(instance.key ?? '').includes('embedding')) continue
    const result = await reloadWithContext(instance.key, contextLength)
    results.push({ model: instance.key, ...result })
  }
  return { ok: results.every(row => row.ok), results }
}
