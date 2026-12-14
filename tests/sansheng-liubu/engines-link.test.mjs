// 双引擎联动与测试样例测试
// 覆盖：样例库 API、一键下旨、工作包→奏折、编码产出→交付物
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const tempHome = await mkdtemp(join(tmpdir(), 'sansheng-link-test-'))
process.env.DSH_HOME = tempHome

const { apply } = await import('../../index.js')
const EngineB = await import('../../src/engine-b/index.mjs')

function createHarness() {
  const routes = []
  const skills = []
  const tools = []
  const registry = {
    webServer: { register: (route) => { routes.push(route); return () => {} } },
    skills: { register: (skill) => { skills.push(skill); return () => {} } },
    tools: { register: (tool) => { tools.push(tool); return () => {} } },
    systemPrompt: { section: () => () => {} },
    agents: { on: () => () => {} },
    agentPresets: {},
    agentDefaultModel: {},
  }
  const ctx = {
    ...registry,
    get: (name) => registry[name],
    effect: (fn) => { const dispose = fn(); return dispose },
    inject: (deps, fn) => {
      const scoped = { ...registry }
      const first = registry[deps[0]]
      if (first && typeof first.on === 'function' && typeof scoped.on !== 'function') {
        scoped.on = (...args) => first.on(...args)
      }
      return fn(scoped)
    },
  }
  return { ctx, routes, skills, tools }
}

function createRes() {
  const chunks = []
  return {
    statusCode: 200,
    headers: {},
    writeHead(status, headers) { this.statusCode = status; this.headers = headers || {}; return this },
    end(payload) { if (payload !== undefined) chunks.push(String(payload)); this.body = chunks.join('') },
    write(chunk) { chunks.push(String(chunk)) },
  }
}

async function callApi(harness, method, pathname, body) {
  const route = harness.routes.find(item => item.kind === 'prefix')
  const res = createRes()
  const req = {
    method,
    url: pathname,
    headers: { 'content-type': 'application/json' },
    async *[Symbol.asyncIterator]() {
      if (body !== undefined) yield Buffer.from(JSON.stringify(body))
    },
  }
  await route.handler(req, res)
  return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : null }
}

test('样例库：结构完整且可直接下旨', async (t) => {
  await t.test('每个样例必备字段齐全', () => {
    assert.ok(EngineB.SAMPLES.length >= 5, '至少 5 个样例')
    for (const sample of EngineB.SAMPLES) {
      assert.ok(sample.id, 'id')
      assert.ok(sample.name, 'name')
      assert.ok(sample.category, 'category')
      assert.ok(sample.icon, 'icon')
      assert.ok(sample.brief, 'brief')
      assert.ok(sample.criteria, 'criteria')
      assert.ok(Array.isArray(sample.steps) && sample.steps.length > 0, 'steps 非空')
      for (const step of sample.steps) {
        assert.ok(step.role, 'step.role')
        assert.ok(step.label, 'step.label')
      }
      assert.ok(sample.expected, 'expected')
      assert.ok(sample.note, 'note')
    }
  })
  await t.test('样例 id 唯一', () => {
    const ids = EngineB.SAMPLES.map(s => s.id)
    assert.equal(new Set(ids).size, ids.length)
  })
  await t.test('按分类分组可用', () => {
    const groups = EngineB.samplesByCategory()
    assert.ok(groups.length > 0)
    const total = groups.reduce((sum, g) => sum + g.items.length, 0)
    assert.equal(total, EngineB.SAMPLES.length)
  })
  await t.test('sampleById 能查到', () => {
    const first = EngineB.SAMPLES[0]
    assert.equal(EngineB.sampleById(first.id)?.id, first.id)
    assert.equal(EngineB.sampleById('not-exist'), null)
  })
  await t.test('覆盖多种模式', () => {
    const modes = new Set(EngineB.SAMPLES.map(s => s.mode))
    assert.ok(modes.has('standard'), '含常朝样例')
    assert.ok(modes.has('express'), '含急递样例')
  })
})

test('联动：工作包 ↔ 奏折', async (t) => {
  const harness = createHarness()
  apply(harness.ctx)

  // 先建项目与工作包
  const projectRes = await callApi(harness, 'POST', '/sansheng-api/project/create', {
    title: '联动测试项目', objective: '验证完整的编码交付流程', scope: '实现并测试登录异常流程', outOfScope: '不做',
    acceptance: '登录成功并能处理错误', milestones:[{name:'联调',date:'2026-06-01'}],plan:'完成需求确认、开发、测试、联调和交付，并记录风险与验收结论。', startDate: '2026-01-01', endDate: '2026-12-31', manager: '项目经理',
  })
  assert.equal(projectRes.body.ok, true)
  const projectId = projectRes.body.result.id

  const taskRes = await callApi(harness, 'POST', '/sansheng-api/task/create', {
    projectId, title: '修登录接口 500', description: '定位并修复',
    acceptance: '错误不再复现', department: 'bingbu', domain: '整合', priority: 'high',
  })
  assert.equal(taskRes.body.ok, true)
  const taskId = taskRes.body.result.id

  const post=async(path,data)=> (await callApi(harness,'POST','/sansheng-api/'+path,data)).body
  assert.equal((await post('libu/from-task',{taskId})).ok,false)
  assert.equal((await post('project/review',{id:projectId,decision:'approve'})).ok,true)
  await t.test('工作包 → 奏折', async () => {
    const res = await callApi(harness, 'POST', '/sansheng-api/libu/from-task', {
      taskId, mode:'express', criteria: '错误不再复现',
    })
    assert.equal(res.body.ok, true)
    assert.ok(res.body.edict.id.startsWith('edict-'))
    assert.match(res.body.edict.brief, /修登录接口 500\n定位并修复/)
    assert.equal(res.body.edict.criteria, '错误不再复现')
    assert.equal(res.body.edict.sourceTaskId, taskId)
  })

  await t.test('工作包记录了关联奏折', async () => {
    const state = await callApi(harness, 'GET', '/sansheng-api/state')
    const task = state.body.state.tasks.find(item => item.id === taskId)
    assert.ok(task, '工作包仍在')
    assert.equal(task.dispatch.edictId.startsWith('edict-'), true)
    assert.ok(task.history.some(entry => String(entry.note).includes('转为编码编排')))
  })

  await t.test('编码产出 → PMP 交付物', async () => {
    const edicts = await callApi(harness, 'GET', '/sansheng-api/libu/edicts')
    const edict = edicts.body.edicts.find(item => item.sourceTaskId === taskId)
    assert.ok(edict, '找到关联奏折')

    const edictId=edict.id
    const link={taskId,edictId,content:'不可采信的客户端结果'}
    assert.equal((await post('libu/to-deliverable',link)).ok,false)
    const original=harness.ctx.get
    let calls=0
    harness.ctx.get=name=>name==='llm'?{models:[{provider:'bionic',model:'模拟'}],async *stream(){
      calls++
      yield {type:'usage',usage:{input:2,output:1}}
      if(calls===1) yield {type:'block-end',block:{type:'tool-call',id:'write',name:'write_file',arguments:JSON.stringify({path:'成果.md',content:'模拟测试报告'})}}
      else yield {type:'text-delta',text:calls===2?'模拟产出完成':'{"verdict":"approve"}'}
    }}:original(name)
    assert.equal((await post('libu/run',{edictId,model:'模拟'})).ok,false)
    const run=await post('libu/run',{edictId,model:'模拟',confirm:true})
    assert.equal(run.edict?.status,'awaiting-approval',run.error||run.edict?.note)
    assert.equal(run.edict.usage.calls,3)
    assert.equal((await post('libu/to-deliverable',{...link,taskId:'其他项目'})).ok,false)
    const a=await post('libu/to-deliverable',link)
    assert.equal(a.ok,true,a.error)
    assert.match(a.deliverable.content,/模拟产出完成/)
    assert.equal((await post('libu/to-deliverable',link)).deliverable.id,a.deliverable.id)
    const state=(await callApi(harness,'GET','/sansheng-api/state')).body.state
    assert.equal(state.tasks.find(t=>t.id===taskId).deliverables.length,1)
    const change={id:projectId,scope:'增加新的验收要求并补充测试'}
    assert.equal((await post('project/update',change)).ok,false)
    assert.equal((await post('project/update',{...change,changeReason:'补充',changeImpact:'追加联调'})).ok,true)
    assert.equal((await post('libu/from-task',{taskId})).ok,false)
    assert.equal((await post('project/review',{id:projectId,decision:'approve'})).ok,true)
    assert.equal((await post('libu/to-deliverable',link)).ok,false)
  })

  await t.test('不存在的工作包被拒绝', async () => {
    const res = await callApi(harness, 'POST', '/sansheng-api/libu/from-task', { taskId: 'task-nope' })
    assert.equal(res.body.ok, false)
    assert.match(res.body.error, /没有找到这张任务卡/)
  })
})

test('样例 API：一键下旨', async (t) => {
  const harness = createHarness()
  apply(harness.ctx)

  await t.test('GET /libu/samples 返回样例库', async () => {
    const res = await callApi(harness, 'GET', '/sansheng-api/libu/samples')
    assert.equal(res.body.ok, true)
    assert.equal(res.body.samples.length, EngineB.SAMPLES.length)
  })

  await t.test('POST /libu/sample 按样例创建奏折', async () => {
    const sample = EngineB.SAMPLES.find(item => item.mode === 'express')
    const res = await callApi(harness, 'POST', '/sansheng-api/libu/sample', { sampleId: sample.id })
    assert.equal(res.body.ok, true)
    assert.ok(res.body.edict.id.startsWith('edict-'))
    assert.equal(res.body.edict.brief, sample.brief)
    assert.equal(res.body.edict.criteria, sample.criteria)
    assert.equal(res.body.edict.mode, sample.mode)
    assert.equal(res.body.edict.sampleId, sample.id)
  })

  await t.test('不存在的样例被拒绝', async () => {
    const res = await callApi(harness, 'POST', '/sansheng-api/libu/sample', { sampleId: 'nope' })
    assert.equal(res.body.ok, false)
    assert.match(res.body.error, /样例不存在/)
  })

  await t.test('样例创建的奏折出现在列表中', async () => {
    const res = await callApi(harness, 'GET', '/sansheng-api/libu/edicts')
    assert.ok(res.body.edicts.length >= 1)
    assert.ok(res.body.edicts.some(item => item.sampleId))
  })
})

test.after(async () => {
  await rm(tempHome, { recursive: true, force: true, maxRetries: 3 }).catch(() => {})
})
