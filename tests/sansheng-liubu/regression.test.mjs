import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  DEFAULT_ROLES, DEFAULT_LOCAL_MODEL, DEFAULT_LOCAL_PROVIDER, healthOf, initialState,
  makeTask, readiness, transition, validateRoleConfig,
} from '../../src/domain.js'
import { ProjectStore } from '../../src/store.js'
import { parseMultipart, saveAttachment, listAttachments, readAttachment } from '../../src/attachments.js'
import { loadKnowledgeBase, searchKnowledge } from '../../src/knowledge.js'

const ok = (c, m) => assert.ok(c, m)

// 领域模型
const p = { objective: '', scope: '', outOfScope: '', acceptance: '', startDate: '', endDate: '', milestones: [], manager: '' }
ok(readiness(p).ready === false && readiness(p).missing.length === 5, 'PMP 门禁缺 5 项时未通过')
Object.assign(p, { objective: '交付可审计闭环内容', scope: '完成看板与审批流程', outOfScope: '不做财务', acceptance: '可创建可审议可验收', startDate: '2026-01-01', endDate: '2026-12-31', milestones: [{ id: 'm1', name: '上线', date: '2026-12-01' }], manager: '项目经理' })
ok(readiness(p).ready === true, 'PMP 门禁字段齐备时通过')

const task = makeTask({ title: '编制计划', acceptance: '可审阅', department: 'zhongshu' }, 'p1')
ok(task.status === 'backlog', '任务初始状态为待拟')
ok(Array.isArray(task.attachments), '任务含 attachments 数组')
try { transition(p, task, 'working'); ok(false, '非法状态跳转被拦截') } catch { ok(true, '非法状态跳转被拦截') }
transition(p, task, 'planned'); transition(p, task, 'working')
try { transition(p, task, 'review'); ok(false, '无交付物不能回奏') } catch { ok(true, '无交付物不能回奏') }
task.result = '计划已完成'; task.deliverables = [{ id: 'd1', title: '章程', kind: 'document', content: '正文' }]
transition(p, task, 'review'); transition(p, task, 'done')
try { transition(p, task, 'working'); ok(false, '已完成不可回退') } catch { ok(true, '已完成不可回退') }

// 默认本地模型
ok(initialState().config.roles.chengxiang.provider === 'bionic', '默认角色 provider 为本机 Bionic 通道')
ok(initialState().config.roles.chengxiang.model === 'google/gemma-4-12b', '默认角色 model 为本机 Bionic 模型')
ok(DEFAULT_ROLES.length === 10, '角色共 10 个')
const emptyCfg = validateRoleConfig({ zhongshu: { provider: '', model: '' } })
ok(emptyCfg.zhongshu.provider === DEFAULT_LOCAL_PROVIDER, '空配置回填本地 provider')
const keptCfg = validateRoleConfig({ zhongshu: { provider: 'other', model: 'x' } })
ok(keptCfg.zhongshu.provider === 'other', '显式指定的其他 provider 不被覆盖')

// 存储
const dir = await mkdtemp(join(tmpdir(), 'sh-store-'))
const store = new ProjectStore(join(dir, 'state.json'))
await store.mutate(s => { s.projects.push({ id: 'p1', title: '测试', phase: 'planning', risks: [] }); s.tasks.push(makeTask({ title: '任务' }, 'p1')) })
const saved = JSON.parse(await readFile(join(dir, 'state.json'), 'utf8'))
ok(saved.schema === 3, '台账 schema 为 3')
ok(saved.revision === 2, '台账 revision 递增')
ok(saved.attachmentsMeta?.version === 1, '台账含附件元信息')

// 附件
const boundary = '----b'
const body = Buffer.from([
  `--${boundary}\r\nContent-Disposition: form-data; name="kind"\r\n\r\ndeliverable\r\n`,
  `--${boundary}\r\nContent-Disposition: form-data; name="refId"\r\n\r\ntask-t1\r\n`,
  `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="中文名.txt"\r\nContent-Type: text/plain\r\n\r\n内容\r\n`,
  `--${boundary}--\r\n`,
].join(''))
const req = Object.assign((async function* () { yield body })(), { headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } })
const parsed = await parseMultipart(req)
ok(parsed.fields.kind === 'deliverable', 'multipart 字段解析正确')
ok(parsed.files[0]?.filename === '中文名.txt', 'multipart 中文文件名正确')
const root = await mkdtemp(join(tmpdir(), 'sh-att-'))
const savedFile = await saveAttachment(root, parsed.fields.kind, parsed.fields.refId, parsed.files[0])
ok(savedFile.name === '中文名.txt', '附件保存保留中文名')
ok((await listAttachments(root, 'deliverable', 'task-t1')).length === 1, '附件列举正常')
ok((await readAttachment(root, savedFile.relativePath)).toString('utf8').includes('内容'), '附件下载内容正确')
try { await readAttachment(root, '../../etc/passwd'); ok(false, '路径穿越被拦截') } catch { ok(true, '路径穿越被拦截') }

// 知识库
const kb = await loadKnowledgeBase(fileURLToPath(new URL('../../knowledge/', import.meta.url)))
ok(kb.total >= 15, `知识库条目 ${kb.total} 条`)
ok(kb.categories.length === 5, '知识库 5 个分类')
ok(searchKnowledge(kb, '挣值 CPI', { limit: 5 }).length > 0, '检索「挣值 CPI」有命中')
ok(searchKnowledge(kb, '门禁', { category: 'gates', limit: 5 }).length > 0, '分类限定检索有命中')
ok(searchKnowledge(kb, 'zzz不存在zzz', { limit: 5 }).length === 0, '无匹配返回空')

console.log('')
console.log(process.exitCode ? '❌ 存在失败项' : '✅ 全部回归测试通过')
