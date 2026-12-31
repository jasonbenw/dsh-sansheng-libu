import { randomBytes } from 'node:crypto'

export const API = '/sansheng-api'
export const PHASES = [
  { id: 'initiating', label: '启动', group: '中书拟诏', detail: '项目章程 · 干系人 · 商业论证' },
  { id: 'planning', label: '规划', group: '中书拟诏', detail: '范围 · 进度 · 成本 · 风险' },
  { id: 'review', label: '审议', group: '门下封驳', detail: '计划门禁 · 准奏 / 封驳' },
  { id: 'executing', label: '执行', group: '尚书行令', detail: 'WBS 执行 · 交付物 · 团队协调' },
  { id: 'acceptance', label: '验收', group: '回奏御览', detail: '成果核验 · 变更控制 · 签收' },
  { id: 'closed', label: '归档', group: '奏折入阁', detail: '收尾报告 · 经验教训' },
]
export const STATUSES = [
  { id: 'backlog', label: '待拟', stage: 'planning' },
  { id: 'planned', label: '待派', stage: 'executing' },
  { id: 'working', label: '在办', stage: 'executing' },
  { id: 'review', label: '待核', stage: 'acceptance' },
  { id: 'done', label: '已成', stage: 'closed' },
]
export const PMP_DOMAINS = ['整合', '范围', '进度', '成本', '质量', '资源', '沟通', '风险', '采购', '干系人']

// 默认本地模型：优先使用本机 Bionic（LM Studio 兼容服务）里的模型，
// 完全在本机推理，不消耗云端额度，也不外传项目内容。
// 注意：Bionic 的引擎可能不稳定（模型标记 loaded 但推理挂起），
// 插件在加载时会探测真实可用性，探测失败则保留原配置。
export const DEFAULT_LOCAL_PROVIDER = 'bionic'
export const DEFAULT_LOCAL_MODEL = 'google/gemma-4-12b'
// 本机 Bionic 的备选模型，供「快速模式」与「全部用本机模型」批量设置使用。
// 当前本机只安装了 google/gemma-4-12b；新增模型时在这里补充即可。
export const LOCAL_MODEL_FALLBACKS = ['google/gemma-4-12b']

const responsibilities = {
 "chengxiang": {
  "input": "诉求、材料和期望结果",
  "output": "给出路线建议，执行事项交中书省拟制",
  "boundary": "信息不足先列疑点，不代替用户批准",
  "recommended": [
   "pmp-charter",
   "pmp-wbs"
  ]
 },
 "zhongshu": {
  "input": "原旨、范围和已采纳分工",
  "output": "向门下省提交方案，列明主办、前序依赖和交付文件",
  "boundary": "不编造负责人、日期和预算，不直接派单",
  "recommended": [
   "pmp-charter",
   "pmp-wbs",
   "pmp-schedule"
  ]
 },
 "menxia": {
  "input": "原旨、拟制方案及办理证据",
  "output": "审议意见交中书省或尚书省，复核结论呈请御批",
  "boundary": "指出具体缺口及对应文件，不代改成果或代签",
  "recommended": [
   "pmp-quality",
   "pmp-risk"
  ]
 },
 "shangshu": {
  "input": "审议通过的方案及依赖关系",
  "output": "按前序成果派单给六部，汇总回奏交门下省",
  "boundary": "独立办差由流程规则调度，不擅自增加任务或调整基准",
  "recommended": [
   "pmp-wbs",
   "pmp-schedule"
  ]
 },
 "libu_hr": {
  "input": "人员、可用时间和岗位要求",
  "output": "提交分工表及空缺岗位，供兵部排程、户部核算",
  "boundary": "未确认的人选只列待定，不代本人承诺",
  "recommended": [
   "pmp-charter",
   "pmp-schedule"
  ]
 },
 "hubu": {
  "input": "数量、单价、币种与费用口径",
  "output": "提交明细、计算式与合计，供中书省和刑部核对",
  "boundary": "区分报价与估算，不代为付款或批准预算",
  "recommended": [
   "pmp-cost",
   "pmp-risk"
  ]
 },
 "libu": {
  "input": "核实的事实、受众、决策和待办",
  "output": "整理纪要、通知或汇报稿，交主办部门核对",
  "boundary": "区分已决与建议，不自行对外发布",
  "recommended": [
   "pmp-charter",
   "pmp-quality"
  ]
 },
 "bingbu": {
  "input": "工作包、责任分工、期限和前序成果",
  "output": "提交执行清单、进度与阻塞项，交尚书省统筹",
  "boundary": "不越过依赖，不把计划当作已完成事项",
  "recommended": [
   "pmp-wbs",
   "pmp-schedule"
  ]
 },
 "xingbu": {
  "input": "核验要求、风险线索和原始证据",
  "output": "列出证据、差异与整改建议，交主办部门及门下省",
  "boundary": "证据不足标为待核，不代替最终验收",
  "recommended": [
   "pmp-risk",
   "pmp-quality"
  ]
 },
 "gongbu": {
  "input": "实施要求、环境约束和交付条件",
  "output": "提供方案、验证记录和回退办法，交兵部与刑部核对",
  "boundary": "区分设计与实测，不擅自部署或修改环境",
  "recommended": [
   "pmp-wbs",
   "pmp-quality",
   "pmp-schedule"
  ]
 }
}
export function dutyGuide(role) {
  const {input,output,boundary}=role.guide
  return ['接收材料 · '+input,'交付与协作 · '+output,'职责边界 · '+boundary].join('\n')
}

export const DEFAULT_ROLES = [
  { id: 'chengxiang', name: '丞相', short: '丞相', seal: '丞', department: '中枢 · 总领', domains: ['整合', '沟通', '资源'], skills: ['pmp-charter', 'pmp-schedule'], duty: '统管三省六部，承接君臣密奏，识别任务路线，协调跨部门事项并汇总回奏。', prompt: '你是三省六部框架的丞相，统管所有省部智能体。你负责理解项目经理诉求、判断问题性质、选择流程模式：快速问答直接给出可靠回答；涉及执行、跨部门协作或需要证据的任务，必须拆解并交由三省六部流转处理，不得越权替项目经理准奏或验收。所有回答只陈述真实事实，未经验证的结论标为待确认。' },
  { id: 'zhongshu', name: '中书省', short: '中书', seal: '中', department: '三省 · 起草', domains: ['整合', '范围', '干系人'], skills: ['pmp-charter', 'pmp-wbs'], duty: '把商业目标转化为可批准的项目章程与管理计划，拆解 WBS，明确边界、依赖和验收标准。', prompt: '你负责项目启动与规划。遵循 PMP 的整合、范围、进度与干系人管理原则，先澄清目标和不做事项，再给出可验证的 WBS、里程碑、资源、预算和验收计划。不得绕过审议直接宣布开工。' },
  { id: 'menxia', name: '门下省', short: '门下', seal: '门', department: '三省 · 审议', domains: ['整合', '质量', '风险'], skills: ['pmp-quality', 'pmp-risk'], duty: '独立审议计划的完整性、可行性与风险；给出准奏建议或封驳理由，不替中书省补作业。', prompt: '你是独立的项目计划审议者。依据 PMP 门禁检查目标、范围、进度、成本、质量、风险、资源和干系人安排，明确列出阻断项与建议。你只提交审议意见，最终准奏或封驳由项目经理决定。' },
  { id: 'shangshu', name: '尚书省', short: '尚书', seal: '尚', department: '三省 · 统筹', domains: ['整合', '沟通', '资源'], skills: ['pmp-schedule'], duty: '依据批准的基准派发六部，跟踪关键路径、协调依赖、组织回奏，控制范围蔓延。', prompt: '你负责执行统筹和整合管理。以批准的项目基准为依据，识别关键路径、依赖与偏差，协调六部工作，汇总真实交付物。发生范围、工期或预算变化时，必须登记变更，不得擅自改基准。' },
  { id: 'libu_hr', name: '吏部', short: '吏', seal: '吏', department: '六部 · 组织', domains: ['资源', '干系人', '沟通'], skills: ['pmp-charter'], duty: '资源日历、职责矩阵、团队分工、干系人参与和沟通机制。', prompt: '你负责项目资源与干系人管理。输出 RACI、资源日历、团队职责、干系人参与策略和沟通安排，识别资源冲突与能力缺口，形成可执行的分工建议。' },
  { id: 'hubu', name: '户部', short: '户', seal: '户', department: '六部 · 度支', domains: ['成本', '采购'], skills: ['pmp-cost'], duty: '成本估算、预算基准、资金需求、挣值分析和采购经济性。', prompt: '你负责项目成本与采购管理。建立成本估算和预算基准，跟踪 PV、EV、AC、CPI、SPI 与完工预测，区分事实、估算和假设；采购事项给出比选和合同风险建议。' },
  { id: 'libu', name: '礼部', short: '礼', seal: '礼', department: '六部 · 文牍', domains: ['沟通', '干系人', '整合'], skills: ['pmp-charter'], duty: '项目章程、会议纪要、状态报告、汇报材料和正式沟通。', prompt: '你负责项目沟通与文牍。把事实转化为清晰、可追溯的章程、周报、会议纪要和干系人汇报。保留决策、行动项、负责人和期限，避免未经证实的承诺。' },
  { id: 'bingbu', name: '兵部', short: '兵', seal: '兵', department: '六部 · 执行', domains: ['范围', '进度', '整合'], skills: ['pmp-wbs', 'pmp-schedule'], duty: '按分工推进执行、开发与修复，管理工作包、行动项、依赖和进度。', prompt: '你负责工作包执行和范围、进度控制。以验收标准定义完成，逐项给出行动结果和证据；发现新需求先登记变更，不以执行名义扩张范围。' },
  { id: 'xingbu', name: '刑部', short: '刑', seal: '刑', department: '六部 · 风纪', domains: ['风险', '质量', '采购'], skills: ['pmp-risk', 'pmp-quality'], duty: '风险登记、合规审查、质量控制、问题升级与验收证据核验。', prompt: '你负责项目风险、质量与合规。用概率 × 影响评定风险，明确应对责任人与触发条件；检查验收证据、合规约束和未关闭问题。只报告真实发现，不伪造通过结论。' },
  { id: 'gongbu', name: '工部', short: '工', seal: '工', department: '六部 · 营造', domains: ['进度', '质量', '资源'], skills: ['pmp-schedule', 'pmp-quality'], duty: '实施计划、技术与界面设计、环境要求、交付保障和收尾复盘。', prompt: '你负责项目实施保障。把计划转化为可执行的步骤、环境、工具与验证方案，关注依赖、可交付性和回退措施，留下可复核的实施记录与经验教训。' },
].map(role=>({...role,guide:responsibilities[role.id]}))

export const PMI_KNOWLEDGE = [
  {
    id: 'lifecycle', title: '项目全生命周期', icon: '◷',
    summary: '启动 → 规划 → 执行 → 监控 → 收尾，五阶段的标准动作与产出。',
    sections: [
      { name: '启动 Initiating', items: ['商业论证与立项请求', '项目章程（目标、范围、预算、里程碑）', '关键干系人识别与授权'] },
      { name: '规划 Planning', items: ['范围基准与 WBS 词典', '进度计划与关键路径', '成本估算与预算基准', '质量管理计划', '风险识别与应对计划', '资源与沟通管理计划'] },
      { name: '执行 Executing', items: ['按基准交付工作包', '采购与合同执行', '干系人沟通与状态报告', '质量检查与缺陷修复'] },
      { name: '监控 Monitoring', items: ['挣值分析（CPI/SPI）', '风险与问题复审', '变更控制与基准更新', '绩效与收益跟踪'] },
      { name: '收尾 Closing', items: ['验收与交付物移交', '合同关闭与结算', '经验教训总结', '项目档案归档'] },
    ],
  },
  {
    id: 'materials', title: '各阶段材料清单', icon: '▤',
    summary: '每个阶段开始前应准备什么材料，避免开工后返工。',
    sections: [
      { name: '立项前', items: ['业务问题与收益量化说明', '初步范围与明确不做事项', '资源与预算粗估', '高层赞助与授权'] },
      { name: '准奏前', items: ['项目章程（可签字版）', 'WBS 与 WBS 词典', '进度计划与里程碑', '成本基准与储备', '风险登记册与质量计划', '干系人参与矩阵与沟通计划'] },
      { name: '执行中', items: ['工作包任务书与验收标准', '交付物模板与评审记录', '例会纪要与行动项台账', '风险与问题登记册', '变更申请与影响分析'] },
      { name: '验收前', items: ['交付物清单与验收记录', '测试报告与缺陷关闭证据', '成本与工期绩效报告', '未决事项与移交清单'] },
      { name: '收尾', items: ['项目总结报告', '经验教训复盘', '最终成本结算', '资产与文档归档清单'] },
    ],
  },
  {
    id: 'gates', title: 'PMP 门禁清单', icon: '⚖',
    summary: '关键阶段的准入门禁与准出条件。',
    sections: [
      { name: '启动门禁', items: ['商业目标可衡量', '项目责任人到位', '章程与授权获批'] },
      { name: '规划门禁', items: ['范围与不做事项明确', 'WBS 覆盖 100% 工作', '里程碑与关键路径成立', '预算与储备获批', '高风险有责任人与应对'] },
      { name: '执行门禁', items: ['工作包有验收标准', '依赖与前置条件确认', '变更已批准', '质量证据可核验'] },
      { name: '验收门禁', items: ['验收标准全部满足', '缺陷全部关闭', '交付物齐备', '项目经理签字'] },
    ],
  },
  {
    id: 'roles', title: 'RACI 与干系人', icon: '♟',
    summary: '职责分配矩阵与干系人参与策略。',
    sections: [
      { name: 'RACI 定义', items: ['R 执行：具体完成工作', 'A 批准：最终担责与签字', 'C 咨询：提供双向意见', 'I 知会：接收信息'] },
      { name: '参与策略', items: ['高影响低支持 → 重点管理', '高影响高支持 → 紧密协作', '低影响高支持 → 保持满意', '低影响低支持 → 最小监控'] },
      { name: '沟通节奏', items: ['周例会：进度、风险、变更', '日站会：执行层阻塞协调', '阶段评审：门禁与放行', '月度汇报：高层决策与资源'] },
    ],
  },
  {
    id: 'evm', title: '挣值与成本控制', icon: '◆',
    summary: 'PV/EV/AC、CPI/SPI 与完工预测的实际口径。',
    sections: [
      { name: '核心指标', items: ['PV 计划价值', 'EV 挣值', 'AC 实际成本', 'CPI = EV/AC', 'SPI = EV/PV', 'EAC 完工估算'] },
      { name: '偏差解读', items: ['CPI<1 超支，SPI<1 延期', '偏差需查根因而非仅报数', '估算与实际必须留证据'] },
    ],
  },
  {
    id: 'risk', title: '风险与变更', icon: '⚑',
    summary: '风险登记、概率影响矩阵与变更控制流程。',
    sections: [
      { name: '风险流程', items: ['识别 → 定性分析 → 定量分析 → 应对规划 → 监督', '概率×影响评分，高分优先', '每项风险有责任人、期限与触发条件'] },
      { name: '变更流程', items: ['提出变更申请', '影响分析（范围/进度/成本/质量/风险）', 'CCB 审批', '更新基准并升版', '通知干系人并保留审计'] },
    ],
  },
]

export function initialRoles() {
  return Object.fromEntries(DEFAULT_ROLES.map(role => [role.id, {
    provider: DEFAULT_LOCAL_PROVIDER, model: DEFAULT_LOCAL_MODEL,
    skills: [...role.skills], prompt: role.prompt,
    preset: 'standard', enabled: true,
  }]))
}
export function initialState() {
  return {
    schema: 3, revision: 1, updatedAt: Date.now(),
    config: { roles: initialRoles(), concurrency: 2, theme: 'qianqing', chatMode: 'fast', fastNoThinking: true },
    projects: [], tasks: [], audit: [], chats: [],
    // 附件存储元信息（实际文件在 ~/.dsh/sansheng-liubu-attachments/）
    attachmentsMeta: { root: 'sansheng-liubu-attachments', version: 1 },
  }
}
export function id(prefix) { return `${prefix}-${randomBytes(5).toString('hex')}` }
export function clean(value, max = 1000) { return String(value ?? '').trim().slice(0, max) }
export function number(value, min = 0, max = 1e12) { const parsed = Number(value); return Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : min }
export function projectById(state, projectId) { const project = state.projects.find(row => row.id === projectId); if (!project) throw new Error('没有找到这个项目，请刷新后重试'); return project }
export function taskById(state, taskId) { const task = state.tasks.find(row => row.id === taskId); if (!task) throw new Error('没有找到这张任务卡，请刷新后重试'); return task }
export function phaseOf(project) { return PHASES.find(row => row.id === project.phase) ?? PHASES[0] }
export function roleOf(state, roleId) { return DEFAULT_ROLES.find(row => row.id === roleId) ?? DEFAULT_ROLES[0] }
export function projectTasks(state, projectId) { return state.tasks.filter(task => task.projectId === projectId) }
export function healthOf(project, tasks, now = Date.now()) {
  const open = tasks.filter(task => task.status !== 'done')
  const overdue = open.filter(task => task.dueDate && new Date(`${task.dueDate}T23:59:59`).getTime() < now)
  const blocked = open.filter(task => task.blocked)
  const highRisks = (project.risks ?? []).filter(risk => risk.status !== 'closed' && number(risk.probability, 1, 5) * number(risk.impact, 1, 5) >= 15)
  const budget = number(project.budget)
  const actual = number(project.actualCost)
  const costWarning = budget > 0 && actual > budget * 0.9
  const health = project.status === 'closed' ? 'closed' : blocked.length > 0 || highRisks.length > 0 || actual > budget && budget > 0 ? 'attention' : overdue.length > 0 || costWarning ? 'warning' : 'healthy'
  return { health, overdue: overdue.length, blocked: blocked.length, highRisks: highRisks.length, costWarning, open: open.length, done: tasks.length - open.length, total: tasks.length, progress: tasks.length === 0 ? 0 : Math.round((tasks.length - open.length) / tasks.length * 100) }
}
export function readiness(project) {
  const checks = [
    { id: 'charter', label: '章程与商业目标', pass: clean(project.objective).length >= 8 },
    { id: 'scope', label: '范围与不做事项', pass: clean(project.scope).length >= 8 && clean(project.outOfScope).length >= 2 },
    { id: 'acceptance', label: '可验证的验收标准', pass: clean(project.acceptance).length >= 8 },
    { id: 'schedule', label: '起止日期与里程碑', pass: Boolean(project.startDate && project.endDate && (project.milestones ?? []).length > 0) },
    { id: 'owner', label: '项目责任人', pass: clean(project.manager).length >= 2 },
  ]
  return { checks, missing: checks.filter(row => !row.pass), ready: checks.every(row => row.pass) }
}
export function transition(project, task, next) {
  if (!STATUSES.some(row => row.id === next)) throw new Error('不支持的任务状态')
  if (task.status === next) return
  if (task.status === 'done') throw new Error('已完成的任务不可直接回退；请新建变更或返工任务并保留原记录')
  if (next === 'review') {
    if (!clean(task.result, 100000) || (task.deliverables ?? []).length === 0) throw new Error('提交回奏前，请填写结果说明并至少登记一项交付物')
  }
  if (next === 'done' && task.status !== 'review') throw new Error('任务须先提交回奏，再由项目经理验收')
  const allowed = { backlog: ['planned'], planned: ['working'], working: ['review', 'planned'], review: ['done', 'working'] }
  if (!(allowed[task.status] ?? []).includes(next)) throw new Error(`不能从「${STATUSES.find(row => row.id === task.status)?.label}」直接转到「${STATUSES.find(row => row.id === next)?.label}」`)
  task.status = next
  task.updatedAt = Date.now()
}
export function publicState(state) {
  const {customSkills,chats,...publicLedger}=state
  return {
    ...publicLedger,
    projects: state.projects.map(project => ({
      ...project,
      health: healthOf(project, projectTasks(state, project.id)),
      readiness: readiness(project),
    })),
    audit: state.audit.slice(0, 500),
  }
}
export function auditEvent(draft, event) {
  draft.audit.unshift({ id: id('log'), at: Date.now(), ...event })
  if (draft.audit.length > 1000) draft.audit.length = 1000
}
export function history(task, by, status, note) {
  task.history = [...(task.history ?? []), { at: Date.now(), by, status, note: clean(note, 2000) }].slice(-200)
  task.updatedAt = Date.now()
}
export function makeTask(input, projectId, by = '项目经理') {
  const now = Date.now()
  return {
    id: id('task'), projectId, title: clean(input.title, 160), description: clean(input.description, 12000),
    acceptance: clean(input.acceptance, 4000), department: clean(input.department, 30) || 'bingbu',
    domain: PMP_DOMAINS.includes(input.domain) ? input.domain : '整合', status: 'backlog',
    priority: ['high', 'normal', 'low'].includes(input.priority) ? input.priority : 'normal',
    assignee: clean(input.assignee, 80), dueDate: clean(input.dueDate, 10), estimate: number(input.estimate),
    dependencies: Array.isArray(input.dependencies) ? input.dependencies.slice(0, 30).map(String) : [],
    result: '', deliverables: [], comments: [], dispatch: null, blocked: null, attachments: [],
    createdAt: now, updatedAt: now, history: [{ at: now, by, status: 'backlog', note: '工作包登记入册' }],
  }
}
export function validateRoleConfig(input) {
  const patch = {}
  for (const role of DEFAULT_ROLES) {
    const source = input?.[role.id]
    if (!source || typeof source !== 'object') continue
    const provider = source.followDefault===true ? '' : source.provider || DEFAULT_LOCAL_PROVIDER
    const model = source.followDefault===true ? '' : source.model || (source.provider ? '' : DEFAULT_LOCAL_MODEL)
    const validatedSkills = source.skills
      ? [...new Set(Array.isArray(source.skills) ? source.skills.map(value => clean(value, 100)).filter(value => /^[\p{L}\p{N}][\p{L}\p{N}_.:-]{0,99}$/u.test(value)) : [])].slice(0, 30)
      : []
    patch[role.id] = {
      followDefault: source.followDefault===true,
      courtModel: clean(source.courtModel,160),
      provider: clean(provider, 80), model: clean(model, 160),
      prompt: clean(source.prompt, 20000), preset: clean(source.preset, 80) || 'standard',
      skills: validatedSkills,
      enabled: source.enabled !== false,
    }
  }
  return patch
}