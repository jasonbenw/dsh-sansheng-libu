// 双引擎切换栏渲染与交互测试：真实渲染 client.js，模拟点击「编码编排」，断言视图切换
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { JSDOM } from '../vendor/node_modules/jsdom/lib/api.js'
import React from '../vendor/node_modules/react/index.js'
import * as ReactDOMClient from '../vendor/node_modules/react-dom/client.js'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const PLUGIN = fileURLToPath(new URL('../../client.js', import.meta.url))
const source = readFileSync(PLUGIN, 'utf8')

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://127.0.0.1:63161/',
  pretendToBeVisual: true,
})
const { window } = dom

global.window = window
Object.defineProperty(globalThis,'localStorage',{value:window.localStorage,configurable:true})
global.document = window.document
Object.defineProperty(global, 'navigator', { value: window.navigator, configurable: true })
global.HTMLElement = window.HTMLElement
global.Element = window.Element
global.Node = window.Node
global.Event = window.Event
global.MouseEvent = window.MouseEvent
global.KeyboardEvent = window.KeyboardEvent
global.getComputedStyle = window.getComputedStyle.bind(window)
global.requestAnimationFrame = window.requestAnimationFrame?.bind(window) ?? (fn => setTimeout(fn, 16))
global.cancelAnimationFrame = window.clearTimeout?.bind(window)
global.IS_REACT_ACT_ENVIRONMENT = true

// client.js 有 12 秒轮询定时器，会挂住测试进程；测试结束前需卸载 React root。
let testRoot = null

const MOCK_STATE = {
  schema: 3,
  revision: 7,
  config: {
    roles: Object.fromEntries(
      ['chengxiang', 'zhongshu', 'menxia', 'shangshu', 'libu_hr', 'hubu', 'libu', 'bingbu', 'xingbu', 'gongbu']
        .map(id => [id, { provider: 'bionic', model: 'qwen/qwen3.5-9b', prompt: '角色提示词', preset: 'standard', enabled: true, skills: ['pmp-charter'] }]),
    ),
    concurrency: 2,
    theme: 'qianqing',
    chatMode: 'fast',
  },
  projects: [{
    id: 'project-1', code: 'PRJ-TEST', title: '测试项目', objective: '目标', scope: '范围', outOfScope: '不做',
    acceptance: '验收标准', startDate: '2026-01-01', endDate: '2026-12-31', manager: '项目经理',
    budget: 100, actualCost: 50, stakeholders: [], milestones: [], phase: 'planning',
    health: { health: 'healthy', progress: 40, blocked: 0, overdue: 0, highRisks: 0 },
    readiness: { ready: true, checks: [{ id: 'c1', label: '章程', pass: true }] },
    risks: [], changes: [],
  }],
  tasks: [{
    id: 'task-1', projectId: 'project-1', title: '测试任务', description: '描述', acceptance: '验收',
    department: 'bingbu', domain: '整合', status: 'working', priority: 'normal', dependencies: [],
    result: '', deliverables: [], comments: [], history: [], dispatch: { state: 'idle' },
  }],
  audit: [],
  chats: [],
}

// fetch mock：返回 Engine A 与 Engine B 各自的数据
import { apply, createHarness, callApi } from './harness.mjs'
const harness = createHarness()
apply(harness.ctx)
global.fetch = async (url,init={}) => {
  if(String(url).includes('/libu/')){
    const {status,body}=await callApi(harness,init.method || 'GET',url,init.body?JSON.parse(init.body):undefined)
    return {ok:status===200,status,json:async()=>body}
  }
  // client.js 用相对路径 `${API}${path}`（API = '/sansheng-api'）
  const raw = String(url)
  const path = raw.startsWith('http')
    ? raw.replace('http://127.0.0.1:63161/sansheng-api', '')
    : raw.replace('/sansheng-api', '')
  let payload
  if (path === '/state') payload = { ok: true, state: MOCK_STATE, phases: [], statuses: {}, roles: [], pmi: [] }
  else if (path === '') payload = { ok: true, state: MOCK_STATE, phases: [], statuses: {}, roles: [], pmi: [] }
  else if (path === '/models') payload = { ok: true, models: [] }
  else if (path === '/skills') payload = { ok: true, skills: [] }
  else payload = { ok: true }
  return { ok: true, status: 200, json: async () => payload }
}

// 捕获 client.js 内的运行时错误
const runtimeErrors = []
const originalError = console.error
console.error = (...args) => { runtimeErrors.push(args.map(String).join(' ')); originalError(...args) }
window.addEventListener('error', event => { runtimeErrors.push(String(event.error || event.message)) })

// 执行 client.js，捕获 factory
let registered = null
window.__ModuleLoader__ = { load: (def) => { registered = def } }

const ctx = new Function('window', 'document', 'require', source)
ctx(window, window.document, (name) => {
  if (name === 'react') return React
  return {}
})

assert.ok(registered, '插件调用了 __ModuleLoader__.load')
const client = registered.factory((name) => (name === 'react' ? React : {}))

let appPage = null
const fakeCtx = {
  locale: { register: () => () => {}, bind: () => (key) => key },
  slots: {
    inject: (slot, fn) => { fn(); return () => {} },
    register: (...args) => {
      const meta = args[0] ?? {}
      const def = args.find(a => typeof a === 'function')
      if (def !== undefined && meta.name === 'main') appPage = def
      return () => {}
    },
  },
  effect: (fn) => fn(),
}
client.apply(fakeCtx)
assert.ok(appPage, '捕获到 AppPage')

const container = window.document.getElementById('root')
const root = ReactDOMClient.createRoot(container)
testRoot = root
const act = React.act ?? ReactDOMClient.act

await act(async () => { root.render(React.createElement(appPage, {})) })
await act(async () => { await new Promise(resolve => setTimeout(resolve, 300)) })

test('双引擎切换栏：渲染、点击、视图切换', async t => {
  t.after(async()=>{await act(async()=>testRoot.unmount());window.close()})
  // 1) 切换栏存在
  const switcher = container.querySelector('.sh-engine-switch')
  assert.ok(switcher, '引擎切换栏已渲染')

  // 2) 两个引擎按钮都在
  const buttons = [...container.querySelectorAll('.sh-engine-item')]
  assert.equal(buttons.length, 2, '两个引擎按钮')
  const labels = buttons.map(b => b.textContent)
  assert.ok(labels.some(t => t.includes('项目治理')), '含「项目治理」')
  assert.ok(labels.some(t => t.includes('编码编排')), '含「编码编排」')

  // 3) 默认选中项目治理
  assert.ok(buttons[0].classList.contains('is-active'), '默认选中项目治理')

  // 4) 点击「编码编排」不报错
  const engineB = buttons.find(b => b.textContent.includes('编码编排'))
  await act(async () => {
    engineB.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }))
  })
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 300)) })

  assert.equal(runtimeErrors.length, 0, `点击无运行时错误：${runtimeErrors.join(' | ')}`)

  // 5) 切换后「编码编排」成为选中项
  const afterButtons = [...container.querySelectorAll('.sh-engine-item')]
  const activeAfter = afterButtons.find(b => b.classList.contains('is-active'))
  assert.ok(activeAfter, '存在选中项')
  assert.ok(activeAfter.textContent.includes('编码编排'), '「编码编排」已选中')

  // 6) 编码编排视图已渲染
  const orchestration = container.querySelector('.sh-orchestration')
  assert.ok(orchestration, '编码编排视图已渲染')
  assert.ok(container.textContent.includes('丞相府'), '含「丞相府」')
  assert.ok(container.textContent.includes('群臣市场'), '含「群臣市场」')
  assert.ok(container.textContent.includes('候旨'), '含「候旨」统计')
  assert.ok(container.textContent.includes('Claude Code'), '群臣市场已加载工具目录')

  assert.equal(container.querySelectorAll('.sh-sample-card').length,6)
  const sampleButton=container.querySelector('.sh-sample-card button')
  await act(async()=>{sampleButton.click();await new Promise(r=>setTimeout(r,150))})
  assert.match(container.textContent,/待执行/)
  // 7) 项目治理页签已隐藏
  assert.equal(container.querySelector('.sh-tabs'), null, '项目治理页签已隐藏')

  // 8) 点回「项目治理」可恢复
  const engineA = [...container.querySelectorAll('.sh-engine-item')].find(b => b.textContent.includes('项目治理'))
  await act(async () => {
    engineA.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }))
  })
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 300)) })

  assert.equal(runtimeErrors.length, 0, `切回无运行时错误：${runtimeErrors.join(' | ')}`)
  assert.ok(container.querySelector('.sh-tabs'), '项目治理页签已恢复')
  assert.equal(container.querySelector('.sh-orchestration'), null, '编码编排视图已隐藏')


})
