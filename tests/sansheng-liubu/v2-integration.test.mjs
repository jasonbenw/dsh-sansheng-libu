/**
 * v2.0 双引擎集成测试
 * 用最小 ctx 契约模拟 DSH 宿主，验证 Engine A + Engine B 的端点与行为。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// 用临时 HOME 隔离数据目录
const tempHome = await mkdtemp(join(tmpdir(), 'sansheng-v2-test-'))
process.env.DSH_HOME = tempHome

const { apply } = await import('../../index.js')
const EngineB = await import('../../src/engine-b/index.mjs')

/** 收集 webServer 路由 */
function createHarness() {
  const routes = []
  const skills = []
  const tools = []
  // DSH 真实契约（@deepseek-ai/cordis src/context.ts）：
  //   ctx.inject(deps, (ctx) => ...) —— 回调只接收插件自己的 ctx；
  //   服务通过 ctx.<name> 访问（ctx.webServer / ctx.tools / ctx.skills）。
  //   插件里 ctx.inject(['agents',...], services => services.on(...)) 用的是
  //   agents 服务本体（它带事件订阅方法 on）。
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
      // 回调收到「插件自己的 ctx」：即所有被声明服务都可直接访问的上下文。
      // 为兼容插件里 `services.on(...)` 这种把 ctx 当 agents 服务用的写法，
      // 额外把第一个依赖的服务方法混入 ctx（DSH 的 agents 服务本身即事件总线）。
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

/** 构造一个最小 HTTP 请求/响应 */
function createRes() {
  const chunks = []
  const res = {
    statusCode: 200,
    headers: {},
    writeHead(status, headers) { this.statusCode = status; this.headers = headers || {}; return this },
    end(payload) { if (payload !== undefined) chunks.push(String(payload)); this.body = chunks.join('') },
    write(chunk) { chunks.push(String(chunk)) },
    get finished() { return Promise.resolve() },
  }
  return res
}

async function callApi(harness, method, pathname, body) {
  const route = harness.routes.find(item => item.kind === 'prefix')
  assert.ok(route, 'webServer 前缀路由已注册')
  const res = createRes()
  const req = {
    method,
    url: pathname,
    headers: { 'content-type': 'application/json' },
    async *[Symbol.asyncIterator]() {
      if (body !== undefined) yield Buffer.from(JSON.stringify(body))
    },
  }
  await route.handler(req, res, {principal:{kind:'owner'},signal:new AbortController().signal})
  const parsed = res.body ? JSON.parse(res.body) : null
  return { status: res.statusCode, body: parsed }
}

test('v2.0 双引擎：宿主契约与端点注册', async (t) => {
  const harness = createHarness()
  const dispose = apply(harness.ctx)
  await t.test('全部面板路由都要求宿主认证', () => {
    const route = harness.routes.find(item => item.kind === 'prefix')
    assert.ok(route, '存在前缀路由')
    assert.ok(harness.routes.every(item => item.auth === 'required'))
    assert.equal(route.path, '/sansheng-api')
  })
  await t.test('注册 7 个 PMP 技能', () => {
    const names = harness.skills.map(skill => skill.name)
    assert.equal(names.length, 7)
    for (const expected of ['pmp-charter', 'pmp-wbs', 'pmp-schedule', 'pmp-cost', 'pmp-quality', 'pmp-risk', 'voice-input']) {
      assert.ok(names.includes(expected), `技能 ${expected} 已注册`)
    }
  })
  await t.test('注册 12 个 sansheng_* 模型工具', () => {
    const names = harness.tools.map(tool => tool.name)
    assert.equal(names.length, 12)
    assert.ok(names.includes('sansheng_task_list'))
    assert.ok(names.includes('sansheng_pmi_search'))
  })
  await t.test('卸载时释放资源', async () => {
    await dispose?.()
  })
})

test('v2.0 Engine A：项目治理端点', async (t) => {
  const harness = createHarness()
  apply(harness.ctx)
  await t.test('GET /state 返回台账、阶段、状态、角色与 PMI 速查', async () => {
    const { status, body } = await callApi(harness, 'GET', '/sansheng-api/state')
    assert.equal(status, 200)
    assert.equal(body.ok, true)
    assert.ok(Array.isArray(body.state.projects))
    assert.ok(Array.isArray(body.state.tasks))
    assert.ok(Array.isArray(body.pmi))
    assert.ok(Array.isArray(body.phases))
    assert.ok(Array.isArray(body.roles))
  })
  await t.test('GET /models 与 /skills 可用', async () => {
    const models = await callApi(harness, 'GET', '/sansheng-api/models')
    assert.equal(models.status, 200)
    assert.equal(models.body.ok, true)
    const skills = await callApi(harness, 'GET', '/sansheng-api/skills')
    assert.equal(skills.status, 200)
    assert.equal(skills.body.ok, true)
  })
})

test('v2.0 Engine B：编码编排端点', async (t) => {
  const harness = createHarness()
  apply(harness.ctx)
  await t.test('GET /libu/regime 返回朝制状态', async () => {
    const { status, body } = await callApi(harness, 'GET', '/sansheng-api/libu/regime')
    assert.equal(status, 200)
    assert.equal(body.ok, true)
    assert.ok(body.regime)
    assert.ok(body.locale)
    assert.ok(Array.isArray(body.flowSteps))
  })
  await t.test('POST /libu/regime 可切换朝制', async () => {
    const { body } = await callApi(harness, 'POST', '/sansheng-api/libu/regime', { regime: 'roman', locale: 'en' })
    assert.equal(body.ok, true)
    assert.equal(body.regime, 'roman')
    assert.equal(body.locale, 'en')
  })
  await t.test('GET /libu/catalog 返回群臣市场目录', async () => {
    const { status, body } = await callApi(harness, 'GET', '/sansheng-api/libu/catalog')
    assert.equal(status, 200)
    assert.ok(Array.isArray(body.catalog))
    assert.ok(body.catalog.length > 0, '目录非空')
    assert.ok(body.catalog.some(item => item.id === 'dsh'), '含 DSH 条目')
    assert.ok(body.catalog.some(item => item.id === 'claude'), '含 Claude Code 条目')
  })
  await t.test('GET /libu/treasury 返回国库统计', async () => {
    const { status, body } = await callApi(harness, 'GET', '/sansheng-api/libu/treasury')
    assert.equal(status, 200)
    assert.ok(body.totals)
    assert.equal(typeof body.totals.calls, 'number')
  })
  await t.test('GET /libu/edicts 返回奏折列表', async () => {
    const { status, body } = await callApi(harness, 'GET', '/sansheng-api/libu/edicts')
    assert.equal(status, 200)
    assert.ok(Array.isArray(body.edicts))
  })
  await t.test('GET /libu/lessons 与 /libu/wiki 可用', async () => {
    const lessons = await callApi(harness, 'GET', '/sansheng-api/libu/lessons')
    assert.equal(lessons.status, 200)
    assert.ok(Array.isArray(lessons.body.lessons))
    const wiki = await callApi(harness, 'GET', '/sansheng-api/libu/wiki')
    assert.equal(wiki.status, 200)
    assert.ok(Array.isArray(wiki.body.entries))
  })
  await t.test('POST /libu/edict 创建奏折并入队', async () => {
    const { status, body } = await callApi(harness, 'POST', '/sansheng-api/libu/edict', {
      brief: '修复登录接口 500 错误\n补 README 安装说明',
      criteria: '错误不再复现',
    })
    assert.equal(status, 200)
    assert.equal(body.ok, true)
    assert.ok(body.edict.id.startsWith('edict-'))
    assert.equal(body.edict.brief.includes('登录接口'), true)

    const list = await callApi(harness, 'GET', '/sansheng-api/libu/edicts')
    assert.equal(list.body.edicts.length, 1)
    assert.equal(list.body.edicts[0].id, body.edict.id)
  })
  await t.test('POST /libu/edict 拒绝空圣意', async () => {
    const { body } = await callApi(harness, 'POST', '/sansheng-api/libu/edict', { brief: '  ' })
    assert.equal(body.ok, false)
    assert.match(body.error, /圣意不能为空/)
  })
  await t.test('未知 Engine B 端点返回 404', async () => {
    const { status, body } = await callApi(harness, 'GET', '/sansheng-api/libu/unknown')
    assert.equal(status, 404)
    assert.equal(body.ok, false)
  })
})

test('v2.0 Engine B：丞相府拆单与优先级', async (t) => {
  await t.test('清单式输入被拆成多件差事', () => {
    const parts = EngineB.splitRequests('帮我做这几件事：\n1. 修登录接口\n2. 补 README\n3. 抽表单校验')
    assert.equal(parts.length, 3)
    assert.ok(parts[0].includes('修登录接口'))
  })
  await t.test('连贯需求不拆', () => {
    const parts = EngineB.splitRequests('先修好接口，然后补上测试')
    assert.equal(parts.length, 1)
  })
  await t.test('优先级识别', () => {
    assert.equal(EngineB.priorityOf('线上故障，紧急修复'), 2)
    assert.equal(EngineB.priorityOf('不急，有空再弄'), 0)
    assert.equal(EngineB.priorityOf('正常需求'), 1)
  })
  await t.test('队列按急件优先排序', () => {
    const queue = [
      { id: 'a', priority: 1, mode: 'standard', at: 1 },
      { id: 'b', priority: 2, mode: 'standard', at: 2 },
      { id: 'c', priority: 0, mode: 'standard', at: 3 },
    ]
    const ordered = EngineB.orderQueue(queue)
    assert.equal(ordered[0].id, 'b')
  })
})

test('v2.0 共享基础设施：存储与朝制', async (t) => {
  await t.test('UnifiedStore 可创建并读取项目', async () => {
    const root = join(tempHome, 'store-test')
    const store = new EngineB.UnifiedStore(root)
    const project = await store.createProject({ title: '测试项目', manager: '张三' })
    assert.ok(project.id.startsWith('project-'))
    const list = await store.listProjects()
    assert.equal(list.length, 1)
    assert.equal(list[0].title, '测试项目')
  })
  await t.test('UnifiedStore 可创建并读取奏折', async () => {
    const root = join(tempHome, 'store-test-2')
    const store = new EngineB.UnifiedStore(root)
    const edict = await store.createEdict({ brief: '测试奏折', criteria: '完成' })
    assert.ok(edict.id.startsWith('edict-'))
    const list = await store.listEdicts()
    assert.equal(list.length, 1)
    assert.equal(list[0].brief, '测试奏折')
  })
  await t.test('I18nRegime 四套朝制可切换', () => {
    const i18n = new EngineB.I18nRegime()
    assert.equal(i18n.regime, 'tang')
    i18n.setRegime('roman')
    assert.equal(i18n.regime, 'roman')
    assert.equal(i18n.getFlowSteps().length, 6)
    i18n.setRegime('minimal')
    assert.equal(i18n.getFlowSteps().length, 5)
    i18n.setRegime('modern')
    assert.equal(i18n.getFlowSteps()[0].label, 'CEO 下令')
  })
  await t.test('朝制主题色不同', () => {
    const i18n = new EngineB.I18nRegime()
    i18n.setRegime('tang')
    const tang = i18n.getTheme().primary
    i18n.setRegime('modern')
    const modern = i18n.getTheme().primary
    assert.notEqual(tang, modern)
  })
})

test.after(async () => {
  await rm(tempHome, { recursive: true, force: true, maxRetries: 3 }).catch(() => {})
})
