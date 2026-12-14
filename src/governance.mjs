import { createHash } from 'node:crypto'
import { realpathSync, readFileSync, statSync, mkdirSync, mkdtempSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { taskById, projectById, clean } from './domain.js'
import { listHostModels, dshAgent } from './engine-b/host-agent.mjs'
import { runCourt } from './engine-b/court-runner.mjs'

const fields = ['title','objective','scope','outOfScope','acceptance','startDate','endDate','manager','plan','milestones','budget','stakeholders']
const snapshot = project => structuredClone(Object.fromEntries(fields.map(key => [key, project[key]])))
export function amend(project, input, update) {
  const before = snapshot(project)
  update(project, input)
  const changed = fields.filter(k => JSON.stringify(before[k]) !== JSON.stringify(project[k]))
  if (!changed.length || (!project.baselines?.length && project.review.status !== 'approved')) return
  const reason = clean(input.changeReason, 2000)
  const impact = clean(input.changeImpact, 4000)
  if (!reason || !impact) throw new Error('修改已批基准须填写变更原因和影响')
  if (!project.baselines?.length) project.baselines = [{ version: 1, data: before, review: project.review }]
  const change = { id: 'baseline-' + Date.now(), title: '项目基准变更', reason, impact, changed, status: 'pending', at: Date.now(), before, after: snapshot(project) }
  project.changes.unshift(change)
  project.review = { status: 'pending' }
  project.phase = 'planning'
  project.history.push({ by: '项目经理', at: change.at, status: 'planning', note: reason + ' · ' + impact })
}
export function recordDecision(project) {
  const approved = project.review.status === 'approved'
  for (const change of project.changes.filter(c => c.changed && c.status === 'pending')) {
    change.status = project.review.status
    change.review = project.review
  }
  if (approved) {
    project.baselines ??= []
    project.baselines.push({ version: project.baselines.length + 1, data: snapshot(project), review: project.review })
  }
}
const digest = value => createHash('sha256').update(value).digest('hex')
export function source(state, taskId, edict) {
  const task = taskById(state, taskId)
  const project = projectById(state, task.projectId)
  if (project.phase !== 'executing' || project.review.status !== 'approved') throw new Error('项目必须先准奏')
  if (task.blocked || ['done','review'].includes(task.status)) throw new Error('工作包已阻塞、已完成或待核')
  if (task.dependencies?.some(id => !state.tasks.some(t => t.projectId === project.id && t.id === id && t.status === 'done'))) throw new Error('前置工作包未完成')
  const baseline = project.baselines?.length || 1
  const taskVersion = digest(JSON.stringify([task.title,task.description,task.acceptance,task.dependencies,task.department]))
  if (edict && (edict.sourceTaskId !== task.id || edict.projectId !== project.id || edict.baseline !== baseline || edict.taskVersion !== taskVersion || task.dispatch?.edictId !== edict.id)) throw new Error('工作包、版本或关联已变化，请重新转办')
  return { task, projectId: project.id, baseline, taskVersion }
}

function artifact(root, name) {
  const file = realpathSync(resolve(root, name))
  if (!file.startsWith(realpathSync(root) + sep)) throw new Error('文件不属于本次工作区')
  const stat = statSync(file)
  if (!stat.isFile() || !stat.size || stat.size > 10_000_000) throw new Error('文件为空、过大或无效')
  return { name, size: stat.size, hash: digest(readFileSync(file)) }
}
export function checkResult(e) {
  if (!e || e.status !== 'awaiting-approval' || e.recheck?.verdict !== 'approve' || (e.mode !== 'express' && e.review?.verdict !== 'approve') || !e.result?.trim() || !e.steps?.length || e.steps.some(s => s.status !== 'done')) throw new Error('没有通过复核的真实结果')
  for (const step of e.steps) {
    const proof = e.artifacts?.find(a => a.seq === step.seq)
    if (!proof || proof.hash !== artifact(e.workspace, proof.name).hash) throw new Error('交付文件缺失或已变更')
  }
}
export function execution({ ctx, store, ledger, root, treasury }) {
  const active = new Map()
  const models = async () => (await listHostModels(ctx.get?.('llm'))).filter(m => m.provider === 'bionic').map(m => m.model)
  async function start(body) {
    const id = clean(body.edictId, 80)
    if (active.has(id)) throw new Error('该奏折正在执行')
    const control = { state: 'running' }
    active.set(id, control)
    try {
      await ledger.ready
      const e = await store.getEdict(id)
      if (!e || !['queued','failed','review','stopped','running'].includes(e.status)) throw new Error('当前状态不允许执行')
      if (!e.criteria?.trim()) throw new Error('请先填写验收标准')
      if (body.confirm !== true || !(await models()).includes(body.model)) throw new Error('需要确认并选择可用的本机模型')
      const validate = () => { if (e.sourceTaskId) source(ledger.snapshot(), e.sourceTaskId, e) }
      validate()
      const base = join(root, 'runs', id)
      mkdirSync(base, { recursive: true, mode: 0o700 })
      e.attempts ??= []
      if (e.workspace && e.status !== 'queued') e.attempts.push({ workspace: e.workspace, status: e.status, steps: e.steps, note: e.note, decision: e.decision })
      Object.assign(e, { model: body.model, workspace: mkdtempSync(join(base, 'run-')), status: 'running', result: '', steps: [], artifacts: [], review: null, recheck: null, decision: null, note: '', vetoes: [] })
      await store.saveEdict(e)
      const usage = { calls: 0, input: 0, output: 0, unknown: 0 }
      const agent = dshAgent({ provider: 'bionic', model: e.model })
      agent.account = data => {
        usage.calls++
        if (!data) usage.unknown++
        usage.input += data?.input || 0
        usage.output += data?.output || 0
        treasury.record({ id: e.workspace + '-' + usage.calls, edictId: id, at: Date.now(), ...data, agentName: e.model, costUsd: null })
      }
      return await runCourt({
        ctx, store, agent, usage,
        setStage(target, stage) { target.stage = stage },
        message(target, message) { target.events = [...(target.events || []), { at: Date.now(), data: message }].slice(-200) },
        async checkpoint() {
          while (control.state === 'paused') await new Promise(resolve => setTimeout(resolve, 200))
          if (control.state === 'stopped') throw Object.assign(new Error('已在步骤边界停止'), { code: 'HALT' })
          validate()
        },
        evidence(target, step) {
          try {
            const proof = artifact(target.workspace, step.deliverable)
            if (target.artifacts.some(a => a.name === proof.name)) return ['不得复用其他步骤的交付文件']
            target.artifacts.push({ seq: step.seq, ...proof })
            return []
          } catch { return ['须生成可核验的非空交付文件'] }
        }
      }, id)
    } finally { active.delete(id) }
  }
  function control(id, state) {
    const item = active.get(id)
    if (!item || item.state === 'stopped' || !['paused','running','stopped'].includes(state)) throw new Error('任务未运行或操作不支持')
    item.state = state
  }
  return { start, control, models, active }
}
