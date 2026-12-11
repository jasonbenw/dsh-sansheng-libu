/**
 * 丞相府 (Chancellor) - 移植自竞品 chancellor.mjs
 * Router–Worker 编排：接活、拆单、分拣、排队、派发、汇总
 * 全部是纯函数，不耗 token。
 */

// 急件识别
const URGENT = /紧急|加急|十万火急|立刻|马上|尽快|线上故障|线上问题|事故|urgent|asap|hotfix|\bp0\b|outage|production (bug|issue|down)|right now/i
// 不急
const LOW = /不急|有空再|闲时|低优先|顺手|whenever|low priority|no rush|nice to have/i

// 清单项识别：1. / 1、/ 1) /（1）/ ① / - / * / • / [ ] / 第一、
const ITEM = /^\s{0,3}(?:(?:\d{1,2}|[一二三四五六七八九十]{1,3})\s*[.、)）:：](?!\d)|[（(]\s*(?:\d{1,2}|[一二三四五六七八九十]{1,3})\s*[)）]|[①②③④⑤⑥⑦⑧⑨⑩⑪⑫]|[-*•·]\s|\[[ xX]?\]\s?)\s*(.*)$/

export const MAX_BATCH = 12

/**
 * 把一段话拆成几件互不相干的差事。
 * 只认「清单」这一种写法（编号、短横、圆点、复选框），至少两条才拆；
 * 清单前面的话当作共同背景，拼到每一条前面。
 */
export function splitRequests(text, { max = MAX_BATCH } = {}) {
  const source = String(text || '').replace(/\r\n?/g, '\n').trim()
  if (!source) return []
  const lines = source.split('\n')
  const preamble = []
  const items = []
  let fenced = false
  for (const line of lines) {
    if (/^\s*```/.test(line)) fenced = !fenced
    const match = fenced ? null : ITEM.exec(line)
    if (match && match[1].trim()) items.push([match[1].trim()])
    else if (items.length) items[items.length - 1].push(line)
    else preamble.push(line)
  }
  if (items.length < 2) return [source]
  const context = preamble.join('\n').trim()
  if (context.length > 400) return [source]
  const out = items.map(parts => parts.join('\n').trim()).filter(Boolean)
  if (out.every(item => item.length < 4)) return [source]
  const merged = out.length > max ? [...out.slice(0, max - 1), out.slice(max - 1).join('\n')] : out
  return merged.map(item => (context ? `${context}\n${item}` : item))
}

/** 急不急：2 急件 / 1 平常 / 0 不急 */
export function priorityOf(brief, given) {
  if (given === 'high' || given === 2) return 2
  if (given === 'low' || given === 0) return 0
  if (given === 'normal' || given === 1) return 1
  const text = String(brief || '')
  if (URGENT.test(text)) return 2
  if (LOW.test(text)) return 0
  return 1
}

// 朝制越轻越先办（短作业优先：总等待时间最短）
const WEIGHT = { express: 0, standard: 1, grand: 2 }

/**
 * 分拣一条需求：走哪种朝制、急递归哪个部、急不急。
 */
export function triage(brief, { chooseMode, routeMinistry, requested = 'auto', workflow = [], priority } = {}) {
  const chosen = chooseMode(requested, brief, workflow)
  return {
    mode: chosen.mode,
    reason: chosen.reason,
    ministry: chosen.mode === 'express' ? routeMinistry(brief) : '',
    priority: priorityOf(brief, priority),
  }
}

/** 候旨队列的次序：急件优先，同样急的短活优先，再按先来后到 */
export function orderQueue(queue) {
  return [...queue].sort((a, b) => (b.priority - a.priority)
    || ((WEIGHT[a.mode] ?? 1) - (WEIGHT[b.mode] ?? 1))
    || (a.at - b.at)
    || String(a.id).localeCompare(String(b.id)))
}

/**
 * 挑下一条能放行的：按次序找第一条不被挡住的。
 * blocked(entry) 返回真表示此刻放不了（如它要改的目录正有一道没隔离的旨在办）。
 */
export function pickNext(queue, blocked = () => false) {
  return orderQueue(queue.filter(entry => entry.state === 'waiting')).find(entry => !blocked(entry)) || null
}

/**
 * 丞相的汇总：只列要人出手的事，其余给个数。
 */
export function digest(edicts, queue = [], { now = Date.now(), activeIds = [] } = {}) {
  const active = new Set(activeIds)
  const dayStart = new Date(now)
  dayStart.setHours(0, 0, 0, 0)
  const needsYou = []
  let doneToday = 0
  let failedToday = 0
  for (const item of edicts || []) {
    const today = (item.updatedAt || item.createdAt || 0) >= dayStart.getTime()
    if (item.status === 'awaiting-approval') needsYou.push({ id: item.id, brief: item.brief, kind: 'approve', note: item.note || '' })
    else if (item.status === 'awaiting-input') needsYou.push({ id: item.id, brief: item.brief, kind: 'input', note: item.note || '' })
    else if (item.status === 'failed' && !item.redoneAs && !active.has(item.id)) {
      if (item.interrupted) needsYou.push({ id: item.id, brief: item.brief, kind: 'interrupted', note: item.note || '' })
      else if (today) needsYou.push({ id: item.id, brief: item.brief, kind: 'failed', note: item.note || '' })
      if (today) failedToday += 1
    } else if (item.status === 'done' && today) doneToday += 1
  }
  for (const entry of queue || []) {
    if (entry.state === 'refused') needsYou.push({ id: entry.id, brief: entry.brief, kind: 'refused', note: entry.error || '' })
  }
  return {
    needsYou,
    running: active.size,
    queued: (queue || []).filter(entry => entry.state === 'waiting').length,
    doneToday,
    failedToday,
  }
}

/**
 * 丞相府实例：持有队列状态，提供派发与放行接口。
 */
export function createChancellor(store) {
  const queue = []

  function load() {
    if (!store?.state) return
    const saved = store.state.queue
    if (Array.isArray(saved)) queue.splice(0, queue.length, ...saved)
  }

  function persist() {
    if (!store?.state) return
    store.state.queue = [...queue]
  }

  function enqueue(entry) {
    const item = {
      id: entry.id,
      brief: entry.brief || '',
      mode: entry.mode || 'standard',
      priority: entry.priority ?? 1,
      state: 'waiting',
      at: Date.now(),
      ...entry,
    }
    queue.push(item)
    persist()
    return item
  }

  function release(blocked = () => false) {
    const next = pickNext(queue, blocked)
    if (!next) return null
    next.state = 'released'
    next.releasedAt = Date.now()
    persist()
    return next
  }

  function withdraw(id) {
    const item = queue.find(entry => entry.id === id)
    if (!item) return false
    item.state = 'withdrawn'
    persist()
    return true
  }

  function bump(id) {
    const item = queue.find(entry => entry.id === id)
    if (!item) return false
    const index = queue.indexOf(item)
    queue.splice(index, 1)
    item.priority = 2
    item.at = Date.now()
    queue.unshift(item)
    persist()
    return true
  }

  function list() {
    return orderQueue(queue)
  }

  function clear() {
    queue.splice(0, queue.length)
    persist()
  }

  load()

  return { enqueue, release, withdraw, bump, list, clear, load, persist }
}

/**
 * 派发一批需求：拆单 → 分拣 → 排队。
 */
export async function runChancellor(brief, { store, chooseMode, routeMinistry, max = MAX_BATCH } = {}) {
  const chancellor = createChancellor(store)
  const requests = splitRequests(brief, { max })
  const accepted = []
  for (const request of requests) {
    const triageResult = triage(request, { chooseMode, routeMinistry })
    const edictId = `edict-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    accepted.push(chancellor.enqueue({
      id: edictId,
      brief: request,
      mode: triageResult.mode,
      ministry: triageResult.ministry,
      priority: triageResult.priority,
      reason: triageResult.reason,
    }))
  }
  return { chancellor, accepted, count: accepted.length }
}

export default { splitRequests, priorityOf, triage, orderQueue, pickNext, digest, createChancellor, runChancellor, MAX_BATCH }
