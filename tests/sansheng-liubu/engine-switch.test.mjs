// 统一朝堂与原有项目能力的交互回归
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { JSDOM } from '../vendor/node_modules/jsdom/lib/api.js'
import React from '../vendor/node_modules/react/index.js'

import assert from 'node:assert/strict'
import { test, after } from 'node:test'

const PLUGIN = fileURLToPath(new URL('../../client.js', import.meta.url))
const source = readFileSync(PLUGIN, 'utf8')

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://127.0.0.1:63161/',
  pretendToBeVisual: true,
})
const { window } = dom
after(()=>window.close())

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
const ReactDOMClient=await import('../vendor/node_modules/react-dom/client.js')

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
    result: '', deliverables: [], comments: [], history: [{at:1,by:'模拟人员',status:'planned',note:'已登记模拟差事'},{at:2,by:'兵部',status:'working',note:'模拟办理'}], dispatch: { state: 'idle' },
  }],
  audit: [],
  chats: [],
}

// fetch mock：返回 Engine A 与 Engine B 各自的数据
import { apply, createHarness, callApi } from './harness.mjs'
const harness = createHarness()
const {DEFAULT_ROLES}=await import('../../src/domain.js')
apply(harness.ctx)
let deny=false
global.fetch = async (url,init={}) => {
  if(deny && url.includes('/libu/edicts')) return {ok:false,status:403,json:async()=>({ok:false,error:'forbidden'})}
  if(String(url).includes('/libu/')||url.includes('/role/')||url.endsWith('/skills')){
    const {status,body}=await callApi(harness,init.method || 'GET',url,init.body?JSON.parse(init.body):undefined,{socket:{remoteAddress:'127.0.0.1'},headers:{...init.headers,host:'127.0.0.1:63161',origin:'http://127.0.0.1:63161'}})
    return {ok:status===200,status,json:async()=>body}
  }
  // client.js 用相对路径 `${API}${path}`（API = '/sansheng-api'）
  const raw = String(url)
  const path = raw.startsWith('http')
    ? raw.replace('http://127.0.0.1:63161/sansheng-api', '')
    : raw.replace('/sansheng-api', '')
  let payload
  if (path === '/state') payload = { ok: true, state: MOCK_STATE, phases: [], statuses: {}, roles: DEFAULT_ROLES, pmi: [] }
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

window.ResizeObserver=class { observe(){} disconnect(){} unobserve(){} }
// 交互用例在 act 内主动触发轮询，避免定时刷新与慢速文件读写竞争。
const originalInterval=window.setInterval
const originalClear=window.clearInterval
const ticks=new Map()
window.setInterval=(fn,ms,...args)=>{
  if(ms!==5000&&ms!==12000)return originalInterval.call(window,fn,ms,...args)
  const key=Symbol('模拟时钟')
  ticks.set(key,()=>fn(...args))
  return key
}
window.clearInterval=key=>{if(!ticks.delete(key))originalClear.call(window,key)}
await act(async () => { root.render(React.createElement(appPage, {})) })
await act(async () => { await new Promise(resolve => setTimeout(resolve, 300)) })

test('卷印只反映已有结论，处理中、失败、阻塞及待裁决不盖印',()=>{
  const fn=source.slice(source.indexOf('const MINISTRIES '),source.indexOf('    function Messenger('))
  const {docket,ROYAL_TEXT,OFFICIAL_SEALS,previewMark}=new Function('React','h',fn+';return {docket,ROYAL_TEXT,OFFICIAL_SEALS,previewMark}')(React,React.createElement)
  assert.equal(ROYAL_TEXT,'受命于天，既寿永昌')
  const sample={mode:'standard',plan:{summary:'模拟',steps:[]},review:{verdict:'approve'},stage:'executing',status:'running',steps:[]}
  const marks=e=>Object.fromEntries(docket(e).map(r=>[r.id,r.seal]))
  for(const [key,name] of Object.entries({personnel:'吏部',revenue:'户部',rites:'礼部',war:'兵部',justice:'刑部',works:'工部'})){
    const step={seq:1,ministry:key,title:'模拟'}
    for(const status of ['pending','running','failed','blocked'])assert.ok(!marks({...sample,steps:[{...step,status}]}).step1)
    const result=marks({...sample,steps:[{...step,status:'done'}]})
    assert.equal(OFFICIAL_SEALS[result.step1],name+'之印')
    assert.deepEqual([result.draft,result.review,result.dispatch],['中书省','门下省','尚书省'])
    assert.equal(previewMark('六部','',key,'办理'),'')
    assert.equal(previewMark('六部','',key,'回奏'),name)
  }
  assert.equal(marks({...sample,review:{verdict:'reject'}}).review,'门下省')
  assert.equal(marks({...sample,recheck:{verdict:'unknown'}}).check,'')
  assert.equal(marks({...sample,status:'awaiting-approval'}).decision,'')
  assert.equal(marks({...sample,status:'review',decision:{decision:'reject'}}).decision,'御批退回')
  assert.equal(marks({...sample,status:'done',decision:{decision:'accept'}}).decision,'御批签收')
  assert.equal(marks({...sample,sourceTaskId:'p',status:'acceptance'}).receive,'')
  assert.equal(marks({...sample,sourceTaskId:'p',status:'done'}).receive,'验收通过')
})

test('签收、退回与入阁按裁决状态区分，重阅不重复落印',async()=>{
  const {Ceremony,CourtBench}=new Function('React','h',source.slice(source.indexOf('    const COURT='),source.indexOf('    function Messenger('))+';return {Ceremony,CourtBench}')(React,React.createElement)
  const el=document.createElement('div')
  const r=ReactDOMClient.createRoot(el)
  const draw=async item=>act(async()=>r.render(React.createElement(Ceremony,{item})))
  const accepted={status:'done',decision:{decision:'accept',note:'验收记录'}}
  try{
    for(const status of ['queued','running','council','review','failed','stopped','interrupted','registered','acceptance','awaiting-approval','superseded','done']){
      await draw({status})
      assert.equal(el.querySelector('.cq-mark'),null,status)
    }
    await draw({status:'review',decision:{decision:'reject',note:'需补充'}})
    assert.match(el.textContent,/退回整改/)
    assert.equal(el.querySelector('.cq-case'),null)
    await draw({status:'awaiting-approval'})
    await draw(accepted)
    assert.equal(el.querySelector('.cq-rite').dataset.fresh,'true')
    assert.equal(el.querySelectorAll('.cq-case').length,1)
    await act(async()=>r.render(null))
    await draw(accepted)
    assert.equal(el.querySelector('.cq-rite').dataset.fresh,'false')
    await draw({status:'done',sourceTaskId:'模拟工作包'})
    assert.match(el.textContent,/验收通过/)
    for(const [station,name] of [['丞相','丞相'],['中书省','中书省'],['门下省','门下省'],['复核','门下省'],['尚书省','尚书省']]){
      await act(async()=>r.render(React.createElement(CourtBench,{station})))
      assert.equal(el.querySelector('[data-active=true] strong').textContent,name)
      assert.equal(new Set([...el.querySelectorAll('svg')].map(v=>v.innerHTML)).size,4)
    }
  }finally{await act(async()=>r.unmount())}
})

test('统一朝堂、下旨、路线与官职配置',async t=>{
  t.after(async()=>{
    await act(async()=>testRoot.unmount())
    window.setInterval=originalInterval
    window.clearInterval=originalClear
  })
  const button=text=>[...container.querySelectorAll('button')].find(b=>b.textContent.includes(text))
  const click=async b=>act(async()=>{b.click();await new Promise(r=>setTimeout(r,80))})
  // 样例落盘和看板刷新是异步的。等待目标视图，避免把固定延迟当作完成信号。
  const waitForView=async selector=>{
    const until=Date.now()+5000
    while(!container.querySelector(selector)&&Date.now()<until){
      await act(async()=>new Promise(resolve=>setTimeout(resolve,40)))
    }
    assert.ok(container.querySelector(selector),'未进入预期视图 '+selector)
  }
  assert.equal(container.querySelector('.sh-engine-switch'),null)
  assert.equal(container.querySelector('.sh-flow,.sh-context,.sh-draft-note'),null)
  assert.equal(button('君臣密奏').closest('details'),null)
  assert.equal(container.querySelector('.sh-recent dialog').open,false)
  await click(container.querySelector('.sh-recent .sh-launcher'))
  assert.equal(container.querySelector('.sh-theme'),null)
  assert.equal(container.querySelector('.sh-brand h1').textContent,'三省六部')
  await click(button('测试任务'))
  assert.equal(container.querySelectorAll('.sh-drawer .mn-roll').length,2)
  assert.match(container.querySelector('.sh-drawer .mn-script').textContent,/模拟办理/)
  const drawer=container.querySelector('.sh-drawer')
  await click(button('横排阅读'))
  assert.equal(drawer.querySelector('.mn-fold').dataset.horizontal,'true')
  await click(button('上一卷'))
  assert.ok(drawer.querySelector('.mn-tools').textContent.includes('1 / 2'))
  await click(button('下一卷'))
  assert.ok(drawer.querySelector('.mn-tools').textContent.includes('2 / 2'))
  await click(button('恢复竖排'))
  await click(container.querySelector('.sh-drawer .mn-original .mn-spine'))
  assert.match(container.querySelector('.sh-drawer [aria-label="原旨正文"]').value,/测试任务/)
  await click(container.querySelector('.sh-drawer [aria-label="关闭"]'))
  assert.deepEqual([...container.querySelectorAll('.sh-tabs button')].map(b=>b.textContent),['朝堂','御案','奏折阁','史馆','值房'])
  assert.equal(container.querySelector('.sh-sections'),null)
  assert.doesNotMatch(container.querySelector('.sh-titlebar').textContent,/新建项目|拟旨/)
  assert.doesNotMatch(container.querySelector('.sh-tabs').textContent,/变更|PMI|使馆|章程/)
  await click(button('值房'))
  const dutyMain=container.querySelector('main')
  const officeView=container.querySelector('[data-sansheng]')
  const space=dutyMain.querySelector('.sh-workspace')
  const badge=document.createElement('div')
  badge.className='dshwv-root'
  badge.innerHTML='<div class="dshwv-img"></div>'
  const screenBox={top:0,left:0,width:728,height:833,right:728,bottom:833}
  for(const node of [dutyMain,officeView,space])node.getBoundingClientRect=()=>screenBox
  badge.firstChild.getBoundingClientRect=()=>({...screenBox,left:548,top:653,width:180,height:180})
  try{
    document.body.append(badge)
    await Promise.resolve()
    assert.equal(dutyMain.dataset.corner,'inset')
    assert.ok(dutyMain.hasAttribute('data-tail'))
    assert.equal(dutyMain.style.getPropertyValue('--corner-depth'),'192px')
  }finally{
    badge.remove()
    await Promise.resolve()
    for(const node of [dutyMain,officeView,space])delete node.getBoundingClientRect
  }
  assert.equal(dutyMain.dataset.corner,undefined)
  assert.ok(!dutyMain.hasAttribute('data-tail'))
  assert.equal(container.querySelectorAll('.sh-duty .sh-launcher').length,10)
  assert.match(container.querySelector('.sh-duty').textContent,/在办 1/)
  assert.equal(container.querySelector('.sh-sections details'),null)
  assert.equal(container.querySelectorAll('.sh-sections button').length,5)
  await click(button('群臣市场'))
  assert.match(container.textContent,/Claude Code/)
  await click(button('值房'))
  assert.equal(container.querySelectorAll('.sh-sample-card').length,6)
  await click(container.querySelector('.sh-examples .sh-launcher'))
  await click(container.querySelector('.sh-sample-card button'))
  await waitForView('.sh-record .sh-progress-head')
  await act(async()=>{for(const tick of ticks.values())await tick()})
  assert.match(container.querySelector('.sh-record .sh-progress-head').textContent,/待执行/)
  await click(button('史馆'))
  assert.match(container.textContent,/史馆 · 卷宗与复盘/)
  await click(button('风险与变更'))
  assert.match(container.textContent,/登记变更/)
  assert.equal(container.querySelector('.sh-tabs [aria-current]').textContent,'史馆')
  await click(button('成效与国库'))
  assert.match(container.textContent,/吏部与国库/)
  assert.equal(container.querySelector('.sh-analytics dialog').open,false)
  await click(button('朝堂'))
  assert.match(container.textContent,/奉天承运，皇帝诏曰/)
  assert.match(container.textContent,/钦此/)
  await click(button('预演路线'))
  assert.match(container.textContent,/预演 · 御案/)
  await act(async()=>{await new Promise(r=>setTimeout(r,720))})
  await click(button('暂停预演'))
  assert.equal(container.querySelectorAll('.jg-pine').length,2)
  assert.equal(container.querySelectorAll('.jg-flight svg').length,2)
  assert.equal(container.querySelectorAll('.cq-seat').length,4)
  assert.equal(container.querySelectorAll('.mn-officer').length,6)
  assert.equal(container.querySelectorAll('.mn-spine[aria-expanded=true]').length,1)
  await click(container.querySelector('.mn-original button'))
  assert.equal(container.querySelector('.mn-spine[aria-expanded=true]').textContent,'圣旨 · 钦此')
  await click(container.querySelector('.mn-rail button'))
  assert.equal(container.querySelectorAll('.mn-spine[aria-expanded=true]').length,1)
  assert.match(container.querySelector('.mn-script').textContent,/丞相分拣/)
  await click(button('下一步'))
  assert.equal(container.querySelector('.hm-post[aria-current]').textContent,'中书省')
  await click(button('上一步'))
  assert.equal(container.querySelector('.hm-post[aria-current]').textContent,'丞相')
  await click(button('停止预演'))
  assert.equal(container.querySelector('.sh-scroll-sheet').previousElementSibling.textContent,'御笔拟旨')
  assert.ok(container.querySelector('.ink-scroll[aria-hidden=true] .ink-sun + canvas.ink-ridges'))
  assert.match(container.querySelector('[data-sansheng] style').textContent,/\.ink-sun\{[^}]*aspect-ratio:1\/1[^}]*clip-path:circle\(50% at 50% 50%\)/)
  assert.equal(container.querySelectorAll('.ink-scroll .ink-vapor').length,2)
  assert.ok(container.querySelector('.sh-panorama[aria-hidden=true] .ink-boat'))
  const compactStyle=container.querySelector('[data-sansheng] style').textContent
  assert.match(compactStyle,/\.sh-panorama\s*\{\s*height:clamp\(156px,calc\(var\(--ink-height,100dvh\)/)
  assert.match(compactStyle,/\.hm-road\[data-demo=false\] \.hm-track\{height:46px/)
  const panel=container.querySelector('.sh-compose')
  const viewport=container.querySelector('[data-sansheng]')
  const widget=document.createElement('div')
  widget.className='dshwv-root'
  widget.innerHTML='<div class="dshwv-img"></div>'
  const bounds=(left,top,width,height)=>({left,top,width,height,right:left+width,bottom:top+height})
  viewport.getBoundingClientRect=()=>bounds(0,0,728,830)
  panel.getBoundingClientRect=()=>bounds(12,360,704,570)
  widget.firstChild.getBoundingClientRect=()=>bounds(528,630,200,200)
  try{
    document.body.append(widget)
    await Promise.resolve()
    assert.equal(panel.dataset.corner,'inset')
    assert.equal(viewport.style.getPropertyValue('--overlay-clearance'),'212px')
    assert.equal(widget.getAttribute('style'),null)
    widget.firstChild.getBoundingClientRect=()=>bounds(0,0,200,200)
    widget.dispatchEvent(new window.Event('transitionend'))
    await act(async()=>new Promise(resolve=>window.requestAnimationFrame(resolve)))
    assert.equal(panel.dataset.corner,undefined)
    assert.equal(viewport.style.getPropertyValue('--overlay-clearance'),'')
  }finally{
    widget.remove()
    delete viewport.getBoundingClientRect
    delete panel.getBoundingClientRect
  }
  const art=container.querySelectorAll('.sh-panorama .jg-flight svg,.sh-panorama .ink-boat')
  assert.deepEqual([...art].map(el=>el.getAttribute('viewBox')).sort(),['0 0 100 66','0 0 100 66','0 0 184 88'])
  assert.ok([...art].every(el=>el.getAttribute('preserveAspectRatio')==='xMidYMid meet'))
  assert.equal(container.querySelector('.palace-mark')?.getAttribute('aria-hidden'),'true')
  assert.ok(container.querySelector('.court-compose-tools .sh-settings span[title]'))
  const body=container.querySelector('[aria-label="圣旨正文"]')
  assert.equal(container.querySelector('.sh-settings dialog').open,false)
  assert.equal(container.querySelectorAll('.sh-compose .sh-epilogue button').length,1)
  assert.equal(container.querySelector('.sh-epilogue button').textContent,'下旨')
  assert.equal(container.querySelector('.sh-decree-options,.sh-template,[aria-label="执行模式"]'),null)
  assert.doesNotMatch(container.textContent,/仅创建任务/)
  assert.equal(body.value,'')
  deny=true
  await click(button('值房'))
  await click(container.querySelector('.sh-examples .sh-launcher'))
  await click(container.querySelector('.sh-sample-card button'))
  await waitForView('[role="alert"]')
  assert.match(container.querySelector('[role="alert"]').textContent,/无权访问/)
  deny=false
  await click(container.querySelector('[role="alert"] button'))
  await waitForView('.sh-bench')
  assert.ok(container.querySelector('.sh-bench'))
  await click(button('御案'))
  assert.deepEqual([...container.querySelectorAll('.sh-sections button')].map(b=>b.textContent),['流转看板','工作包管理','项目章程'])
  assert.ok(container.querySelector('[aria-label="御案待办"]'))
  await click(button('工作包管理'))
  assert.equal(container.querySelector('.sh-board-progress progress').value,40)
  assert.equal(container.querySelectorAll('.sh-board .sh-card').length,1)
  assert.ok(container.querySelector('.sh-orchestration').parentElement.hidden)
  await click(button('项目章程'))
  assert.equal(container.querySelector('.sh-tabs [aria-current]').textContent,'御案')
  assert.equal(container.querySelector('.sh-sections [aria-current]').textContent,'项目章程')
  assert.ok(container.querySelector('.sh-create'))
  await click(button('值房'))
  await click(button('官职配置'))
  assert.equal(container.querySelector('.sh-tabs [aria-current]').textContent,'值房')
  const editor=container.querySelector('[aria-label="选择自定义技能"]').closest('details')
  assert.equal(container.querySelectorAll('.sh-role').length,10)
  assert.equal(container.querySelectorAll('.sh-role-detail').length,0)
  assert.equal(container.querySelector('.sh-roster-section dialog').open,false)
  assert.ok(container.querySelector('[aria-label="查找官员"]'))
  editor.closest('.sh-roster-section dialog').open=true
  editor.open=true
  const inputs=editor.querySelectorAll('input,textarea')
  const input=async(el,value)=>act(async()=>{
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,value)
    el.dispatchEvent(new window.Event('input',{bubbles:true}))
    el.dispatchEvent(new window.Event('change',{bubbles:true}))
  })
  await input(inputs[0],'界面验证')
  await input(inputs[1],'用于页面测试')
  await input(inputs[2],'只输出模拟材料')
  assert.equal(button('保存技能').disabled,false)
  await click(button('保存技能'))
  assert.ok(editor.textContent.includes('第 1 版'))
  assert.equal(container.querySelectorAll('.sh-role input').length,0)
  const officers=container.querySelectorAll('.sh-person')
  assert.equal(officers.length,10)
  assert.equal(officers[0].getAttribute('aria-expanded'),'false')
  assert.ok(officers[0].querySelector('svg'))
  assert.ok(officers[0].querySelector('small').textContent)
  await click(officers[1])
  await click(button('返回名册'))
  await click(officers[0])
  assert.equal(container.querySelectorAll('.sh-person[aria-expanded=true]').length,1)
  assert.ok(container.querySelector('.sh-role-detail input[type=checkbox]'))
  assert.match(container.textContent,/交付与协作/)
  assert.match(container.textContent,/职责边界/)
  await click(button('补选推荐技能'))
  assert.match(container.textContent,/工作分解（已选）/)
  const option=[...container.querySelectorAll('label.sh-skill')].find(l=>l.textContent.includes('界面验证'))
  assert.ok(option)
  await click(option.querySelector('input'))
  await click(button('保存配置'))
  const current=await callApi(harness,'GET','/sansheng-api/state')
  assert.ok(current.body.state.config.roles.chengxiang.skills.includes('界面验证'))
  assert.ok(['pmp-charter','pmp-wbs'].every(n=>current.body.state.config.roles.chengxiang.skills.includes(n)))
  assert.match(container.textContent,/判断路线专用本机模型/)
  window.confirm=()=>false
  await input(inputs[2],'第二版模拟说明')
  await click(button('保存新版本'))
  assert.ok(!editor.textContent.includes('第 2 版'))
  // 版本列表来自保存后的重新读取，等待指定技能版本，保留后面的独立接口核验。
  const waitForSkill=async version=>{
    const shown=()=>Array.from(editor.querySelectorAll('option')).some(o=>o.value==='界面验证'&&o.textContent.includes('第 '+version+' 版'))
    const deadline=Date.now()+5000
    while(!shown()&&Date.now()<deadline)await act(async()=>new Promise(r=>setTimeout(r,40)))
    assert.ok(shown(),'未完成技能第 '+version+' 版保存')
  }
  window.confirm=()=>true
  await click(button('保存新版本'))
  await waitForSkill(2)
  assert.ok(editor.textContent.includes('第 2 版'))
  await click(button('引用为草稿'))
  assert.equal(inputs[2].value,'只输出模拟材料')
  await click(button('保存新版本'))
  await waitForSkill(3)
  const stored=await callApi(harness,'GET','/sansheng-api/skills')
  const skill=stored.body.skills.find(s=>s.name==='界面验证')
  assert.equal(skill.version,3)
  assert.equal(skill.content,'只输出模拟材料')
  assert.equal(skill.history[1].content,'第二版模拟说明')
  assert.ok((await callApi(harness,'GET','/sansheng-api/state')).body.state.config.roles.chengxiang.skills.includes(skill.name))
  await click(button('值房'))
  await click(button('初入朝堂'))
  const guide=container.querySelector('.sh-workspace > [id="sh-panel-host"]')
  await click([...guide.querySelectorAll('button')].find(b=>b.textContent==='预演路线'))
  assert.match(guide.textContent,/暂停预演/)
  assert.equal(guide.querySelector('.sh-guide-tools dialog').open,false)
  assert.equal(guide.querySelector('.sh-guide-models dialog').open,false)
  await click(guide.querySelector('.sh-guide-tools .sh-launcher'))
  await click(button('管理外部接入'))
  for(let n=0;n<50&&guide.textContent.includes("正在核对");n++)await act(async()=>new Promise(done=>setTimeout(done,20)))
  assert.equal(container.querySelector('.case-grant').open,false)
  await click(container.querySelector('.case-grant summary'))
  await input(container.querySelector('input[placeholder*="visitor"]'),'sample')
  await click([...container.querySelectorAll('label')].find(l=>l.textContent.includes('允许投递代拟稿')).querySelector('input'))
  await click(button('保存授权'))
  for(let n=0;n<100&&button('保存授权')?.disabled;n++)await act(async()=>new Promise(done=>setTimeout(done,20)))
  assert.match(container.textContent,/sample · 有效/)
  const {draftTool}=await import('../../src/access.mjs')
  await draftTool(process.env.DSH_HOME,'sample').execute({requestId:'ui',brief:'模拟试办书展'})
  await click(button('刷新授权与来稿'))
  for(let n=0;n<100&&(!button('采纳到御笔拟旨')||button('采纳到御笔拟旨').disabled);n++)
    await act(async()=>new Promise(done=>setTimeout(done,20)))
  await click(button('采纳到御笔拟旨'))
  for(let n=0;n<100&&!container.querySelector('[aria-label="圣旨正文"]');n++)
    await act(async()=>new Promise(done=>setTimeout(done,20)))
  assert.equal(container.querySelector('[aria-label="圣旨正文"]').value,'模拟试办书展')
  assert.equal(runtimeErrors.length,0,runtimeErrors.join('|'))
})

test('宿主优先，测试前确认，取消不调用，切换同名渠道清除结果',async()=>{
  // 独立运行时也使用当前隔离宿主的技能绑定。
  const originalRoles=MOCK_STATE.config.roles
  const bound=(await callApi(harness,'GET','/sansheng-api/state')).body.state.config.roles
  MOCK_STATE.config.roles=Object.fromEntries(Object.entries(originalRoles).map(([id,r])=>[id,{...r,skills:bound[id]?.skills||[]}]))
  let reply='链路畅通',defer
  const old=harness.ctx.get,confirm=window.confirm,requests=[]
  const el=document.createElement('div')
  document.body.append(el)
  const r=ReactDOMClient.createRoot(el)
  const click=async b=>act(async()=>{b.click();await new Promise(done=>setTimeout(done,80))})
  const button=name=>[...el.querySelectorAll('button')].find(b=>b.textContent===name)
  harness.ctx.get=k=>k==='llm'?{
    models:[{provider:'bionic',model:'同名'},{provider:'模拟宿主',model:'同名'}],
    async *stream(o){requests.push(o);if(defer)await defer;yield {type:'text-delta',text:reply};yield {type:'finish',reason:'stop'}}
  }:old(k)
  try{
    await act(async()=>r.render(React.createElement(appPage,{})))
    await act(async()=>{await new Promise(done=>setTimeout(done,130))})
    await click(el.querySelector('.sh-settings .sh-launcher'))
    const select=el.querySelector('[aria-label="办差模型"]')
    assert.equal(select.value,JSON.stringify(['模拟宿主','同名']))
    let prompt=''
    window.confirm=s=>{prompt=s;return false}
    await click(button('测试链路'))
    assert.match(prompt,/模拟宿主.*同名/)
    assert.match(prompt,/外部.*费用/)
    assert.equal(requests.length,0)
    window.confirm=()=>true
    await click(button('测试链路'))
    assert.equal(requests.length,1)
    assert.equal(requests[0].provider,'模拟宿主')
    assert.match(el.textContent,/文本链路畅通/)
    await act(async()=>{select.value='';select.dispatchEvent(new window.Event('change',{bubbles:true}))})
    assert.doesNotMatch(el.textContent,/文本链路畅通/)
    await click(button('测试链路'))
    assert.equal(requests.at(-1).provider,'bionic')
    await act(async()=>{select.value=JSON.stringify(['模拟宿主','同名']);select.dispatchEvent(new window.Event('change',{bubbles:true}))})
    assert.doesNotMatch(el.textContent,/文本链路畅通/)
    window.confirm=s=>{prompt=s;return false}
    const body=el.querySelector('[aria-label="圣旨正文"]')
    await act(async()=>{
      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,'value').set.call(body,'模拟材料')
      body.dispatchEvent(new window.Event('input',{bubbles:true}))
    })
    const submit=()=>click(button('下旨'))
    await submit()
    assert.equal(requests.length,2)
    assert.equal(body.value,'模拟材料')
    window.confirm=()=>true
    reply=JSON.stringify({route:'日常问答',reason:'咨询',answer:'模拟答复'})
    await submit()
    assert.match(el.querySelector('.sh-verdict').textContent,/模拟答复/)
    reply=JSON.stringify({route:'待确认',reason:'请补充范围'})
    await submit()
    assert.match(el.querySelector('.sh-verdict').textContent,/请补充范围/)
    reply=JSON.stringify({route:'项目治理',reason:'需要跟踪'})
    await submit()
    await click(button('核对工作包'))
    assert.match(el.textContent,/新建工作包/)
    await click(button('稍后继续'))
    assert.equal(el.querySelector('.paper-form'),null)
    for(const invalid of [{template:999},{template:0,mode:'express',ministries:['rites','war']},{template:0,mode:'standard',ministries:['unknown']}]){
      reply=JSON.stringify({route:'独立办差',reason:'异常',...invalid})
      await submit()
      assert.match(el.querySelector('.sh-verdict').textContent,/尚未创建任务/)
      assert.equal(body.value,'模拟材料')
    }
    let offers=0
    const deferExecution=s=>{if(s.includes('确认执行')){offers++;prompt=s;return false}return true}
    window.confirm=deferExecution
    reply=JSON.stringify({route:'独立办差',reason:'通知',template:1})
    await submit()
    assert.equal(offers,1)
    assert.ok(button('开始办理'))
    assert.match(prompt,/模拟宿主.*同名.*技能正文.*外部.*费用/)
    assert.equal(requests.length,9)
    await click(button('＋ 拟旨'))
    window.confirm=deferExecution
    await act(async()=>{
      const field=el.querySelector('[aria-label="圣旨正文"]')
      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,'value').set.call(field,'模拟综合事项')
      field.dispatchEvent(new window.Event('input',{bubbles:true}))
    })
    reply=JSON.stringify({route:'独立办差',reason:'综合办理',template:0,mode:'standard',ministries:['works','rites']})
    await submit()
    assert.ok(button('开始办理'),el.querySelector('.sh-verdict')?.textContent)
    assert.equal(requests.length,10)
    assert.match(el.querySelector('.sh-delegation').textContent,/工部 → 礼部 → 门下复核/)
    await click(button('＋ 拟旨'))
    const fill=async text=>act(async()=>{
      const field=el.querySelector('[aria-label="圣旨正文"]')
      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,'value').set.call(field,text)
      field.dispatchEvent(new window.Event('input',{bubbles:true}))
    })
    await fill('模拟取消等待')
    let release
    defer=new Promise(resolve=>{release=resolve})
    const count=async()=> (await callApi(harness,'GET','/sansheng-api/libu/edicts')).body.edicts.length
    const before=await count()
    await submit()
    await click(button('取消等待'))
    await act(async()=>{release();await new Promise(done=>setTimeout(done,80))})
    assert.equal(await count(),before)
    assert.equal(el.querySelector('[aria-label="圣旨正文"]').value,'模拟取消等待')
    assert.match(el.querySelector('.sh-verdict').textContent,/未登记任务/)
    defer=null
    await fill('书展从哪天开始？')
    reply=JSON.stringify({route:'日常问答',reason:'咨询',answer:'模拟周五开幕'})
    await submit()
    await click(button('追问'))
    assert.equal(el.querySelector('.sh-context details').open,false)
    assert.equal(document.activeElement.getAttribute('aria-label'),'圣旨正文')
    const beforeExit=requests.length
    await click(button('退出追问'))
    assert.match(el.querySelector('.sh-reading pre').textContent,/模拟周五开幕/)
    assert.equal(requests.length,beforeExit)
    await click(button('追问'))
    await fill('再补一句')
    const sent=requests.length
    window.confirm=s=>{prompt=s;return false}
    await submit()
    assert.match(prompt,/上轮问题和回奏/)
    assert.equal(requests.length,sent)
    window.confirm=deferExecution
    reply=JSON.stringify({route:'待确认',reason:'请说明对象'})
    await submit()
    assert.match(requests.at(-1).messages[0].content[0].text,/模拟周五开幕/)
    await click(button('补充说明'))
    await fill('给参展单位写通知')
    reply=JSON.stringify({route:'独立办差',reason:'交付',draft:'为参展单位写通知'})
    await submit()
    const promptText=requests.at(-1).messages[0].content[0].text
    assert.doesNotMatch(promptText,/模拟周五开幕/)
    assert.match(promptText,/请说明对象/)
    assert.equal(await count(),before)
    assert.equal(button('按稿办理'),undefined)
    await click(button('填入圣旨'))
    assert.equal(el.querySelector('[aria-label="圣旨正文"]').value,'为参展单位写通知')
    assert.equal(el.querySelector('.sh-context'),null)
    assert.equal(await count(),before)
    reply=JSON.stringify({route:'日常问答',reason:'咨询',answer:'模拟展会安排'})
    await submit()
    await click(button('追问'))
    await fill('写成通知')
    reply=JSON.stringify({route:'独立办差',reason:'交付',draft:'拟一份模拟展会通知',template:0,mode:'express',ministries:['rites']})
    await submit()
    const calls=requests.length
    assert.equal(await count(),before)
    await click(button('按稿办理'))
    assert.equal(await count(),before+1)
    assert.equal(requests.length,calls)
    assert.ok(button('开始办理'))
    await click(button('＋ 拟旨'))
    await fill('模拟提问')
    reply=JSON.stringify({route:'日常问答',reason:'咨询',answer:'不再发送的回答'})
    await submit()
    await click(button('追问'))
    await fill('字'.repeat(8000))
    assert.equal(button('下旨').disabled,true)
    await fill('模拟方案会审')
    await click(button('退出追问'))
    assert.equal(el.querySelector('[aria-label="圣旨正文"]').value,'模拟方案会审')
    reply=JSON.stringify({route:'独立办差',reason:'会审',template:3})
    await submit()
    assert.doesNotMatch(requests.at(-1).messages[0].content[0].text,/不再发送的回答/)
    assert.equal(el.querySelector('.sh-invite').open,false)
    assert.match(el.querySelector('.sh-delegation').textContent,/户部 → 工部 → 刑部/)
    assert.ok(button('开始办理'))
    // 只替换浏览器读到的快照，不改变后端任务或调用真实执行接口。
    const originalFetch=global.fetch
    try{
      global.fetch=async(url,init)=>{
        const response=await originalFetch(url,init)
        if(!url.includes('/libu/edicts'))return response
        const data=await response.json()
        const row=data.edicts.find(e=>e.brief==='模拟中断')
        if(row)Object.assign(row,{status:'interrupted',review:{verdict:'approve'},steps:[
          {seq:1,ministry:'works',status:'done',title:'工程',summary:'布展完成'},
          {seq:2,ministry:'rites',status:'pending',title:'文书'}
        ]})
        return {...response,json:async()=>data}
      }
      await click(button('＋ 拟旨'))
      await fill('模拟中断')
      reply=JSON.stringify({route:'独立办差',reason:'模拟',template:0,mode:'standard',ministries:['works','rites']})
      await submit()
      assert.match(el.querySelector('.sh-verdict').textContent,/工部第 1 步回奏.*布展完成/)
      assert.equal(button('从头办理').closest('details').open,false)
      assert.ok(button('继续办理').classList.contains('primary'))
      window.confirm=s=>{prompt=s;return false}
      await click(button('继续办理'))
      assert.match(prompt,/保留已核验/)
      await click(button('＋ 拟旨'))
      await fill('测试直接办理')
      const runs=[]
      global.fetch=async(url,init)=>{
        if(url.endsWith('/libu/run')){
          runs.push(JSON.parse(init.body))
          return {ok:true,json:async()=>({ok:true})}
        }
        return originalFetch(url,init)
      }
      const mocked=global.fetch
      global.fetch=async(url,init)=>{
        if(url.includes('/libu/delivery?'))return {ok:true,json:async()=>({ok:true,currentIndex:0,editions:[]})}
        const res=await mocked(url,init)
        if(!url.includes('/libu/edicts')||!runs.length)return res
        const data=await res.json()
        Object.assign(data.edicts.find(e=>e.id===runs[0].edictId),{status:'done',result:'模拟原稿正文',decision:{decision:'accept'}})
        return {...res,json:async()=>data}
      }
      window.confirm=()=>true
      await submit()
      assert.equal(runs.length,1)
      assert.ok(runs[0].confirmHost&&runs[0].confirm&&runs[0].edictId)
      const first=runs[0].edictId
      await click(button('＋ 拟旨'))
      await fill('保留未发草稿')
      await click(el.querySelector('[aria-label="奏折阁"]'))
      await click([...el.querySelectorAll('.sh-slip')].find(b=>b.textContent.includes('测试直接办理')))
      const follow=el.querySelector('.sh-result-body .sh-continue')
      const field=follow.querySelector('[aria-label="针对成果追问或修改"]')
      const send=()=>click(follow.querySelector('div:not(.sh-tools):not([hidden]) > button'))
      await enterText(field,'检查内容')
      const prior=requests.length
      window.confirm=()=>false
      await send()
      assert.equal(requests.length,prior)
      window.confirm=()=>true
      reply=JSON.stringify({route:'日常问答',reason:'说明',answer:'原稿说明'})
      await send()
      assert.match(follow.textContent,/原稿说明/)
      assert.equal(runs.length,1)
      await enterText(field,'改成简短通知')
      reply=JSON.stringify({route:'独立办差',reason:'修订',draft:'改写为通知',mode:'express',template:0,ministries:['rites']})
      await send()
      await click(button('另办修订稿'))
      assert.equal(runs.length,2)
      assert.notEqual(runs[1].edictId,first)
      const rows=(await callApi(harness,'GET','/sansheng-api/libu/edicts')).body.edicts
      assert.match(rows.find(e=>e.id===runs[1].edictId).brief,/改写为通知.*[\s\S]*模拟原稿正文/)
      assert.equal(rows.find(e=>e.id===first).brief,'测试直接办理')
      await click(button('返回草稿'))
      assert.equal(el.querySelector('[aria-label="圣旨正文"]').value,'保留未发草稿')
    }finally{global.fetch=originalFetch}
  }finally{
    await act(async()=>r.unmount());el.remove()
    MOCK_STATE.config.roles=originalRoles
    harness.ctx.get=old;window.confirm=confirm
  }
})


test('模型超时、迟到回包与冲突分派都不写任务',async()=>{
  const h=createHarness(),old=h.ctx.get
  let finish,late,reply,runs=0
  h.ctx.get=k=>k==='llm'?{models:[{provider:'bionic',model:'模拟本机'}],
    async *stream(){
      runs++
      if(!reply)await new Promise(resolve=>{finish=resolve})
      yield {type:'text-delta',text:JSON.stringify(reply)}
      yield {type:'finish',reason:'stop'}
    }}:old(k)
  apply(h.ctx)
  const submit=()=>callApi(h,'POST','/sansheng-api/libu/route',{model:'模拟本机',automatic:true,confirm:true,brief:'虚构材料',templates:[]})
  const count=async()=> (await callApi(h,'GET','/sansheng-api/libu/edicts')).body.edicts.length
  const before=await count()
  const original=AbortSignal.timeout
  const controller=new AbortController()
  try{
    AbortSignal.timeout=ms=>{assert.equal(ms,240000);return controller.signal}
    late=submit()
    for(let i=0;i<100&&!finish;i++)await new Promise(done=>setTimeout(done,5))
    assert.ok(finish)
    controller.abort(new DOMException('模拟超时','TimeoutError'))
    const timeout=await late
    assert.equal(timeout.status,504)
    assert.match(timeout.body.error,/超时.*尚未创建任务/)
  }finally{
    AbortSignal.timeout=original
    reply={route:'独立办差',reason:'过期',template:0,mode:'express',ministries:['rites']}
    finish?.()
  }
  for(const bad of [{route:'日常问答',answer:''},{route:'独立办差',template:0,mode:'standard',ministries:['rites','rites']}]){
    reply={reason:'模拟',...bad}
    assert.equal((await submit()).status,502)
  }
  assert.equal(runs,3)
  assert.equal(await count(),before)
})


test('追问必须确认，超过上限或缺少上轮答复时不发送',async()=>{
  const h=createHarness(),old=h.ctx.get
  let calls=0
  h.ctx.get=k=>k==='llm'?{models:[{provider:'bionic',model:'测试'}],async *stream(){calls++}}:old(k)
  apply(h.ctx)
  // 路由只等待项目台账；读一次奏折，确保独立存储也已完成初始化后再清理。
  assert.equal((await callApi(h,'GET','/sansheng-api/libu/edicts')).status,200)
  for(const [confirmPrevious,reply] of [[false,'模拟答复'],[true,''],[true,'字'.repeat(8000)]]){
    const res=await callApi(h,'POST','/sansheng-api/libu/route',{model:'测试',confirm:true,automatic:true,templates:[],brief:'继续',confirmPrevious,previous:{question:'问',reply}})
    assert.equal(res.status,400)
  }
  assert.equal(calls,0)
})

test('奏折阁按项目归并，签收在前，预览按真实轮次请求并只展示文本',async()=>{
  const el=document.createElement('div')
  document.body.append(el)
  const r=ReactDOMClient.createRoot(el)
  const original=global.fetch,reads=[]
  const click=async b=>act(async()=>{b.click();await new Promise(done=>setTimeout(done,60))})
  const reply=data=>({ok:true,json:async()=>({ok:true,...data})})
  let unavailable=false
  const decisions=[]
  const second={name:'大稿.txt',size:300000,hash:'def',seq:2}
  const text='<b>模拟原文</b>'
  const task={...MOCK_STATE.tasks[0],status:'done'}
  const file={name:'样稿.md',size:Buffer.byteLength(text),hash:'abc'}
  global.fetch=async(url,init)=>{
    if(url.endsWith('/state'))return reply({...await (await original(url,init)).json(),state:{...MOCK_STATE,tasks:[task,{...task,id:'other',projectId:'other',title:'另一项目记录'}]}})
    if(url.includes('/libu/edicts?'))return reply({edicts:[
      {id:'pending',brief:'待签稿',status:'awaiting-approval',result:'### 1. 礼部 · 编写\n✓ 模拟回奏正文',steps:[{seq:1,ministry:'rites',title:'编写',status:'done',summary:'模拟回奏正文'}],artifacts:[{...file,seq:1},second]},
      {id:'linked',brief:'关联稿',status:'done',sourceTaskId:task.id,projectId:task.projectId},
      {id:'signed',brief:'签收稿',status:'done',decision:{decision:'accept',at:1,finalFile:second}}]})
    if(url.includes('/libu/delivery?')){
      if(unavailable)return new Response('',{status:503})
      if(!url.includes('&hash='))return reply({currentIndex:2,editions:[
        {index:0,notes:['旧稿'],files:[]},{index:2,notes:[],files:[file,second]}]})
      reads.push(url)
      return reads.length===1?new Response(text,{headers:{'Content-Type':'application/octet-stream'}}):new Response('',{status:400})
    }
    if(url.endsWith('/libu/decision')){decisions.push(JSON.parse(init.body));return reply({ok:true})}
    return original(url,init)
  }
  try{
    await act(async()=>r.render(React.createElement(appPage,{})))
    await act(async()=>{await new Promise(done=>setTimeout(done,150))})
    await click(el.querySelector('[aria-label="奏折阁"]'))
    const list=el.querySelector('.sh-results')
    assert.equal(list.querySelectorAll('article').length,3)
    assert.doesNotMatch(list.textContent,/另一项目记录/)
    assert.match(list.querySelector('article').textContent,/待签稿.*待指定定稿.*未签收/)
    const scope=()=>list.querySelectorAll('.outcome-nav button')
    await click(scope()[1])
    assert.equal(list.querySelectorAll('article').length,1)
    await click(scope()[2])
    assert.equal(list.querySelectorAll('article').length,2)
    assert.equal(list.querySelector('article').dataset.outcome,'final')
    await click(scope()[0])
    await click([...list.querySelectorAll('.sh-slip')].find(b=>b.textContent.includes('测试任务')))
    assert.match(list.textContent,/查看原奏折 · 关联稿/)
    assert.equal(list.querySelector('dialog').open,false)
    assert.equal(reads.length,0)
    const filter=list.querySelector('[aria-label="筛选本轮文件"]')
    await enterText(filter,'大稿.TXT')
    assert.equal(list.querySelectorAll('a[download]').length,1)
    assert.match(list.querySelector('a').href,/index=2/)
    await enterText(filter,'不存在')
    assert.match(list.textContent,/未找到文件/)
    assert.equal(list.querySelectorAll('a').length,0)
    await click(list.querySelector('.sh-file-filter button'))
    assert.equal(list.querySelectorAll('a[download]').length,2)
    assert.equal(reads.length,0)
    const preview=()=>list.querySelector('.sh-actions button')
    assert.equal(list.querySelectorAll('.sh-actions button').length,1)
    await click(preview())
    assert.match(reads[0],/index=2&hash=abc/)
    assert.equal(list.querySelector('pre').textContent,text)
    assert.equal(list.querySelector('pre b'),null)
    const originalClipboard=Object.getOwnPropertyDescriptor(window.navigator,'clipboard')
    try{
      let copied=''
      Object.defineProperty(window.navigator,'clipboard',{configurable:true,value:{writeText:async value=>{copied=value}}})
      await click(list.querySelector('.sh-reading button'))
      assert.equal(copied,text)
      assert.match(list.textContent,/已复制/)
      window.navigator.clipboard.writeText=async()=>{throw Error()}
      await click(list.querySelector('.sh-reading button'))
      assert.equal(window.getSelection().toString(),text)
      assert.match(list.textContent,/请手动复制/)
    }finally{
      if(originalClipboard)Object.defineProperty(window.navigator,'clipboard',originalClipboard)
      else delete window.navigator.clipboard
    }
    await click(preview());await click(preview())
    assert.equal(list.querySelector('.sh-reading'),null)
    assert.match(list.textContent,/无法预览/)
    assert.ok(list.querySelector('a[download]'))
    await click(list.querySelector('.sh-back'))
    assert.equal(list.querySelector('.sh-result-body'),null)
    await click(list.lastElementChild.querySelector('.sh-slip'))
    assert.equal(list.querySelectorAll('.sh-result-body').length,1)
    await click([...list.querySelectorAll('.sh-slip')].find(b=>b.textContent.includes('测试任务')))
    await click(list.querySelector('.sh-result-body>div>button'))
    await click(el.querySelector('.cq-rite button'))
    const target=el.querySelector('.sh-results article:first-of-type')
    assert.match(target.textContent,/测试任务/)
    assert.equal(target.querySelector('.sh-slip').getAttribute('aria-expanded'),'true')
    await click(el.querySelector('[aria-label="史馆"]'))
    await click(el.querySelector('[aria-label="奏折阁"]'))
    assert.equal(el.querySelector('.sh-result-body'),null)
    unavailable=true
    await click([...el.querySelectorAll('.sh-results .sh-slip')].find(b=>b.textContent.includes('待签稿')))
    assert.ok(el.querySelector('.case-back'),'待签稿单击直达核阅')
    assert.equal(el.querySelector('.sh-results .sh-result-body'),null)
    assert.equal(el.querySelector('.sh-finished a[download]'),null)
    assert.equal(el.querySelector('.sh-finished .sh-launcher').textContent,'各步回奏')
    assert.equal(el.querySelector('.sh-finished dialog').open,false)
    assert.equal(el.querySelector('.sh-finished pre').textContent,'模拟回奏正文')
    unavailable=false
    await click(el.querySelector('.sh-finished [role=alert] button'))
    assert.ok(el.querySelector('.sh-finished a[download]'))
    assert.match(el.querySelector('.sh-finished').textContent,/模拟回奏正文/)
    const view=id=>el.querySelector('.sh-record [data-view="'+id+'"]')
    assert.equal(view('results').getAttribute('aria-pressed'),'true')
    assert.ok(el.querySelector('.case-back').textContent.includes('返回成果'))
    await click(view('steps'))
    assert.match(el.querySelector('.team-steps').textContent,/礼部/)
    await click(view('scene'))
    assert.ok(el.querySelector('.sh-record .mn-original'))
    await click(view('results'))
    assert.equal(view('results').getAttribute('aria-pressed'),'true')
    const accept=el.querySelector('.sh-receipt button')
    assert.ok(accept.disabled)
    await enterText(el.querySelector('.sh-receipt input'),'已核对模拟稿')
    assert.ok(accept.disabled)
    const pick=el.querySelector('[aria-label="指定定稿"]')
    await act(async()=>{pick.selectedIndex=2;pick.dispatchEvent(new window.Event('change',{bubbles:true}))})
    await click(accept)
    assert.deepEqual(decisions,[{edictId:'pending',note:'已核对模拟稿',decision:'accept',finalFile:{seq:2,name:'大稿.txt',hash:'def'}}])

  }finally{global.fetch=original;await act(async()=>r.unmount());el.remove()}
})

async function enterText(field,value){
  await act(async()=>{
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field),'value').set.call(field,value)
    field.dispatchEvent(new window.Event('input',{bubbles:true}))
  })
}

test('君臣密奏检索已载入消息，保留草稿，切换会话清除查找',async()=>{
  const el=document.createElement('div')
  document.body.append(el)
  const root=ReactDOMClient.createRoot(el)
  const original=global.fetch
  const click=b=>act(async()=>{b.click();await new Promise(done=>setTimeout(done,45))})
  const button=name=>[...el.querySelectorAll('button')].find(b=>b.textContent===name)
  const response=result=>({ok:true,json:async()=>({ok:true,result})})
  const requests=[]
  global.fetch=async(url,init)=>{
    if(url.includes('/chat/')){
      requests.push(url)
      if(url.endsWith('/list'))return response({chats:[{id:'a',title:'布展',lastMessage:'模拟书目'},{id:'b',title:'参展单位'}]})
      if(url.endsWith('/history'))return response({id:'a',messages:[
        {role:'user',text:'第一条 [ABC]？'},{role:'assistant',text:'中间'},{role:'user',text:'第三条 [abc]'}]})
      throw Error('不应调用其他会话接口')
    }
    return original(url,init)
  }
  try{
    await act(async()=>root.render(React.createElement(appPage,{})))
    await act(async()=>new Promise(done=>setTimeout(done,150)))
    await click(button('君臣密奏'))
    await click(el.querySelector('[title="查看历史会话"]'))
    await enterText(el.querySelector('[aria-label="搜索历史会话"]'),'书目')
    assert.equal(el.querySelectorAll('.sh-chat-history-open').length,1)
    await click(el.querySelector('.sh-chat-history-open'))
    const draft=el.querySelector('.sh-chat textarea')
    await enterText(draft,'未发送的草稿')
    await click(button('查找对话'))
    const search=el.querySelector('[aria-label="查找当前对话"]')
    await enterText(search,'[abc]')
    assert.equal(el.querySelector('mark').textContent,'[ABC]')
    await click(button('下一条'))
    assert.equal(el.querySelector('mark').textContent,'[abc]')
    await click(button('下一条'))
    assert.equal(el.querySelector('mark').textContent,'[ABC]')
    await enterText(search,'未命中')
    assert.match(el.querySelector('.sh-find').textContent,/无匹配/)
    await click(button('结束查找'))
    assert.equal(draft.value,'未发送的草稿')
    assert.equal(requests.length,2)
    await click(button('查找对话'))
    await click(el.querySelector('[title="开启新会话"]'))
    assert.equal(el.querySelector('.sh-find'),null)
  }finally{global.fetch=original;await act(async()=>root.unmount());el.remove()}
})

test('引用快照区分摘录、原稿与旧记录，差异保留行号且长文限制计算',()=>{
  const code=readFileSync(new URL('../../client.js',import.meta.url),'utf8')
  const {lineChanges,referenceOf,revisionDivider}=new Function(code.slice(code.indexOf('    const revisionDivider='),code.indexOf('    function Difference('))+';return {lineChanges,referenceOf,revisionDivider}')()
  const before='第一行\n二楼\n相同\n三楼'
  const after='第一行\r\n三楼\n相同\n三楼\n增加'
  assert.deepEqual(lineChanges(before,after).rows.map(r=>[r.op,r.line,r.text]),[['删',2,'二楼'],['增',2,'三楼'],['增',5,'增加']])
  assert.deepEqual(lineChanges('甲','甲').rows,[])
  assert.equal(lineChanges('甲\n'.repeat(1000),'乙\n'.repeat(1000)).large,true)
  const ref=fields=>referenceOf({id:'edict-current',brief:'修订'+revisionDivider+JSON.stringify({来源:'edict-original · 回奏',原文:before,...fields})})
  assert.equal(ref({}).id,'edict-original')
  assert.equal(ref({原奏折:null}).id,null)
  assert.equal(ref({原奏折:'edict-current'}).id,null)
  assert.equal(ref({摘录:true}).kind,'引用摘录')
  assert.equal(referenceOf({brief:'缺失'+revisionDivider+'{'}),null)
})

test('本机处理文档须同源，拒绝伪格式、过长正文和未确认的扫描',async()=>{
  const h=createHarness()
  apply(h.ctx)
  const path='/sansheng-api/libu/document'
  const panel={socket:{remoteAddress:'127.0.0.1'},headers:{origin:'http://localhost:8080',host:'localhost:8080','x-sansheng-panel':'1'}}
  const body={action:'write',format:'docx',text:'模拟中文稿\n三楼与二楼 <测试> & 核验'}
  assert.equal((await callApi(h,'POST',path,body)).status,403)
  for(const invalid of [{action:'ocr',format:'png'},{action:'ocr',format:'pdf',page:-1,confirm:true},
    {action:'read',format:'pdf',bytes:'YWJjZA=='},{...body,format:'exe'},{...body,text:'一'.repeat(100001)}]){
    assert.equal((await callApi(h,'POST',path,invalid,panel)).status,400)
  }
})

test('模拟 Word 正文离线往返，保留中文和特殊字符',async t=>{
  const {documentJob}=await import('../../src/documents.mjs')
  const text='模拟中文稿\n三楼与二楼 <测试> & 核验'
  let bytes
  try{bytes=(await documentJob({action:'write',format:'docx',text})).bytes}
  catch(err){if(err.message.includes('缺少 Python'))return t.skip('未安装 Python 3');throw err}
  assert.equal((await documentJob({action:'read',format:'docx',bytes})).text,text)
  await assert.rejects(documentJob({action:'read',format:'docx',bytes:'UEsDBAABAgM='}))
})

test('本机表格识别还原列和空格，不将模型输出当网页执行',async()=>{
  const {tableText}=await import('../../src/documents.mjs')
  assert.equal(tableText('<fcel>项目<fcel>数量<nl><fcel>展板<ecel><nl>'),'项目\t数量\n展板\t')
  assert.equal(tableText('<script>模拟</script>'),'<script>模拟</script>')
})


test('办理位置区分候旨、复核、退回和实际入阁，旧裁决不能遮蔽续办',async()=>{
  const {Messenger}=new Function('React','h',source.slice(source.indexOf('const MESSENGER_SVG'),source.indexOf('    function pendingRows('))+';return {Messenger}')(React,React.createElement)
  const el=document.createElement('div'),root=ReactDOMClient.createRoot(el)
  const draw=async(status,stage,decision,steps=[])=>{
    const item={status,stage,mode:'standard',steps,decision:decision?{decision}:undefined}
    await act(async()=>root.render(React.createElement(Messenger,{item,target:'独立办差',mode:'standard',phase:status})))
    return el.querySelector('.hm-post[aria-current]')?.textContent
  }
  try{
    assert.equal(await draw('queued'),'御案')
    assert.equal(await draw('running','executing','reject',[{seq:1,title:'核对',ministry:'works',status:'running'}]),'六部')
    assert.match(el.querySelector('.jg-current').textContent,/核对/)
    assert.equal(await draw('running','rechecking'),'复核')
    assert.equal(await draw('awaiting-approval'),'御批')
    assert.equal(await draw('review','executing','reject'),'退回')
    assert.equal(await draw('done',null,'accept'),'入阁')
    assert.notEqual(await draw('done'),'入阁')
    assert.equal(await draw('interrupted'),undefined)
  }finally{await act(async()=>root.unmount())}
})

const joint=new Function(source.slice(source.indexOf('    const MINISTRIES ='),source.indexOf('    function ministerArt'))+
  source.slice(source.indexOf('    const dept=s=>'),source.indexOf('    function DispatchSummary('))+
  ';return {teamwork,repairScope,contribution}')()

test('只把实际同时执行的工单列为并行，暂停、中断和复核不误报',()=>{
  const steps=[{seq:1,ministry:'works',status:'running'},{seq:2,ministry:'rites',status:'running'},
    {seq:3,ministry:'justice',status:'pending',after:[1,2]}]
  const current={status:'running',stage:'executing',steps}
  const state=joint.teamwork(current)
  assert.equal(state.running,'工部、礼部 · 2 步并行')
  assert.deepEqual(state.next.map(s=>s.seq),[3])
  assert.equal(state.count,'0 / 3 步')
  for(const change of [{waiting:true},{stage:'rechecking'},{status:'stopped'},{status:'interrupted'}]){
    assert.equal(joint.teamwork({...current,...change}).active.length,0)
  }
  assert.equal(joint.teamwork({...current,steps:steps.map(s=>({...s,status:'pending'}))}).running,'')
})

test('区分前序未完成、待接收、已接收和不一致的移交记录',()=>{
  const prior={seq:1,ministry:'works',status:'running',deliverable:'原稿.md'}
  const target={seq:2,ministry:'rites',status:'pending',after:[1]}
  const file={seq:1,name:'原稿.md',hash:'x'}
  const edge=()=>joint.teamwork({steps:[prior,target],artifacts:[file]}).edges(target)[0]
  assert.equal(edge().state,'等候移交')
  prior.status='done'
  assert.equal(edge().state,'待接收')
  target.status='running'
  assert.equal(edge().state,'无接收记录')
  target.handoffs=[{seq:1,ministry:'works',file:file.name,hash:file.hash}]
  assert.equal(edge().state,'已接收')
  assert.equal(edge().file,file.name)
  file.hash='different'
  assert.equal(edge().state,'待核对')
  assert.equal(edge().file,'')
  target.handoffs=[]
  target.status='blocked'
  assert.equal(edge().state,'移交受阻')
  prior.status='failed'
  assert.equal(edge().state,'前序受阻')
  target.after=[20]
  assert.equal(edge().state,'待核对')
})

test('整改范围与执行端一致，分叉后汇合的步骤只重办一次',async()=>{
  const {prepareIntervention}=await import('../../src/coordination.mjs')
  const steps=[[],[1],[1],[],[2,3,4],[5]].map((after,i)=>({after,seq:i+1,status:'done'}))
  const e={workspace:'mock',status:'review',steps,decision:{decision:'reject',note:'修改第一步'}}
  for(const {seq} of steps){
    const change=prepareIntervention(e,{round:'mock',resume:true,intervention:{seq,kind:'repair',note:'测试'}})
    assert.deepEqual([...joint.repairScope(steps,seq)],change.redo)
  }
  assert.deepEqual([...joint.repairScope(steps,1)],[1,2,3,5,6])
  assert.equal(joint.teamwork({...e,interventions:[{kind:'repair',redo:[1,2]},{kind:'repair',redo:[5,6]},{kind:'guide'}]}).redo.has(1),false)
})

test('文件来源由本轮名称与校验值唯一匹配，旧版、同名冲突和未办结均不猜测',()=>{
  const file={seq:2,name:'指引.md',hash:'new'}
  const step={seq:2,ministry:'rites',status:'done',deliverable:file.name}
  const e={artifacts:[file],steps:[step]}
  assert.equal(joint.contribution(e,file),step)
  assert.equal(joint.contribution(e,{...file,hash:'old'}),null)
  assert.equal(joint.contribution({...e,artifacts:[file,{...file,seq:3}]},file),null)
  step.status='pending'
  assert.ok(!joint.contribution(e,file))
})

const flowFunctions=new Function(
  source.slice(source.indexOf('    function flowHash('),source.indexOf('    function useFlow('))+
  source.slice(source.indexOf('    function pendingRows('),source.indexOf('    function Reading('))+
  source.slice(source.indexOf('    function signed('),source.indexOf('    function Ceremony('))+
  source.slice(source.indexOf('    function deskRows('),source.indexOf('    function useFlowScroll('))+
  'return {flowRows,flowSnapshot,flowStamp,deskRows,flowFacts,flowChange}')()

test('流转看板仅跟踪实质进展，离开重进保留未读，逐项阅读',()=>{
  const {flowStamp,flowSnapshot}=flowFunctions
  const e={id:'one',status:'running',stage:'executing',steps:[{seq:1,status:'running'}]}
  const first=flowSnapshot(null,[['a',flowStamp(e)]])
  assert.equal(first.a[1],false)
  assert.deepEqual(flowSnapshot(first,[['a',flowStamp({...e,updatedAt:1200})]]),first)
  e.steps[0].status='done'
  const records=[['a',flowStamp(e)],['b',flowStamp({status:'queued'})]]
  const changes=flowSnapshot(first,records)
  assert.ok(changes.a[1]&&changes.b[1])
  const back=flowSnapshot(JSON.parse(JSON.stringify(changes)),records,new Set(['b']))
  assert.ok(back.a[1]&&!back.b[1])
  assert.notEqual(flowStamp(e),flowStamp({...e,artifacts:[{hash:'changed'}]}))
  assert.notEqual(flowStamp(e),flowStamp({...e,stage:'rechecking'}))
})
test('流转看板按工作包关联去重，无签收依据的独立记录不算办结',()=>{
  const {flowRows,deskRows}=flowFunctions
  const task={id:'a',projectId:'p',status:'done',dispatch:{edictId:'b'}}
  const done={id:'b',sourceTaskId:'a',projectId:'p',status:'done'}
  const rows=flowRows([done,{id:'c',status:'done'},{id:'d',status:'done',decision:{decision:'accept'}}],[task])
  assert.equal(rows.length,2)
  assert.equal(deskRows(rows,{filter:'已办结'}).length,2)
  assert.equal(deskRows(rows,{filter:'待处理'}).length,0)
  assert.equal(rows.find(r=>r.task).items[0],done)
})
test('流转看板区分正常在办、协办待批阅、暂停与未派工作包',()=>{
  const {flowRows,deskRows}=flowFunctions
  const rows=flowRows([{id:'r',status:'running'},{id:'a',status:'running',steps:[{assist:{status:'pending'}}]},
    {id:'p',status:'running',control:'paused'}],[{id:'t',status:'planned'}])
  const lanes=Object.fromEntries(deskRows(rows,{}).map(r=>[r.id,r.lane]))
  assert.deepEqual(lanes,{r:'办理中',a:'待处理',p:'待处理',t:'待启动'})
  assert.deepEqual(deskRows(rows,{filter:'待批阅'}).map(r=>r.id),['a'])
})

test('任务卡保存最新实际变化，不保存任务正文，轮询和已读互不干扰',()=>{
  const {flowSnapshot,flowFacts,flowStamp,flowChange}=flowFunctions
  const e={id:'x',brief:'私有内容',status:'running',stage:'executing',steps:[{seq:1,status:'running',ministry:'works'}]}
  const record=()=>[['x',flowStamp(e),flowFacts(e)]]
  const start=flowSnapshot(null,record())
  e.steps[0].status='done'
  const next=flowSnapshot(start,record())
  assert.equal(next.x[3],'工部已回奏')
  assert.doesNotMatch(JSON.stringify(next),/私有内容/)
  assert.deepEqual(flowSnapshot(next,record()),next)
  assert.equal(flowSnapshot(next,record(),new Set(['x'])).x[3],null)
  assert.equal(flowChange(next.x[2],flowFacts({...e,stage:'rechecking'})),'转门下复核')
  assert.equal(flowChange(next.x[2],flowFacts({...e,status:'awaiting-approval',sourceTaskId:'p'})),'成果已提交，待登记')
  assert.equal(flowChange(next.x[2],flowFacts({...e,steps:[{...e.steps[0],assist:{status:'pending'}}]})),'工部申请协办')
})

test('环览按实际路线选择节点，退回后续办不沿用旧裁决',()=>{
  const {orbitData,orbitPath}=new Function('React',source.slice(source.indexOf('const MESSENGER_SVG'),source.indexOf('    function pendingRows('))+';return {orbitData,orbitPath}')(React)
  const e={status:'running',stage:'executing',mode:'express',steps:[]}
  assert.deepEqual(orbitData(e).nodes.map(n=>n.name),['下旨','直派','六部','复核','御批','入阁'])
  assert.equal(orbitData({...e,mode:'grand',status:'council'}).current,'council')
  assert.equal(orbitData({...e,status:'review',decision:{decision:'reject'}}).current,'decision')
  assert.equal(orbitData({...e,decision:{decision:'reject'}}).current,'executing')
  assert.equal(orbitData({...e,status:'done'}).current,'decision')
  assert.equal(orbitData({...e,status:'done',decision:{decision:'accept'}}).current,'archive')
  for(const n of [5,6,7,8]){
    const point=orbitPath(95,154)
    for(let j=0;j<32;j++){
      const [x,y]=point(j/32),[u,v]=point(j/32+1/n)
      assert.ok(Math.abs(x-u)>46||Math.abs(y-v)>62)
    }
  }
})

const folio=new Function(source.slice(source.indexOf('    function pageTime('),source.indexOf('    function VolumeRecord('))+';return {pageTime,pageTiming,revisionFor}')()

test('奏册按事件标时，不用任务时间补写旧案或显示倒序回奏',()=>{
  const e={updatedAt:1797300000000,steps:[{seq:1,status:'done'}]}
  assert.deepEqual(folio.pageTiming(e,'step1'),['开办 · 未记录','回奏 · 未记录'])
  for(const t of [null,'未知',0,-1,Number.MAX_SAFE_INTEGER])assert.equal(folio.pageTime(t),'未记录')
  Object.assign(e.steps[0],{startedAt:e.updatedAt,finishedAt:e.updatedAt-1})
  assert.equal(folio.pageTiming(e,'step1')[1],'时间待核对')
  e.steps[0].status='running'
  assert.equal(folio.pageTiming(e,'step1').length,1)
})

test('整改意见仅关联明确的退回轮次，区分重新拟制、续办与同轮封驳',()=>{
  const returned={revision:{source:'decision',comments:['补充入口']}}
  const e={previousRounds:[returned,{resumed:true}]}
  assert.equal(folio.revisionFor(e,'decision').round,1)
  assert.equal(folio.revisionFor(e,'rechecking').rowId,'check')
  assert.equal(folio.revisionFor(e,'executing'),null)
  e.previousRounds[1].resumed=false
  assert.equal(folio.revisionFor(e,'decision'),null)
  assert.equal(folio.revisionFor({previousRounds:[{note:'旧案'}]},'rechecking'),null)
  e.review={verdict:'approve'}
  e.vetoes=[{issues:['缺少入口']},{issues:['补充时间']}]
  assert.deepEqual(folio.revisionFor(e,'reviewing').comments,['补充时间'])
  e.review.verdict='reject'
  assert.equal(folio.revisionFor(e,'reviewing'),null)
})

function manuscriptTools(host=window){
  const hash=source.slice(source.indexOf('    function flowHash('),source.indexOf('    function flowStamp('))
  const tools=source.slice(source.indexOf('    function passages('),source.indexOf('    function Reading(',source.indexOf('    function passages(')))
  return new Function('React','window',hash+tools+';return {passages,draftPatch,restorePatch,useManuscript}')(React,host)
}

test('段号忽略空行，重复关键词逐处定位并保留缩进',()=>{
  const {passages}=manuscriptTools()
  const text='甲😀.*.*\r\n  \r\n  乙.*\n丙'
  const hits=passages(text,'.*')
  assert.deepEqual(hits.map(x=>x.line),[1,1,2])
  assert.deepEqual(hits.map(x=>text.slice(x.from,x.to)),['.*','.*','.*'])
  const [part]=passages(text,' #2 ')
  assert.equal(text.slice(part.start,part.end),'  乙.*')
  for(const q of ['#0','#4','丁',' '])assert.deepEqual(passages(text,q),[])
})

test('暂存差异可恢复多处编辑和清空，非法区间回到原文',()=>{
  const {draftPatch,restorePatch}=manuscriptTools()
  const text='首段\n\n中段😀\n末段'
  for(const next of ['新'+text+'改','',text,text.replace('😀','🌊'),'尾']){
    assert.equal(restorePatch(text,draftPatch(text,next)),next)
  }
  for(const patch of [null,[-1,0,''],[2,1,''],[0,999,''],[1,2,3]])assert.equal(restorePatch(text,patch),text)
})

test('禁用暂存时，关闭编辑器仍保护草稿，其他文件及版本互不影响',async()=>{
  const host=new window.EventTarget()
  const {useManuscript}=manuscriptTools(host)
  const view=ReactDOMClient.createRoot(document.createElement('div'))
  let current
  function Probe({id,text}){
    current=useManuscript(id,text)
    return null
  }
  const open=(id,text)=>React.act(async()=>{view.render(React.createElement(Probe,{id,text}))})
  const leave=()=>host.dispatchEvent(new window.Event('beforeunload',{cancelable:true}))
  try{
    await open('甲','原文')
    await React.act(async()=>current.update('修订'))
    assert.equal(current.local,false)
    await React.act(async()=>view.render(null))
    assert.equal(leave(),false)
    await open('乙','原文')
    assert.equal(current.dirty,false)
    await open('甲','另版')
    assert.equal(current.dirty,false)
    await open('甲','原文')
    assert.equal(current.draft,'修订')
    await React.act(async()=>current.update('原文'))
    assert.equal(leave(),true)
  }finally{await React.act(async()=>view.unmount())}
})

test('章节按非空段号定位，忽略正文、单一标题和部门描述',()=>{
  const chapters=new Function(source.slice(source.indexOf('    function chapterList('),source.indexOf('    function usePassage('))+';return chapterList')()
  assert.deepEqual(chapters('第一章 说明\n第二部门负责。'),[])
  assert.deepEqual(chapters('# 前言\r\n\r\n第二部门\n第二部分 目标\n一、 范围\n二、说明。').map(c=>c.line),[1,3,4])
})

test('相邻替换合并核对，中间有未变行的删除与新增分开',()=>{
  const {lineChanges,revisionGroups}=new Function(source.slice(source.indexOf('    function lineChanges('),source.indexOf('    function Difference('))+';return {lineChanges,revisionGroups}')()
  const groups=(a,b)=>revisionGroups(lineChanges(a,b).rows).map(g=>g.map(r=>r.text))
  assert.deepEqual(groups('甲\n中\n乙','丙\n中\n丁'),[['甲','丙'],['乙','丁']])
  assert.deepEqual(groups('删\n中','中\n增'),[['删'],['增']])
  assert.deepEqual(groups('同','同'),[])
})

test('定稿按步骤与轮次区分，旧记录有歧义时不标记',()=>{
  const {confirmedFile,receiptKey}=new Function(source.slice(source.indexOf('    function confirmedFile('),source.indexOf('    function Receipt('))+';return {confirmedFile,receiptKey}')()
  const f={name:'样稿',hash:'abc'},files=[{...f,seq:1},{...f,seq:2}]
  assert.equal(confirmedFile(files,f),null)
  assert.equal(confirmedFile(files,files[1]),files[1])
  assert.equal(confirmedFile(files,{...f,seq:3}),null)
  assert.equal(confirmedFile([files[0]],f),files[0])
  const e={id:'样例',status:'awaiting-approval',artifacts:files,attemptCount:1}
  for(const change of [{id:'另一份'},{attemptCount:2},{artifacts:[files[1]]},{status:'done'}])
    assert.notEqual(receiptKey(e),receiptKey({...e,...change}))
})

const sliceReader=(start,end)=>source.slice(source.indexOf('    '+start),source.indexOf('    '+end,source.indexOf('    '+start)))
const readerHash=sliceReader('function flowHash(','function flowStamp(')
test('双栏对照还原两稿，纯增删、空行和分段修改不串位',()=>{
  const pair=new Function(sliceReader('function lineChanges(','function applyChoices(')+sliceReader('function pairedRows(','function SidePanel(')+';return (a,b)=>pairedRows(lineChanges(a,b).rows,a,true)')()
  for(const [a,b] of [
    ['甲\n乙','前\n甲\n改\n后'],['甲\n乙\n丙','乙\n新增\n丙'],['标题\n\n删\n尾','标题\n尾\n新增'],
    ['甲\n乙\n丙\n丁','甲\nA\nB\n丙\nC'],['原稿',''],['','新稿'],['第一条\n第二条','第一条\n插入\n第二条']
  ]){
    const rows=pair(a,b)
    for(const [op,expected] of [['删',a],['增',b]]){
      const value=rows.flatMap(r=>r.pair?r.pair.filter(v=>v.op===op).map(v=>v.text):[r.plain]).join('\n')
      assert.equal(value,expected)
    }
  }
})
test('阅读位置按版本分区，损坏存储与禁用存储安全降级，不保存原文',()=>{
  let raw='{'
  const storage={getItem:()=>raw,setItem:(_,v)=>{raw=v}}
  const load=()=>new Function('window',readerHash+sliceReader('const positionCache=','function Reading(')+';return {lastPosition,rememberPosition,flowHash}')({localStorage:storage})
  const {lastPosition,rememberPosition,flowHash}=load()
  const id=flowHash(['工作包甲','模拟正文'])
  assert.equal(lastPosition(id),0)
  rememberPosition(id,0.45)
  assert.equal(load().lastPosition(id),0.45)
  assert.doesNotMatch(raw,/工作包甲|模拟正文/)
  assert.equal(lastPosition(flowHash(['工作包甲','新版正文'])),0)
  for(let i=0;i<90;i++)rememberPosition('k'+i,i)
  assert.equal(JSON.parse(raw).length,80)
  storage.setItem=()=>{throw Error('不可用')}
  rememberPosition(id,0.75)
  assert.equal(lastPosition(id),0.75)
  assert.equal(load().lastPosition(id),0)
})
test('工作包修订只关联同包、同一来源的原文与附件，换版和缺件均不猜测',()=>{
  const {taskParent,flowHash}=new Function(readerHash+sliceReader('function taskParent(','function TaskComparison(')+';return {taskParent,flowHash}')()
  const file={name:'清单.txt',path:'a'}
  const task={id:'task1',result:'回奏正文',deliverables:[{id:'doc1',content:'交付原文',files:[file,{...file,path:'b'}]}]}
  const ref={类型:'正文修订',工作包:task.id,交付记录:'doc1',原文标识:flowHash('交付原文')}
  const find=()=>taskParent(task,{id:'doc2',content:'修订',ref:JSON.stringify(ref)})
  assert.equal(find().text,'交付原文')
  task.deliverables[0].content='另一份'
  assert.ok(find().missing)
  ref.原文件={编号:flowHash([task.id,'doc1','a'])}
  assert.equal(find().file,file)
  task.deliverables[0].files.shift()
  assert.ok(find().missing)
  ref.工作包='task2'
  assert.equal(find(),null)
})

test('签收可沿当前分支跨稿核对，排除同名附件、并列稿、缺失父稿和循环',()=>{
  const {revisionPath,noteDifferences}=new Function(source.slice(source.indexOf('    function revisionPath('),source.indexOf('    function Receipt('))+';return {revisionPath,noteDifferences}')()
  const f={seq:1,hash:'a'},v={seq:1,revision:1,hash:'b',originalHash:'a',parentHash:'a'}
  const n={...v,revision:3,parentHash:'b',hash:'c'}
  const rows=[f,{...f,seq:2},v,{...v,hash:'branch',revision:2},n]
  assert.deepEqual(revisionPath(rows,n),[f,v,n])
  assert.deepEqual(revisionPath([f,n],n),[])
  assert.deepEqual(revisionPath([f,{...v,parentHash:'c'},n],n),[])
  assert.deepEqual(revisionPath([...rows,{...v}],n),[])
  const notes=[{id:'7',text:'已改',author:'礼部'}]
  assert.equal(noteDifferences(notes,notes).length,0)
  assert.equal(noteDifferences([{id:'7',text:'待改'}],notes)[0].after,'已改')
  assert.equal(noteDifferences(notes,[])[0].before,'已改')
})

test('OCR 低对比度与倾斜纠正只生成临时图，水平页、空页和超出范围的倾斜不旋转',async()=>{
  const {prepareScan}=await import('../../src/documents.mjs')
  const {inflateSync}=await import('node:zlib')
  function lines(angle,shade=0){
    const w=600,h=390,data=Buffer.alloc(w*h,238)
    for(let row=0;row<5;row++)for(let x=60;x<525;x++){
      if(x%18<4)continue
      const y=Math.round(76+row*59+Math.tan(angle*Math.PI/180)*(x-w/2))
      for(let j=0;j<6;j++)data[(y+j)*w+x]=shade
    }
    return Buffer.concat([Buffer.from('P5\n600 390\n255\n'),data])
  }
  for(const angle of [-9,-3,4,8]){
    const data=lines(angle,180),before=Buffer.from(data)
    const result=prepareScan(data)
    assert.ok(Math.abs(result.angle+angle)<.5)
    assert.equal(result.enhance,true)
    assert.deepEqual(data,before)
    const png=result.png,w=png.readUInt32BE(16),h=png.readUInt32BE(20)
    assert.ok(w>600&&h>390)
    const raw=inflateSync(png.subarray(41,41+png.readUInt32BE(33)))
    assert.equal(raw.length,(w+1)*h)
    const bands=[]
    for(let y=0;y<h;y++){
      const pixels=raw.subarray(y*(w+1)+1,(y+1)*(w+1))
      if(pixels.filter(n=>n<70).length>280)bands.push(y)
    }
    assert.ok(bands.length>=15)
    assert.equal(bands.filter((y,i)=>i===0||y>bands[i-1]+1).length,5)
  }
  assert.equal(prepareScan(lines(0)),null)
  assert.equal(prepareScan(lines(0,238)),null)
  assert.equal(prepareScan(lines(12)),null)
  assert.equal(prepareScan(lines(0,195)).angle,0)
  assert.equal(prepareScan(lines(0,195)).enhance,true)
  assert.throws(()=>prepareScan(lines(4).subarray(0,130)))
})

test('OCR 位图正反行序一致，损坏与超限尺寸不进入图像增强',async()=>{
  const {prepareScan}=await import('../../src/documents.mjs')
  const w=200,h=108
  function bmp(height){
    const bytes=Buffer.alloc(54+w*h*3,244)
    bytes.fill(0,0,54)
    bytes.write('BM')
    bytes.writeUInt32LE(54,10)
    bytes.writeInt32LE(w,18)
    bytes.writeInt32LE(height,22)
    bytes.writeUInt16LE(24,28)
    for(let y=20;y<32;y++){
      const start=54+3*w*(height<0?y:h-1-y)
      bytes.fill(178,start+45,start+440)
    }
    return bytes
  }
  const a=prepareScan(bmp(h)),b=prepareScan(bmp(-h))
  assert.ok(a.enhance)
  assert.deepEqual(a.png,b.png)
  assert.throws(()=>prepareScan(bmp(100000)))
  assert.throws(()=>prepareScan(bmp(h).subarray(0,1000)))
})

test('低清小字增强保留不同灰阶，输入和原始像素坐标不变',async()=>{
  const {prepareScan}=await import('../../src/documents.mjs')
  const {inflateSync}=await import('node:zlib')
  const w=420,h=300
  const raw=Buffer.alloc(w*h,232)
  for(const y of [30,74,118,162,206]){
    for(let j=0;j<10;j++)raw.fill(209,(y+j)*w+22,(y+j)*w+185)
  }
  for(let j=0;j<10;j++)raw.fill(194,(260+j)*w+22,(260+j)*w+49)
  const input=Buffer.concat([Buffer.from('P5\n420 300\n255\n'),raw])
  const {png,angle,enhance}=prepareScan(input)
  assert.equal(angle,0)
  assert.equal(enhance,true)
  assert.equal(png.readUInt32BE(16),w)
  assert.equal(png.readUInt32BE(20),h)
  const pixels=inflateSync(png.subarray(41,41+png.readUInt32BE(33)))
  const at=(x,y)=>pixels[y*(w+1)+x+1]
  assert.ok(at(32,265)<at(32,35))
  assert.ok(at(32,35)<at(32,60))
  assert.deepEqual(prepareScan(input).png,png)
})

test('四向探测拒绝空白、低分和方向冲突',async()=>{
  const {bestTurn}=await import('../../src/documents.mjs')
  assert.equal(bestTurn([0,0,0,0]),null)
  assert.equal(bestTurn([0,5,0,1]),null)
  assert.equal(bestTurn([2,26,28,1]),null)
  for(let i=0;i<4;i++)assert.equal(bestTurn([0,1,2,3].map(j=>j===i?30:4)),i)
})

test('横竖互转与倒置逐像素可逆，不写入原始缓冲',async()=>{
  const {turnSheet}=await import('../../src/documents.mjs')
  const a={w:3,h:2,pixels:Buffer.from([1,2,3,4,5,6])}
  assert.deepEqual([...turnSheet(a,1).pixels],[4,1,5,2,6,3])
  assert.deepEqual([...turnSheet(a,2).pixels],[6,5,4,3,2,1])
  for(const t of [1,2,3])assert.deepEqual(turnSheet(turnSheet(a,t),4-t),a)
  assert.deepEqual([...a.pixels],[1,2,3,4,5,6])
})

test('梯形纸面拉正，四角标记位置保持，缺边、背景和普通页面不裁切',async()=>{
  const {flattenSheet}=await import('../../src/documents.mjs')
  const w=600,h=420,pixels=Buffer.alloc(w*h,48)
  const sheet={w,h,pixels}
  assert.equal(flattenSheet(sheet),null)
  for(let y=40;y<=380;y++){
    const x=Math.round(100-60*(y-40)/340)
    pixels.fill(234,y*w+x,y*w+w-x)
  }
  for(const [x,y] of [[143,84],[457,84],[106,318],[494,318]]){
    for(let j=-20;j<20;j++)pixels.fill(25,(y+j)*w+x-20,(y+j)*w+x+20)
  }
  const saved=Buffer.from(pixels)
  const out=flattenSheet(sheet)
  assert.ok(out.w>=510&&out.h>=340)
  for(const fx of [.125,.875])for(const fy of [.15,.85]){
    assert.ok(out.pixels[Math.round(fy*out.h)*out.w+Math.round(fx*out.w)]<60)
  }
  assert.deepEqual(pixels,saved)
  pixels.fill(234,0,100*w)
  assert.equal(flattenSheet(sheet),null)
  pixels.fill(255)
  assert.equal(flattenSheet(sheet),null)
})

test('文字行优先探测横竖方向，空白及密集页面无方向',async()=>{
  const {scanAxis,turnSheet}=await import('../../src/documents.mjs')
  const w=600,h=420,pixels=Buffer.alloc(w*h,255),sheet={w,h,pixels}
  assert.equal(scanAxis(sheet),null)
  for(const y of [50,130,210,300])pixels.fill(20,y*w,(y+12)*w)
  assert.equal(scanAxis(sheet),0)
  assert.equal(scanAxis(turnSheet(sheet,1)),1)
  assert.equal(scanAxis(turnSheet(sheet,2)),0)
  assert.equal(scanAxis({...sheet,pixels:Buffer.alloc(w*h)}),null)
})

test('局部反光只加强可见淡笔画，纯白区不填字，原数据不变',async()=>{
  const {recoverLight}=await import('../../src/documents.mjs')
  const w=600,h=420,pixels=Buffer.alloc(w*h,255),sheet={w,h,pixels}
  assert.equal(recoverLight(sheet),null)
  for(let y=40;y<320;y+=20)for(let j=0;j<6;j++){
    const pos=(y+j)*w
    pixels.fill(15,pos+20,pos+120)
    pixels.fill(230,pos+180,pos+340)
  }
  const saved=Buffer.from(pixels)
  const out=recoverLight(sheet)
  assert.ok(out.pixels[102*w+230]<200)
  assert.equal(out.pixels[102*w+25],15)
  assert.equal(out.pixels[115*w+240],255)
  assert.deepEqual(pixels,saved)
})

test('弯曲行拉直且保留首尾，直行及单行不强行校正',async()=>{
  const {straightenRows}=await import('../../src/documents.mjs')
  const w=600,h=420
  function page(bow,lines){
    const pixels=Buffer.alloc(w*h,255)
    for(let x=36;x<564;x++)for(const y of lines){
      const r=y+Math.round(bow*(2*x/(w-1)-1)**2)
      for(let j=0;j<9;j++)pixels[(r+j)*w+x]=12
    }
    return {pixels,w,h}
  }
  const lines=[60,140,220,300]
  assert.equal(straightenRows(page(0,lines)),null)
  assert.equal(straightenRows(page(45,[100])),null)
  for(const bow of [46,-46]){
    const source=page(bow,lines),saved=Buffer.from(source.pixels)
    const out=straightenRows(source)
    assert.ok(out.h>h)
    assert.equal(out.pixels.filter(n=>n===12).length,saved.filter(n=>n===12).length)
    const top=x=>Math.floor(out.pixels.findIndex((n,i)=>n===12&&i%w===x)/w)
    assert.ok(Math.abs(top(48)-top(300))<=3)
    assert.deepEqual(source.pixels,saved)
  }
})

test('浅灰背景四边可辨才校正，近白背景与残缺纸面安全回退',async()=>{
  const {flattenSheet}=await import('../../src/documents.mjs')
  const w=600,h=420
  const make=bg=>{
    const pixels=Buffer.alloc(w*h,bg)
    for(let y=40;y<=380;y++){
      const x=Math.round(100-60*(y-40)/340)
      pixels.fill(252,y*w+x,y*w+w-x)
    }
    return {pixels,w,h}
  }
  assert.ok(flattenSheet(make(203)))
  assert.equal(flattenSheet(make(232)),null)
  const broken=make(203)
  broken.pixels.fill(252,0,40*w)
  assert.equal(flattenSheet(broken),null)
})

test('只对稀疏大字页缩放，有小字页脚、密集行或尺寸不足则保留分辨率',async()=>{
  const {largePrint}=await import('../../src/documents.mjs')
  const w=1600,h=1040,pixels=Buffer.alloc(w*h,255),sheet={w,h,pixels}
  const line=(top,height)=>pixels.fill(35,top*w,(top+height)*w)
  assert.equal(largePrint(sheet),false)
  for(const y of [100,250,400,550,700])line(y,50)
  assert.equal(largePrint(sheet),true)
  assert.equal(largePrint({...sheet,w:800}),false)
  line(980,14)
  assert.equal(largePrint(sheet),false)
  pixels.fill(255)
  for(let y=0;y<960;y+=53)line(y,48)
  assert.equal(largePrint(sheet),false)
})

test('左对齐倾斜直行不误当成弯曲页',async()=>{
  const {straightenRows}=await import('../../src/documents.mjs')
  const w=1000,h=650
  for(const deg of [2,5,8,-7,10]){
    const pixels=Buffer.alloc(w*h,255)
    for(let x=110;x<660;x++)for(const y of [135,210,290,390,470]){
      const row=y+Math.round(Math.tan(deg*Math.PI/180)*(x-500))
      for(let q=0;q<15;q++)pixels[(row+q)*w+x]=15
    }
    assert.equal(straightenRows({pixels,w,h}),null)
  }
})

test('扫描表格保留二维合并、真实空格，不接受断裂或越界关系',async()=>{
  const {scanGrid,tableText}=await import('../../src/documents.mjs')
  const raw='<fcel>活动<lcel><fcel>日期<nl><ucel><xcel><ecel><nl>'
  const grid=scanGrid(raw)
  assert.equal(grid.width,3)
  assert.deepEqual(grid.rows[0][0],{row:0,col:0,width:2,height:2})
  assert.equal(grid.rows[1][0].col,2)
  assert.equal(tableText(raw),'活动\t\t日期\n\t\t')
  for(const s of ['<ucel>','<fcel>A<lcel><nl><ucel><ecel>','<fcel>A<nl><fcel>B<ecel>','<fcel>A<xcel>','<fcel>'.repeat(65)])assert.equal(scanGrid(s),null)
})

test('扫描页码按原顺序去重，拒绝空范围、倒序、超长和越界',()=>{
  const pages=new Function(sliceReader('function scanPages(','function scanDocument(')+';return scanPages')()
  assert.deepEqual(pages('4，1-3,2,7至8'),[1,2,3,4,7,8])
  assert.equal(pages('1-10').length,10)
  for(const s of ['0','1-11','2-1','1-10,11','5001','2.2','1,,2',''])assert.deepEqual(pages(s),[])
})

test('批次中断保留页码，重试后恢复表格偏移，正文改列时禁用表格',()=>{
  const {merge,aligned}=new Function(sliceReader('function scanDocument(','function Scan(')+sliceReader('function gridAligned(','function DocumentEditor(')+';return {merge:scanDocument,aligned:gridAligned}')()
  const grid={rows:[[{col:0},{col:1}]],width:2}
  const map=new Map([[3,{text:'甲\t乙',grid}],[1,{text:'一\n二'}]])
  const build=()=>merge({name:'书展.pdf'},[1,2,3],map)
  assert.match(build().text,/第 2 页】\n〔此页未识别〕/)
  map.set(2,{text:'页脚'})
  const {text,tables}=build()
  assert.equal(text.split('\n')[tables[0].start],'甲\t乙')
  assert.ok(aligned(tables,text,text))
  assert.equal(aligned(tables,text.replace('\t',''),text),false)
})

test('独立表格可自动识别，正文混排不强制切换，重复页脚只出现一次',async()=>{
  const {pageFeatures,footerResult}=await import('../../src/documents.mjs')
  const w=500,h=700,pixels=Buffer.alloc(w*h,255)
  for(const y of [80,200,320,440])pixels.fill(0,y*w+30,y*w+471)
  for(let y=80;y<=440;y++)for(const x of [30,240,470])pixels[y*w+x]=0
  for(let y=650;y<=661;y++)pixels.fill(30,y*w+42,y*w+155)
  const f=pageFeatures({pixels,w,h})
  assert.equal(f.table,true)
  assert.deepEqual(f.footer,{left:42,right:154,top:650,bottom:661})
  pixels.fill(20,22*w,22*w+80)
  assert.equal(pageFeatures({pixels,w,h}).table,false)
  assert.equal(footerResult('编号 01','编号01'),'编号 01')
  assert.match(footerResult('正文','编号 02'),/页脚候选，需核对/)
})

test('统计 PDF 页数仍检查大小、格式及内容',async()=>{
  const {documentJob}=await import('../../src/documents.mjs')
  await assert.rejects(documentJob({action:'scan-count',format:'png'}),/格式/)
  await assert.rejects(documentJob({action:'scan-count',format:'pdf',bytes:'YWJjZGVm'}),/格式/)
})

test('跨页仅归并连续同表头，断页、不同列和改名均留作独立表格',()=>{
  const group=new Function(sliceReader('function tableGroups(','function ScanTable(')+';return tableGroups')()
  const rows=[[{col:0,height:2},{col:1,height:1}],[{col:1,height:1}],[{col:0,height:1}]]
  const tables=[1,2,4,5].map((page,i)=>({page,width:2,rows,start:i*3}))
  const text='展区\t名额\n\t周六\nA\t1\n'.repeat(3)+'展区\t容量\n\t周六\nC\t3'
  assert.deepEqual(group(tables,text).map(g=>g.items.length),[2,1,1])
  tables[1].width=3
  assert.equal(group(tables,text).length,4)
})

test('无框分栏须多行对齐，双行页脚独立去重，正文混排拒绝强制成表',async()=>{
  const {pageFeatures,footerResult}=await import('../../src/documents.mjs')
  const w=600,h=800,pixels=Buffer.alloc(w*h,255)
  const rect=(x,y,width)=>{for(let j=0;j<12;j++)pixels.fill(40,(y+j)*w+x,(y+j)*w+x+width)}
  for(const y of [60,140,220,300])for(const x of [55,225,430])rect(x,y,74)
  for(const y of [720,758])rect(40,y,150)
  const info=pageFeatures({w,h,pixels})
  assert.equal(info.borderless,true)
  assert.equal(info.widths.length,3)
  assert.equal(info.footers.length,2)
  assert.equal(footerResult('甲方 01','甲方01\n乙方02'),'甲方 01\n\n〔页脚候选，需核对〕\n乙方02')
  rect(50,410,488)
  assert.equal(pageFeatures({w,h,pixels}).table,false)
})

test('扫描表重建为可编辑 Word，合并、转义和空格保留，重叠或越界拒绝',async()=>{
  const {documentJob,scanGrid,tableText}=await import('../../src/documents.mjs')
  const raw='<fcel>展区<fcel>人数<lcel><nl><ucel><fcel>甲<fcel>乙<nl><fcel>A&B<fcel>12<ecel><nl>'
  const table={...scanGrid(raw),start:0,widths:[2,1,1],heights:[1,1,1]}
  const make=t=>documentJob({action:'write',format:'docx',text:tableText(raw),scanTables:[t]})
  const result=await make(table)
  const layout=await documentJob({action:'layout',format:'docx',bytes:result.bytes})
  assert.equal(layout.tables[0][0][0].height,2)
  assert.equal(layout.tables[0][0][1].width,2)
  assert.equal(layout.tables[0][2].length,3)
  await assert.rejects(make({...table,start:1}))
  await assert.rejects(make({...table,widths:[0,2,1]}))
  table.rows[0][1].col=0
  await assert.rejects(make(table))
})

test('无表头续页只在相邻列宽、数据类型及行数支持时合看，可随时分开',()=>{
  const group=new Function(sliceReader('function tableGroups(','function ScanTable(')+';return tableGroups')()
  const rows=Array.from({length:3},()=>[{col:0,height:1},{col:1,height:1},{col:2,height:1}])
  const a={width:3,page:1,rows,start:0,widths:[100,120,100]},b={...a,page:2,start:3}
  const text='区域\t人数\t组别\n东区\t11\t甲\n南区\t12\t乙\n西区\t14\t丙\n北区\t15\t丁\n中区\t17\t甲'
  assert.equal(group([a,b],text)[0].inferred,true)
  assert.equal(group([a,b],text,true).length,2)
  assert.equal(group([a,{...b,widths:[80,150,90]}],text).length,2)
  assert.equal(group([a,{...b,page:3}],text).length,2)
  assert.equal(group([a,b],text.replace('14','未报')).length,2)
})

test('图文取样限制在独立色块，表头配色不转成图片',async()=>{
  const {pageArt}=await import('../../src/documents.mjs')
  const w=300,h=400,rgb=Buffer.alloc(w*h*3,255)
  const paint=(x,y,width,height,color)=>{
    for(let row=y;row<y+height;row++)rgb.fill(Buffer.from(color,'hex'),(row*w+x)*3,(row*w+x+width)*3)
  }
  paint(40,32,64,15,'124967')
  assert.equal(pageArt(rgb,w,h,null).picture,undefined)
  paint(38,134,216,108,'cce8eb')
  const {picture}=pageArt(rgb,w,h,null)
  assert.deepEqual([picture.before,picture.width,picture.height,picture.ink],[1,216,108,'124967'])
  assert.ok(picture.png.startsWith('iVBOR'))
  assert.equal(pageArt(rgb,w,h,{}).header.fill,'cce8eb')
  paint(38,263,216,64,'cce8eb')
  assert.equal(pageArt(rgb,w,h,null).picture,undefined)
})

test('页脚按原页定位，候选值与图片不混入追问正文',()=>{
  const merge=new Function(sliceReader('function scanDocument(','function Scan(')+';return scanDocument')()
  const r=merge({name:'书展.pdf'},[1,2],new Map([[1,{text:'首页'}],[2,{text:'标题\n说明\n编号.02',footerLines:[2],variants:{2:'编号-02'},picture:{before:1,png:'abc'}}]]))
  const item=r.layout[0]
  assert.equal(r.text.split('\n')[item.at],'说明')
  assert.equal(r.text.split('\n')[item.foot[0]],'编号.02')
  assert.equal(item.variants[item.foot[0]],'编号-02')
  assert.ok(!r.text.includes('abc'))
})

test('混排导出拒绝错误坐标和无效图片',async()=>{
  const {documentJob}=await import('../../src/documents.mjs')
  const write=item=>documentJob({action:'write',format:'docx',text:'书展',scanTables:[],scanLayout:[item]})
  await assert.rejects(write({foot:[-1]}))
  await assert.rejects(write({foot:[],at:0,picture:{width:20,height:20,png:'abc'}}))
})

function pairedScan(){
  const w=400,h=600,rgb=Buffer.alloc(w*h*3,255)
  function paint(x,y,a,b,color){
    for(let i=y;i<y+b;i++)rgb.fill(Buffer.from(color,'hex'),(i*w+x)*3,(i*w+x+a)*3)
  }
  for(const x of [32,228]){
    for(const y of [90,360])paint(x,y,66,9,'194569')
    paint(x,x===32?170:195,133,100,x===32?'006699':'994422')
  }
  return {rgb,w,h,paint}
}

test('并排插图分开取样，独立保留左右图高差和文字颜色',async()=>{
  const {pageArt}=await import('../../src/documents.mjs')
  const {rgb,w,h,paint}=pairedScan()
  const {pictures,columns}=pageArt(rgb,w,h,null)
  assert.equal(pictures.length,2)
  assert.notEqual(pictures[0].png,pictures[1].png)
  assert.ok(columns.spacing[1].before>columns.spacing[0].before)
  assert.equal(columns.groups[0][0][0].ink,'194569')
  paint(120,360,160,9,'194569')
  assert.equal(pageArt(rgb,w,h,null).columns,undefined)
})

test('双栏跨页行号不偏移，正文行数不符则按原顺序核阅',async()=>{
  const {pageArt}=await import('../../src/documents.mjs')
  const {rgb,w,h}=pairedScan()
  const scan=new Function(sliceReader('function scanDocument(','function Scan(')+';return scanDocument')()
  const page={...pageArt(rgb,w,h,null),text:'甲\n乙\n丙\n丁\n页脚',footerLines:[4]}
  const merge=()=>scan({name:'模拟.pdf'},[3,6],new Map([[3,{text:'起始'}],[6,page]]))
  const {layout,text}=merge()
  assert.deepEqual(layout[0].columns.ids.map(i=>text.split('\n')[i]),['甲','乙','丙','丁'])
  page.text+='\n不确定'
  assert.equal(merge().layout[0].columns,null)
})

test('双栏重建拒绝覆盖未选正文、页脚或重复行',async()=>{
  const {documentJob,pageArt}=await import('../../src/documents.mjs')
  const {rgb,w,h}=pairedScan()
  const {columns}=pageArt(rgb,w,h,null)
  const make=(ids,foot)=>documentJob({action:'write',format:'docx',text:'甲\n乙\n丙\n丁\n戊',scanTables:[],scanLayout:[{foot,columns:{...columns,ids}}]})
  await assert.rejects(make([0,1,2,4],[]))
  await assert.rejects(make([0,1,2,3],[3]))
  await assert.rejects(make([0,1,2,2],[]))
})

test('自由编排保留左右图及通栏文字，未选图不进入导出数据',async()=>{
  const {pageArt}=await import('../../src/documents.mjs')
  const {rgb,w,h,paint}=pairedScan()
  paint(30,440,335,11,'194569')
  const make=new Function(sliceReader('function scanDocument(','function Scan(')+sliceReader('function initialFlow(','function FlowDesk(')+';return {scanDocument,initialFlow,scanPayload}')()
  const source={...pageArt(rgb,w,h,null),text:'甲\n乙\n丙\n丁\n通栏\n编号',footerLines:[5]}
  const page=make.scanDocument({name:'编排.pdf'},[1],new Map([[1,source]])).layout[0]
  assert.deepEqual(page.columns.ids,[0,1,2,3])
  const flow=make.initialFlow(page)
  assert.deepEqual(flow.lanes,[[0,'p0',2],[1,'p1',3],[4]])
  const result=make.scanPayload(page,flow,{'1-1':true},{})
  assert.deepEqual(result.flow.lanes,[[0,2],[1,'p1',3],[4]])
  assert.equal(result.pictures.length,1)
  assert.ok(!JSON.stringify(result).includes(source.pictures[0].png))
  assert.deepEqual(result.foot,[5])
})

test('自定义分栏拒绝重复行、遗漏、无效栏宽、跨页与未知图片',async()=>{
  const {documentJob}=await import('../../src/documents.mjs')
  const build=(lanes,widths=[55,45],text='甲\n乙\n丙')=>documentJob({action:'write',format:'docx',text,scanTables:[],scanLayout:[{foot:[],flow:{ids:[0,1,2],lanes,widths}}]})
  await assert.rejects(build([[0,0],[1],[2]]))
  await assert.rejects(build([[0],[1],[]]))
  await assert.rejects(build([[0],[1],[2]],[90,10]))
  await assert.rejects(build([[0],[1],[2]],undefined,'甲\n【第 2 页】\n丙'))
  await assert.rejects(build([[0,'p0'],[1],[2]]))
  const out=await build([[1],[0],[2]])
  assert.ok(out.bytes.startsWith('UEs'))
})

test('纯文字页面按行取色，没检测到图时仍可自由编排',async()=>{
  const {pageArt}=await import('../../src/documents.mjs')
  const {rgb,w,h,paint}=pairedScan()
  rgb.fill(255)
  paint(20,25,130,16,'154957')
  paint(20,80,200,10,'225661')
  const art=pageArt(rgb,w,h,null)
  assert.equal(art.lineStyles[0].ink,'154957')
  assert.ok(art.lineStyles[0].size>art.lineStyles[1].size)
  const make=new Function(sliceReader('function scanDocument(','function Scan(')+sliceReader('function initialFlow(','function FlowDesk(')+';return {scanDocument,initialFlow}')()
  const page=make.scanDocument({name:'书展.pdf'},[4],new Map([[4,{text:'标题\n正文',...art}]])).layout[0]
  assert.deepEqual(make.initialFlow(page).lanes,[[0,1],[]])
  assert.deepEqual(page.styles[1],art.lineStyles[1])
})

test('中文续页只定位唯一的页首，重复页首保留手动核对',async()=>{
  const {rebuiltPages}=await import('../../src/documents.mjs')
  const src='【第 2 页】\n山水画册与亲子工坊\n说明\n【第 6 页】\n春日书展与城市阅读\n正文'
  assert.deepEqual(rebuiltPages(src,'山水画册与亲子工坊\f续页\f春日书展 与城市阅读\f'),{2:1,6:3})
  assert.deepEqual(rebuiltPages(src,'山水画册与亲子工坊\f山水画册与亲子工坊\f春日书展与城市阅读'),{6:3})
  assert.deepEqual(rebuiltPages(src,'完全不同的文档'),{})
})

test('中文页脚复读仅合并尾部唯一易混字符，不猜测实际编号',async()=>{
  const {footerVariant}=await import('../../src/documents.mjs')
  const rows=['说明','内部编号 BOOK-01']
  assert.equal(footerVariant(rows,'内 部 编号 BOOK-O1'),1)
  assert.equal(footerVariant(rows,'内部编号 BOOK-02'),-1)
  assert.equal(footerVariant([...rows,rows[1]],'内部编号 BOOK-O1'),-1)
  assert.equal(footerVariant(['内部编号\tBOOK-01'],'内部编号 BOOK-O1'),-1)
})

test('本机编排记录只存位置和选择，拦截损坏或缺行的记录',()=>{
  const slice=sliceReader('function initialFlow(','function FlowDesk(')
  const store=new Map()
  const {layoutRecord,readLayout}=new Function('window',slice+';return {layoutRecord,readLayout}')({localStorage:{getItem:k=>store.get(k)}})
  const l={page:4,ids:[2,4],foot:[7],pics:[{at:2,png:'图片内容'}],picture:true}
  const f={ids:[2,4],widths:[60,40],lanes:[[4,'p0'],[2],[]],font:'serif',wrap:{p0:'right'},text:'模拟原文'}
  const data=layoutRecord([l],{flows:{4:f},images:{4:true},single:{},chosen:0})
  store.set('甲',JSON.stringify(data))
  assert.doesNotMatch(store.get('甲'),/模拟原文|图片内容/)
  assert.deepEqual(readLayout('甲',[l]).flows[4].lanes,f.lanes)
  assert.deepEqual(readLayout('乙',[l]),{})
  assert.equal(readLayout('甲',[{...l,ids:[2,5]}]).error,true)
  store.set('甲','{')
  assert.equal(readLayout('甲',[l]).error,true)
})

test('重复标题以正文区分跨页位置，同文或倒序时不猜页码',async()=>{
  const {rebuiltPages}=await import('../../src/documents.mjs')
  const a='书展说明\n第一批读者走进东侧展厅，沿长廊前往服务台。'
  const b='书展说明\n第二批读者走进西侧展厅，沿庭院前往服务台。'
  const source='【第 1 页】\n'+a+'\n【第 8 页】\n'+b
  assert.deepEqual(rebuiltPages(source,a+'\f续页\f另一页\f'+b),{1:1,8:4})
  assert.deepEqual(rebuiltPages(source,b+'\f'+a),{})
  assert.deepEqual(rebuiltPages(source.replace(b,a),a+'\f'+a),{})
  assert.deepEqual(rebuiltPages(source,a+'\f'+a+'\f'+b),{8:3})
  assert.deepEqual(rebuiltPages('【第 1 页】\n书展说明\n短文','书展说明\n短文'),{})
})

test('低清增强只处理单幅整页，收边不改原始数据与边缘内容',async()=>{
  const {scanDensity,softenSteps,trimScanSpace}=await import('../../src/documents.mjs')
  const line='1 0 image 410 574 rgb 3 8 jpeg no 1 0 49 49 19K 3%'
  assert.equal(scanDensity(line,1),574)
  assert.equal(scanDensity(line,2),0)
  assert.equal(scanDensity(line+'\n'+line,1),0)
  assert.equal(scanDensity(line.replace('49 49','300 300'),1),0)
  const pixels=Buffer.alloc(10000,250),sheet={pixels,w:100,h:100}
  assert.equal(trimScanSpace(sheet),null)
  for(let y=10;y<90;y+=5)pixels.fill(55,100*y+8,100*y+92)
  const before=Buffer.from(pixels)
  const out=softenSteps(sheet,40)
  assert.ok(trimScanSpace(out).w<100)
  assert.deepEqual(before,pixels)
  pixels[0]=0
  assert.equal(trimScanSpace(sheet),null)
  assert.equal(softenSteps(sheet,0),null)
})

test('低清页脚不把复读乱码替换进中文正文，冲突编号分开核对',async()=>{
  const {lowFooter}=await import('../../src/documents.mjs')
  const rows=['阅读材料','内部编号 BOOK-01']
  assert.equal(lowFooter(rows,'Ame BOOK-01'),1)
  assert.equal(lowFooter(rows,'Ame BOOK-02'),-1)
  assert.equal(lowFooter([...rows,rows[1]],'Ame BOOK-01'),-1)
  assert.equal(lowFooter(['正文末段','附录'],'Ame BOOK-01'),-1)
})

test('同页核阅按候选稿原始行号合并改字、恢复删除和移除新增段，保留换行',()=>{
  const {lineChanges,revisionGroups,applyChoices}=new Function(sliceReader('function lineChanges(','function proofFile(')+';return {lineChanges,revisionGroups,applyChoices}')()
  const a='开头\n删去\n第一节\n原稿\n第二节\n尾声'
  const b='开头\r\n第一节\r\n修订稿\r\n第二节\r\n追加\r\n尾声'
  const groups=revisionGroups(lineChanges(a,b).rows)
  assert.equal(groups.length,3)
  const merge=edits=>applyChoices(b,groups,new Set(),new Map(edits))
  assert.equal(merge([[0,'恢复'],[1,'新稿\n续行'],[2,null]]),'开头\r\n恢复\r\n第一节\r\n新稿\r\n续行\r\n第二节\r\n尾声')
  assert.equal(merge([[1,'']]),'开头\r\n第一节\r\n\r\n第二节\r\n追加\r\n尾声')
  assert.equal(merge([]),b)
})

test('长批注按共同首尾定位改动，新增、移除和中文扩展字符保留完整',()=>{
  const changedSpan=new Function(source.slice(source.indexOf('    function changedSpan('),source.indexOf('    function NoteDiff('))+';return changedSpan')()
  const head='确认开幕时间。'.repeat(200)
  assert.deepEqual(changedSpan(head+'𠮷日',head+'𠮸日'),[[head,'𠮷','日'],[head,'𠮸','日']])
  assert.deepEqual(changedSpan(undefined,'新增')[1],['','新增',''])
  assert.deepEqual(changedSpan('删除',undefined)[0],['','删除',''])
  assert.deepEqual(changedSpan('原稿','原稿')[0],['原稿','',''])
})

test('逐条批注保留修改，复杂批注只读，大字号可还原',async()=>{
  const {WordNotes,useReviewSize}=new Function('React','h',source.slice(source.indexOf('    function useReviewSize('),source.indexOf('    function noteDraft('))+';return {WordNotes,useReviewSize}')(React,React.createElement)
  const el=document.createElement('div'),view=ReactDOMClient.createRoot(el)
  const notes=[{id:1,text:'确认入口',editable:true,line:0},{id:2,text:'图文锚点',editable:false}]
  function Page(){
    const [index,go]=React.useState(0),[draft,update]=React.useState('')
    const [large,toggle]=useReviewSize()
    return React.createElement('div',{'data-large':large},toggle,React.createElement(WordNotes,{items:notes,index,go,draft:'原段',changes:JSON.parse(draft||'[]'),update}))
  }
  const click=selector=>act(async()=>el.querySelector(selector).click())
  try{
    await act(async()=>view.render(React.createElement(Page)))
    await click('.review-size')
    assert.equal(el.firstChild.dataset.large,'true')
    await enterText(el.querySelector('textarea'),'入口设在东厅')
    await click('.note-bar button:last-child')
    assert.equal(el.querySelector('textarea').disabled,true)
    await click('.note-bar button:first-child')
    assert.equal(el.querySelector('textarea').value,'入口设在东厅')
    await click('.review-size')
    assert.equal(el.firstChild.dataset.large,'false')
  }finally{await act(async()=>view.unmount())}
})

test('桌面核阅仅限宿主已核验的本机所有者，拒绝跨站、失效身份和错误端口',async()=>{
  const h=createHarness()
  apply(h.ctx)
  await callApi(h,'GET','/sansheng-api/libu/edicts')
  await callApi(h,'GET','/sansheng-api/state')
  const path='/sansheng-api/libu/document'
  const exact=h.routes.filter(r=>r.kind==='exact'&&r.auth==='required')
  assert.deepEqual(exact.map(r=>r.path),['document','revision','bundle'].map(n=>'/sansheng-api/libu/'+n))
  const route=exact.find(r=>r.path===path)
  const owner={principal:{kind:'owner'},signal:{aborted:false}}
  const run=async(peer,patch={},remoteAddress='127.0.0.1',url=path)=>{
    const harness={routes:[{kind:'prefix',handler:(req,res)=>route.handler(req,res,peer)}]}
    const headers={host:'127.0.0.1:8080','x-sansheng-panel':'1',...patch}
    return (await callApi(harness,'POST',url,{action:'invalid'},{headers,socket:{remoteAddress,localPort:8080}})).status
  }
  assert.equal(await run(owner),400)
  for(const p of [undefined,{}, {...owner,signal:{aborted:true}},{...owner,principal:{kind:'guest'}}])assert.equal(await run(p),403)
  for(const patch of [{origin:'null'},{origin:'https://other.invalid'},{referer:'https://other.invalid/'},{'sec-fetch-site':'cross-site'},{host:'localhost:9999'},{'x-sansheng-panel':''}])
    assert.equal(await run(owner,patch),403)
  assert.equal(await run(owner,{},'192.0.2.1'),403)
  assert.equal(await run(owner,{},'127.0.0.1','/sansheng-api/libu/access'),403)
})

test('纸本御案区分独立办差与项目，列表与看板共用筛选，收起表单保留草稿',async()=>{
  const el=document.createElement('div')
  document.body.append(el)
  const root=ReactDOMClient.createRoot(el)
  const original=global.fetch
  const click=async b=>{assert.ok(b);await act(async()=>b.click())}
  const button=t=>[...el.querySelectorAll('button')].find(b=>b.textContent===t)
  global.fetch=async(url,init)=>{
    if(url.includes('/libu/edicts?'))return {ok:true,json:async()=>({ok:true,edicts:[{id:'paper-solo',brief:'独立办差样稿',status:'done',steps:[],decision:{decision:'accept'}}]})}
    return original(url,init)
  }
  try{
    await act(async()=>root.render(React.createElement(appPage,{})))
    await act(async()=>new Promise(resolve=>setTimeout(resolve,120)))
    await click(el.querySelector('[aria-label="御案"]'))
    const list=()=>el.querySelector('.paper-list')
    assert.match(list().textContent,/独立办差样稿/)
    await click(button('仅当前项目'))
    assert.doesNotMatch(list().textContent,/独立办差样稿/)
    await click(button('仅独立办差'))
    assert.equal(list().querySelectorAll('article').length,1)
    await enterText(el.querySelector('[aria-label="搜索待办"]'),'样稿')
    await click(button('横向看板'))
    assert.equal(el.querySelector('[aria-label="搜索待办"]').value,'样稿')
    await click(button('切换列表'))
    assert.match(list().textContent,/独立办差样稿/)
    await click(button('项目章程'))
    await click(el.querySelector('.sh-create'))
    const title=()=>el.querySelector('.paper-form input')
    await enterText(title(),'临时章程')
    await act(async()=>document.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Escape'})))
    assert.ok(!title())
    await click(el.querySelector('.sh-create'))
    assert.equal(title().value,'临时章程')
    await click(button('舍弃草稿'))
    await click(button('确认舍弃'))
    await click(el.querySelector('.sh-create'))
    assert.equal(title().value,'')
  }finally{global.fetch=original;await act(async()=>root.unmount());el.remove()}
})

test('密奏关闭保留草稿，发送中防重复，失败恢复，成功清空',async()=>{
  const el=document.createElement('div')
  document.body.append(el)
  const root=ReactDOMClient.createRoot(el)
  const original=global.fetch
  const oldConfirm=window.confirm
  window.confirm=()=>true
  let count=0,finish
  global.fetch=async(url,init)=>{
    if(url.endsWith('/chat/preview'))return {ok:true,json:async()=>({result:{token:'demo',model:'示例',provider:'模拟',chars:4}})}
    if(!url.endsWith('/chat/send'))return original(url,init)
    count++
    return new Promise(resolve=>{finish=ok=>resolve({ok,status:ok?200:503,json:async()=>({ok,result:{reply:'模拟答复',chatId:'demo'},error:'暂时不可用'})})})
  }
  const click=async b=>{assert.ok(b);await act(async()=>b.click())}
  const open=()=>click([...el.querySelectorAll('button')].find(b=>b.textContent==='君臣密奏'))
  const close=()=>click(el.querySelector('[aria-label="关闭密奏"]'))
  const text=()=>el.querySelector('.sh-chat textarea')
  const send=()=>click(el.querySelector('.sh-chat-foot button.primary'))
  try{
    await act(async()=>root.render(React.createElement(appPage,{})))
    await act(async()=>new Promise(resolve=>setTimeout(resolve,120)))
    await open()
    await enterText(text(),'模拟草稿')
    await close()
    await open()
    assert.equal(text().value,'模拟草稿')
    await send()
    await send()
    assert.equal(count,1)
    await act(async()=>finish(false))
    assert.equal(text().value,'模拟草稿')
    await send()
    await act(async()=>finish(true))
    assert.equal(count,2)
    await close()
    await open()
    assert.equal(text().value,'')
  }finally{window.confirm=oldConfirm;global.fetch=original;await act(async()=>root.unmount());el.remove()}
})
