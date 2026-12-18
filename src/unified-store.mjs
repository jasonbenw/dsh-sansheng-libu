/**
 * 统一存储层 - 融合 ProjectStore + 竞品 store.mjs
 * 支持双引擎：Engine A (项目治理 PMP) + Engine B (编码编排)
 */
import { mkdir, readFile, rename, writeFile, rm } from 'node:fs/promises'
import { dirname, join, resolve, basename, extname } from 'node:path'
import { initialRoles, initialState, validateRoleConfig, DEFAULT_LOCAL_PROVIDER, DEFAULT_LOCAL_MODEL } from './domain.js'

// ========== 统一数据模型 ==========

/**
 * 统一工作项类型：融合 Project (PMP) + Edict (编码编排)
 * type: 'project' | 'edict'
 * subType: 'pmp-task' | 'coding' | 'review' | 'wbs' | 'risk' | 'charter' | 'schedule' | 'cost' | 'quality' | 'risk' | 'change'
 */
export const WorkItemType = {
  PROJECT: 'project',
  EDICT: 'edict'
}

export const WorkItemSubType = {
  // PMP 项目治理
  PMP_TASK: 'pmp-task',
  CHARTER: 'charter',
  WBS: 'wbs',
  SCHEDULE: 'schedule',
  COST: 'cost',
  QUALITY: 'quality',
  RISK: 'risk',
  CHANGE: 'change',
  // 编码编排
  CODING: 'coding',
  REVIEW: 'review',
  PLANNING: 'planning',
  EXECUTION: 'execution',
  INSPECTION: 'inspection',
  AUDIT: 'audit'
}

export const WorkItemStatus = {
  // PMP 任务状态
  BACKLOG: 'backlog',
  PLANNED: 'planned',
  WORKING: 'working',
  REVIEW: 'review',
  DONE: 'done',
  // 编码编排状态
  QUEUED: 'queued',
  RUNNING: 'running',
  AWAITING_INPUT: 'awaiting-input',
  HALTED: 'halted',
  ARCHIVED: 'archived'
}

export const WorkItemTypeEnum = {
  PROJECT: 'project',
  EDICT: 'edict'
}

// ========== 存储目录结构 ==========
/**
 * 存储目录结构：
 * ~/.dsh/sansheng-data/
 * ├── projects/           # 项目级数据 (Engine A)
 * │   ├── {projectId}/
 * │   │   ├── project.json       # 项目元数据
 * │   │   ├── tasks/             # PMP 任务
 * │   │   │   └── {taskId}.json
 * │   │   ├── charter/           # 章程
 * │   │   │   └── charter.json
 * │   │   ├── wbs/               # WBS 分解
 * │   │   ├── schedule/          # 进度计划
 * │   │   ├── risks/             # 风险登记
 * │   │   ├── changes/           # 变更记录
 * │   │   ├── audit/             # 审计日志
 * │   │   └── chats/             # 会话记录
 * ├── edicts/             # 奏折/编码任务 (Engine B)
 * │   ├── {edictId}/
 * │   │   ├── edict.json         # 奏折元数据
 * │   │   ├── artifacts/         # 产物文件
 * │   │   ├── events/            # 事件日志
 * │   │   └── git/               # git worktree 隔离信息
 * ├── agents/             # 群臣/工具配置 (Engine B)
 * │   ├── agents.json           # 群臣配置
 * │   ├── roles.json            # 官职/岗位配置
 * │   └── rules.json            # 朝规配置
 * ├── knowledge/          # 知识库 (融合 PMI + Wiki + Annals)
 * │   ├── pmi/                # PMI 知识库
 * │   ├── wiki/               # Wiki 知识库
 * │   └── annals/             # 史馆/教训
 * ├── treasury/           # 国库/成本核算
 * │   ├── ledger.json         # 成本账本
 * │   └── budget.json         # 预算配置
 * ├── annals/             # 史馆/教训
 * │   └── lessons.json
 * ├── wiki/               # Wiki 知识库
 * │   └── entries.json
 * ├── treasury/           # 国库
 * │   ├── ledger.json
 * │   └── budget.json
 * ├── config.json         # 全局配置
 * ├── state.json          # 全局状态索引
 * └── .git/               # git 仓库 (可选)
 */

// ========== 默认目录 ==========
const DEFAULT_DIR = (() => {
  const home = process.env.DSH_HOME || join(process.env.HOME || os.homedir(), '.dsh')
  return join(home, 'sansheng-data')
})()

// ========== 工具函数 ==========
async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, 'utf8'))
  } catch {
    return fallback
  }
}

async function writeJson(file, value) {
  await mkdir(dirname(file), { recursive: true })
  // 临时文件名必须唯一：同进程内并发写同一文件时共用固定 tmp 会互相抢走文件，
  // 导致 rename 报 ENOENT。追加随机后缀即可。
  const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`
  try {
    await writeFile(tmp, JSON.stringify(value, null, 2), 'utf8')
    await rename(tmp, file)
  } catch (error) {
    await rm(tmp, { force: true }).catch(() => {})
    throw error
  }
}

function edictDir(root, edictId) {
  return join(root, 'edicts', edictId)
}

function projectDir(root, projectId) {
  return join(root, 'projects', projectId)
}

function edictFile(root, edictId, file = 'edict.json') {
  return join(edictDir(root, edictId), file)
}

function projectFile(root, projectId, file) {
  return join(projectDir(root, projectId), file)
}

// ========== 统一存储类 ==========
export class UnifiedStore {
  constructor(dataDir) {
    this.root = dataDir && String(dataDir).trim() ? resolve(dataDir) : DEFAULT_DIR
    this.edictsDir = join(this.root, 'edicts')
    this.projectsDir = join(this.root, 'projects')
    this.knowledgeDir = join(this.root, 'knowledge')
    this.treasuryDir = join(this.root, 'treasury')
    this.annalsDir = join(this.root, 'annals')
    this.wikiDir = join(this.root, 'wiki')
    this.treasuryDir = join(this.root, 'treasury')
    this.agentsDir = join(this.root, 'agents')
    
    this.stateFile = join(this.root, 'state.json')
    this.configFile = join(this.root, 'config.json')
    
    this.chain = Promise.resolve()
    this.ready = this.initialize()
  }

  async initialize() {
    await mkdir(this.root, { recursive: true })
    await mkdir(join(this.root, 'edicts'), { recursive: true })
    await mkdir(join(this.root, 'projects'), { recursive: true })
    await mkdir(join(this.root, 'knowledge'), { recursive: true })
    await mkdir(join(this.root, 'treasury'), { recursive: true })
    await mkdir(join(this.root, 'annals'), { recursive: true })
    await mkdir(join(this.root, 'wiki'), { recursive: true })
    await mkdir(join(this.root, 'agents'), { recursive: true })
    await mkdir(join(this.root, 'edicts'), { recursive: true })
    await mkdir(join(this.root, 'projects'), { recursive: true })

    // 加载全局状态
    this.state = await this.loadState()
    this.config = await this.loadConfig()
  }

  // ========== 核心状态管理 ==========
  async loadState() {
    try {
      const saved = JSON.parse(await readFile(this.stateFile, 'utf8'))
      if (!saved || typeof saved !== 'object') throw new Error('Invalid state')
      
      // 合并默认状态
      const defaults = this.getDefaultState()
      return this.mergeState(defaults, saved)
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
      return this.getDefaultState()
    }
  }

  getDefaultState() {
    return {
      version: 3,
      schema: 3,
      projects: {},      // projectId -> project summary
      edicts: {},        // edictId -> edict summary
      agents: [],        // 群臣/工具配置
      roles: {},         // 官职/岗位配置
      rules: {},         // 朝规
      workflow: [],      // 工作流模板
      ui: { locale: 'zh', style: 'ancient', regime: 'tang' },
      treasury: { totalTokens: 0, totalCost: 0, wasteTokens: 0, monthlyBudget: 0 },
      annals: [],        // 史馆教训
      wiki: [],          // Wiki 条目
      searchIndex: {},   // 搜索索引
      lastMigration: Date.now()
    }
  }

  mergeState(defaults, saved) {
    // 深度合并，保留用户自定义配置
    const merged = { ...defaults }
    for (const key of Object.keys(saved)) {
      if (key === 'config' || key === 'roles' || key === 'ui') {
        merged[key] = { ...defaults[key], ...(saved[key] || {}) }
      } else if (Array.isArray(saved[key])) {
        merged[key] = saved[key]
      } else if (typeof saved[key] === 'object' && saved[key] !== null) {
        merged[key] = { ...defaults[key], ...saved[key] }
      } else {
        merged[key] = saved[key]
      }
    }
    return merged
  }

  async saveState() {
    await writeJson(this.stateFile, this.state)
  }

  async loadConfig() {
    try {
      return JSON.parse(await readFile(this.configFile, 'utf8'))
    } catch {
      return {}
    }
  }

  async saveConfig() {
    await writeJson(this.configFile, this.config)
  }

  // ========== 核心状态访问 ==========
  snapshot() {
    return {
      state: this.state,
      config: this.config
    }
  }

  async mutate(change) {
    const run = this.chain.then(async () => {
      await this.ready
      const backup = structuredClone(this.state)
      try {
        const value = await change(this.state)
        await this.saveState()
        return value
      } catch (error) {
        this.state = backup
        throw error
      }
    })
    this.chain = run.then(() => undefined, () => undefined)
    return run
  }

  async readyPromise() {
    await this.ready
  }

  close() {
    return this.chain
  }

  // ========== 项目管理 (Engine A) ==========
  
  // 项目 CRUD
  async createProject(projectData) {
    const projectId = `project-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const project = {
      id: projectId,
      code: projectData.code || `PRJ-${Date.now().toString(36).toUpperCase()}`,
      title: projectData.title,
      goal: projectData.goal || '',
      scope: projectData.scope || '',
      nonGoals: projectData.nonGoals || '',
      acceptance: projectData.acceptance || '',
      startDate: projectData.startDate,
      endDate: projectData.endDate,
      milestones: projectData.milestones || [],
      manager: projectData.manager || '',
      phase: 'initiation',
      health: { overall: 'healthy', progress: 0, blockers: 0, overdueTasks: 0, highRisks: 0, costPressure: false },
      createdAt: Date.now(),
      updatedAt: Date.now(),
      revision: 1
    }
    
    await this.mutate(state => {
      state.projects[projectId] = {
        id: projectId,
        code: projectData.code,
        title: projectData.title,
        phase: 'initiation',
        health: 'healthy',
        progress: 0,
        manager: projectData.manager,
        startDate: projectData.startDate,
        endDate: projectData.endDate,
        createdAt: Date.now(),
        updatedAt: Date.now()
      }
      state.revision = (state.revision || 0) + 1
      state.updatedAt = Date.now()
    })
    
    // 创建项目目录结构
    const projectDirPath = join(this.root, 'projects', projectId)
    await mkdir(join(this.root, 'projects', projectId), { recursive: true })
    await mkdir(join(this.root, 'projects', projectId, 'tasks'), { recursive: true })
    await mkdir(join(this.root, 'projects', projectId, 'charter'), { recursive: true })
    await mkdir(join(this.root, 'projects', projectId, 'wbs'), { recursive: true })
    await mkdir(join(this.root, 'projects', projectId, 'schedule'), { recursive: true })
    await mkdir(join(this.root, 'projects', projectId, 'risks'), { recursive: true })
    await mkdir(join(this.root, 'projects', projectId, 'changes'), { recursive: true })
    await mkdir(join(this.root, 'projects', projectId, 'audit'), { recursive: true })
    await mkdir(join(this.root, 'projects', projectId, 'chats'), { recursive: true })
    
    return { id: projectId, ...project }
  }

  async getProject(projectId) {
    await this.readyPromise()
    return this.state.projects[projectId] || null
  }

  async listProjects() {
    await this.readyPromise()
    return Object.values(this.state.projects).sort((a, b) => b.updatedAt - a.updatedAt)
  }

  async updateProject(projectId, data) {
    return this.mutate(state => {
      const project = state.projects[projectId]
      if (!project) throw new Error('Project not found')
      Object.assign(project, data, { updatedAt: Date.now() })
      state.revision = (state.revision || 0) + 1
      state.updatedAt = Date.now()
    })
  }

  async deleteProject(projectId) {
    return this.mutate(state => {
      delete state.projects[projectId]
      state.revision = (state.revision || 0) + 1
      state.updatedAt = Date.now()
    })
  }

  // ========== 奏折/编码任务管理 (Engine B) ==========

  async createEdict(edictData) {
    const stamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14)
    const edictId = `edict-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
    
    const edict = {
      id: edictId,
      proposal: edictData.proposal || null,
      expressMinistry: edictData.proposal?.steps?.[0]?.ministry || 'war',
      brief: edictData.brief || '',
      workspace: edictData.workspace ? resolve(edictData.workspace) : '',
      criteria: edictData.criteria || '',
      status: 'queued',
      stage: '',
      mode: edictData.mode || 'standard',
      priority: edictData.priority ?? 1,
      // 联动：来源工作包（Engine A → Engine B）与样例来源
      sourceTaskId: edictData.sourceTaskId || '',
      projectId: edictData.projectId || '',
      baseline: edictData.baseline || 0,
      taskVersion: edictData.taskVersion || '',
      sampleId: edictData.sampleId || '',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      rounds: 0,
      plan: null,
      steps: [],
      events: [],
      artifacts: [],
      locale: edictData.locale || 'zh',
      autonomous: edictData.autonomous === true,
      interrupted: false,
      redoneAs: ''
    }

    // 保存奏折元数据
    await this.mutate(state => {
      state.edicts[edictId] = {
        id: edictId,
        proposal: edict.proposal,
        brief: edictData.brief || '',
        workspace: edictData.workspace ? resolve(edictData.workspace) : '',
        status: 'queued',
        mode: edictData.mode || 'standard',
        priority: edictData.priority ?? 1,
        criteria: edictData.criteria || '',
        sourceTaskId: edictData.sourceTaskId || '',
      projectId: edictData.projectId || '',
      baseline: edictData.baseline || 0,
      taskVersion: edictData.taskVersion || '',
        sampleId: edictData.sampleId || '',
        createdAt: Date.now(),
        updatedAt: Date.now()
      }
      state.revision = (state.revision || 0) + 1
      state.updatedAt = Date.now()
    })

    // 创建奏折目录和文件
    const edictDirPath = join(this.root, 'edicts', edictId)
    await mkdir(join(this.root, 'edicts', edictId), { recursive: true })
    await mkdir(join(this.root, 'edicts', edictId, 'artifacts'), { recursive: true })
    await mkdir(join(this.root, 'edicts', edictId, 'events'), { recursive: true })
    await mkdir(join(this.root, 'edicts', edictId, 'git'), { recursive: true })

    // 保存奏折详细数据
    await this.saveEdict(edict)

    return { id: edictId, ...edict }
  }

  async getEdict(edictId) {
    if (!/^[A-Za-z0-9-]{1,64}$/.test(String(edictId || ''))) return null
    const file = join(this.root, 'edicts', edictId, 'edict.json')
    try {
      return JSON.parse(await readFile(file, 'utf8'))
    } catch {
      return null
    }
  }

  async listEdicts(filter = {}) {
    await this.readyPromise()
    let edicts = Object.values(this.state.edicts).sort((a, b) => b.createdAt - a.createdAt)
    
    if (filter.status) {
      edicts = edicts.filter(e => e.status === filter.status)
    }
    if (filter.projectId) {
      edicts = edicts.filter(e => e.projectId === filter.projectId)
    }
    return edicts
  }

  async updateEdict(edictId, data) {
    return this.mutate(state => {
      const edict = state.edicts[edictId]
      if (!edict) throw new Error('Edict not found')
      Object.assign(edict, data, { updatedAt: Date.now() })
      state.revision = (state.revision || 0) + 1
      state.updatedAt = Date.now()
    })
  }

  async deleteEdict(edictId) {
    return this.mutate(state => {
      delete state.edicts[edictId]
      state.revision = (state.revision || 0) + 1
      state.updatedAt = Date.now()
    })
  }

  async saveEdict(edict) {
    const file = join(this.root, 'edicts', edict.id, 'edict.json')
    edict.updatedAt = Date.now()
    await writeJson(join(this.root, 'edicts', edict.id, 'edict.json'), edict)
    
    // 更新索引
    await this.mutate(state => {
      if (state.edicts[edict.id]) {
        Object.assign(state.edicts[edict.id], {
          provider:edict.provider,interventions:edict.interventions||[],councilRoles:edict.councilRoles||[],vetoes:edict.vetoes||[],
          draftedAt:edict.draftedAt,reviewedAt:edict.reviewedAt,recheckedAt:edict.recheckedAt,
          previousRounds:(edict.attempts||[]).filter(a=>a.status!=='council').map(a=>({
            resumed:a.resumed,
            revision:a.decision?.decision==='reject'
              ?{source:'decision',at:a.decision.at,comments:[a.decision.note].filter(Boolean),repair:a.repair}
              :a.recheck?.verdict==='reject'
                ?{source:'recheck',at:a.recheckedAt,comments:a.recheck.issues?.length?a.recheck.issues:[a.recheck.reason||a.recheck.summary||a.recheck.comment].filter(Boolean),repair:a.repair}
                :a.review?.verdict==='reject'
                  ?{source:'review',at:a.reviewedAt,comments:a.review.issues?.length?a.review.issues:[a.review.reason||a.review.summary||a.review.comment].filter(Boolean)}:null,
            note:a.decision?.note||a.note||'前次办理',
            reports:[a.plan?.summary,...(a.interventions||[]).map(v=>'第'+v.seq+'步批示 · '+v.note),...(a.vetoes||[]).flatMap(v=>[v.draftSummary,...(v.issues||[])]),...(a.review?.issues||[]),...(a.opinions||[]).map(o=>o.role+' · '+o.content),
              ...(a.steps||[]).map(s=>s.title+' · '+(s.summary||'尚无回奏')),...(a.recheck?.issues||[])].filter(Boolean)
          })),
          routing:edict.routing,opinions:edict.opinions,planApproval:edict.planApproval,reviewModel:edict.reviewModel,startedAt:edict.startedAt, finishedAt:edict.finishedAt, attemptCount:(edict.attempts||[]).filter(a=>a.status!=='council').length, callLimit:edict.callLimit, plan:edict.plan, status: edict.status, recheck: edict.recheck, steps: edict.steps, result: edict.result, usage: edict.usage, model: edict.model, review: edict.review, decision: edict.decision, artifacts: edict.artifacts, revisions:(edict.revisions||[]).filter(f=>f.index===(edict.attempts||[]).length) })
        state.edicts[edict.id].stage = edict.stage
        state.edicts[edict.id].mode = edict.mode || state.edicts[edict.id].mode || 'standard'
        state.edicts[edict.id].priority = edict.priority ?? state.edicts[edict.id].priority ?? 1
        state.edicts[edict.id].criteria = edict.criteria || state.edicts[edict.id].criteria || ''
        state.edicts[edict.id].sourceTaskId = edict.sourceTaskId ?? state.edicts[edict.id].sourceTaskId ?? ''
        state.edicts[edict.id].sampleId = edict.sampleId ?? state.edicts[edict.id].sampleId ?? ''
        state.edicts[edict.id].note = edict.note || ''
        state.edicts[edict.id].workspace = edict.workspace
        state.edicts[edict.id].locale = edict.locale || 'zh'
        state.edicts[edict.id].autonomous = edict.autonomous === true
        state.edicts[edict.id].interrupted = edict.interrupted === true
        state.edicts[edict.id].redoneAs = edict.redoneAs || ''
        state.edicts[edict.id].updatedAt = edict.updatedAt
      }
    })
  }

  async getEdictDetail(edictId) {
    const file = join(this.root, 'edicts', edictId, 'edict.json')
    try {
      return JSON.parse(await readFile(file, 'utf8'))
    } catch {
      return null
    }
  }

  // ========== 产物管理 ==========

  async saveArtifact(edictId, name, content) {
    const edictDirPath = join(this.root, 'edicts', edictId)
    const file = join(edictDirPath, 'artifacts', name)
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, String(content || ''), 'utf8')
    
    // 更新奏折 artifacts 列表
    const edict = await this.getEdictDetail(edictId)
    if (edict && !edict.artifacts.includes(name)) {
      edict.artifacts.push(name)
      await this.saveEdict(edict)
    }
    return join(this.root, 'edicts', edictId, 'artifacts', name)
  }

  async readArtifact(edictId, name) {
    const file = join(this.root, 'edicts', edictId, 'artifacts', name)
    try {
      return await readFile(file, 'utf8')
    } catch {
      return ''
    }
  }

  async listArtifacts(edictId) {
    const dir = join(this.root, 'edicts', edictId, 'artifacts')
    try {
      const entries = await import('node:fs/promises').then(fs => fs.readdir(dir, { withFileTypes: true }))
      return entries
        .filter(e => e.isFile())
        .map(e => e.name)
        .sort()
    } catch {
      return []
    }
  }

  // ========== 事件日志 ==========

  async appendEvent(edictId, type, data = {}) {
    const edict = await this.getEdictDetail(edictId)
    if (!edict) return
    
    edict.events.push({ at: Date.now(), type, data })
    if (edict.events.length > 500) edict.events.splice(0, edict.events.length - 500)
    await this.saveEdict(edict)
  }

  // ========== 知识库管理 ==========

  async addKnowledge(entry) {
    const knowledgeFile = join(this.root, 'knowledge', 'entries.json')
    let entries = await readJson(join(this.root, 'knowledge', 'entries.json'), [])
    const entryWithId = { ...entry, id: entry.id || `know-${Date.now()}`, createdAt: Date.now() }
    entries.push(entryWithId)
    await writeJson(join(this.root, 'knowledge', 'entries.json'), entries)
    return entryWithId
  }

  async searchKnowledge(query, options = {}) {
    const file = join(this.root, 'knowledge', 'entries.json')
    const entries = await readJson(join(this.root, 'knowledge', 'entries.json'), [])
    const q = (query || '').toLowerCase()
    if (!q) return []
    
    let results = entries.filter(e => 
      e.title?.toLowerCase().includes(q) ||
      e.content?.toLowerCase().includes(q) ||
      e.tags?.some(t => t.toLowerCase().includes(q))
    )
    
    if (options.category) {
      results = results.filter(e => e.category === options.category)
    }
    
    return results.slice(0, options.limit || 10)
  }

  // ========== 国库/成本核算 ==========

  async recordCost(record) {
    const ledgerFile = join(this.root, 'treasury', 'ledger.json')
    let ledger = await readJson(join(this.root, 'treasury', 'ledger.json'), { entries: [], totalTokens: 0, totalCost: 0, wasteTokens: 0 })
    
    const entry = {
      id: `cost-${Date.now()}`,
      ...record,
      timestamp: Date.now()
    }
    ledger.entries.push(entry)
    ledger.totalTokens += record.tokens || 0
    ledger.totalCost += record.cost || 0
    ledger.wasteTokens += record.wasteTokens || 0
    
    await writeJson(join(this.root, 'treasury', 'ledger.json'), ledger)
    return ledger
  }

  async getTreasurySummary() {
    const ledger = await readJson(join(this.root, 'treasury', 'ledger.json'), { entries: [], totalTokens: 0, totalCost: 0, wasteTokens: 0, monthlyBudget: 0 })
    return ledger
  }

  async setBudget(budget) {
    await writeJson(join(this.root, 'treasury', 'budget.json'), budget)
    return budget
  }

  async getBudget() {
    return readJson(join(this.root, 'treasury', 'budget.json'), { monthlyBudget: 0, alertThreshold: 0.8 })
  }

  // ========== 史馆/教训 ==========

  async addLesson(lesson) {
    const file = join(this.root, 'annals', 'lessons.json')
    let lessons = await readJson(join(this.root, 'annals', 'lessons.json'), [])
    const entry = { ...lesson, id: `lesson-${Date.now()}`, createdAt: Date.now() }
    lessons.push(entry)
    await writeJson(file, lessons)
    return entry
  }

  async getLessons(filter = {}) {
    const file = join(this.root, 'annals', 'lessons.json')
    let lessons = await readJson(file, [])
    if (filter.projectId) {
      return lessons.filter(l => l.projectId === filter.projectId)
    }
    return lessons
  }

  // ========== Wiki 知识库 ==========

  async addWikiEntry(entry) {
    const file = join(this.root, 'wiki', 'entries.json')
    let entries = await readJson(join(this.root, 'wiki', 'entries.json'), [])
    const entryWithId = { ...entry, id: entry.id || `wiki-${Date.now()}`, createdAt: Date.now() }
    entries.push(entryWithId)
    await writeJson(file, entries)
    return entryWithId
  }

  async searchWiki(query) {
    const file = join(this.root, 'wiki', 'entries.json')
    const entries = await readJson(file, [])
    const q = (query || '').toLowerCase()
    if (!q) return []
    return entries.filter(e => 
      e.title?.toLowerCase().includes(q) ||
      e.content?.toLowerCase().includes(q)
    ).slice(0, 20)
  }

  // ========== 角色/岗位配置 ==========

  async saveRole(config) {
    const file = join(this.root, 'agents', 'roles.json')
    let roles = await readJson(join(this.root, 'agents', 'roles.json'), {})
    roles[config.id] = { ...config, updatedAt: Date.now() }
    await writeJson(file, roles)
    return config
  }

  async getRole(roleId) {
    const file = join(this.root, 'agents', 'roles.json')
    const roles = await readJson(join(this.root, 'agents', 'roles.json'), {})
    return roles[roleId] || null
  }

  async listRoles() {
    const file = join(this.root, 'agents', 'roles.json')
    const roles = await readJson(join(this.root, 'agents', 'roles.json'), {})
    return Object.values(roles)
  }

  // ========== 搜索索引 ==========

  async rebuildSearchIndex() {
    // 重建全文搜索索引
    const index = {}
    // 索引项目
    // 索引奏折
    // 索引知识库
    // 索引 Wiki
    // 保存索引
    await writeJson(join(this.root, 'search-index.json'), {})
  }

  // ========== 备份/恢复 ==========

  async backup() {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
    const backupDir = join(this.root, '..', `sansheng-backup-${timestamp}`)
    await mkdir(backupDir, { recursive: true })
    
    // 复制关键文件
    const dirs = ['projects', 'edicts', 'knowledge', 'treasury', 'annals', 'wiki', 'agents']
    for (const dir of dirs) {
      const src = join(this.root, dir)
      const dst = join(backupDir, dir)
      try {
        await import('node:fs/promises').then(fs => fs.cp(src, dst, { recursive: true }))
      } catch {}
    }
    
    // 复制配置文件
    await import('node:fs/promises').then(fs => fs.copyFile(this.stateFile, join(backupDir, 'state.json')))
    await import('node:fs/promises').then(fs => fs.copyFile(this.configFile, join(backupDir, 'config.json')))
    
    return backupDir
  }

  async restore(backupPath) {
    // 恢复逻辑
    throw new Error('Not implemented')
  }

  // ========== 统一持久化 ==========

  async persist() {
    await this.saveState()
    await this.saveConfig()
  }

  close() {
    return this.chain
  }
}
export default UnifiedStore
