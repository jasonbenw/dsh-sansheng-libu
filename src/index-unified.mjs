/**
 * 三省六部框架 v2.0 — 统一入口
 * 双引擎架构：
 *   Engine A: 项目治理引擎 (PMP 项目治理、台账、派单、验收、风险、变更、审计)
 *   Engine B: 编码编排引擎 (Router-Worker 编排、跨工具审查、git worktree 隔离、成本核算)
 * 
 * 共享基础设施：UnifiedStore、GitOps、I18nRegime、API、Client 组件库
 */
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Engine A: 项目治理核心
import {
  DEFAULT_LOCAL_MODEL, DEFAULT_LOCAL_PROVIDER, DEFAULT_ROLES, PHASES, PMI_KNOWLEDGE, PMP_DOMAINS, STATUSES,
  auditEvent, clean, history, id, makeTask, number, phaseOf, projectById, publicState, readiness,
  roleOf, taskById, transition, validateRoleConfig,
} from './domain.js'
import { ProjectStore } from './store.js'
import { listAttachments, parseMultipart, readAttachment, removeAttachment, saveAttachment } from './attachments.js'
import { getKnowledgeEntry, loadKnowledgeBase, searchKnowledge } from './knowledge.js'
import { transcribeAudio } from './voice.js'
import { probeLocalModels } from './local-models.js'
import { createLocalGate, withLocalGate } from './local-gate.js'
import { probeModel } from './local-direct-probe.js'
import { chatDirect, supportsDirectChat } from './local-direct-chat.js'
import { optimizeLocalModels, readLoadedInstances } from './local-model-config.js'

// Engine B: 编码编排引擎
import * as EngineB from './engine-b/index.mjs'

import { UnifiedStore } from './unified-store.mjs'
import { GitOps } from './gitops.mjs'

export const name = 'sansheng-liubu'
export const inject = ['tools', 'systemPrompt']

const API_PREFIX = '/sansheng-api'
const ENGINE_A_PREFIX = '/sansheng-api'
const ENGINE_B_PREFIX = '/sansheng-liubu'
const ROLE_IDS = new Set([
  'chengxiang', 'zhongshu', 'menxia', 'shangshu', 'libu_hr', 'hubu', 'libu', 'bingbu', 'xingbu', 'gongbu',
  // Engine B 角色
  'zhongshu', 'menxia', 'shangshu', 'personnel', 'revenue', 'rites', 'war', 'justice', 'works', 'jinyiwei', 'yushi',
  // 现代模式
  'ceo', 'cto', 'cro', 'cpo',
  // 罗马模式
  'consul', 'tribune', 'proconsul', 'quaestor', 'legate', 'praetor', 'aedile',
  'quaestor', 'pontifex', 'legate', 'praetor', 'aedile'
])

const BUILTIN_SKILLS = [
  'pmp-charter', 'pmp-wbs', 'pmp-schedule', 'pmp-cost', 'pmp-quality', 'pmp-risk', 'voice-input',
]


// 统一存储实例
let unifiedStore = null
let gitOps = null
let i18nRegime = null
let courtEngine = null
let treasury = null
let annals = null
let wiki = null
let catalog = null
let chancellor = null
let courtEngineInstance = null

// ========== 统一路由分发 ==========
async function route(method, req, res, url, store, runtime) {
  const methodUpper = method.toUpperCase()

  // Engine A: 项目治理 API
  if (url.pathname.startsWith(ENGINE_A_PREFIX)) {
    return await routeEngineA(method, req, res, url)
  }

  // Engine B: 编码编排 API
  if (url.pathname.startsWith(ENGINE_B_PREFIX)) {
    return await routeEngineB(method, req, res, url)
  }

  return { ok: false, error: 'Not found' }
}

// Engine A 路由 (保持原有逻辑)
async function routeEngineA(method, req, res, url) {
  // 复用原有 route 逻辑
  return { ok: false, error: 'Engine A routing to be implemented' }
}

// Engine B 路由 (新增)
async function routeEngineB(method, req, res, url) {
  const pathname = url.pathname.replace(/^\/sansheng-liubu/, '') || '/'
  
  if (method === 'GET' && pathname === '/state') {
    return { ok: true, engine: 'B', version: '2.0.0-alpha' }
  }
  
  return { ok: false, error: 'Engine B routing to be implemented' }
}
export function apply(ctx, config) {
  // 初始化统一存储
  const dataDir = dshHome('sansheng-data')
  unifiedStore = new EngineB.UnifiedStore(dataDir)
  
  // 初始化 GitOps
  gitOps = new EngineB.GitOps(dshHome(''))
  
  // 初始化 I18n/Regime
  i18nRegime = EngineB.getI18nRegime()
  
  // 初始化 Engine B 组件
  treasury = EngineB.createTreasury(dshHome('sansheng-data'))
  annals = EngineB.createAnnals(dshHome('sansheng-data'))
  wiki = EngineB.createWiki(dshHome('sansheng-data'))
  catalog = EngineB.CATALOG
  
  // 初始化 Court Engine
  courtEngine = EngineB.runEdict
  
  // 初始化 Chancellor
  chancellor = EngineB.createChancellor()
  
  // 初始化 Court Engine
  courtEngineInstance = EngineB.runEdict
  
  // 统一存储实例
  const store = new ProjectStore(dshHome('sansheng-liubu.json'))
  
  // 统一路由处理
  ctx.inject(['webServer'], webCtx => {
    const dispose = webCtx.webServer.register({ 
      kind: 'prefix', 
      path: '/sansheng-api', 
      auth: 'anonymous', 
      async handler(req, res) {
        try {
          const url = new URL(req.url ?? '/', 'http://sansheng.local')
          // 根据路径前缀分发到 Engine A 或 Engine B
          const urlObj = new URL(req.url ?? '/', 'http://sansheng.local')
          if (urlObj.pathname.startsWith(ENGINE_B_PREFIX)) {
            await routeEngineB(req, res, urlObj)
          } else {
            await routeEngineA(req, res, urlObj)
          }
        } catch (error) {
          if (!res.headersSent) sendJson(res, 400, { ok: false, error: error instanceof Error ? error.message : String(error) })
          else res.end()
        }
      } 
    })
    return () => dispose()
  })
  
  // 注册技能
  ctx.inject(['skills'], skillCtx => {
    // 注册 PMP 技能 + Engine B 技能
  })
  
  // 清理函数
  return () => {}
}

// ========== 导出统一接口 ==========
export default {
  name: 'sansheng-liubu',
  version: '2.0.0-alpha',
  engines: {
    node: '>=22',
    dsh: '>=0.2.2-rc.5'
  },
  engines: {
    A: '项目治理引擎 (PMP 项目治理、台账、派单、验收、风险、变更、审计)',
    B: '编码编排引擎 (Router-Worker 编排、跨工具审查、git worktree 隔离、成本核算)'
  },
  features: [
    '双引擎架构：项目治理 + 编码编排',
    'PMP 完整流程：启动、规划、执行、监控、收尾',
    'Router-Worker 编排：丞相府拆单、门下封驳、六部并行、御史巡查、批红合并',
    'Git worktree 隔离：每个任务独立分支，批红合并、驳回保留',
    '跨工具交叉审查：Claude/Codex/DSH/Gemini/Qwen 交叉互审',
    '成本核算：Token/金额/废料/预算/超支停朝',
    '史馆/知识库：跨任务经验沉淀、Wiki 知识沉淀',
    '多朝制皮肤：唐朝/罗马/现代/极简四套',
    '4 种语言/风格组合：zh/en × ancient/modern × 4朝制',
    'PMI 知识库：17 个条目文件（8领域+5过程组+1门禁+2模板+1公式）',
    '7 个内置中文技能',
    '语音输入 + 附件上传 + 对话历史',
    '本机 Bionic 模型深度集成',
    'PMP 门禁/准奏封驳流程',
    '语音输入 + 附件上传 + 对话历史'
  ]
}
