import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  DEFAULT_ROLES, healthOf, initialState, makeTask, readiness, transition, validateRoleConfig,
} from '../../src/domain.js'
import { ProjectStore } from '../../src/store.js'

test('PMP readiness requires charter, scope, acceptance, dates, milestones and owner', () => {
  const project = { objective: '', scope: '', outOfScope: '', acceptance: '', startDate: '', endDate: '', milestones: [], manager: '' }
  const result = readiness(project)
  assert.equal(result.ready, false)
  assert.equal(result.missing.length, 5)
  Object.assign(project, {
    objective: '交付可审计的项目管理闭环', scope: '完成看板与审批流程', outOfScope: '不做财务总账',
    acceptance: '项目可创建、审议、派单并验收', startDate: '2026-01-01', endDate: '2026-12-31',
    milestones: [{ id: 'm1', name: '上线', date: '2026-12-01' }], manager: '项目经理',
  })
  assert.equal(readiness(project).ready, true)
})

test('task state machine requires evidence before review and human acceptance before done', () => {
  const project = { id: 'p1' }
  const task = makeTask({ title: '编制计划', acceptance: '可审阅', department: 'zhongshu' }, 'p1')
  assert.equal(task.status, 'backlog')
  assert.throws(() => transition(project, task, 'working'), /不能从/)
  transition(project, task, 'planned')
  transition(project, task, 'working')
  assert.throws(() => transition(project, task, 'review'), /结果说明并至少登记一项交付物/)
  task.result = '计划已完成'
  task.deliverables = [{ id: 'd1', title: '项目章程', kind: 'document', content: '正文' }]
  transition(project, task, 'review')
  transition(project, task, 'done')
  assert.throws(() => transition(project, task, 'working'), /不可直接回退/)
})

test('health reflects blockers, overdue tasks, high risks and cost pressure', () => {
  const base = { status: 'active', budget: 100, actualCost: 0, risks: [] }
  const healthy = healthOf(base, [])
  assert.equal(healthy.health, 'healthy')
  const overdue = healthOf(base, [{ status: 'working', dueDate: '2020-01-01', blocked: null }])
  assert.equal(overdue.health, 'warning')
  const blocked = healthOf(base, [{ status: 'working', dueDate: '', blocked: { reason: '等待客户' } }])
  assert.equal(blocked.health, 'attention')
  const risky = healthOf({ ...base, risks: [{ probability: 5, impact: 4, status: 'open' }] }, [])
  assert.equal(risky.health, 'attention')
})

test('role configuration is validated and defaults cover the chancellor plus eight ministries', () => {
  assert.equal(DEFAULT_ROLES.length, 10)
  const chancellor = DEFAULT_ROLES.find(role => role.id === 'chengxiang')
  assert.ok(chancellor, 'chancellor role must exist')
  assert.match(chancellor.duty, /统管/)
  const patch = validateRoleConfig({ zhongshu: { provider: 'local', model: 'qwen', prompt: 'x', skills: ['pmp-charter', 'bad name', 'pmp-charter'] } })
  assert.equal(patch.zhongshu.provider, 'local')
  assert.deepEqual(patch.zhongshu.skills, ['pmp-charter'])
})

test('project store persists projects and tasks atomically', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sansheng-store-'))
  const file = join(dir, 'state.json')
  const store = new ProjectStore(file)
  await store.mutate(state => {
    state.projects.push({ id: 'p1', title: '测试项目', phase: 'planning', risks: [] })
    state.tasks.push(makeTask({ title: '测试任务' }, 'p1'))
  })
  const saved = JSON.parse(await readFile(file, 'utf8'))
  assert.equal(saved.projects[0].title, '测试项目')
  assert.equal(saved.tasks[0].projectId, 'p1')
  assert.equal(saved.revision, 2)
  assert.equal(initialState().projects.length, 0)
})