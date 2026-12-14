/**
 * 朝会执行器 - 让「一道旨」真的走完三省六部流程
 *
 * 与竞品 court.mjs 的区别：
 *   竞品依赖外部 CLI（Claude Code / Codex）作为群臣，需要用户先装工具、配凭据
 *   本执行器优先用 **DSH 宿主模型**当群臣（adapter: 'dsh'），
 *   没有外部 CLI 也能跑通完整链路；用户装了外部工具时可切换为异家互审。
 *
 * 流程（与设计一致）：
 *   中书拟旨 → 门下封驳（异家或失败即关闭）→ 六部按依赖并行 → 御史巡查 → 门下复核 → 待批红
 *
 * 三种朝制：
 *   express 急递  —— 跳过拟旨/封驳/复核，直派一个部（1 次调用起）
 *   standard 常朝 —— 完整流程，御史做确定式巡查（产出在不在、回奏空不空）
 *   grand 大朝会  —— 御史逐件调模型细看
 */
import fs from 'node:fs'
import path from 'node:path'
import { runDshAgent, pickHostModel, pickFromModels, listHostModels, dshAgent, ensureHostAgent, workspaceTools } from './host-agent.mjs'
import { runAgent } from './adapters.mjs'
import { draftPrompt, reviewPrompt, taskPrompt, recheckPrompt, inspectPrompt, extractJson } from './prompts.mjs'
import { tr, roleTitle, langOf, voiced } from './i18n.mjs'
import { regimeOf, powerOf } from './regime.mjs'


const HANDOFF_BUDGET = 3
const pad = number => String(number).padStart(2, '0')
const clampInt = (value, min, max, fallback) => {
  const number = Number(value)
  return Number.isFinite(number) ? Math.max(min, Math.min(max, Math.round(number))) : fallback
}

/** 一个岗位实际由谁办 */
export function holderFor(roleId, { agents, roles, rules, ctx }) {
  const role = roles[roleId] ?? {}
  const agent = agents.find(item => item.id === role.agentId) ?? null
  const fallback = agents.find(item => item.id === rules.fallbackAgentId && item.enabled !== false) ?? null

  // 优先：岗位显式指定
  if (agent && agent.enabled !== false) return { agent, deputy: false }
  // 其次：丞相模式的代办
  if (rules.autonomous === true && fallback) return { agent: fallback, deputy: true }
  // 再次：任一可用的 DSH 自适配器（宿主模型，永远在）
  const host = agents.find(item => item.adapter === 'dsh' && item.enabled !== false)
  if (host) return { agent: host, deputy: true }
  return { agent: null, deputy: false }
}

/** 调一个 agent（DSH 自适配器走宿主，CLI 走子进程） */
async function callAgent(ctx, agent, prompt, options = {}) {
  if (!agent) return { ok: false, output: '', error: '没有可用群臣' }
  if (agent.adapter === 'dsh') {
    const opts = { ...options }
    // 传了 workspace 就给它配一套工作目录工具：这是 autonomous 自愈能真正改文件的关键
    if (opts.workspace) opts.tools = workspaceTools(opts.workspace, { readOnly: opts.readOnly === true })
    delete opts.readOnly
    return runDshAgent(ctx, agent, prompt, opts)
  }
  return runAgent(agent, prompt, options)
}

/** 要 JSON 的调用：解析不了就重申格式再问一次 */
async function callJson(ctx, agent, prompt, validate, options = {}) {
  let result = await callAgent(ctx, agent, prompt, options)
  if (!result.ok) return { result, parsed: null }
  let parsed = validate(extractJson(result.output))
  if (parsed) return { result, parsed }
  // 解析失败：把原始输出挂到 edict，便于界面与接口定位
  result.rawOutput = String(result.output ?? '').slice(0, 4000)
  if (options.onRawOutput) options.onRawOutput(result.rawOutput)

  const reminder = options.locale?.startsWith('en')
    ? '\n\nIMPORTANT: Reply with ONLY valid JSON. No prose, no markdown fences.'
    : '\n\n重要：只输出合法 JSON，不要任何解释文字或 markdown 围栏。'
  result = await callAgent(ctx, agent, prompt + reminder, options)
  if (!result.ok) return { result, parsed: null }
  return { result, parsed: validate(extractJson(result.output)) }
}

const validatePlan = plan => (plan && Array.isArray(plan.steps) ? plan : null)

const validateVerdict = value => {
  if (!value || typeof value !== 'object') return null
  const raw = String(value.verdict ?? '').trim().toLowerCase()
  const verdict = ['reject', 'rejected', 'veto', 'impeach', '驳回', '封驳', '不通过', '弹劾'].includes(raw)
    ? 'reject'
    : ['approve', 'approved', 'pass', 'passed', '准奏', '通过', '达标', '无误'].includes(raw)
      ? 'approve'
      : raw
  if (verdict !== 'approve' && verdict !== 'reject') return null
  return {
    ...value,
    verdict,
    issues: (Array.isArray(value.issues) ? value.issues : Array.isArray(value.findings) ? value.findings : []).map(String).filter(Boolean),
    risks: Array.isArray(value.risks) ? value.risks.map(String).filter(Boolean) : [],
  }
}

/**
 * 跑一道奏折的完整朝会。
 * @param {object} runtime
 * @param {string} edictId
 */
export async function runCourt(runtime, edictId) {
  const { ctx, store } = runtime
  const edict = await store.getEdict(edictId)
  if (edict && runtime.agent) edict.usage = runtime.usage
  if (!edict) throw new Error('奏折不存在')

  const locale = edict.locale || 'zh'
  const T = (key, vars) => tr(locale, key, vars)
  const rules = store.state.rules ?? {}
  const roles = store.state.roles ?? {}
  const agents = runtime.agent ? [runtime.agent] : store.state.agents ?? []
  const autonomous = edict.autonomous === true
  const mode = edict.mode || 'standard'
  const maxRounds = clampInt(rules.maxReviewRounds, 1, 5, 2)
  const maxSteps = clampInt(rules.maxSteps, 1, 12, 6)
  const parallel = runtime.agent ? 1 : clampInt(rules.parallel, 1, 4, 2)
  const maxRetries = clampInt(rules.maxRetries, 0, 3, 1)

  let lastRawOutput = ''
  const emit = (type, data = {}) => runtime.emit?.(edict, type, data)
  const stage = (stageId, note) => runtime.setStage?.(edict, stageId, note)
  let pending = Promise.resolve()
  const save = () => {
    const copy = structuredClone(edict)
    pending = pending.then(() => store.saveEdict(copy))
    return pending
  }

  // 确保有一个 DSH 自适配器可用（用宿主模型当群臣，不要求装外部 CLI）
  if (!runtime.agent) await ensureHostAgent(agents, ctx?.get?.('llm'), { preferLocal: true })

  const roleName = roleId => roleTitle(locale, roleId)
  const holder = roleId => holderFor(roleId, { agents, roles, rules, ctx })

  /** 御史确定式巡查：不耗 token。只拦真正的问题，不做过度推断。 */
  function inspectDeterministic(step, output) {
    const findings = []
    const text = String(output || '').trim()
    // 1) 回奏为空 —— 这是硬问题
    if (text === '') findings.push(`${roleName(step.ministry)}回奏为空`)
    // 2) 明确表示未完成 —— 也是硬问题（用明确的否定词判断，不猜测）
    if (text !== '' && /^(无法|未能|未能完成|没有完成|未实现|稍后|暂未)/.test(text)) {
      findings.push(`${roleName(step.ministry)}回奏表明未完成`)
    }
    // 3) 只说「我先…」却没有做完 —— 真实模型常空转这一句，必须调工具补做
    if (text !== '' && /^我先/.test(text) && text.length < 80 && !/[。.；;]\s*$/.test(text.replace(/^我先[^。；\n]*/, ''))) {
      findings.push(`${roleName(step.ministry)}回奏只是开头（「我先…」），未实际调用工具完成，请真正读文件、改文件、跑验证后重奏`)
    }
    // 4) 落盘巡查：有 workspace 且点名了产出文件时，文件必须真实存在；代码类差事还要真的发生了改动
    if (edict.workspace && step.deliverable) {
      try {
        const root = path.resolve(edict.workspace)
        const target = path.isAbsolute(step.deliverable) ? path.resolve(step.deliverable) : path.resolve(root, step.deliverable)
        if (target !== root && !target.startsWith(root + path.sep)) {
          findings.push(`${roleName(step.ministry)}产出路径越界，未落盘到工作目录`)
        } else if (!fs.existsSync(target) || !fs.statSync(target).isFile() || !fs.statSync(target).size || !fs.realpathSync(target).startsWith(fs.realpathSync(root) + path.sep)) {
          findings.push(`${roleName(step.ministry)}产出文件未生成：${step.deliverable}（请真正调用 write_file/edit_file 落盘后重奏）`)
        }
      } catch { findings.push('无法核验产出文件') }
    }
    return findings
  }

  const steps = []
  let plan = null
  let review = null

  try {
    emit('open', { brief: edict.brief, mode, autonomous })
    stage('drafting', mode === 'express' ? '急递直派' : T('stageDraft', { n: 1 }))

    // ---------- 中书拟旨 ----------
    if (mode === 'express') {
      const target = edict.expressMinistry || 'war'
      plan = { summary: edict.brief.slice(0, 300), steps: [], acceptance: edict.criteria ? [edict.criteria] : [] }
      steps.push({
        seq: 1, ministry: target, title: edict.brief.replace(/\s+/g, ' ').slice(0, 60),
        instruction: `${edict.brief}${edict.criteria ? `\n\n验收标准：${edict.criteria}` : ''}`,
        deliverable: runtime.agent ? '成果.md' : '', after: [], status: 'pending', summary: '', depth: 0,
      })
      runtime.message?.(edict, { from: 'shangshu', to: target, kind: 'dispatch', title: '急递', summary: `直派${roleName(target)}` })
    } else {
      const zhongshu = holder('zhongshu')
      if (!zhongshu.agent) throw new Error('没有可用的中书省群臣')
      const ministries = ['war', 'works', 'justice', 'rites', 'revenue', 'personnel']
        .map(id => ({ id, title: roleName(id), duty: '按职责承办' }))

      for (let round = 1; round <= maxRounds; round += 1) {
        stage('drafting', T('stageDraft', { n: round }))
        // 带上上一轮封驳意见，让中书省针对性修正
        const vetoIssues = (edict.vetoes ?? []).flatMap(item => item.issues ?? [])
        const drafted = await callJson(ctx, zhongshu.agent,
          draftPrompt(edict, vetoIssues, { ministries, autonomous, maxSteps, locale }),
          validatePlan, { locale, onRawOutput: (raw) => { lastRawOutput = raw } })
        if (!drafted.result.ok) throw new Error(`中书省拟旨失败：${drafted.result.error ?? '未知原因'}`)
        if (!drafted.parsed) throw new Error('中书省未按约定格式输出 JSON 方案')
        plan = drafted.parsed
        edict.plan = plan
        await save()

        // ---------- 门下封驳 ----------
        stage('reviewing', T('stageReview', { n: round }))
        const menxia = holder('menxia')
        if (!menxia.agent) throw new Error('没有可用的门下省群臣')
        const reviewed = await callJson(ctx, menxia.agent,
          reviewPrompt(edict, JSON.stringify(plan, null, 2), { autonomous, locale }),
          validateVerdict, { locale, onRawOutput: (raw) => { lastRawOutput = raw } })
        if (!reviewed.result.ok) throw new Error(`门下省审议失败：${reviewed.result.error ?? '未知原因'}`)
        if (!reviewed.parsed) throw new Error('门下省未给出可解析的审议结论（失败即关闭）')
        review = reviewed.parsed
        edict.review = review
        await save()

        if (review.verdict === 'reject') {
          edict.vetoes = [...(edict.vetoes ?? []), review]
          runtime.message?.(edict, {
            from: 'menxia', to: 'zhongshu', kind: 'veto', title: `第 ${round} 轮封驳`,
            summary: (review.issues ?? []).join('; ') || '未说明理由',
          })
          if (round >= maxRounds) {
            edict.status = 'review'
            edict.note = '门下省封驳达到上限，停止执行，等待人工裁决'
            await save()
            return edict
          }
          continue
        }
        break
      }
    }

    // ---------- 六部按依赖并行 ----------
    if (!plan) throw new Error('没有可执行的方案')
    const rawSteps = Array.isArray(plan.steps) ? plan.steps : []
    if (rawSteps.length > maxSteps) throw new Error('方案超出步骤上限，请重新拆分')
    for (const [index, item] of rawSteps.entries()) {
      if (item?.after !== undefined && (!Array.isArray(item.after) || item.after.some(n => !Number.isInteger(n) || n < 1 || n > index))) throw new Error('依赖编号必须指向已有前序步骤')
      const ministry = String(item?.ministry ?? '').trim()
      if (!ministry) throw new Error('缺少承办部门')
      steps.push({
        seq: steps.length + 1,
        ministry,
        title: String(item?.title ?? '').slice(0, 120) || '未命名差事',
        instruction: String(item?.instruction ?? '').slice(0, 6000),
        deliverable: String(item?.deliverable ?? '').slice(0, 500),
        after: Array.isArray(item?.after) ? item.after.filter(n => Number.isInteger(n) && n <= index) : (steps.length ? [steps.length] : []),
        status: 'pending',
        summary: '',
        depth: 0,
      })
    }
    if (runtime.agent && steps.some(s => !s.deliverable)) throw new Error('每步必须指定交付文件')
    if (steps.length === 0) throw new Error('方案里没有可执行的差事')

    edict.steps = steps
    await save()

    const running = new Map()
    for (;;) {
      await runtime.checkpoint?.(edict)
      for (const step of steps) {
        if (step.status === 'pending' && step.after.some(n => ['blocked','failed'].includes(steps[n-1].status))) {
          step.status = 'blocked'
          step.summary = '前置任务未完成，暂停交付'
        }
      }
      const ready = steps.filter(item => item.status === 'pending' && !running.has(item.seq)
        && item.after.every(n => steps[n-1].status === 'done'))

      while (running.size < parallel && ready.length) {
        const step = ready.shift()
        const task = (async () => {
          step.status = 'running'
          await save()
          stage('executing', `${roleName(step.ministry)} · ${step.title}`)

          const office = holder(step.ministry)
          if (!office.agent) {
            step.status = 'failed'
            step.summary = `${roleName(step.ministry)}没有可用群臣`
            await save()
            return
          }

          let output = ''
          let lastError = ''
          for (let attempt = 1; attempt <= maxRetries + 1; attempt += 1) {
            await runtime.checkpoint?.(edict)
            const result = await callAgent(ctx, office.agent,
              (runtime.agent ? '在空白隔离目录中工作。只可用文件工具，不可运行命令。必须写入指定文件：' + step.deliverable + '。不能完成须如实说明。\n' : '') + taskPrompt(edict, step, { title: roleName(step.ministry), duty: '' }, { previous: step.after.map(n => ({ ...steps[n-1], roleTitle: roleName(steps[n-1].ministry) })), retryError: attempt > 1 ? lastError : '', autonomous, locale, ministries: [] }),
              { locale, workspace: edict.workspace })
            if (!result.ok) { lastError = result.error ?? '执行失败'; continue }
            output = result.output
            // 确定式巡查
            const findings = inspectDeterministic(step, output)
            if (runtime.evidence) findings.push(...runtime.evidence(edict, step))
            if (findings.length > 0) {
              lastError = findings.join('; ')
              runtime.message?.(edict, {
                from: 'yushi', to: step.ministry, kind: 'impeach', title: step.title, ok: false,
                summary: `御史巡查不通过：${lastError}`,
              })
              continue
            }
            lastError = ''
            break
          }

          step.status = lastError === '' ? 'done' : 'failed'
          step.summary = output.slice(0, 6000) || lastError
          step.agent = office.agent.name
          await save()
          runtime.message?.(edict, {
            from: step.ministry, to: 'shangshu', kind: 'report', title: step.title,
            ok: step.status === 'done', summary: step.summary.slice(0, 300),
          })
          emit('task', { ministry: step.ministry, title: step.title, status: step.status })
        })()
        running.set(step.seq, task)
        task.then(() => running.delete(step.seq), () => running.delete(step.seq))
      }

      if (running.size === 0) {
        const stuck = steps.find(item => item.status === 'pending')
        if (!stuck) break
        throw new Error('依赖未满足，禁止跳过前置任务')
      }
      await Promise.race(running.values())
    }

    await runtime.checkpoint?.(edict)
    // ---------- 门下复核 ----------
    stage('rechecking', T('stageRecheck'))
    const menxia = holder('menxia')
    const summary = steps.map(item => `[${roleName(item.ministry)}] ${item.title}\n${T('memStatus')}: ${item.status}\n${(item.summary || '').slice(0, 800)}`).join('\n\n')
    let recheck = { verdict: 'unknown', issues: [] }
    if (menxia.agent) {
      const checked = await callJson(ctx, menxia.agent,
        recheckPrompt(edict, summary, { acceptance: plan.acceptance ?? [], autonomous, locale }),
        validateVerdict, { locale, workspace: edict.workspace, readOnly: true })
      recheck = checked.parsed ?? { verdict: 'unknown', issues: [T('recheckUnparsable')] }
    }
    await runtime.checkpoint?.(edict)
    edict.recheck = recheck
    await save()

    // ---------- 汇总上奏 ----------
    const succeeded = steps.filter(item => item.status === 'done').length
    const failed = steps.length - succeeded
    edict.result = steps.map(item => `### ${item.seq}. ${roleName(item.ministry)} · ${item.title}\n${item.status === 'done' ? '✓' : '✗'} ${item.summary}`).join('\n\n')
    edict.status = failed === 0 && recheck.verdict === 'approve' ? 'awaiting-approval' : 'review'
    edict.note = edict.status === 'awaiting-approval'
      ? T('noteAwaiting')
      : `${failed} 件差事未通过；${recheck.verdict === 'unknown' ? '复核无结论' : recheck.verdict === 'reject' ? '复核退回' : '需整改'}；${(recheck.issues ?? []).join('; ') || '待人工裁决'}`
    await save()

    runtime.message?.(edict, {
      from: 'shangshu', to: 'emperor', kind: 'memorial', title: T('titleMemorial'),
      ok: edict.status === 'awaiting-approval', summary: `${succeeded} 件成办，${failed} 件受阻；复核：${recheck.verdict}`,
    })
    await save()
    emit('close', { status: edict.status, succeeded, failed, recheck: recheck.verdict })
    return edict
  } catch (error) {
    edict.status = 'failed'
    edict.note = String(error?.message ?? error).slice(0, 500)
    if (error.code === 'HALT') edict.status = 'stopped'
    await save()
    emit('error', { error: edict.note })
    throw error
  }
}

export default { runCourt, holderFor }
