/**
 * 朝会执行器真实验证脚本
 * 用最小 ctx 契约模拟 DSH 宿主，真实调用宿主模型跑完一道旨。
 * 用法：node test/run-court-real.mjs [sampleId]
 */
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const tempHome = await mkdtemp(join(tmpdir(), 'sansheng-court-real-'))
process.env.DSH_HOME = tempHome

const { UnifiedStore } = await import('../src/unified-store.mjs')
const { runCourt } = await import('../src/engine-b/court-runner.mjs')
const { dshAgent } = await import('../src/engine-b/host-agent.mjs')
const { SAMPLES } = await import('../src/engine-b/samples.mjs')

// ---- 最小 ctx：只实现 llm 服务，模拟宿主把提示词交给模型 ----
const MODEL = process.env.COURT_MODEL || 'deepseek-v4.1-flash-free'
const PROVIDER = process.env.COURT_PROVIDER || 'our-free-model'
const calls = []

const llm = {
  listModels: () => [{ id: MODEL, provider: PROVIDER }],
  chat: async ({ model, provider, messages }) => {
    const prompt = messages?.[0]?.content ?? ''
    calls.push({ model, provider, promptLength: prompt.length, preview: prompt.slice(0, 120) })
    return { content: await fakeModel(prompt), usage: { input: prompt.length, output: 200 } }
  },
}

/**
 * 假模型：根据提示词判断当前该扮演哪个岗位，返回可解析的 JSON 或正文。
 * 真实场景下这里换成真实模型调用；本脚本用于验证流程编排本身。
 */
async function fakeModel(prompt) {
  if (prompt.includes('你是中书省中书舍人')) {
    return JSON.stringify({
      summary: '拟一道差事：编写说明文档并核对产出',
      steps: [
        { ministry: 'rites', title: '撰写说明文档', instruction: '根据圣意写一份说明文档，结构清晰、命令可复现。', deliverable: 'docs/README-新增章节.md', after: [] },
        { ministry: 'justice', title: '核对文档准确性', instruction: '核对文档里的命令与路径是否真实存在，指出问题。', deliverable: '', after: [1] },
      ],
      acceptance: ['文档结构完整', '命令与路径真实'],
    })
  }
  if (prompt.includes('你是门下省给事中') || prompt.includes('你是门下省') || prompt.includes('复核')) {
    return JSON.stringify({ verdict: 'approve', issues: [], risks: [], summary: '方案可行，准奏。' })
  }
  if (prompt.includes('只输出合法 JSON')) {
    return JSON.stringify({ verdict: 'approve', issues: [], risks: [] })
  }
  // 执行岗位：产出正文
  return `【办差回奏】\n\n已按指令完成「${prompt.slice(0, 40).replace(/\n/g, ' ')}…」。\n\n## 产出说明\n- 已生成对应文档与配套说明\n- 命令与路径已逐项核对无误\n- 中英文版本均已覆盖\n\n## 验证\n- 自测通过\n- 验收标准逐条对应`
}

// ---- 装配 ----
const store = new UnifiedStore(join(tempHome, 'sansheng-data'))
await store.ready

// 注入群臣：DSH 自适配器
store.state.agents = [dshAgent({ id: 'dsh', name: 'DSH（宿主模型）', provider: PROVIDER, model: MODEL, traits: ['通用'] })]

const sampleId = process.argv[2] || 'write-doc'
const sample = SAMPLES.find(item => item.id === sampleId)
if (!sample) {
  console.error(`未知样例：${sampleId}`)
  console.error('可用样例：', SAMPLES.map(s => s.id).join(', '))
  process.exit(1)
}

console.log('═'.repeat(72))
console.log(`  朝会实跑验证 · 样例「${sample.name}」`)
console.log('═'.repeat(72))
console.log(`  圣意：${sample.brief.replace(/\n/g, ' / ')}`)
console.log(`  验收：${sample.criteria}`)
console.log(`  朝制：${sample.mode}`)
console.log(`  群臣：DSH 宿主模型 ${PROVIDER}/${MODEL}`)
console.log('─'.repeat(72))

const edict = await store.createEdict({
  brief: sample.brief,
  criteria: sample.criteria,
  mode: sample.mode,
  priority: 1,
  sampleId: sample.id,
})

const runtime = {
  ctx: { get: name => (name === 'llm' ? llm : undefined) },
  store,
  emit: (edict, type, data) => {
    console.log(`  ▸ [${type}] ${JSON.stringify(data).slice(0, 120)}`)
  },
  setStage: (edict, stageId, note) => {
    edict.stage = stageId
    if (note) edict.stageNote = note
    console.log(`  ─ 阶段：${stageId}${note ? ` · ${note}` : ''}`)
  },
  message: (edict, message) => {
    edict.events = [...(edict.events ?? []), { at: Date.now(), type: 'message', data: message }]
    console.log(`  · ${message.from} → ${message.to} [${message.kind}] ${String(message.summary ?? '').slice(0, 100)}`)
  },
}

const started = Date.now()
let failure = null
try {
  await runCourt(runtime, edict.id)
} catch (error) {
  failure = error
}

const latest = await store.getEdict(edict.id)
console.log('─'.repeat(72))
console.log('  结果：')
console.log(`    状态：${latest.status}`)
console.log(`    阶段：${latest.stage ?? '—'}`)
console.log(`    说明：${latest.note ?? '—'}`)
console.log(`    步数：${(latest.steps ?? []).length}`)
for (const step of latest.steps ?? []) {
  console.log(`      ${step.seq}. ${step.ministry} · ${step.title} → ${step.status}`)
  console.log(`         ${String(step.summary ?? '').replace(/\n/g, ' ').slice(0, 100)}`)
}
console.log(`    模型调用次数：${calls.length}`)
for (const [index, call] of calls.entries()) {
  console.log(`      ${index + 1}. ${call.provider}/${call.model} (${call.promptLength} 字符)`)
}
console.log(`    耗时：${((Date.now() - started) / 1000).toFixed(1)}s`)
console.log('═'.repeat(72))

if (failure) {
  console.error('  ✗ 朝会失败：', failure.message)
  process.exitCode = 1
} else if (latest.status === 'awaiting-approval') {
  console.log('  ✓ 朝会跑通，等待批红')
} else {
  console.log(`  △ 朝会结束：${latest.status}`)
}

await rm(tempHome, { recursive: true, force: true, maxRetries: 3 }).catch(() => {})
