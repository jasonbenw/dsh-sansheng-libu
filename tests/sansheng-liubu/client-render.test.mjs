// 前端真实渲染测试：React 18 + jsdom，渲染 client.js 的 AppPage，检查真实 DOM
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { JSDOM } from '../vendor/node_modules/jsdom/lib/api.js'
import React from '../vendor/node_modules/react/index.js'

const PLUGIN = fileURLToPath(new URL('../../client.js', import.meta.url))
const source = readFileSync(PLUGIN, 'utf8')

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://127.0.0.1:61970/',
  pretendToBeVisual: true,
})
const { window } = dom

// React 18 需要这些全局
global.window = window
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
// 先建立浏览器环境，避免 React 在没有 document 时误选旧版输入事件路径。
const runtimeErrors = []
window.addEventListener('error',event=>runtimeErrors.push(event.error||event.message))
const ReactDOMClient = await import('../vendor/node_modules/react-dom/client.js')

const MOCK_STATE = {
  schema: 3,
  revision: 5,
  config: {
    roles: Object.fromEntries(
      ['chengxiang', 'zhongshu', 'menxia', 'shangshu', 'libu_hr', 'hubu', 'libu', 'bingbu', 'xingbu', 'gongbu']
        .map(id => [id, { provider: 'bionic', model: 'qwen/qwen3.5-9b', prompt: '角色提示词', preset: 'standard', enabled: true, skills: ['pmp-charter'] }]),
    ),
    concurrency: 2,
    theme: 'qianqing',
    chatMode: 'fast',
    fastNoThinking: true,
  },
  projects: [{
    id: 'p1', code: 'PRJ-000001', title: '测试项目', manager: '项目经理',
    phase: 'executing', status: 'active', budget: 100, actualCost: 10,
    objective: '测试目标内容足够长以通过门禁', scope: '测试范围内容足够长', outOfScope: '不做财务总账',
    acceptance: '可验证验收标准内容描述', startDate: '2026-01-01', endDate: '2026-12-31',
    milestones: [{ id: 'm1', name: '上线', date: '2026-12-01' }],
    review: { status: 'approved' }, risks: [], changes: [],
    history: [], createdAt: Date.now(), updatedAt: Date.now(),
  }],
  tasks: [{
    id: 'task-abc12345', projectId: 'p1', title: '测试工作包', description: '任务说明内容',
    acceptance: '验收标准内容', department: 'bingbu', domain: '整合', status: 'working',
    priority: 'normal', dueDate: '2026-12-01', estimate: 0, dependencies: [],
    result: '', deliverables: [], comments: [], dispatch: null, blocked: null,
    createdAt: Date.now(), updatedAt: Date.now(), history: [],
  }],
  audit: [], chats: [],
}

const fetchLog = []
let failOptional=false
global.fetch = async (url) => {
  fetchLog.push(String(url))
  if(failOptional&&/\/(samples|models)$/.test(String(url)))throw Error('模拟断开')
  const body = {
    ok: true,
    state: MOCK_STATE,
    edicts:[{id:'return-demo',brief:'模拟回程核对',status:'done',steps:[],result:'模拟成果',decision:{decision:'accept'}}],lessons:[],catalog:[],samples:[],phases: [], statuses: [], roles: [], pmi: [],
    models: [
      { provider: 'bionic', id: 'qwen/qwen3.5-9b', name: 'Qwen 3.5 9B', local: true },
      { provider: 'bionic', id: 'google/gemma-4-12b', name: 'Gemma 4 12B', local: true },
      { provider: 'our-free-model', id: 'mistralai/mistral-large-4-1t-a52b', name: 'Mistral Large', local: false },
    ],
    skills: [{ name: 'pmp-charter', description: '章程技能' }],
  }
  if (String(url).endsWith('/libu/execution')) {
    body.hostModels=body.models.filter(m=>!m.local)
    body.models=body.models.filter(m=>m.local).map(m=>m.id)
  }
  if (String(url).includes('/pmi/search')) {
    body.result = { count: 1, results: [{ id: 'domains/cost', title: '成本管理', summary: '摘要', category: 'domains', snippets: ['片段'] }], categories: [{ dir: 'domains', label: '十大知识领域', count: 8 }], total: 17 }
  }
  if (String(url).includes('/pmi/get')) {
    body.result = { id: 'domains/cost', title: '成本管理', summary: '摘要', body: '正文内容' }
  }
  return { ok: true, status: 200, json: async () => body }
}
global.setInterval = () => 0
global.clearInterval = () => {}
window.setInterval = global.setInterval
window.clearInterval = global.clearInterval

let registered = null
window.__ModuleLoader__ = { load: (def) => { registered = def } }

const ctx = new Function('window', 'document', 'require', source)
ctx(window, window.document, (name) => {
  if (name === 'react') return React
  return {}
})

if (registered === null) {
  console.log('❌ 插件未调用 __ModuleLoader__.load')
  process.exit(1)
}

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

if (appPage === null) {
  console.log('❌ 未捕获到 AppPage')
  process.exit(1)
}

const container = window.document.getElementById('root')
const root = ReactDOMClient.createRoot(container)
const act = React.act ?? ReactDOMClient.act

await act(async () => {
  root.render(React.createElement(appPage, {}))
})
await act(async () => {
  await new Promise(resolve => setTimeout(resolve, 300))
})

const text = container.textContent ?? ''

const results = []
const check = (cond, label) => results.push([cond, label])

console.log('fetch 调用:', JSON.stringify(fetchLog))
console.log('')
console.log('=== 渲染文本（前 500 字）===')
console.log(text.slice(0, 500).replace(/\s+/g, ' '))
console.log('')

const mainTab=name=>[...container.querySelectorAll('.sh-tabs button')].find(b=>b.textContent===name)
check(!!mainTab('御案')&&!mainTab('工作包管理'), '工作看板归入御案')
check(text.includes('君臣密奏'), '主页面含「君臣密奏」按钮')
check(!text.includes('PMI 知识库'), '知识库收进史馆')
check(text.includes('测试项目'), '项目数据已渲染')
check(text.includes('测试工作包'), '工作包卡片已渲染')

const refreshPage=()=>act(async()=>{
  container.querySelector('[aria-label="刷新"]').click()
  await new Promise(resolve=>setTimeout(resolve,80))
})
const modelRequests=()=>fetchLog.filter(path=>path.endsWith('/models')).length
const beforeRetry=modelRequests()
failOptional=true
await refreshPage()
check(container.textContent.includes('下旨')&&container.textContent.includes('样例（上次更新'),'样例暂不可用时保留朝堂并提示数据时间')
failOptional=false
await refreshPage()
check(!container.textContent.includes('样例（上次更新')&&modelRequests()>=beforeRetry+2,'刷新时重新取模型并撤销样例错误提示')

const chatButton = [...container.querySelectorAll('button')].find(b => b.textContent?.includes('君臣密奏'))
check(chatButton !== undefined, '找到「君臣密奏」按钮')
if (chatButton !== undefined) {
  await act(async () => { chatButton.dispatchEvent(new window.MouseEvent('click', { bubbles: true })) })
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 200)) })
  const chatText = container.textContent ?? ''
  check(chatText.includes('🎙️ 语音'), 'ChatDrawer 渲染出「🎙️ 语音」按钮')
  check(chatText.includes('📎 附件'), 'ChatDrawer 渲染出「📎 附件」按钮')
  check(chatText.includes('快速') && chatText.includes('慢速'), 'ChatDrawer 渲染出快速/慢速模式')
  check(chatText.includes('已关闭思考'), '快速模式提示显示已关闭思考')
  check(container.querySelector('.sh-chat-history') === null, '历史面板默认收起')
  const historyBtn = [...container.querySelectorAll('button')].find(b => b.textContent?.trim() === '🕘')
  check(historyBtn !== undefined, '渲染出历史会话入口按钮')
  if (historyBtn !== undefined) {
    await act(async () => { historyBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true })) })
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 300)) })
    check(container.querySelector('.sh-chat-history') !== null, '点击后展开历史会话面板')
  }
}

await act(async()=>container.querySelector('[aria-label="关闭密奏"]').click())
await act(async()=>mainTab('御案').click())
check(container.querySelector('.court-banner .sh-sections [aria-current]')?.textContent==='流转看板','御案页头标明当前看板')
check(!container.querySelector('.sh-rail-land'),'移除旧侧栏')
const returnCard=container.querySelector('.flow-list [title="return-demo"]')
check(!!returnCard,'看板可定位模拟奏折')
if(returnCard){
  const lane=returnCard.closest('.flow-list')
  lane.scrollTop=70
  await act(async()=>returnCard.click())
  check(!!container.querySelector('.case-back')&&!!container.querySelector('.sh-record [data-view="results"]'),'御案内直接查看成果')
  await act(async()=>container.querySelector('.case-back').click())
  check(lane.isConnected&&lane.scrollTop===70,'返回时保留原列位置')
}
const board=[...container.querySelectorAll('.sh-sections button')].find(b=>b.textContent==='工作包管理')
check(!!board,'御案可以进入看板')
await act(async()=>board.click())
const taskCard = [...container.querySelectorAll('button')].find(b => b.textContent?.includes('测试工作包'))
check(taskCard !== undefined, '找到工作包卡片')
if (taskCard !== undefined) {
  await act(async () => { taskCard.dispatchEvent(new window.MouseEvent('click', { bubbles: true })) })
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 200)) })
  const taskView=id=>container.querySelector('.task-case [data-view="'+id+'"]')
  check(taskView('work')?.getAttribute('aria-pressed')==='true','无交付时优先打开执行与回奏')
  await act(async()=>taskView('ledger').click())
  check(!container.querySelector('[data-task-view="ledger"]').hidden,'工作包可原地查看办理记录')
  await act(async()=>taskView('add').click())
  check(!container.querySelector('[data-task-view="add"]').hidden,'交付登记在原详情内切换')
  const drawerText = container.textContent ?? ''
  check(drawerText.includes('登记新交付物'), 'TaskDrawer 渲染出「登记新交付物」')
  check(drawerText.includes('选择文件'), 'TaskDrawer 渲染出「选择文件」按钮')
  check(container.querySelector('.sh-upload') !== null, 'FileUpload 渲染出 .sh-upload 拖拽区')
}

await act(async()=>container.querySelector('.sh-drawer [aria-label="关闭"]').click())
const archiveTab=[...container.querySelectorAll('.sh-tabs button')].find(b=>b.textContent==='史馆')
await act(async()=>archiveTab.click())
const pmiTab = [...container.querySelectorAll('button')].find(b => b.textContent?.includes('PMI 知识库'))
check(pmiTab !== undefined, '找到「PMI 知识库」标签')
if (pmiTab !== undefined) {
  await act(async () => { pmiTab.dispatchEvent(new window.MouseEvent('click', { bubbles: true })) })
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 300)) })
  const pmiText = container.textContent ?? ''
  check(pmiText.includes('十大知识领域'), '知识库分类树已渲染')
  check(pmiText.includes('成本管理'), '检索结果已渲染')
  check(container.querySelector('.sh-kb-layout') !== null, '知识库布局 .sh-kb-layout 已渲染')
}

await act(async()=>mainTab('值房').click())
check(container.querySelectorAll('.court-duty .court-duty-state').length===10,'十位官员展示办理或技能状态')
check(container.querySelectorAll('.court-banner .sh-sections button').length===5,'值房五个入口集中在页头')
const rolesTab = [...container.querySelectorAll('button')].find(b => b.textContent?.includes('官职配置'))
check(!!rolesTab,'值房可以进入官职配置')
if (rolesTab !== undefined) {
  await act(async () => { rolesTab.dispatchEvent(new window.MouseEvent('click', { bubbles: true })) })
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 200)) })
  const rolesText = container.textContent ?? ''
  check(rolesText.includes('全部用本机模型'), '角色页渲染出「全部用本机模型」按钮')
  check(rolesText.includes('本机推理'), '角色页显示本机推理徽标')
  check(rolesText.includes('快速模式关闭思考'), '角色页渲染出「快速模式关闭思考」开关')
  check(rolesText.includes('本机推理'), '角色页显示「本机推理」徽标')
  check(rolesText.includes('探测本机模型'), '角色页渲染出「探测本机模型」按钮')
  check(rolesText.includes('不自动改用云端'), '角色页说明模型边界')
  check(rolesText.includes('优化本机模型'), '角色页渲染出「优化本机模型」按钮')
}

console.log('')
check(runtimeErrors.length===0,'输入聚焦、切换与返回无未捕获异常')
let failed = 0
for (const [ok, label] of results) {
  console.log((ok ? '✅ ' : '❌ ') + label)
  if (!ok) failed++
}
console.log('')
console.log(failed === 0 ? `全部 ${results.length} 项通过` : `${failed}/${results.length} 项失败`)
process.exit(failed === 0 ? 0 : 1)
