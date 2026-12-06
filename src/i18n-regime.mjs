/**
 * 统一国际化与朝制层 - 基于竞品 i18n.mjs，扩展 4 套朝制（唐/罗马/一人公司/极简）
 *
 * 底层文案实现直接复用竞品的 i18n.mjs（经验证，无重复声明），
 * 本文件在其之上加：
 *   - 朝制（regime）维度：tang / roman / modern / minimal
 *   - 语言 × 风格 × 朝制 三维状态管理与持久化
 *   - 统一 I18nRegime 类，供 Client 侧读取
 */
import {
  LOCALES, STYLES, normalizeLocale, langOf, isModern, voiceOf, voiced,
  MINISTRY_IDS, WATCH_IDS, ROLE_IDS, ROLE_TEXT,
  roleTitle, roleDuty, tr, fail, errorText, CourtError,
} from './engine-b/i18n.mjs'
import { MODERN_ROLE_TEXT, modernize, GLOSSARY } from './engine-b/modern.mjs'

// ========== 朝制配置 ==========

export const REGIME_STYLES = ['tang', 'roman', 'modern', 'minimal']
export const REGIME_IDS = REGIME_STYLES
export const LOCALES_LIST = LOCALES
export const STYLES_LIST = STYLES

export const REGIME_TEXT = {
  zh: {
    tang: '三省六部',
    roman: '古罗马元老院',
    modern: '一人公司',
    minimal: '极简模式',
  },
  en: {
    tang: 'Three Departments and Six Ministries',
    roman: 'Roman Senate',
    modern: 'One-Person Company',
    minimal: 'Minimal',
  },
}

// 罗马元老院角色文案
const ROMAN_ROLE_TEXT = {
  zh: {
    emperor: { title: '凯撒', duty: '最终裁决，最高统帅' },
    ministries: { title: '六大行政官' },
    zhongshu: { title: '执政官', duty: '拟定方案，战略规划' },
    menxia: { title: '保民官', duty: '否决权，审议复核' },
    shangshu: { title: '前任执政官', duty: '统筹执行，派单汇总' },
    personnel: { title: '监察官', duty: '人事、账号、权限' },
    revenue: { title: '财务官', duty: '财政、数据、报表' },
    rites: { title: '大祭司', duty: '文书、公文、对外沟通' },
    war: { title: '军团长', duty: '代码实现、构建部署' },
    justice: { title: '裁判官', duty: '测试、审查、合规' },
    works: { title: '建筑师', duty: '基建、界面、基础设施' },
    jinyiwei: { title: '禁卫军', duty: '进度监控、超时接管' },
    yushi: { title: '监察官', duty: '巡查产出、弹劾不实' },
  },
  en: {
    emperor: { title: 'Caesar', duty: 'Final approval, Supreme Commander' },
    ministries: { title: 'Six Magistrates' },
    zhongshu: { title: 'Consul', duty: 'Drafts the plan, strategic planning' },
    menxia: { title: 'Tribune', duty: 'Veto power, review & audit' },
    shangshu: { title: 'Proconsul', duty: 'Coordinates execution, dispatches orders' },
    personnel: { title: 'Censor', duty: 'Personnel, accounts, permissions' },
    revenue: { title: 'Quaestor', duty: 'Treasury, data, reports' },
    rites: { title: 'Pontifex', duty: 'Documents, public communication' },
    war: { title: 'Legate', duty: 'Code, builds, deployment' },
    justice: { title: 'Praetor', duty: 'Tests, review, compliance' },
    works: { title: 'Aedile', duty: 'Infrastructure, UI, foundation' },
    jinyiwei: { title: 'Praetorian Guard', duty: 'Progress monitoring, timeout takeover' },
    yushi: { title: 'Agens in Rebus', duty: 'Inspects outputs, impeaches falsehoods' },
  },
}

// 极简模式角色文案
const MINIMAL_ROLE_TEXT = {
  zh: {
    emperor: { title: '决策者', duty: '最终批准' },
    ministries: { title: '执行层' },
    zhongshu: { title: '起草', duty: '方案拟定' },
    menxia: { title: '审核', duty: '审议封驳' },
    shangshu: { title: '派单', duty: '统筹执行' },
    personnel: { title: '人事', duty: '账号权限' },
    revenue: { title: '数据', duty: '报表财务' },
    rites: { title: '文档', duty: '汇报沟通' },
    war: { title: '开发', duty: '代码实现' },
    justice: { title: '测试', duty: '质量把关' },
    works: { title: '设计', duty: '界面体验' },
    jinyiwei: { title: '监控', duty: '进度预警' },
    yushi: { title: '审计', duty: '合规检查' },
  },
  en: {
    emperor: { title: 'Approver', duty: 'Final approval' },
    ministries: { title: 'Execution' },
    zhongshu: { title: 'Draft', duty: 'Drafts plan' },
    menxia: { title: 'Review', duty: 'Review & veto' },
    shangshu: { title: 'Dispatch', duty: 'Coordinates execution' },
    personnel: { title: 'HR', duty: 'Accounts & permissions' },
    revenue: { title: 'Data', duty: 'Reports & finance' },
    rites: { title: 'Docs', duty: 'Reports & comms' },
    war: { title: 'Dev', duty: 'Code implementation' },
    justice: { title: 'QA', duty: 'Quality gate' },
    works: { title: 'Design', duty: 'UI/UX' },
    jinyiwei: { title: 'Monitor', duty: 'Progress alerts' },
    yushi: { title: 'Audit', duty: 'Compliance check' },
  },
}

// ========== 四套朝制的流程步骤 ==========

const FLOW_STEPS = {
  tang: [
    { id: 'zhongshu', label: { zh: '中书拟旨', en: 'Secretariat Drafts' }, icon: '📜' },
    { id: 'menxia', label: { zh: '门下封驳', en: 'Chancellery Vetoes' }, icon: '🛡️' },
    { id: 'shangshu', label: { zh: '尚书派单', en: 'State Affairs Dispatches' }, icon: '📋' },
    { id: 'departments', label: { zh: '六部并行', en: 'Six Ministries Work' }, icon: '⚔️' },
    { id: 'review', label: { zh: '御史巡查·门下复核', en: 'Inspection & Audit' }, icon: '🔍' },
    { id: 'seal', label: { zh: '批红合并', en: 'Seal & Merge' }, icon: '🖋️' },
  ],
  roman: [
    { id: 'zhongshu', label: { zh: '执政官提案', en: 'Consul Proposes' }, icon: '📜' },
    { id: 'menxia', label: { zh: '保民官否决', en: 'Tribune Vetoes' }, icon: '🛡️' },
    { id: 'shangshu', label: { zh: '前任执政官执行', en: 'Proconsul Executes' }, icon: '📋' },
    { id: 'departments', label: { zh: '六行政官并行', en: 'Six Magistrates Work' }, icon: '⚔️' },
    { id: 'review', label: { zh: '裁判官巡查', en: 'Praetor Inspects' }, icon: '🔍' },
    { id: 'seal', label: { zh: '盖印批准', en: 'Seal & Approve' }, icon: '🖋️' },
  ],
  modern: [
    { id: 'zhongshu', label: { zh: 'CEO 下令', en: 'CEO Orders' }, icon: '👑' },
    { id: 'menxia', label: { zh: '风控审核', en: 'Risk Review' }, icon: '🛡️' },
    { id: 'shangshu', label: { zh: 'COO 派单', en: 'COO Dispatches' }, icon: '📋' },
    { id: 'departments', label: { zh: '部门并行', en: 'Departments Work in Parallel' }, icon: '⚡' },
    { id: 'review', label: { zh: 'QA 验收', en: 'QA Accepts' }, icon: '🔍' },
    { id: 'seal', label: { zh: '批红部署', en: 'Seal & Deploy' }, icon: '🚀' },
  ],
  minimal: [
    { id: 'zhongshu', label: { zh: '起草', en: 'Draft' }, icon: '📝' },
    { id: 'menxia', label: { zh: '审核', en: 'Review' }, icon: '👀' },
    { id: 'shangshu', label: { zh: '执行', en: 'Execute' }, icon: '⚙️' },
    { id: 'review', label: { zh: '巡查', en: 'Audit' }, icon: '🔍' },
    { id: 'seal', label: { zh: '批准', en: 'Approve' }, icon: '✅' },
  ],
}

const REGIME_THEME = {
  tang: { primary: '#b4362b', secondary: '#e9c46a', background: '#1a0a0a', seal: '#b4362b', ok: '#2f7d4f', warn: '#b7791f', err: '#c0392b' },
  roman: { primary: '#8b0000', secondary: '#daa520', background: '#1a0a0a', seal: '#8b0000', ok: '#228b22', warn: '#daa520', err: '#8b0000' },
  modern: { primary: '#1e3a8a', secondary: '#3b82f6', background: '#0f172a', seal: '#2563eb', ok: '#10b981', warn: '#f59e0b', err: '#ef4444' },
  minimal: { primary: '#374151', secondary: '#6b7280', background: '#111827', seal: '#374151', ok: '#10b981', warn: '#f59e0b', err: '#ef4444' },
}

// ========== 朝制感知的角色文案表 ==========

/** 取当前朝制下的角色文案表 */
export function roleTextTable(locale, regime = 'tang') {
  const lang = langOf(locale)
  if (regime === 'roman') return ROMAN_ROLE_TEXT[lang]
  if (regime === 'minimal') return MINIMAL_ROLE_TEXT[lang]
  if (regime === 'modern') return MODERN_ROLE_TEXT[lang]
  return ROLE_TEXT[lang === 'en' ? 'en' : 'zh']
}

/** 朝制感知的角色标题 */
export function regimeRoleTitle(locale, id, regime = 'tang') {
  const table = roleTextTable(locale, regime)
  return (table[id] && table[id].title) || String(id || '')
}

/** 朝制感知的职掌 */
export function regimeRoleDuty(locale, id, duty, regime = 'tang') {
  const own = String(duty || '').trim()
  const table = roleTextTable(locale, regime)
  const defaults = Object.values(roleTextTable(locale, regime)).map(t => t[id] && t.duty).filter(Boolean)
  if (!own || defaults.includes(own)) return (table[id] || {}).duty || own
  return own
}

// ========== 统一状态类 ==========

export class I18nRegime {
  constructor() {
    this._locale = 'zh'
    this._style = 'ancient'
    this._regime = 'tang'
    this._listeners = new Set()
    this.restoreFromStorage()
  }

  get locale() { return this._locale }
  set locale(value) {
    const normalized = normalizeLocale(value)
    if (this._locale !== normalized) {
      this._locale = normalized
      this.persist()
      this.notify()
    }
  }

  get style() { return this._style }
  set style(value) {
    const next = STYLES.includes(value) ? value : 'ancient'
    if (this._style !== next) {
      this._style = next
      this.persist()
      this.notify()
    }
  }

  get regime() { return this._regime }
  set regime(value) {
    const next = REGIME_STYLES.includes(value) ? value : 'tang'
    if (this._regime !== next) {
      this._regime = next
      this.persist()
      this.notify()
    }
  }

  get lang() { return langOf(this._locale) }
  get isModernStyle() { return isModern(this._locale) }

  /** 给 API 用的组合键：'zh' | 'en' | 'zh-m' | 'en-m' | 'zh-roman' | ... */
  getVoiceKey() {
    const base = this._locale
    const style = this._style === 'modern' ? '-m' : ''
    const regime = this._regime !== 'tang' ? `-${this._regime}` : ''
    return `${base}${style}${regime}`
  }

  setLocale(locale) { this.locale = locale }
  setStyle(style) { this.style = style }
  setRegime(regime) { this.regime = regime }
  setLocaleStyleRegime(locale, style, regime) {
    this.locale = locale
    this.style = style
    this.regime = regime
  }

  /** 取一条本地化文案 */
  t(key, vars = {}) { return tr(this.getVoiceKey(), key, vars) }

  /** 朝制相关的流程步骤 */
  getFlowSteps() {
    const steps = FLOW_STEPS[this._regime] || FLOW_STEPS.tang
    return steps.map(step => ({ ...step, label: step.label[this.lang] || step.label.zh }))
  }

  /** 朝制主题色 */
  getTheme() { return REGIME_THEME[this._regime] || REGIME_THEME.tang }

  /** 朝制名称 */
  getRegimeName() {
    const table = REGIME_TEXT[this.lang] || REGIME_TEXT.zh
    return table[this._regime] || table.tang
  }

  /** 朝制描述 */
  getRegimeDescription() {
    const descriptions = {
      tang: {
        zh: '唐朝官制：中书拟旨、门下封驳、尚书派单、六部并行、批红合并',
        en: 'Tang court: Secretariat drafts, Chancellery vetoes, State Affairs dispatches, six ministries work in parallel',
      },
      roman: {
        zh: '罗马共和制：执政官提案、保民官否决、六行政官并行、盖印批准',
        en: 'Roman Republic: Consul proposes, Tribune vetoes, six magistrates work in parallel, seal approves',
      },
      modern: {
        zh: '现代企业：CEO 决策、CRO 风控、COO 统筹、部门并行、QA 验收',
        en: 'Modern company: CEO decides, CRO reviews, COO dispatches, departments work in parallel, QA accepts',
      },
      minimal: {
        zh: '极简流程：起草 → 审核 → 执行 → 巡查 → 批准',
        en: 'Minimal flow: Draft → Review → Execute → Audit → Approve',
      },
    }
    return (descriptions[this._regime] || descriptions.tang)[this.lang]
  }

  /** 当前状态快照 */
  getState() {
    return {
      locale: this._locale,
      style: this._style,
      regime: this._regime,
      lang: this.lang,
      voiceKey: this.getVoiceKey(),
      regimeName: this.getRegimeName(),
      regimeDescription: this.getRegimeDescription(),
      flowSteps: this.getFlowSteps(),
      theme: this.getTheme(),
    }
  }

  onChange(listener) {
    this._listeners.add(listener)
    return () => this._listeners.delete(listener)
  }

  notify() {
    for (const listener of this._listeners) {
      try { listener(this.getState()) } catch { /* 监听器异常不影响其它 */ }
    }
  }

  persist() {
    try {
      localStorage.setItem('sansheng-liubu:i18n', JSON.stringify({
        locale: this._locale, style: this._style, regime: this._regime,
      }))
    } catch { /* 隐私模式下不可写，忽略 */ }
  }

  restoreFromStorage() {
    try {
      const saved = JSON.parse(localStorage.getItem('sansheng-liubu:i18n') || '{}')
      if (saved.locale) this._locale = normalizeLocale(saved.locale)
      if (saved.style && STYLES.includes(saved.style)) this._style = saved.style
      if (saved.regime && REGIME_STYLES.includes(saved.regime)) this._regime = saved.regime
    } catch { /* 读不到就用默认值 */ }
  }
}

let instance = null

export function getI18nRegime() {
  if (!instance) instance = new I18nRegime()
  return instance
}

export function createI18nRegime() {
  return new I18nRegime()
}

// 底层实现再导出（供 engine-b 其他模块与 Host 侧使用）
export {
  LOCALES, STYLES, normalizeLocale, langOf, isModern, voiceOf, voiced,
  MINISTRY_IDS, WATCH_IDS, ROLE_IDS, ROLE_TEXT,
  roleTitle, roleDuty, tr, fail, errorText, CourtError,
  MODERN_ROLE_TEXT, modernize, GLOSSARY,
}

export default I18nRegime
