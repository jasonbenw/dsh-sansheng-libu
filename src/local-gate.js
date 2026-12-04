/**
 * 本机模型串行闸门。
 *
 * Bionic（oMLX）默认 `parallel: 1`、`max_concurrent_requests: 1`，
 * 本机推理一旦排队就会互相堵塞：探测请求把对话请求堵在后面，
 * 表现就是「模型未在 N 秒内返回回复」。
 *
 * 这里用一个进程内互斥队列，把所有本机推理串行化：
 * 探测、对话、派单共用同一条通道，永远只有一个在跑。
 */

const DEFAULT_IDLE_MS = 250
// 请求超时后，本机引擎仍会继续收尾，这里留一段冷却再放行下一个请求。
const COOLDOWN_MS = 20000

class SerialGate {
  constructor(idleMs = DEFAULT_IDLE_MS) {
    this.idleMs = idleMs
    this.tail = Promise.resolve()
    this.running = false
    this.waiters = 0
  }

  /** 排到队尾执行 fn，返回 fn 的结果。 */
  async run(fn) {
    this.waiters += 1
    const previous = this.tail
    let release
    this.tail = new Promise(resolve => { release = resolve })
    await previous
    this.waiters -= 1
    this.running = true
    try {
      return await fn()
    } finally {
      this.running = false
      release()
    }
  }

  /**
   * 占用闸门并执行 fn；仅当 fn 抛错（多为超时）时才额外冷却。
   *
   * 为什么需要冷却：请求超时只中断了客户端等待，Bionic（parallel: 1）
   * 侧的推理仍会继续跑完。如果立刻放行下一个请求，它会在服务端排队，
   * 表现为「后面的请求全部超时」。冷却期让引擎有机会把上一个请求收尾。
   * 正常完成的请求无需冷却，否则会白白拖慢用户的下一次提问。
   */
  async runWithCooldown(fn, cooldownMs = COOLDOWN_MS) {
    try {
      return await this.run(fn)
    } catch (error) {
      await new Promise(resolve => setTimeout(resolve, cooldownMs))
      throw error
    }
  }

  /** 队列空闲后稍等一小段时间再放行下一个，避免引擎刚结束就收到新请求。 */
  async settle() {
    await new Promise(resolve => setTimeout(resolve, this.idleMs))
  }
}

/** 本机 provider 名称集合：这些通道共用本机引擎，必须串行。 */
const LOCAL_PROVIDERS = new Set(['bionic'])

export function isLocalProvider(provider) {
  return LOCAL_PROVIDERS.has(String(provider ?? '').toLowerCase())
}

/** 创建串行闸门。 */
export function createLocalGate() {
  return new SerialGate()
}

/**
 * 如果是本机 provider，排队执行；否则直接执行。
 * @param {SerialGate} gate 串行闸门
 * @param {string} provider 目标 provider
 * @param {Function} fn 要执行的推理任务
 */
export async function withLocalGate(gate, provider, fn, options = {}) {
  if (!isLocalProvider(provider)) return fn()
  const cooldown = options.cooldownMs ?? COOLDOWN_MS
  const result = await gate.runWithCooldown(fn, cooldown)
  await gate.settle()
  return result
}
