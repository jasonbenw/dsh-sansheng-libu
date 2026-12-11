/**
 * 统一客户端入口 - 融合双视图：项目治理 + 编码编排
 * 支持标签切换：项目治理 / 编码编排 / 殿宇配置 / 国库 / 史馆 / 设置
 */
import React from 'react'
import { createRoot } from 'react-dom/client'

// ========== 共享常量 ==========

const PANEL_ID = 'sansheng-liubu'
const NS = 'sansheng-liubu'
const API = '/sansheng-api'

const STATUS_LABELS = {
  // PMP 任务状态
  backlog: '待拟', planned: '待派', working: '在办', review: '待核', done: '已成',
  // 编码编排状态
  queued: '候旨', running: '在朝', 'awaiting-input': '待回填', halted: '受阻', archived: '已归档'
}

const DELIVERABLE_KINDS = ['document', 'plan', 'report', 'code', 'test', 'meeting', 'file', 'image', 'audio', 'other', 'patch', 'artifact']

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024

const ROLE_NAMES = {
  // PMP 角色
  chengxiang: '丞相', zhongshu: '中书省', menxia: '门下省', shangshu: '尚书省',
  libu_hr: '吏部', hubu: '户部', libu: '礼部', bingbu: '兵部', xingbu: '刑部', gongbu: '工部',
  // 编码编排角色
  personnel: '吏部', revenue: '户部', rites: '礼部', war: '兵部', justice: '刑部', works: '工部',
  jinyiwei: '锦衣卫', yushi: '监察御史',
  // 现代模式
  ceo: 'CEO', cto: 'CTO', cro: '首席风控官', cpo: '首席产品官',
  // 罗马模式
  consul: '执政官', tribune: '保民官', proconsul: '前任执政官',
  quaestor: '财务官', pontifex: '大祭司', legate: '军团长', praetor: '裁判官', aedile: '建筑师'
}

const HEALTH = {
  healthy: { label: '健康', color: 'var(--ssl-ok, var(--dsw-alias-state-success-primary))' },
  warning: { label: '关注', color: 'var(--ssl-warn, var(--dsw-alias-state-warn-primary))' },
  attention: { label: '需处置', color: 'var(--ssl-err, var(--dsw-alias-state-error-primary))' },
  closed: { label: '已归档', color: 'var(--dsw-alias-label-secondary)' }
}

// ========== 视图定义 ==========

const VIEWS = [
  { id: 'governance', label: { zh: '项目治理', en: 'Governance' }, icon: '🏛️', component: 'GovernanceView' },
  { id: 'orchestration', label: { zh: '编码编排', en: 'Orchestration' }, icon: '⚔️', component: 'OrchestrationView' },
  { id: 'palace', label: { zh: '殿宇配置', en: 'Palace' }, icon: '🏰', component: 'PalaceView' },
  { id: 'treasury', label: { zh: '国库', en: 'Treasury' }, icon: '💰', component: 'TreasuryView' },
  { id: 'annals', label: { zh: '史馆', en: 'Annals' }, icon: '📚', component: 'AnnalsView' },
  { id: 'settings', label: { zh: '设置', en: 'Settings' }, icon: '⚙️', component: 'SettingsView' }
]

// ========== 共享样式 ==========

const SHARED_CSS = `
/* ============ 统一设计系统：三省六部 v2.0 ============ */
.ssl-root {
  --ssl-fg: var(--dsw-alias-label-primary, #1f2328);
  --ssl-fg2: var(--dsw-alias-label-secondary, #4b5563);
  --ssl-mut: var(--dsw-alias-label-tertiary, #6b7280);
  --ssl-cap: var(--dsw-alias-label-caption, #9ca3af);
  --ssl-line: var(--dsw-alias-border-l1, rgba(0,0,0,.08));
  --ssl-line2: var(--dsw-alias-border-l2, rgba(0,0,0,.14));
  --ssl-line3: var(--dsw-alias-border-l3, rgba(0,0,0,.2));
  --ssl-panel: var(--dsw-alias-bg-layer-1, #fff);
  --ssl-sunken: var(--dsw-alias-bg-layer-2, #f4f4f2);
  --ssl-raised: var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-1, #fff));
  --ssl-hover: var(--dsw-alias-interactive-bg-hover, rgba(0,0,0,.04));
  --ssl-brand: var(--dsw-alias-brand-primary, #1f2328);
  --ssl-brand-fg: var(--dsw-alias-brand-primary-invert, #fff);
  --ssl-seal: var(--dsw-alias-state-business-primary, #b4362b);
  --ssl-ok: var(--dsw-alias-state-success-primary, #2f7d4f);
  --ssl-warn: var(--dsw-alias-state-warn-primary, #b7791f);
  --ssl-err: var(--dsw-alias-state-error-primary, #c0392b);
  --ssl-info: var(--dsw-alias-button-info-fill, #3d6f8e);
  --ssl-serif: "Noto Serif SC", "Source Han Serif SC", "Songti SC", "STSong", "SimSun", serif;
  --ssl-mono: "Cascadia Mono", "JetBrains Mono", Consolas, ui-monospace, monospace;
  color: var(--ssl-fg);
  font-size: 13px;
  line-height: 1.55;
  box-sizing: border-box;
}
.ssl-root *, .ssl-root *::before, .ssl-root *::after { box-sizing: border-box; }
.ssl-root { padding: 22px 28px 96px; max-width: 1200px; min-width: 0; width: 100%; margin: 0 auto; }

/* 容器查询：响应插件实际宽度 */
.ssl-root { container-type: inline-size; }

/* 头部 */
.ssl-head { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; margin-bottom: 16px; }
.ssl-seal {
  width: 42px; height: 42px; flex: 0 0 42px; border-radius: 9px; display: grid; place-items: center;
  background: var(--ssl-seal); color: #fff; font: 700 22px/1 var(--ssl-serif, serif);
  box-shadow: inset 0 0 0 2px color-mix(in srgb, #fff 22%, transparent), 0 2px 8px color-mix(in srgb, var(--ssl-seal) 30%, transparent);
}
.ssl-head-text { flex: 1; min-width: 220px; }
.ssl-h1 { margin: 0; font: 700 20px/1.3 var(--ssl-serif, serif); letter-spacing: .04em; color: var(--ssl-fg); }
.ssl-sub { margin: 2px 0 0; font-size: 11px; color: var(--ssl-mut); }

/* 标签栏 */
.ssl-tabs { display: flex; gap: 4px; margin: 18px 0 18px; padding: 0 2px; max-width: 100%; overflow-x: auto; overflow-y: hidden; scrollbar-width: none; }
.ssl-tabs::-webkit-scrollbar { display: none; }
.ssl-tab {
  position: relative; flex: none; display: inline-flex; align-items: center; gap: 6px;
  padding: 9px 15px; border: 1px solid transparent; border-bottom: 0;
  background: transparent; color: var(--qc-muted, var(--ssl-fg2));
  cursor: pointer; white-space: nowrap; border-radius: 8px 8px 0 0; font-size: 13px;
  position: relative; bottom: -1px; transition: color .15s, background .15s;
}
.ssl-tab:hover { color: var(--qc-text, var(--ssl-fg)); background: var(--qc-panel, var(--ssl-panel)); }
.ssl-tab[aria-selected="true"] {
  color: var(--qc-gold2, var(--ssl-seal));
  background: var(--qc-panel, var(--ssl-panel));
  border-color: var(--qc-line, var(--ssl-line));
  font-weight: 700;
}
.ssl-tab[aria-selected="true"]::after {
  content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 2px;
  border-radius: 1px; background: currentColor;
}
.ssl-count {
  min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px;
  display: inline-grid; place-items: center; font-size: 11px; font-weight: 600;
  background: color-mix(in srgb, var(--ssl-warn) 18%, transparent); color: var(--ssl-warn);
}

/* 卡片 */
.ssl-card { background: var(--ssl-panel, var(--dsw-alias-bg-layer-1, #fff)); border: 1px solid var(--ssl-line, var(--dsw-alias-border-l1, rgba(0,0,0,.08))); border-radius: 12px; padding: 16px 18px; transition: border-color .2s, box-shadow .2s; }
.ssl-card + .ssl-card { margin-top: 12px; }
.ssl-card-h { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 12px; }
.ssl-card-t { margin: 0; font-size: 14px; font-weight: 600; color: var(--ssl-fg); }
.ssl-panel { background: var(--ssl-panel); border: 1px solid var(--ssl-line); border-radius: 12px; padding: 16px; }
.ssl-panel.full { grid-column: 1 / -1; }
.ssl-panel h2 { font-size: 15px; margin: 0 0 12px; color: var(--ssl-seal, var(--qc-gold2)); letter-spacing: .04em; }

/* 表单 */
.ssl-field { display: block; margin-top: 10px; }
.ssl-label { display: block; margin-bottom: 4px; font-size: 11.5px; font-weight: 500; color: var(--ssl-mut); }
.ssl-input {
  width: 100%; padding: 7px 10px; border-radius: 8px; border: 1px solid var(--ssl-line2);
  background: var(--ssl-panel); color: var(--ssl-fg); font: inherit; font-size: 13px; outline: none;
  transition: border-color .15s, box-shadow .15s;
}
.ssl-input:hover { border-color: var(--ssl-line3); }
.ssl-input:focus { border-color: var(--ssl-brand); box-shadow: 0 0 0 3px color-mix(in srgb, var(--ssl-brand) 14%, transparent); }
.ssl-input:disabled { opacity: .55; cursor: not-allowed; }
.ssl-input::placeholder { color: var(--ssl-cap); }
textarea.ssl-input { min-height: 96px; resize: vertical; line-height: 1.6; }

/* 按钮 */
.ssl-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 14px;
  border-radius: 8px; border: 1px solid var(--ssl-line2); background: var(--ssl-panel); color: var(--ssl-fg);
  font: inherit; font-size: 13px; cursor: pointer; white-space: nowrap; transition: background .15s, border-color .15s, opacity .15s;
}
.ssl-btn:hover:not(:disabled) { background: var(--ssl-hover, color-mix(in srgb, var(--ssl-fg) 4%, transparent)); border-color: var(--ssl-line3); }
.ssl-btn:disabled { opacity: .45; cursor: not-allowed; }
.ssl-btn:focus-visible { outline: 2px solid var(--ssl-brand); outline-offset: 2px; }
.ssl-btn--primary { background: var(--ssl-brand); border-color: var(--ssl-brand); color: var(--ssl-brand-fg); font-weight: 600; }
.ssl-btn--primary:hover:not(:disabled) { background: var(--ssl-brand); filter: brightness(1.08); }
.ssl-btn--seal { background: var(--ssl-seal); border-color: var(--ssl-seal); color: #fff; font-weight: 600; }
.ssl-btn--seal:hover:not(:disabled) { background: var(--ssl-seal); filter: brightness(1.08); }
.ssl-btn--danger { color: var(--ssl-err); border-color: color-mix(in srgb, var(--ssl-err) 40%, transparent); }
.ssl-btn--danger:hover:not(:disabled) { background: color-mix(in srgb, var(--ssl-err) 8%, transparent); border-color: var(--ssl-err); }
.ssl-btn--ghost { border-color: transparent; background: transparent; color: var(--ssl-fg2); }
.ssl-btn--sm { height: 26px; padding: 0 10px; font-size: 12px; border-radius: 7px; }

/* 状态药丸 */
.ssl-pill {
  display: inline-flex; align-items: center; gap: 6px; height: 22px; padding: 0 9px; border-radius: 11px;
  font-size: 11.5px; font-weight: 500; white-space: nowrap; color: var(--ssl-mut);
  background: color-mix(in srgb, var(--ssl-mut) 12%, transparent);
}
.ssl-pill--warn { color: var(--ssl-warn); background: color-mix(in srgb, var(--ssl-warn) 14%, transparent); }
.ssl-pill--ok { color: var(--ssl-ok); background: color-mix(in srgb, var(--ssl-ok) 14%, transparent); }
.ssl-pill--err { color: var(--ssl-err); background: color-mix(in srgb, var(--ssl-err) 13%, transparent); }
.ssl-pill--seal { color: var(--ssl-seal); background: color-mix(in srgb, var(--ssl-seal) 13%, transparent); }
.ssl-pill--info { color: var(--ssl-info); background: color-mix(in srgb, var(--ssl-info) 14%, transparent); }
.ssl-pill--plain { color: var(--ssl-fg2); background: transparent; border: 1px solid var(--ssl-line2); }
.ssl-dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; flex: 0 0 6px; }
.ssl-dot--pulse { animation: ssl-pulse 1.4s ease-in-out infinite; }
@keyframes ssl-pulse { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: .3; transform: scale(.75); } }

/* 流程条 */
.ssl-flow { display: flex; align-items: flex-start; gap: 0; overflow-x: auto; padding: 2px 0; }
.ssl-flow-step { flex: 1; min-width: 76px; display: flex; flex-direction: column; align-items: center; gap: 6px; position: relative; }
.ssl-flow-step::before { content: ""; position: absolute; top: 11px; right: 50%; width: 100%; height: 2px; background: var(--ssl-line2); z-index: 0; }
.ssl-flow-step:first-child::before { display: none; }
.ssl-flow-step.is-done::before, .ssl-flow-step.is-active::before, .ssl-flow-step.is-halted::before { background: var(--ssl-ok); }
.ssl-flow-node { position: relative; z-index: 1; width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; font-size: 11px; font-weight: 700; background: var(--ssl-panel); border: 2px solid var(--ssl-line2); color: var(--ssl-mut); }
.ssl-flow-step.is-done .ssl-flow-node { background: var(--ssl-ok); border-color: var(--ssl-ok); color: #fff; }
.ssl-flow-step.is-active .ssl-flow-node { border-color: var(--ssl-warn); color: var(--ssl-warn); box-shadow: 0 0 0 4px color-mix(in srgb, var(--ssl-warn) 18%, transparent); animation: ssl-ring 1.6s ease-in-out infinite; }
.ssl-flow-step.is-halted .ssl-flow-node { background: var(--ssl-err); border-color: var(--ssl-err); color: #fff; }
.ssl-flow-label { font-size: 11.5px; color: var(--ssl-mut); white-space: nowrap; }
.ssl-flow-step.is-active .ssl-flow-label, .ssl-flow-step.is-done .ssl-flow-label { color: var(--ssl-fg); }
.ssl-flow-step.is-active .ssl-flow-label { font-weight: 600; }
.ssl-flow-step.is-halted .ssl-flow-label { color: var(--ssl-err); font-weight: 600; }
@keyframes ssl-ring { 0%, 100% { box-shadow: 0 0 0 3px color-mix(in srgb, var(--ssl-warn) 20%, transparent); } 50% { box-shadow: 0 0 0 7px color-mix(in srgb, var(--ssl-warn) 6%, transparent); } }

/* 状态药丸 */
.ssl-pill { display: inline-flex; align-items: center; gap: 6px; height: 22px; padding: 0 9px; border-radius: 11px; font-size: 11.5px; font-weight: 500; white-space: nowrap; color: var(--ssl-mut); background: color-mix(in srgb, var(--ssl-mut) 12%, transparent); }
.ssl-pill--warn { color: var(--ssl-warn); background: color-mix(in srgb, var(--ssl-warn) 14%, transparent); }
.ssl-pill--ok { color: var(--ssl-ok); background: color-mix(in srgb, var(--ssl-ok) 14%, transparent); }
.ssl-pill--err { color: var(--ssl-err); background: color-mix(in srgb, var(--ssl-err) 13%, transparent); }
.ssl-pill--seal { color: var(--ssl-seal); background: color-mix(in srgb, var(--ssl-seal) 13%, transparent); }
.ssl-pill--info { color: var(--ssl-info); background: color-mix(in srgb, var(--ssl-info) 14%, transparent); }
.ssl-pill--plain { color: var(--ssl-fg2); background: transparent; border: 1px solid var(--ssl-line2); }
.ssl-dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; flex: 0 0 6px; }
.ssl-dot--pulse { animation: ssl-pulse 1.4s ease-in-out infinite; }
@keyframes ssl-pulse { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: .3; transform: scale(.75); } }

/* 进度条 */
.ssl-progress { height: 6px; border-radius: 3px; background: var(--ssl-line); overflow: hidden; }
.ssl-progress > div { height: 100%; border-radius: 3px; transition: width .3s; }

/* 空状态 */
.ssl-empty { padding: 22px 12px; text-align: center; color: var(--ssl-mut); font-size: 12.5px; }

/* 模态框 */
.ssl-modal { position: fixed; inset: 0; z-index: 1500; display: flex; align-items: center; justify-content: center; padding: 20px; background: rgba(12,3,4,.76); backdrop-filter: blur(3px); }
.ssl-modal__content { width: 100%; max-width: 640px; max-height: calc(100vh - 48px); background: var(--ssl-panel); border: 1px solid var(--ssl-line); border-radius: 14px; overflow: hidden; display: flex; flex-direction: column; }
.ssl-modal__header { display: flex; align-items: center; justify-content: space-between; padding: 16px 20px; border-bottom: 1px solid var(--ssl-line); }
.ssl-modal__body { padding: 20px; overflow: auto; }
.ssl-modal__footer { display: flex; justify-content: flex-end; gap: 8px; padding: 16px 20px; border-top: 1px solid var(--ssl-line); }

/* 响应式 */
@container (max-width: 640px) {
  .ssl-cols { grid-template-columns: 1fr !important; }
  .ssl-grid { grid-template-columns: 1fr !important; }
  .ssl-cols { grid-template-columns: 1fr !important; }
}
`

// ========== 组件工厂 ==========

const h = React.createElement

function useState(initial) {
  const [state, setState] = React.useState(initial)
  return [state, setState]
}

function useEffect(effect, deps) {
  React.useEffect(effect, deps)
}

function useMemo(fn, deps) {
  return React.useMemo(fn, deps)
}

function useCallback(fn, deps) {
  return React.useCallback(fn, deps)
}

// ========== 共享组件 ==========

export const SSLComponents = {
  // 卡片
  Card: ({ children, className = '', isAuto, fullWidth, onClick }) =>
    h('div', {
      className: `ssl-card ${isAuto ? 'is-auto' : ''} ${fullWidth ? 'full' : ''} ${className}`,
      onClick,
      style: { cursor: onClick ? 'pointer' : undefined }
    }, children),

  // 统计卡片
  Stat: ({ label, value, variant = 'normal', trend }) => {
    const variantColors = {
      warn: 'var(--ssl-warn)',
      ok: 'var(--ssl-ok)',
      seal: 'var(--ssl-seal)',
      err: 'var(--ssl-err)',
      normal: 'var(--ssl-fg)'
    }
    return h('div', { className: 'ssl-stat' + (variant !== 'normal' ? ` ssl-stat--${variant}` : '') },
      h('b', { style: { color: { warn: 'var(--ssl-warn)', ok: 'var(--ssl-ok)', seal: 'var(--ssl-seal)', err: 'var(--ssl-err)' }[variant] } }, value),
      h('span', {}, label)
    )
  },

  // 状态药丸
  Pill: ({ children, variant = 'normal', dot, pulse }) =>
    h('span', {
      className: `ssl-pill ${variant !== 'normal' ? `ssl-pill--${variant}` : ''} ${pulse ? 'ssl-dot--pulse' : ''}`
    }, dot && h('span', { className: `ssl-dot ${pulse ? 'ssl-dot--pulse' : ''}` }), children),

  // 流程条
  Flow: ({ steps, orientation = 'horizontal' }) =>
    h('div', { className: 'ssl-flow', style: { flexDirection: orientation } },
      steps.map((step, idx) =>
        h('div', {
          key: step.id,
          className: `ssl-flow-step ${step.status} ${step.status === 'active' ? 'is-active' : ''} ${step.status === 'done' ? 'is-done' : ''} ${step.status === 'halted' ? 'is-halted' : ''}`
        },
          idx > 0 && h('div', { className: 'ssl-flow-connector' }),
          h('div', { className: 'ssl-flow-node' }, step.icon || step.id[0]),
          h('div', { className: 'ssl-flow-label' }, step.label)
        )
      )
    ),

  // 状态药丸
  Pill: ({ children, variant = 'normal', dot, pulse }) => {
    const variants = {
      warn: 'ssl-pill--warn', ok: 'ssl-pill--ok', seal: 'ssl-pill--seal',
      err: 'ssl-pill--err', info: 'ssl-pill--info', plain: 'ssl-pill--plain'
    }
    return h('span', { className: `ssl-pill ${variants[variant] || ''}` },
      dot && h('span', { className: `ssl-dot ${pulse ? 'ssl-dot--pulse' : ''}` }),
      children
    )
  },

  // 进度条
  Progress: ({ value, variant = 'normal', showLabel, animated }) =>
    h('div', { className: 'ssl-progress' },
      h('div', {
        style: { width: `${Math.min(100, Math.max(0, value))}%`, backgroundColor: {
          normal: 'var(--ssl-brand)', warn: 'var(--ssl-warn)', ok: 'var(--ssl-ok)',
          seal: 'var(--ssl-seal)', err: 'var(--ssl-err)'
        }[variant] }
      })
    ),

  // 状态药丸
  StatPill: ({ label, value, variant = 'normal' }) =>
    h('span', { className: `ssl-pill ${['warn','ok','seal','err','info'].includes(variant) ? `ssl-pill--${variant}` : ''}` },
      typeof label === 'string' && h('span', {}, `${label}: `),
      value
    ),

  // 模态框
  Modal: ({ isOpen, onClose, title, children, size = 'md', footer }) => {
    if (!isOpen) return null
    return h('div', { className: 'ssl-modal' },
      h('div', { className: `ssl-modal__content` + ` ssl-modal--${size}`, role: 'dialog', 'aria-modal': 'true' },
        h('div', { className: 'ssl-modal__header' },
          title && h('h2', { className: 'ssl-modal__title' }, title),
          h('button', { className: 'ssl-btn ssl-btn--ghost ssl-btn--sm', onClick: onClose, 'aria-label': 'Close' }, '×')
        ),
        h('div', { className: 'ssl-modal__body' }, children),
        footer && h('div', { className: 'ssl-modal__footer' }, footer)
      )
    )
  },

  // 标签页
  Tabs: ({ tabs, activeTab, onChange }) =>
    h('div', { className: 'ssl-tabs', role: 'tablist' },
      tabs.map(tab =>
        h('button', {
          key: tab.id,
          role: 'tab',
          'aria-selected': tab.id === activeTab,
          'aria-controls': `panel-${tab.id}`,
          id: `tab-${tab.id}`,
          className: `ssl-tab ${tab.id === activeTab ? 'is-active' : ''}`,
          onClick: () => onChange(tab.id)
        },
          tab.icon && h('span', { style: { marginRight: 6 } }, tab.icon),
          tab.label,
          tab.count && h('span', { className: `ssl-count ${tab.badge ? `ssl-count--${tab.badge}` : ''}` }, tab.count)
        )
      )
    ),

  // 按钮
  Button: ({ children, onClick, variant = 'default', size = 'md', disabled, loading, fullWidth, icon }) => {
    const variants = {
      primary: 'ssl-btn--primary', seal: 'ssl-btn--seal', danger: 'ssl-btn--danger', ghost: 'ssl-btn--ghost'
    }
    const sizes = { sm: 'ssl-btn--sm', lg: 'ssl-btn--lg' }
    return h('button', {
      className: `ssl-btn ${variants[variant] || ''} ${sizes[size] || ''} ${fullWidth ? 'ssl-btn--full' : ''}`,
      onClick,
      disabled: disabled || loading,
      type: 'button'
    },
      loading && h('span', { className: 'ssl-spinner' }, '⟳'),
      icon,
      children
    )
  },

  // 表单字段
  Field: ({ label, children, hint, error, required }) =>
    h('div', { className: 'ssl-field' },
      label && h('label', { className: 'ssl-label' }, label, required && h('span', { style: { color: 'var(--ssl-err)', marginLeft: 4 } }, '*')),
      children,
      hint && !error && h('div', { className: 'ssl-caption', style: { marginTop: 4 } }, hint),
      error && h('div', { className: 'ssl-hint', style: { marginTop: 4, color: 'var(--ssl-err)' } }, error)
    ),

  // 输入框
  Input: ({ value, onChange, placeholder, disabled, error, type = 'text' }) =>
    h('input', {
      className: 'ssl-input',
      value,
      onChange: e => onChange(e.target.value),
      placeholder,
      disabled,
      type,
      'aria-invalid': !!error,
      'aria-describedby': error ? 'input-error' : undefined
    }),

  // 文本域
  Textarea: ({ value, onChange, placeholder, disabled, rows = 4, minHeight }) =>
    h('textarea', {
      className: 'ssl-input',
      value,
      onChange: e => onChange(e.target.value),
      placeholder,
      disabled,
      rows,
      style: { minHeight }
    }),

  // 选择器
  Select: ({ value, onChange, options, disabled, placeholder }) =>
    h('select', {
      className: 'ssl-input',
      value,
      onChange: e => onChange(e.target.value),
      disabled
    },
      placeholder && h('option', { value: '', disabled: true, hidden: true }, placeholder),
      options.map(opt => h('option', { key: opt.value, value: opt.value, disabled: opt.disabled }, opt.label))
    ),

  // 标签页
  Tab: ({ id, label, count, badge, active, onClick }) =>
    h('button', {
      role: 'tab',
      'aria-selected': active,
      'aria-controls': `panel-${id}`,
      id: `tab-${id}`,
      className: `ssl-tab ${active ? 'is-active' : ''}`,
      onClick
    },
      label,
      count && h('span', { className: `ssl-count ${badge ? `ssl-count--${badge}` : ''}` }, count)
    ),

  // 进度条
  ProgressBar: ({ value, variant = 'normal', showLabel, animated }) =>
    h('div', { className: 'ssl-progress' },
      h('div', {
        style: {
          width: `${Math.min(100, Math.max(0, value))}%`,
          backgroundColor: {
            normal: 'var(--ssl-brand)', warn: 'var(--ssl-warn)', ok: 'var(--ssl-ok)',
            seal: 'var(--ssl-seal)', err: 'var(--ssl-err)'
          }[variant]
        }
      })
    ),

  // 状态药丸
  Pill: ({ children, variant = 'normal', dot, pulse }) => {
    const variants = { warn: 'ssl-pill--warn', ok: 'ssl-pill--ok', seal: 'ssl-pill--seal', err: 'ssl-pill--err', info: 'ssl-pill--info', plain: 'ssl-pill--plain' }
    return h('span', { className: `ssl-pill ${variants[variant] || ''} ${pulse ? 'ssl-dot--pulse' : ''}` },
      dot && h('span', { className: `ssl-dot ${pulse ? 'ssl-dot--pulse' : ''}` }),
      children
    )
  },

  // 进度条
  ProgressBar: ({ value, variant = 'normal', showLabel, animated }) =>
    h('div', { className: 'ssl-progress' },
      h('div', {
        style: {
          width: `${Math.min(100, Math.max(0, value))}%`,
          backgroundColor: {
            normal: 'var(--ssl-brand)', warn: 'var(--ssl-warn)', ok: 'var(--ssl-ok)',
            seal: 'var(--ssl-seal)', err: 'var(--ssl-err)'
          }[variant]
        }
      })
    ),

  // 空状态
  Empty: ({ icon, title, description, action }) =>
    h('div', { className: 'ssl-empty' },
      icon && h('div', { style: { fontSize: 48, marginBottom: 12 } }, icon),
      h('div', { style: { fontSize: 16, fontWeight: 600, marginBottom: 8 } }, title),
      description && h('div', { style: { color: 'var(--ssl-mut)', marginTop: 8 } }, description),
      action && h('div', { style: { marginTop: 16 } }, action)
    ),

  // 模态框
  Modal: ({ isOpen, onClose, title, children, size = 'md', footer }) => {
    if (!isOpen) return null
    return h('div', { className: 'ssl-modal' },
      h('div', { className: `ssl-modal__content ssl-modal--${size}`, role: 'dialog', 'aria-modal': 'true' },
        h('div', { className: 'ssl-modal__header' },
          title && h('h2', { className: 'ssl-modal__title' }, title),
          h('button', { className: 'ssl-btn ssl-btn--ghost ssl-btn--sm', onClick: onClose, 'aria-label': 'Close' }, '×')
        ),
        h('div', { className: 'ssl-modal__body' }, children),
        footer && h('div', { className: 'ssl-modal__footer' }, footer)
      )
    )
  },

  // 标签页
  Tab: ({ id, label, count, badge, active, onClick }) =>
    h('button', {
      role: 'tab',
      'aria-selected': active,
      'aria-controls': `panel-${id}`,
      id: `tab-${id}`,
      className: `ssl-tab ${active ? 'is-active' : ''}`,
      onClick
    },
      label,
      count && h('span', { className: `ssl-count ${badge ? `ssl-count--${badge}` : ''}` }, count)
    ),

  // 进度条
  ProgressBar: ({ value, variant = 'normal', showLabel, animated }) =>
    h('div', { className: 'ssl-progress' },
      h('div', {
        style: {
          width: `${Math.min(100, Math.max(0, value))}%`,
          backgroundColor: {
            normal: 'var(--ssl-brand)', warn: 'var(--ssl-warn)', ok: 'var(--ssl-ok)',
            seal: 'var(--ssl-seal)', err: 'var(--ssl-err)'
          }[variant]
        }
      })
    ),

  // 空状态
  Empty: ({ icon, title, description, action }) =>
    h('div', { className: 'ssl-empty' },
      icon && h('div', { style: { fontSize: 48, marginBottom: 12 } }, icon),
      h('div', { style: { fontSize: 16, fontWeight: 600, marginBottom: 8 } }, title),
      description && h('div', { style: { color: 'var(--ssl-mut)', marginTop: 8 } }, description),
      action && h('div', { style: { marginTop: 16 } }, action)
    ),

  // 标签页
  Tabs: ({ tabs, activeTab, onChange }) =>
    h('div', { className: 'ssl-tabs', role: 'tablist' },
      tabs.map(tab =>
        h('button', {
          key: tab.id,
          role: 'tab',
          'aria-selected': tab.id === activeTab,
          'aria-controls': `panel-${tab.id}`,
          id: `tab-${tab.id}`,
          className: `ssl-tab ${tab.id === activeTab ? 'is-active' : ''}`,
          onClick: () => onChange(tab.id)
        },
          tab.icon && h('span', { style: { marginRight: 6 } }, tab.icon),
          tab.label,
          tab.count && h('span', { className: `ssl-count ${tab.badge ? `ssl-count--${tab.badge}` : ''}` }, tab.count)
        )
      )
    ),

  // 按钮
  Button: ({ children, onClick, variant = 'default', size = 'md', disabled, loading, fullWidth, icon }) => {
    const variants = { primary: 'ssl-btn--primary', seal: 'ssl-btn--seal', danger: 'ssl-btn--danger', ghost: 'ssl-btn--ghost' }
    const sizes = { sm: 'ssl-btn--sm', lg: 'ssl-btn--lg' }
    return h('button', {
      className: `ssl-btn ${variants[variant] || ''} ${size !== 'md' ? `ssl-btn--${size}` : ''} ${fullWidth ? 'ssl-btn--full' : ''}`,
      onClick,
      disabled: disabled || loading,
      type: 'button'
    },
      loading && h('span', { className: 'ssl-spinner', style: { marginRight: 6, animation: 'spin 1s linear infinite' } }, '⟳'),
      icon,
      children
    )
  }
}

// 暴露共享组件
// ========== 视图组件 ==========

// 项目治理视图
function GovernanceView({ i18n, store, api }) {
  const [activeTab, setActiveTab] = useState('dashboard')
  const tabs = [
    { id: 'dashboard', label: '仪表盘', icon: '📊' },
    { id: 'projects', label: '项目', icon: '📁' },
    { id: 'tasks', label: '任务', icon: '📋' },
    { id: 'risks', label: '风险', icon: '⚠️' },
    { id: 'changes', label: '变更', icon: '🔄' },
    { id: 'audit', label: '审计', icon: '📜' }
  ]

  return h('div', { className: 'ssl-root', 'data-sansheng': '' },
    h('style', {}, SHARED_CSS),
    h('div', { className: 'ssl-head' },
      h('div', { className: 'ssl-seal' }, '三'),
      h('div', { className: 'ssl-head-text' },
        h('h1', { className: 'ssl-h1' }, '三省六部框架'),
        h('div', { className: 'ssl-sub' }, 'PMP 项目治理与看板')
      )
    ),
    h('div', { className: 'ssl-tabs', role: 'tablist' },
      VIEWS.map(v => h('button', {
        key: v.id,
        role: 'tab',
        'aria-selected': v.id === 'governance',
        className: `ssl-tab ${v.id === 'governance' ? 'is-active' : ''}`,
        onClick: () => { /* 切换视图 */ }
      }, v.icon && h('span', { style: { marginRight: 6 } }, v.icon), v.label))
    ),
    h('div', { className: 'ssl-card' },
      h('div', { className: 'ssl-card-h' },
        h('h2', { className: 'ssl-card-t' }, '项目概览'),
        h('div', { className: 'ssl-actions' },
          h('button', { className: 'ssl-btn ssl-btn--primary', onClick: () => {} }, '新建项目')
        )
      ),
      h('div', { className: 'ssl-empty' },
        h('div', { style: { fontSize: 48, marginBottom: 12 } }, '📁'),
        h('div', { style: { fontSize: 16, fontWeight: 600, marginBottom: 8 } }, '暂无项目'),
        h('div', { style: { color: 'var(--ssl-mut)', marginTop: 8 } }, '点击「新建项目」创建第一个项目'),
        h('button', { className: 'ssl-btn ssl-btn--primary', style: { marginTop: 16 } }, '新建项目')
      )
    )
  )
}

// 编码编排视图
function OrchestrationView({ i18n, store, api }) {
  return h('div', { className: 'ssl-root', 'data-sansheng': '' },
    h('style', {}, SHARED_CSS),
    h('div', { className: 'ssl-head' },
      h('div', { className: 'ssl-seal' }, '⚔'),
      h('div', { className: 'ssl-head-text' },
        h('h1', { className: 'ssl-h1' }, '编码编排'),
        h('div', { className: 'ssl-sub' }, '丞相府 · 丞相府派单 · 朝廷流程')
      )
    ),
    h('div', { className: 'ssl-tabs', role: 'tablist' },
      [
        { id: 'chancellor', label: '丞相府', icon: '🏛️' },
        { id: 'court', label: '朝堂', icon: '⚔️' },
        { id: 'queue', label: '候旨队列', icon: '📋' },
        { id: 'treasury', label: '国库', icon: '💰' },
        { id: 'annals', label: '史馆', icon: '📚' }
      ].map(v => h('button', { key: v.id, className: 'ssl-tab' }, v.icon, v.label))
    ),
    h('div', { className: 'ssl-card' },
      h('div', { className: 'ssl-card-h' },
        h('h2', { className: 'ssl-card-t' }, '丞相府 · 候旨队列'),
        h('div', { className: 'ssl-actions' },
          h('button', { className: 'ssl-btn ssl-btn--seal' }, '下旨')
        )
      ),
      h('div', { className: 'ssl-empty' },
        h('div', { style: { fontSize: 48, marginBottom: 12 } }, '⚔'),
        h('div', { style: { fontSize: 16, fontWeight: 600, marginBottom: 8 } }, '暂无奏折'),
        h('div', { style: { color: 'var(--ssl-mut)', marginTop: 8 } }, '点击「下旨」创建第一份奏折，丞相府将为你拆单、排队、派发')
      )
    )
  )
}

// 殿宇配置视图
function PalaceView({ i18n, store, api }) {
  const [activeTab, setActiveTab] = useState('regime')
  return h('div', { className: 'ssl-root', 'data-sansheng': '' },
    h('style', {}, SHARED_CSS),
    h('div', { className: 'ssl-head' },
      h('div', { className: 'ssl-seal' }, '🏰'),
      h('div', { className: 'ssl-head-text' },
        h('h1', { className: 'ssl-h1' }, '殿宇配置'),
        h('div', { className: 'ssl-sub' }, '朝制、皮肤、官员配置')
      )
    ),
    h('div', { className: 'ssl-tabs', role: 'tablist' },
      [
        { id: 'regime', label: '朝制', icon: '🏛️' },
        { id: 'roles', label: '官员', icon: '👥' },
        { id: 'rules', label: '朝规', icon: '📜' },
        { id: 'skin', label: '皮肤', icon: '🎨' }
      ].map(v => h('button', { key: v.id, className: 'ssl-tab' }, v.icon, v.label))
    ),
    h('div', { className: 'ssl-card' },
      h('div', { className: 'ssl-card-h' }, h('h2', { className: 'ssl-card-t' }, '朝制选择')),
      h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 } },
        [
          { id: 'tang', name: '三省六部', desc: '唐朝官制：中书拟旨、门下封驳、尚书派单、六部并行', icon: '🏛️' },
          { id: 'roman', name: '古罗马元老院', desc: '罗马共和制：执政官提案、保民官否决、六行政官并行', icon: '🏛️' },
          { id: 'modern', name: '一人公司', desc: '现代企业模式：CEO 决策、CRO 风控、COO 统筹', icon: '🏢' },
          { id: 'minimal', name: '极简模式', desc: '极简流程：起草 → 审核 → 执行 → 巡查 → 批准', icon: '⚡' }
        ].map(r => h('button', {
          key: r.id,
          className: `ssl-card ${r.id === 'tang' ? 'is-active' : ''}`,
          style: { textAlign: 'left', cursor: 'pointer' }
        },
          h('div', { style: { fontSize: 24, marginBottom: 8 } }, r.icon),
          h('div', { style: { fontWeight: 600, marginBottom: 4 } }, r.name),
          h('div', { style: { fontSize: 12, color: 'var(--ssl-mut)' } }, r.desc)
        ))
      )
    )
  )
}

// 国库视图
function TreasuryView({ i18n, store, api }) {
  return h('div', { className: 'ssl-root', 'data-sansheng': '' },
    h('style', {}, SHARED_CSS),
    h('div', { className: 'ssl-head' },
      h('div', { className: 'ssl-seal' }, '💰'),
      h('div', { className: 'ssl-head-text' },
        h('h1', { className: 'ssl-h1' }, '国库'),
        h('div', { className: 'ssl-sub' }, 'Token 成本核算、预算控制、废料统计')
      )
    ),
    h('div', { className: 'ssl-grid' },
      [
        { label: '总 Token', value: '1,234,567', variant: 'seal' },
        { label: '总成本', value: '$1,234.56', variant: 'seal' },
        { label: '废料 Token', value: '12,345', variant: 'warn' },
        { label: '月度预算', value: '$500.00', variant: 'info' }
      ].map(s => h('div', { className: 'ssl-card' },
        h('div', { className: 'ssl-stat' + (s.variant !== 'normal' ? ` ssl-stat--${s.variant}` : '') },
          h('b', { style: { color: { seal: 'var(--ssl-seal)', warn: 'var(--ssl-warn)', info: 'var(--ssl-info)' }[s.variant] } }, s.value),
          h('span', {}, s.label)
        )
      ))
    )
  )
}

// 史馆视图
function AnnalsView({ i18n, store, api }) {
  return h('div', { className: 'ssl-root', 'data-sansheng': '' },
    h('style', {}, SHARED_CSS),
    h('div', { className: 'ssl-head' },
      h('div', { className: 'ssl-seal' }, '📚'),
      h('div', { className: 'ssl-head-text' },
        h('h1', { className: 'ssl-h1' }, '史馆'),
        h('div', { className: 'ssl-sub' }, '跨任务经验沉淀、知识库')
      )
    ),
    h('div', { className: 'ssl-tabs', role: 'tablist' },
      [
        { id: 'lessons', label: '经验教训', icon: '📝' },
        { id: 'wiki', label: '知识库', icon: '📖' },
        { id: 'annals', label: '史馆', icon: '🏛️' }
      ].map(v => h('button', { key: v.id, className: 'ssl-tab' }, v.icon, v.label))
    ),
    h('div', { className: 'ssl-card' },
      h('div', { className: 'ssl-card-h' },
        h('h2', { className: 'ssl-card-t' }, '经验教训'),
        h('div', { className: 'ssl-actions' },
          h('button', { className: 'ssl-btn ssl-btn--primary' }, '记录经验')
        )
      ),
      h('div', { className: 'ssl-empty' },
        h('div', { style: { fontSize: 48, marginBottom: 12 } }, '📝'),
        h('div', { style: { fontSize: 16, fontWeight: 600, marginBottom: 8 } }, '暂无经验记录'),
        h('div', { style: { color: 'var(--ssl-mut)', marginTop: 8 } }, '完成任务后记录经验，避免重复踩坑')
      )
    )
  )
}

// 设置视图
function SettingsView({ i18n, store, api }) {
  const [activeTab, setActiveTab] = useState('general')
  return h('div', { className: 'ssl-root', 'data-sansheng': '' },
    h('style', {}, SHARED_CSS),
    h('div', { className: 'ssl-head' },
      h('div', { className: 'ssl-seal' }, '⚙️'),
      h('div', { className: 'ssl-head-text' },
        h('h1', { className: 'ssl-h1' }, '设置'),
        h('div', { className: 'ssl-sub' }, '通用、界面、高级设置')
      )
    ),
    h('div', { className: 'ssl-tabs', role: 'tablist' },
      [
        { id: 'general', label: '通用', icon: '⚙️' },
        { id: 'appearance', label: '外观', icon: '🎨' },
        { id: 'advanced', label: '高级', icon: '🔧' }
      ].map(v => h('button', { key: v.id, className: 'ssl-tab' }, v.icon, v.label))
    ),
    h('div', { className: 'ssl-card' },
      h('div', { className: 'ssl-card-h' }, h('h2', { className: 'ssl-card-t' }, '通用设置')),
      h('div', { className: 'ssl-field' },
        h('label', { className: 'ssl-label' }, '语言'),
        h('select', { className: 'ssl-input', value: 'zh', onChange: e => {} },
          h('option', { value: 'zh' }, '中文'),
          h('option', { value: 'en' }, 'English')
        )
      ),
      h('div', { className: 'ssl-field' },
        h('label', { className: 'ssl-label' }, '主题'),
        h('select', { className: 'ssl-input', value: 'ancient', onChange: e => {} },
          h('option', { value: 'ancient' }, '古风'),
          h('option', { value: 'modern' }, '现代')
        )
      )
    )
  )
}

// ========== 主应用 ==========

function App({ ctx, deps }) {
  const [currentView, setCurrentView] = useState('governance')
  const [i18n] = useState(() => getI18nRegime())
  const [store] = useState(() => new UnifiedStore())
  const [api] = useState(() => ({}))

  const viewComponents = {
    governance: GovernanceView,
    orchestration: OrchestrationView,
    palace: PalaceView,
    treasury: TreasuryView,
    annals: AnnalsView,
    settings: SettingsView
  }

  const currentComponent = viewComponents[currentView] || GovernanceView

  return h('div', { className: 'ssl-root', 'data-sansheng': '' },
    h('style', {}, SHARED_CSS),
    h('div', { className: 'ssl-head' },
      h('div', { className: 'ssl-seal' }, '三'),
      h('div', { className: 'ssl-head-text' },
        h('h1', { className: 'ssl-h1' }, '三省六部框架 v2.0'),
        h('div', { className: 'ssl-sub' }, '项目治理 · 编码编排 · 双引擎驱动')
      )
    ),
    h('div', { className: 'ssl-tabs', role: 'tablist' },
      VIEWS.map(v =>
        h('button', {
          key: v.id,
          role: 'tab',
          'aria-selected': currentView === v.id,
          className: `ssl-tab ${currentView === v.id ? 'is-active' : ''}`,
          onClick: () => setCurrentView(v.id)
        },
          v.icon && h('span', { style: { marginRight: 6 } }, v.icon),
          v.label
        )
      )
    ),
    h(ViewComponent, { i18n: getI18nRegime(), store: new UnifiedStore(), api: {} })
  )
}

// ========== 入口导出 ==========

export default function apply(ctx, config) {
  // 注入样式
  ctx.inject(['webServer'], webCtx => {
    webCtx.webServer.register({ kind: 'static', path: '/sansheng-liubu/style.css', content: SHARED_CSS, contentType: 'text/css' })
  })

  // 注册模块
  ctx.inject(['webServer'], webCtx => {
    const dispose = webCtx.webServer.register({ kind: 'prefix', path: '/sansheng-api', auth: 'anonymous', async handler(req, res) {
      // API 路由处理
    } })
    return () => dispose()
  })

  // 注册技能
  ctx.inject(['skills'], skillCtx => {
    // 注册 PMP 技能 + 编码编排技能
  })

  // 注册 Web 客户端
  ctx.inject(['webClient'], clientCtx => {
    clientCtx.modules.register('sansheng-liubu', () => import('./client-unified.mjs'))
  })

  return () => {}
}

export { SHARED_CSS }