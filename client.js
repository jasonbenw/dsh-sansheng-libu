window.__ModuleLoader__.load({
  id: 'dsh-sansheng-libu',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const PANEL_ID = 'sansheng-liubu'
    const NS = 'sansheng-liubu'
    const API = '/sansheng-api'

    const STATUS_LABELS = { backlog: '待拟', planned: '待派', working: '在办', review: '待核', done: '已成' }
    const DELIVERABLE_KINDS = ['document', 'plan', 'report', 'code', 'test', 'meeting', 'file', 'image', 'audio', 'other']
    const MAX_UPLOAD_BYTES = 50 * 1024 * 1024
    const ROLE_NAMES = {
      chengxiang: '丞相', zhongshu: '中书省', menxia: '门下省', shangshu: '尚书省', libu_hr: '吏部', hubu: '户部',
      libu: '礼部', bingbu: '兵部', xingbu: '刑部', gongbu: '工部',
    }
    const HEALTH = {
      healthy: { label: '健康', color: 'var(--dsw-alias-state-success-primary)' },
      warning: { label: '关注', color: 'var(--dsw-alias-state-warn-primary)' },
      attention: { label: '需处置', color: 'var(--dsw-alias-state-error-primary)' },
      closed: { label: '已归档', color: 'var(--dsw-alias-label-secondary)' },
    }

    const FLOW = [
      { id: 'emperor', icon: '♛', name: '皇上', action: '下旨' },
      { id: 'zhongshu', icon: '▤', name: '中书省', action: '拟诏' },
      { id: 'menxia', icon: '⌕', name: '门下省', action: '审议' },
      { id: 'shangshu', icon: '▣', name: '尚书省', action: '派发' },
      { id: 'department', icon: '⚔', name: '六部', action: '执行' },
      { id: 'review', icon: '✓', name: '回奏', action: '验收' },
      { id: 'archive', icon: '▥', name: '奏折阁', action: '归档' },
    ]
    const ROLE_ICONS = { chengxiang: '丞', zhongshu: '▤', menxia: '⌕', shangshu: '▣', libu_hr: '♟', hubu: '◆', libu: '▧', bingbu: '⚔', xingbu: '⚖', gongbu: '⚒' }

    // Provider 展示：明确区分「本机推理」与「云端/远程」，避免把云端免费通道误称为本地模型。
    const PROVIDER_META = {
      bionic: { label: '本机 Bionic', kind: 'local', hint: '本机 LM Studio 兼容服务，完全离线推理，不消耗云端额度' },
      'our-free-model': { label: '云端免费通道', kind: 'cloud', hint: '经网络转发的免费模型通道，数据会离开本机' },
      'modlens-our-free-model': { label: '云端免费通道（Modlens）', kind: 'cloud', hint: '经网络转发的免费模型通道' },
      'deepseek-account': { label: 'DeepSeek 账号', kind: 'cloud', hint: '使用 DeepSeek 账号额度与计费' },
      'modlens-deepseek-account': { label: 'DeepSeek 账号（Modlens）', kind: 'cloud', hint: '使用 DeepSeek 账号额度与计费' },
    }
    const providerMeta = provider => PROVIDER_META[provider] ?? { label: provider || '未选择', kind: 'cloud', hint: '未知提供方，按远程通道处理' }
    const LOCAL_PROVIDER_ID = 'bionic'

    // 角色档案：职责说明、所属层级、擅长领域、建议用途，供配置页展示。
    const ROLE_PROFILES = {
      chengxiang: { tier: '中枢', scope: '总领三司，承接临朝议事与跨部协调', domains: ['整合', '沟通', '资源'], advice: '适合综合判断、跨部门统筹、临时议事' },
      zhongshu: { tier: '三省', scope: '拟制章程与计划，拆解 WBS', domains: ['整合', '范围', '干系人'], advice: '适合立项、规划、范围分解类工作' },
      menxia: { tier: '三省', scope: '独立审议计划的完整性、可行性与风险', domains: ['整合', '质量', '风险'], advice: '适合质量审查、风险评估、封驳意见' },
      shangshu: { tier: '三省', scope: '依基准派发六部，跟踪关键路径与依赖', domains: ['整合', '沟通', '资源'], advice: '适合执行统筹、进度跟踪、变更登记' },
      libu_hr: { tier: '六部', scope: '资源日历、RACI、干系人参与与沟通机制', domains: ['资源', '干系人', '沟通'], advice: '适合人力排期、职责矩阵、干系人沟通' },
      hubu: { tier: '六部', scope: '成本估算、预算基准、挣值分析、采购经济性', domains: ['成本', '采购'], advice: '适合预算、报价、EVM 与采购比选' },
      libu: { tier: '六部', scope: '章程、会议纪要、状态报告与正式文牍', domains: ['沟通', '干系人', '整合'], advice: '适合公文、纪要、周报与汇报材料' },
      bingbu: { tier: '六部', scope: '按 WBS 推进工作包，管理行动项与依赖', domains: ['范围', '进度', '整合'], advice: '适合具体执行、任务拆解、进度推进' },
      xingbu: { tier: '六部', scope: '风险登记、合规审查、质量控制与问题升级', domains: ['风险', '质量', '采购'], advice: '适合合规核查、缺陷把关、风险量化' },
      gongbu: { tier: '六部', scope: '实施计划、技术方案、工具环境与收尾复盘', domains: ['进度', '质量', '资源'], advice: '适合方案设计、环境搭建、实施与复盘' },
    }

function createSSLComponents(React) {
  const h = React.createElement
const SSLComponents = {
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
  return SSLComponents
}

    // 组件库必须是**模块级单例**：若在渲染函数体内调用，每次渲染都会生成新的组件函数，
    // React 视为组件类型变化 → 卸载重建 DOM → onClick 处理器丢失（表现为点击无效）。
    const SSL = createSSLComponents(React)

    function flowIndex(task) {
      return { backlog: 1, planned: 3, working: 4, review: 5, done: 6 }[task.status] ?? 1
    }
    function Pipeline({ task, full = false }) {
      const active = flowIndex(task)
      return h('div', { className: full ? 'sh-pipe full' : 'sh-pipe' }, FLOW.map((step, index) => h(React.Fragment, { key: step.id },
        index > 0 ? h('span', { className: `sh-pipe-arrow${index <= active ? ' done' : ''}` }, '›') : null,
        h('div', { className: `sh-pipe-node ${index < active ? 'done' : index === active ? 'active' : 'pending'}` },
          index < active && full ? h('span', { className: 'sh-pipe-tick' }, '✓') : null,
          h('span', { className: 'sh-pipe-icon' }, step.icon),
          h('span', { className: 'sh-pipe-name' }, step.id === 'department' ? (ROLE_NAMES[task.department] || '六部') : step.name),
          full ? h('span', { className: 'sh-pipe-action' }, step.action) : null,
        ),
      )))
    }

/* 乾清宫主题样式块（注入 sansheng-liubu/client.js） */
    const CSS = `
/* ==========================================================================
   三省六部 v2.1 视觉体系 —— 三层结构
   第一层 · 宫墙横幅（深色）：品牌区、引擎切换、页签、指标 —— 沉入式顶栏
   第二层 · 浅灰工作台：正文底色、看板、表格 —— 接近白的中性底
   第三层 · 羊皮纸卷宗：卡片、面板、折页 —— 暖白纸面 + 棕字 + 朱红印
   附：宣旨卷轴（圣意输入）专用样式
   ========================================================================== */

/* ---------- 第一层：宫墙 ---------- */
[data-sansheng]{
  /* 宫墙（顶栏） */
  --qc-wall:#1b0f10;
  --qc-wall-2:#251416;
  --qc-wall-line:#4a2224;
  /* 工作台（正文） */
  --qc-desk:#f4f4f2;
  --qc-desk-2:#ebebe8;
  /* 卷宗（纸面） */
  --qc-scroll:#fffdf7;
  --qc-scroll-2:#f7f2e8;
  --qc-scroll-3:#f1e8d9;
  /* 墨色 */
  --qc-ink:#3b2f26;
  --qc-ink-2:#7e6a54;
  --qc-ink-3:#9c8a72;
  --qc-paper-line:#e4d9c4;
  --qc-paper-line-2:#d3c3a6;
  /* 印色 */
  --qc-seal:#9c2f24;
  --qc-seal-2:#b4362b;
  --qc-seal-soft:rgba(156,47,36,.1);
  --qc-gold:#b08a3c;
  --qc-gold-2:#d1af75;
  --qc-ok:#3f7d51;
  --qc-warn:#b7791f;
  --qc-err:#9c2f24;
  --qc-info:#2e6f9e;
  --qc-serif:"Noto Serif SC","Source Han Serif SC","Songti SC","STSong",serif;
  --qc-shadow:0 1px 2px rgba(59,47,38,.05),0 8px 24px rgba(59,47,38,.07);
  --qc-shadow-lg:0 2px 6px rgba(59,47,38,.08),0 18px 48px rgba(59,47,38,.12);

  /* 兼容旧变量名（同一套语义，新的命名） */
  --qc-bg:var(--qc-desk);
  --qc-bg2:var(--qc-desk-2);
  --qc-panel:var(--qc-scroll);
  --qc-panel2:var(--qc-scroll-2);
  --qc-line:var(--qc-paper-line);
  --qc-line2:var(--qc-paper-line-2);
  --qc-text:var(--qc-ink);
  --qc-text2:var(--qc-ink-2);
  --qc-muted:var(--qc-ink-3);
  --qc-red:var(--qc-seal);
  --qc-red2:var(--qc-seal-2);
  --qc-blue:var(--qc-info);
  --qc-blue2:#5b8fc7;
  --qc-green:var(--qc-ok);
  --qc-purple:#7d4a9e;

  height:100%;min-height:0;
  color:var(--qc-ink);
  background:var(--qc-desk);
  font:13px/1.6 "PingFang SC",Inter,-apple-system,"Segoe UI",sans-serif;
  overflow:auto;
}
[data-sansheng] *{box-sizing:border-box}
[data-sansheng] button,[data-sansheng] input,[data-sansheng] select,[data-sansheng] textarea{font:inherit}

/* 宫墙顶栏 */
[data-sansheng] .sh-head{
  position:sticky;top:0;z-index:10;
  background:
    radial-gradient(900px 300px at 12% -120px,rgba(180,54,43,.20),transparent 70%),
    linear-gradient(180deg,var(--qc-wall-2),var(--qc-wall));
  border-bottom:1px solid var(--qc-wall-line);
  color:#f4e3c4;
  padding:14px 24px 0;
}
[data-sansheng] .sh-titlebar{display:flex;align-items:flex-start;justify-content:space-between;gap:20px}
[data-sansheng] .sh-brand{display:flex;align-items:center;gap:12px}
[data-sansheng] .sh-seal{
  width:36px;height:36px;flex:none;display:grid;place-items:center;
  font:700 17px/1 var(--qc-serif);
  color:#fff;background:linear-gradient(150deg,var(--qc-seal-2),var(--qc-seal));
  border-radius:8px;
  box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.24),0 2px 10px rgba(156,47,36,.42);
}
[data-sansheng] h1{
  margin:0;font:700 20px/1.3 var(--qc-serif);letter-spacing:.06em;
  color:#f6ead0;
}
[data-sansheng] .sh-sub{color:#a98d6d;font-size:11px;margin-top:3px;letter-spacing:.04em;line-height:1.35}
[data-sansheng] .sh-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap}

/* 宫墙里的按钮：描边金字 */
[data-sansheng] .sh-btn{
  border:1px solid rgba(209,175,117,.34);background:rgba(255,255,255,.05);color:#e6d3ae;
  padding:6px 12px;border-radius:7px;cursor:pointer;font-size:11px;transition:all .15s;
}
[data-sansheng] .sh-btn:hover:not(:disabled){background:rgba(209,175,117,.16);border-color:var(--qc-gold-2);color:#fff8e8}
[data-sansheng] .sh-btn.primary{
  background:linear-gradient(150deg,var(--qc-seal-2),var(--qc-seal));color:#fff;
  border-color:transparent;font-weight:700;
  box-shadow:0 2px 10px rgba(156,47,36,.4);
}
[data-sansheng] .sh-btn.primary:hover:not(:disabled){filter:brightness(1.08)}
[data-sansheng] .sh-btn.danger{color:#f0a49a;border-color:rgba(240,164,154,.42);background:rgba(156,47,36,.2)}
[data-sansheng] .sh-btn:disabled{opacity:.45;cursor:not-allowed}
[data-sansheng] .sh-btn:focus-visible,[data-sansheng] .sh-tab:focus-visible,[data-sansheng] .sh-card:focus-visible{outline:2px solid var(--qc-gold-2);outline-offset:2px;border-radius:8px}

/* 页签：宫墙下沿 */
[data-sansheng] .sh-tabs{display:flex;gap:2px;margin-top:16px;overflow:auto}
[data-sansheng] .sh-tab{
  border:1px solid transparent;border-bottom:0;background:transparent;color:#9a7a5c;
  padding:9px 15px;cursor:pointer;white-space:nowrap;border-radius:8px 8px 0 0;
  font-size:13px;position:relative;bottom:-1px;transition:color .15s,background .15s;
}
[data-sansheng] .sh-tab:hover{color:#e6d3ae;background:rgba(255,255,255,.05)}
[data-sansheng] .sh-tab[aria-selected="true"]{
  color:#f6ead0;background:var(--qc-desk);border-color:var(--qc-paper-line);
  border-bottom:1px solid var(--qc-desk);font-weight:700;
}

/* 指标条：宫墙内 */
[data-sansheng] .sh-metrics{display:flex;align-items:center;gap:18px;flex-wrap:wrap;margin:0 0 16px;padding:10px 0;color:var(--qc-ink-3)}
[data-sansheng] .sh-metric{display:flex;align-items:baseline;gap:6px;border:0;background:transparent;padding:0}
[data-sansheng] .sh-metric b{display:inline;font-size:14px;line-height:1.2;margin:0;color:var(--qc-ink);font-weight:700}
[data-sansheng] .sh-label{font-size:11px;color:var(--qc-ink-3)}

/* ---------- 第二层：浅灰工作台 ---------- */
[data-sansheng] .sh-body{padding:18px 24px 34px;max-width:1440px;margin:0 auto}
[data-sansheng] .sh-filters{display:flex;gap:8px;align-items:center;margin-bottom:14px;flex-wrap:wrap}
[data-sansheng] .sh-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
[data-sansheng] .sh-board{display:grid;grid-template-columns:repeat(auto-fill,minmax(330px,1fr));gap:12px;align-items:stretch}
[data-sansheng] .sh-role-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(330px,1fr));gap:12px}
[data-sansheng] .sh-pmi-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px}
[data-sansheng] .sh-kb-layout{display:grid;grid-template-columns:220px 1fr;gap:14px;align-items:start}
[data-sansheng] .sh-list{display:grid;gap:8px}
[data-sansheng] .sh-row{display:grid;grid-template-columns:130px 1fr;gap:10px;align-items:start;margin-bottom:10px}
[data-sansheng] .sh-row label{padding-top:8px;color:var(--qc-ink-3)}
[data-sansheng] .sh-check-list{display:grid;gap:4px}
[data-sansheng] .sh-progress{height:6px;border-radius:999px;background:var(--qc-desk-2);overflow:hidden}
[data-sansheng] .sh-progress>span{display:block;height:100%;background:linear-gradient(90deg,var(--qc-gold),var(--qc-gold-2))}
[data-sansheng] .sh-check{display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid var(--qc-paper-line)}
[data-sansheng] .sh-muted{color:var(--qc-ink-3);font-size:12px}
[data-sansheng] .sh-empty{
  border:1px dashed var(--qc-paper-line-2);border-radius:11px;padding:34px;text-align:center;
  color:var(--qc-ink-3);background:var(--qc-scroll-2);
}

/* 表单控件：卷宗纸面 */
[data-sansheng] .sh-input,[data-sansheng] .sh-select,[data-sansheng] .sh-textarea{
  width:100%;border:1px solid var(--qc-paper-line-2);background:var(--qc-scroll);
  color:var(--qc-ink);padding:8px 10px;border-radius:7px;outline:none;font-size:12px;color-scheme:light;
}
[data-sansheng] .sh-input::placeholder,[data-sansheng] .sh-textarea::placeholder{color:var(--qc-ink-3)}
[data-sansheng] .sh-input:focus-visible,[data-sansheng] .sh-select:focus-visible,[data-sansheng] .sh-textarea:focus-visible{
  outline:none;border-color:var(--qc-seal);box-shadow:0 0 0 2px var(--qc-seal-soft);
}
[data-sansheng] .sh-textarea{resize:vertical;min-height:78px}

/* ---------- 第三层：羊皮纸卷宗 ---------- */
[data-sansheng] .sh-card{
  background:var(--qc-scroll);border:1px solid var(--qc-paper-line);border-radius:12px;
  padding:17px;cursor:pointer;text-align:left;width:100%;display:block;color:var(--qc-ink);
  box-shadow:var(--qc-shadow);
  transition:border-color .15s,transform .1s,box-shadow .15s;
}
[data-sansheng] .sh-card:hover{border-color:var(--qc-paper-line-2);transform:translateY(-2px);box-shadow:var(--qc-shadow-lg)}
[data-sansheng] .sh-card-id{font-size:10px;color:var(--qc-seal);font-weight:700;letter-spacing:.08em;margin:4px 0 5px}
[data-sansheng] .sh-card-title{font-weight:700;font-size:15px;line-height:1.45;margin-bottom:10px;color:var(--qc-ink)}
[data-sansheng] .sh-card-meta{display:flex;gap:6px;flex-wrap:wrap;color:var(--qc-ink-3);font-size:11px;margin-bottom:9px}
[data-sansheng] .sh-card-foot{display:flex;justify-content:space-between;align-items:center;gap:8px;color:var(--qc-ink-3);font-size:11px;margin-top:12px}
[data-sansheng] .sh-card-h{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px}

[data-sansheng] .sh-panel{
  border:1px solid var(--qc-paper-line);background:var(--qc-scroll);border-radius:12px;
  padding:16px;box-shadow:var(--qc-shadow);
}
[data-sansheng] .sh-panel.full{grid-column:1/-1}
[data-sansheng] .sh-panel h2{
  font:700 15px/1.4 var(--qc-serif);margin:0 0 12px;color:var(--qc-seal);letter-spacing:.06em;
}
[data-sansheng] .sh-item{
  border:1px solid var(--qc-paper-line);border-radius:11px;padding:13px 16px;
  background:var(--qc-scroll);box-shadow:var(--qc-shadow);
}
[data-sansheng] .sh-item h3{font:700 14px/1.5 var(--qc-serif);margin:0 0 5px;color:var(--qc-ink)}
[data-sansheng] .sh-pre{
  overflow-wrap:anywhere;word-break:break-word;white-space:pre-wrap;
  background:var(--qc-scroll-2);padding:11px;border-radius:8px;max-height:320px;overflow:auto;
  color:var(--qc-ink-2);border:1px solid var(--qc-paper-line);
}
[data-sansheng] .sh-upload{
  border:1px dashed var(--qc-paper-line-2);border-radius:9px;padding:10px 12px;
  background:var(--qc-scroll-2);display:flex;align-items:center;gap:10px;flex-wrap:wrap;
}
[data-sansheng] .sh-upload.drag{border-color:var(--qc-seal);background:var(--qc-seal-soft)}
[data-sansheng] .sh-upload-icon{font-size:20px;line-height:1}
[data-sansheng] .sh-upload-hint{font-size:11px;color:var(--qc-ink-3);flex:1;min-width:140px}
[data-sansheng] .sh-file-chip{
  display:inline-flex;align-items:center;gap:6px;border:1px solid var(--qc-paper-line-2);
  border-radius:6px;padding:4px 9px;font-size:11px;color:var(--qc-ink-2);background:var(--qc-scroll-2);
}
[data-sansheng] .sh-file-chip a{color:var(--qc-seal);text-decoration:none;border-bottom:1px dotted var(--qc-seal)}
[data-sansheng] .sh-role{
  border:1px solid var(--qc-paper-line);background:var(--qc-scroll);border-radius:12px;
  padding:17px;box-shadow:var(--qc-shadow);
}
[data-sansheng] .sh-role-head{display:flex;justify-content:space-between;gap:10px;align-items:center;margin-bottom:9px}
[data-sansheng] .sh-role-head h3{margin:0;font-size:14px;display:flex;align-items:center;flex-wrap:wrap}
[data-sansheng] .sh-role-detail{
  border:1px dashed var(--qc-paper-line-2);border-radius:9px;padding:12px;
  background:var(--qc-scroll-2);margin-top:8px;
}
[data-sansheng] .sh-role-detail .sh-label{display:block;margin-bottom:4px;font-size:11px;color:var(--qc-seal)}
[data-sansheng] .sh-skill-grid{display:flex;flex-wrap:wrap;gap:7px;margin-top:7px}
[data-sansheng] .sh-skill{
  display:inline-flex;gap:5px;align-items:center;border:1px solid var(--qc-paper-line);
  border-radius:7px;padding:6px 9px;font-size:12px;background:var(--qc-scroll-2);
}
[data-sansheng] .sh-kb-tree{
  border:1px solid var(--qc-paper-line);border-radius:12px;padding:12px;background:var(--qc-scroll);
  box-shadow:var(--qc-shadow);
}
[data-sansheng] .sh-kb-tree button{
  display:block;width:100%;text-align:left;border:1px solid transparent;background:transparent;
  color:var(--qc-ink-2);padding:6px 8px;border-radius:6px;cursor:pointer;font-size:12px;
}
[data-sansheng] .sh-kb-tree button:hover{background:var(--qc-scroll-2);color:var(--qc-ink)}
[data-sansheng] .sh-kb-tree button[data-on="1"]{background:var(--qc-seal-soft);color:var(--qc-seal);font-weight:700}
[data-sansheng] .sh-kb-item{
  border:1px solid var(--qc-paper-line);border-radius:11px;padding:13px 16px;
  background:var(--qc-scroll);box-shadow:var(--qc-shadow);
}
[data-sansheng] .sh-kb-item h3{margin:0 0 4px;font:700 14px/1.5 var(--qc-serif);color:var(--qc-seal)}
[data-sansheng] .sh-kb-snippet{
  border-left:2px solid var(--qc-gold);padding-left:9px;margin:6px 0;color:var(--qc-ink-2);font-size:12px;line-height:1.6;
}
[data-sansheng] .sh-pmi-card{
  border:1px solid var(--qc-paper-line);background:var(--qc-scroll);border-radius:12px;
  padding:16px;box-shadow:var(--qc-shadow);
}
[data-sansheng] .sh-pmi-card h3{margin:0 0 4px;font:700 14px/1.5 var(--qc-serif);color:var(--qc-seal)}
[data-sansheng] .sh-pmi-icon{font-size:22px;color:var(--qc-gold);margin-bottom:6px}
[data-sansheng] .sh-pmi-section{margin-top:10px;border-top:1px dashed var(--qc-paper-line);padding-top:8px}
[data-sansheng] .sh-pmi-section h4{margin:0 0 5px;font-size:12px;color:var(--qc-seal);letter-spacing:.04em}
[data-sansheng] .sh-pmi-section ul{margin:0;padding-left:17px;color:var(--qc-ink-2);font-size:12px;line-height:1.7}

/* 徽标 / 部门签 */
[data-sansheng] .sh-chip{
  display:inline-flex;align-items:center;gap:4px;border:1px solid var(--qc-paper-line-2);
  padding:2px 7px;border-radius:4px;font-size:10px;white-space:nowrap;
  color:var(--qc-ink-2);background:var(--qc-scroll-2);
}
[data-sansheng] .sh-chip.dept-chengxiang{color:#7a5a12;border-color:#d9c08a;background:#f6ecd4}
[data-sansheng] .sh-chip.dept-zhongshu{color:#5b3a75;border-color:#c8b0dd;background:#f0e8f7}
[data-sansheng] .sh-chip.dept-menxia{color:#204f74;border-color:#a8c6de;background:#e4eef6}
[data-sansheng] .sh-chip.dept-shangshu{color:#1f5c39;border-color:#a6ceb2;background:#e4f2e8}
[data-sansheng] .sh-chip.dept-hubu{color:#8a4a22;border-color:#e0bda2;background:#f8ece2}
[data-sansheng] .sh-chip.dept-libu{color:#7a5a12;border-color:#d9c08a;background:#f6ecd4}
[data-sansheng] .sh-chip.dept-bingbu{color:#8f3323;border-color:#e0b0a4;background:#f8e6e0}
[data-sansheng] .sh-chip.dept-xingbu{color:#7d2f2f;border-color:#ddaead;background:#f6e4e4}
[data-sansheng] .sh-chip.dept-gongbu{color:#22566f;border-color:#a9c9d9;background:#e4eff4}
[data-sansheng] .sh-chip.dept-libu_hr{color:#4f3a68;border-color:#c3b2d6;background:#ede6f4}
[data-sansheng] .sh-chip.success{color:var(--qc-ok);background:rgba(63,125,81,.12);border-color:rgba(63,125,81,.3)}
[data-sansheng] .sh-chip.warn{color:var(--qc-warn);background:rgba(183,121,31,.12);border-color:rgba(183,121,31,.3)}
[data-sansheng] .sh-chip.error{color:var(--qc-err);background:var(--qc-seal-soft);border-color:rgba(156,47,36,.3)}

/* 流程条（章） */
[data-sansheng] .sh-pipe{display:flex;align-items:center;overflow-x:auto;padding:2px 0 10px;scrollbar-width:thin}
[data-sansheng] .sh-pipe.full{padding:16px;background:var(--qc-scroll-2);border:1px solid var(--qc-paper-line);border-radius:12px;margin-bottom:18px}
[data-sansheng] .sh-pipe-node{
  display:flex;flex-direction:column;align-items:center;gap:2px;padding:5px 7px;border-radius:7px;
  min-width:43px;flex-shrink:0;position:relative;border:1px solid transparent;
}
[data-sansheng] .sh-pipe.full .sh-pipe-node{min-width:72px;padding:10px 12px}
[data-sansheng] .sh-pipe-node.done{background:rgba(63,125,81,.12);border-color:rgba(63,125,81,.35)}
[data-sansheng] .sh-pipe-node.active{background:rgba(176,138,60,.14);border-color:var(--qc-gold);box-shadow:0 0 12px rgba(176,138,60,.22)}
[data-sansheng] .sh-pipe-node.pending{opacity:.3}
[data-sansheng] .sh-pipe-icon{font-size:14px;line-height:1.2}
[data-sansheng] .sh-pipe.full .sh-pipe-icon{font-size:21px}
[data-sansheng] .sh-pipe-name{font-size:9px;color:var(--qc-ink-3);white-space:nowrap}
[data-sansheng] .sh-pipe-node.done .sh-pipe-name{color:var(--qc-ok)}
[data-sansheng] .sh-pipe-node.active .sh-pipe-name{color:var(--qc-seal);font-weight:700}
[data-sansheng] .sh-pipe-action{font-size:9px;color:var(--qc-ink-3)}
[data-sansheng] .sh-pipe-arrow{font-size:12px;color:var(--qc-paper-line-2);padding:0 1px;flex-shrink:0}
[data-sansheng] .sh-pipe-arrow.done{color:var(--qc-ok)}
[data-sansheng] .sh-pipe-tick{
  position:absolute;right:-5px;top:-5px;width:15px;height:15px;border-radius:50%;
  display:grid;place-items:center;background:var(--qc-ok);color:#fff;font-size:9px;font-weight:800;
}

/* 阶段横幅 */
[data-sansheng] .sh-stage-banner{
  display:flex;align-items:center;gap:12px;padding:13px 16px;
  background:linear-gradient(150deg,rgba(209,175,117,.2),rgba(209,175,117,.08));
  border:1px solid var(--qc-gold);border-radius:10px;margin-bottom:18px;
}
[data-sansheng] .sh-stage-banner .icon{font-size:25px;color:var(--qc-seal)}
[data-sansheng] .sh-stage-banner .name{font:700 16px/1.4 var(--qc-serif);color:var(--qc-seal)}
[data-sansheng] .sh-stage-banner .action{font-size:11px;color:var(--qc-ink-2);margin-top:2px}

/* ---------- 附：宣旨卷轴（圣意输入） ---------- */
[data-sansheng] .sh-scroll{
  position:relative;border-radius:10px;padding:18px 20px 16px;
  background:linear-gradient(160deg,#fffdf7,#f6efe1 55%,#f1e8d9);
  border:1px solid #ddceb0;
  box-shadow:0 2px 10px rgba(90,70,40,.12),inset 0 0 34px rgba(196,168,116,.18);
}
[data-sansheng] .sh-scroll::before,[data-sansheng] .sh-scroll::after{
  content:"";position:absolute;left:0;right:0;height:7px;
  background:linear-gradient(90deg,#c9a227,#e8cf82 30%,#c9a227 70%,#a8841c);
  box-shadow:0 1px 3px rgba(0,0,0,.22);
}
[data-sansheng] .sh-scroll::before{top:0;border-radius:10px 10px 0 0}
[data-sansheng] .sh-scroll::after{bottom:0;border-radius:0 0 10px 10px}
[data-sansheng] .sh-scroll-title{
  display:flex;align-items:baseline;gap:10px;margin-bottom:10px;
  font:700 15px/1 var(--qc-serif);color:var(--qc-seal);letter-spacing:.22em;
}
[data-sansheng] .sh-scroll-title small{font:400 10.5px/1 var(--qc-serif);color:var(--qc-ink-2);letter-spacing:.04em}
[data-sansheng] .sh-scroll-body{
  writing-mode:vertical-rl;text-orientation:upright;
  max-height:150px;overflow:auto;padding:4px 2px;
  font:400 14px/2.1 var(--qc-serif);color:var(--qc-ink);
  border-left:1px solid rgba(176,138,60,.3);
}
[data-sansheng] .sh-scroll-body:empty::before{content:"圣意待拟…";color:var(--qc-ink-3)}
[data-sansheng] .sh-scroll-foot{display:flex;justify-content:flex-end;gap:8px;margin-top:10px}

/* ---------- 抽屉 / 模态 / 浮层 ---------- */
[data-sansheng] .sh-drawer{position:fixed;inset:0;z-index:1200;background:rgba(43,32,24,.5);backdrop-filter:blur(3px);display:flex;justify-content:center;align-items:flex-start;overflow:auto;padding:38px 18px}
[data-sansheng] .sh-drawer-panel{
  width:min(820px,96vw);max-height:calc(100vh - 76px);background:var(--qc-scroll);
  border:1px solid var(--qc-paper-line-2);border-radius:16px;box-shadow:var(--qc-shadow-lg);
  overflow:auto;padding:26px;
}
[data-sansheng] .sh-drawer-head{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;margin-bottom:16px}
[data-sansheng] .sh-modal{position:fixed;inset:0;z-index:1300;background:rgba(43,32,24,.52);backdrop-filter:blur(3px);display:grid;place-items:center;padding:20px}
[data-sansheng] .sh-modal-panel{
  width:min(680px,96vw);max-height:92vh;overflow:auto;background:var(--qc-scroll);
  border:1px solid var(--qc-paper-line-2);border-radius:16px;padding:24px;box-shadow:var(--qc-shadow-lg);
}
[data-sansheng] .sh-toast{
  position:fixed;right:20px;bottom:20px;z-index:1400;background:var(--qc-scroll);
  border:1px solid var(--qc-paper-line-2);border-left:3px solid var(--qc-ok);
  padding:10px 13px;border-radius:9px;box-shadow:var(--qc-shadow-lg);max-width:380px;color:var(--qc-ink);
}
[data-sansheng] .sh-toast.error{border-left-color:var(--qc-seal);color:var(--qc-seal)}
[data-sansheng] .sh-live{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}

/* ---------- 临朝议事（侧聊） ---------- */
[data-sansheng] .sh-chat{
  position:fixed;top:0;right:0;bottom:0;width:min(520px,100vw);z-index:1500;
  background:var(--qc-scroll);border-left:1px solid var(--qc-paper-line-2);
  box-shadow:-16px 0 48px rgba(59,47,38,.16);display:flex;flex-direction:column;
}
[data-sansheng] .sh-chat-head{
  padding:16px 18px;border-bottom:1px solid var(--qc-paper-line);display:flex;align-items:center;gap:10px;
  background:linear-gradient(180deg,var(--qc-wall-2),var(--qc-wall));color:#f4e3c4;
}
[data-sansheng] .sh-chat-title{font:700 15px/1 var(--qc-serif);color:#f6ead0;letter-spacing:.08em}
[data-sansheng] .sh-chat-mode{display:flex;gap:0;border:1px solid rgba(209,175,117,.34);border-radius:7px;overflow:hidden;margin-left:auto}
[data-sansheng] .sh-chat-mode button{border:0;background:transparent;color:#a98d6d;padding:6px 11px;font-size:11px;cursor:pointer}
[data-sansheng] .sh-chat-mode button[data-on="1"]{background:var(--qc-gold-2);color:#2b0d10;font-weight:700}
[data-sansheng] .sh-chat-body{flex:1;overflow:auto;padding:16px 18px;display:flex;flex-direction:column;gap:12px}
[data-sansheng] .sh-msg{max-width:86%;padding:11px 13px;border-radius:12px;font-size:12.5px;line-height:1.65;white-space:pre-wrap;word-break:break-word}
[data-sansheng] .sh-msg.user{align-self:flex-end;background:rgba(209,175,117,.2);border:1px solid var(--qc-gold);color:var(--qc-ink)}
[data-sansheng] .sh-msg.assistant{align-self:flex-start;background:var(--qc-scroll-2);border:1px solid var(--qc-paper-line);color:var(--qc-ink-2)}
[data-sansheng] .sh-msg-meta{font-size:10px;color:var(--qc-ink-3);margin-bottom:5px;letter-spacing:.04em}
[data-sansheng] .sh-chat-input{border-top:1px solid var(--qc-paper-line);padding:12px 14px;background:var(--qc-scroll-2)}
[data-sansheng] .sh-chat-input textarea{width:100%;min-height:72px;resize:vertical}
[data-sansheng] .sh-chat-foot{display:flex;justify-content:space-between;align-items:center;margin-top:8px;gap:10px}
[data-sansheng] .sh-chat-history{border-bottom:1px solid var(--qc-paper-line);background:var(--qc-scroll-2);padding:10px 14px;max-height:38vh;overflow:auto}
[data-sansheng] .sh-chat-history-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;font:700 12px/1.4 var(--qc-serif);color:var(--qc-seal)}
[data-sansheng] .sh-chat-history-item{display:flex;gap:6px;align-items:center}
[data-sansheng] .sh-chat-history-open{
  flex:1;min-width:0;text-align:left;border:1px solid var(--qc-paper-line);
  background:var(--qc-scroll);color:var(--qc-ink-2);border-radius:8px;padding:7px 10px;
  cursor:pointer;display:flex;flex-direction:column;gap:2px;
}
[data-sansheng] .sh-chat-history-open:hover{border-color:var(--qc-paper-line-2);color:var(--qc-ink)}
[data-sansheng] .sh-chat-history-title{font-size:12px;font-weight:700;color:var(--qc-ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}

/* ---------- 时间线 ---------- */
[data-sansheng] .sh-timeline{position:relative;display:flex;flex-direction:column}
[data-sansheng] .sh-timeline:before{content:'';position:absolute;left:61px;top:8px;bottom:8px;width:1px;background:var(--qc-paper-line)}
[data-sansheng] .sh-timeline-item{display:flex;gap:0;padding:8px 0;position:relative}
[data-sansheng] .sh-timeline-time{width:61px;flex-shrink:0;text-align:right;padding-right:14px;color:var(--qc-ink-3);font-size:10px;padding-top:3px}
[data-sansheng] .sh-timeline-dot{width:9px;height:9px;border-radius:50%;background:var(--qc-seal);flex-shrink:0;margin-top:4px;z-index:1}
[data-sansheng] .sh-timeline-content{padding-left:12px;flex:1;font-size:12px}
[data-sansheng] .sh-timeline-content .who{color:var(--qc-seal);font-weight:700;margin-bottom:2px}
[data-sansheng] .sh-timeline-content .note{color:var(--qc-ink-2);line-height:1.5}

/* ---------- 语音 ---------- */
[data-sansheng] .sh-rec-dot{display:inline-block;width:9px;height:9px;border-radius:50%;background:var(--qc-seal-2);animation:sh-pulse 1s infinite}
[data-sansheng] @keyframes sh-pulse{0%{opacity:1}50%{opacity:.25}100%{opacity:1}}
[data-sansheng] .sh-voice-text{font-size:11px;color:var(--qc-ink-3)}

/* ---------- 双引擎切换栏（宫墙内） ---------- */
[data-sansheng] .sh-engine-switch{
  display:flex;gap:6px;margin-bottom:12px;padding:4px;
  border:1px solid rgba(209,175,117,.24);border-radius:10px;
  background:rgba(0,0,0,.2);width:fit-content;
}
[data-sansheng] .sh-engine-item{
  display:inline-flex;align-items:center;gap:8px;padding:7px 14px;
  border:1px solid transparent;border-radius:7px;background:transparent;color:#a98d6d;
  font:inherit;font-size:12.5px;cursor:pointer;transition:all .15s;white-space:nowrap;
}
[data-sansheng] .sh-engine-item:hover{color:#f0dcb4;background:rgba(255,255,255,.06)}
[data-sansheng] .sh-engine-item.is-active{
  color:#f6ead0;background:rgba(255,255,255,.1);border-color:rgba(209,175,117,.36);font-weight:700;
}
[data-sansheng] .sh-engine-icon{font-size:14px;line-height:1}

/* ---------- 测试样例区 ---------- */
[data-sansheng] .sh-sample-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(320px,100%),1fr));gap:12px}
[data-sansheng] .sh-sample-card{
  border:1px solid var(--qc-paper-line);border-radius:10px;background:var(--qc-scroll);
  padding:13px 14px;display:flex;flex-direction:column;gap:9px;
  box-shadow:var(--qc-shadow);transition:border-color .15s,box-shadow .15s;
}
[data-sansheng] .sh-sample-card:hover{border-color:var(--qc-paper-line-2);box-shadow:var(--qc-shadow-lg)}
[data-sansheng] .sh-sample-card.is-active{border-color:var(--qc-seal);box-shadow:0 0 0 3px var(--qc-seal-soft)}
[data-sansheng] .sh-sample-head{display:flex;align-items:flex-start;gap:10px}
[data-sansheng] .sh-sample-icon{font-size:20px;line-height:1.2;flex:none}
[data-sansheng] .sh-sample-name{font:700 13px/1.4 var(--qc-serif);color:var(--qc-ink)}
[data-sansheng] .sh-sample-cat{font-size:10.5px;color:var(--qc-ink-3);margin-top:2px}
[data-sansheng] .sh-sample-brief{
  font-size:11.5px;color:var(--qc-ink-2);line-height:1.6;padding:8px 10px;border-radius:7px;
  background:var(--qc-scroll-2);border:1px solid var(--qc-paper-line);white-space:pre-wrap;
}
[data-sansheng] .sh-sample-steps{display:flex;flex-direction:column;gap:5px}
[data-sansheng] .sh-sample-step{display:flex;align-items:baseline;gap:8px;font-size:11px}
[data-sansheng] .sh-sample-step-role{color:var(--qc-seal);font-weight:600;white-space:nowrap;min-width:112px}
[data-sansheng] .sh-sample-step-detail{color:var(--qc-ink-3)}
[data-sansheng] .sh-sample-expected{font-size:11px;color:var(--qc-ink-2);padding-top:7px;border-top:1px dashed var(--qc-paper-line-2)}
[data-sansheng] .sh-sample-note{font-size:10.5px;color:var(--qc-ink-3);line-height:1.55}
[data-sansheng] .sh-sample-actions{display:flex;align-items:center;gap:8px;margin-top:2px}
[data-sansheng] .sh-sample-actions .ssl-input{flex:1;min-width:0}

/* ---------- 统计小卡 ---------- */
[data-sansheng] .sh-stat-card{
  padding:9px 12px;border:1px solid var(--qc-paper-line);border-radius:9px;
  background:var(--qc-scroll);min-width:74px;box-shadow:var(--qc-shadow);
}
[data-sansheng] .sh-stat-card b{display:block;font-size:17px;line-height:1.2;font-weight:700;color:var(--qc-ink);font-variant-numeric:tabular-nums}
[data-sansheng] .sh-stat-card span{font-size:10.5px;color:var(--qc-ink-3)}
[data-sansheng] .sh-stat-card.is-warn b{color:var(--qc-warn)}
[data-sansheng] .sh-stat-card.is-seal b{color:var(--qc-seal)}
[data-sansheng] .sh-orchestration{display:flex;flex-direction:column;gap:14px}

/* ---------- 军机处（墨紫备选主题） ---------- */
[data-sansheng][data-theme="edict"]{
  --qc-wall:#0b0d16;--qc-wall-2:#121527;--qc-wall-line:#262c46;
  --qc-desk:#0d1018;--qc-desk-2:#141827;
  --qc-scroll:#121624;--qc-scroll-2:#171c2c;--qc-scroll-3:#1d2334;
  --qc-ink:#dbe3f7;--qc-ink-2:#9fb0d6;--qc-ink-3:#6c7d a3;
  --qc-paper-line:#232a40;--qc-paper-line-2:#333c5c;
  --qc-seal:#c2618f;--qc-seal-2:#e07aa6;--qc-seal-soft:rgba(224,122,166,.14);
  --qc-gold:#7fa6e8;--qc-gold-2:#a48ce8;--qc-ok:#5fc9a0;--qc-warn:#d9a441;--qc-err:#e0687f;--qc-info:#5aa8d8;
  --qc-shadow:0 1px 2px rgba(0,0,0,.4),0 8px 24px rgba(0,0,0,.36);
  --qc-shadow-lg:0 2px 6px rgba(0,0,0,.45),0 18px 48px rgba(0,0,0,.5);
  background:var(--qc-desk);color:var(--qc-ink);
}
[data-sansheng][data-theme="edict"] .sh-head{background:radial-gradient(900px 300px at 12% -120px,rgba(124,92,224,.2),transparent 70%),linear-gradient(180deg,var(--qc-wall-2),var(--qc-wall))}
[data-sansheng][data-theme="edict"] .sh-seal{background:linear-gradient(150deg,var(--qc-seal-2),var(--qc-seal));box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.2),0 2px 10px rgba(224,122,166,.35)}
[data-sansheng][data-theme="edict"] h1{color:#e4e9fb}
[data-sansheng][data-theme="edict"] .sh-sub{color:#7b8bb3}
[data-sansheng][data-theme="edict"] .sh-tab{color:#7b8bb3}
[data-sansheng][data-theme="edict"] .sh-tab:hover{color:#dbe3f7;background:rgba(255,255,255,.06)}
[data-sansheng][data-theme="edict"] .sh-tab[aria-selected="true"]{color:#e4e9fb;background:var(--qc-desk);border-color:var(--qc-paper-line)}
[data-sansheng][data-theme="edict"] .sh-btn{border-color:rgba(127,166,232,.3);background:rgba(255,255,255,.04);color:#b9c4e4}
[data-sansheng][data-theme="edict"] .sh-btn:hover:not(:disabled){background:rgba(127,166,232,.14);border-color:var(--qc-gold-2);color:#fff}
[data-sansheng][data-theme="edict"] .sh-engine-switch{border-color:rgba(127,166,232,.22);background:rgba(0,0,0,.28)}
[data-sansheng][data-theme="edict"] .sh-engine-item{color:#7b8bb3}
[data-sansheng][data-theme="edict"] .sh-engine-item.is-active{color:#e4e9fb;background:rgba(127,166,232,.14);border-color:rgba(127,166,232,.34)}
[data-sansheng][data-theme="edict"] .sh-chat-head{background:linear-gradient(180deg,var(--qc-wall-2),var(--qc-wall))}
[data-sansheng][data-theme="edict"] .sh-chat-title{color:#e4e9fb}
[data-sansheng][data-theme="edict"] .sh-scroll{background:linear-gradient(160deg,#161b2c,#111624);border-color:#2a3149;box-shadow:0 2px 10px rgba(0,0,0,.4),inset 0 0 34px rgba(124,92,224,.1)}
[data-sansheng][data-theme="edict"] .sh-scroll-title{color:var(--qc-seal-2)}
[data-sansheng][data-theme="edict"] .sh-scroll-body{color:var(--qc-ink);border-left-color:rgba(127,166,232,.25)}
[data-sansheng][data-theme="edict"] .sh-scroll::before,[data-sansheng][data-theme="edict"] .sh-scroll::after{background:linear-gradient(90deg,#4a5b96,#7f9ada 30%,#4a5b96 70%,#3b4a7d)}
[data-sansheng][data-theme="edict"] .sh-chip.dept-chengxiang{color:#9fc0f0;border-color:#3c4f7c;background:#1a2340}
[data-sansheng][data-theme="edict"] .sh-chip.dept-zhongshu{color:#c7aef0;border-color:#544080;background:#241a3d}
[data-sansheng][data-theme="edict"] .sh-chip.dept-menxia{color:#8fc4ec;border-color:#3a6c99;background:#152740}
[data-sansheng][data-theme="edict"] .sh-chip.dept-shangshu{color:#8fd6a4;border-color:#3f7d51;background:#153123}
[data-sansheng][data-theme="edict"] .sh-chip.dept-hubu{color:#f0b088;border-color:#9c5533;background:#35200f}
[data-sansheng][data-theme="edict"] .sh-chip.dept-libu{color:#9fc0f0;border-color:#3c4f7c;background:#1a2340}
[data-sansheng][data-theme="edict"] .sh-chip.dept-bingbu{color:#ff9c8a;border-color:#9c4436;background:#351511}
[data-sansheng][data-theme="edict"] .sh-chip.dept-xingbu{color:#e08a8a;border-color:#8c3b3b;background:#301414}
[data-sansheng][data-theme="edict"] .sh-chip.dept-gongbu{color:#8fc4ec;border-color:#3a6c99;background:#12273a}
[data-sansheng][data-theme="edict"] .sh-chip.dept-libu_hr{color:#d6b6ec;border-color:#6d4f8c;background:#241a33}
[data-sansheng][data-theme="edict"] .sh-pipe-node.done{background:rgba(95,201,160,.14);border-color:rgba(95,201,160,.36)}
[data-sansheng][data-theme="edict"] .sh-pipe-node.active{background:rgba(127,166,232,.16);border-color:var(--qc-gold)}
[data-sansheng][data-theme="edict"] .sh-timeline-dot{background:var(--qc-seal-2)}
[data-sansheng][data-theme="edict"] .sh-stage-banner{background:linear-gradient(150deg,rgba(127,166,232,.18),rgba(127,166,232,.06));border-color:var(--qc-gold)}

/* ---------- 响应式 ---------- */
@media(max-width:900px){[data-sansheng] .sh-kb-layout{grid-template-columns:1fr}}
@media(max-width:1050px){[data-sansheng] .sh-grid{grid-template-columns:1fr}[data-sansheng] .sh-board{grid-template-columns:repeat(auto-fill,minmax(300px,1fr))}}
@media(max-width:620px){
  [data-sansheng] .sh-head{padding:12px 12px 0}
  [data-sansheng] .sh-body{padding:14px 12px 25px}
  [data-sansheng] .sh-row{grid-template-columns:1fr}
  [data-sansheng] .sh-row label{padding-top:0}
  [data-sansheng] .sh-titlebar{flex-direction:column}
  [data-sansheng] .sh-scroll-body{max-height:110px}
}
`

    async function api(path, body) {
      const init = body === undefined ? { method: 'GET' } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
      const response = await fetch(API + path, init)
      let payload = {}
      try { payload = await response.json() } catch { /* 非 JSON 错误 */ }
      if (!response.ok || payload.ok === false) throw new Error(payload.error || `请求失败（HTTP ${response.status}）`)
      return payload
    }

    /** 上传单个附件到 /sansheng-api/upload，返回 { name, path, mime, size } */
    async function uploadFile(file, kind, refId) {
      if (file.size > MAX_UPLOAD_BYTES) throw new Error(`「${file.name}」超过 50MB 限制`)
      const form = new FormData()
      form.append('file', file, file.name)
      form.append('kind', kind)
      form.append('refId', refId)
      const response = await fetch(API + '/upload', { method: 'POST', body: form })
      let payload = {}
      try { payload = await response.json() } catch { /* 非 JSON 错误 */ }
      if (!response.ok || payload.ok === false) throw new Error(payload.error || '上传失败')
      return payload.result
    }

    /** 上传音频到 /sansheng-api/voice/transcribe，返回 { text, source, ... } */
    async function transcribeVoice(blob, filename) {
      const form = new FormData()
      form.append('file', blob, filename || 'voice.webm')
      const response = await fetch(API + '/voice/transcribe', { method: 'POST', body: form })
      let payload = {}
      try { payload = await response.json() } catch { /* 非 JSON 错误 */ }
      if (!response.ok || payload.ok === false) throw new Error(payload.error || '语音转写失败')
      return payload.result
    }

    function Field({ label, children }) {
      return h('div', { className: 'sh-row' }, h('label', null, label), h('div', null, children))
    }
    function Text({ value, onChange, placeholder, type = 'text' }) {
      return h('input', { className: 'sh-input', type, value: value ?? '', placeholder: placeholder ?? '', onChange: e => onChange(e.target.value) })
    }
    function Area({ value, onChange, placeholder, rows = 4 }) {
      return h('textarea', { className: 'sh-textarea', rows, value: value ?? '', placeholder: placeholder ?? '', onChange: e => onChange(e.target.value) })
    }
    function Select({ value, onChange, children }) {
      return h('select', { className: 'sh-select', value: value ?? '', onChange: e => onChange(e.target.value) }, children)
    }
    function Modal({ title, onClose, children }) {
      React.useEffect(() => {
        const onKey = event => { if (event.key === 'Escape') onClose() }
        document.addEventListener('keydown', onKey)
        return () => document.removeEventListener('keydown', onKey)
      }, [onClose])
      return h('div', { className: 'sh-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, onMouseDown: e => { if (e.target === e.currentTarget) onClose() } },
        h('div', { className: 'sh-modal-panel' }, h('div', { className: 'sh-drawer-head' }, h('h2', null, title), h('button', { className: 'sh-btn', onClick: onClose, 'aria-label': '关闭', autoFocus: true }, '×')), children))
    }
    function Empty({ text, action, onAction }) {
      return h('div', { className: 'sh-empty' }, h('div', null, text), action ? h('button', { className: 'sh-btn primary', style: { marginTop: '12px' }, onClick: onAction }, action) : null)
    }

    /** 附件上传控件：支持点击选择与拖拽，onPick 收到 File 列表 */
    function FileUpload({ onPick, hint, disabled }) {
      const [drag, setDrag] = React.useState(false)
      const inputRef = React.useRef(null)
      const pick = files => { if (files === undefined || files.length === 0) return; onPick(Array.from(files)) }
      return h('div', {
        className: `sh-upload${drag ? ' drag' : ''}`,
        onDragOver: e => { e.preventDefault(); if (!disabled) setDrag(true) },
        onDragLeave: e => { e.preventDefault(); setDrag(false) },
        onDrop: e => { e.preventDefault(); setDrag(false); if (!disabled) pick(e.dataTransfer.files) },
      },
        h('span', { className: 'sh-upload-icon' }, '📎'),
        h('span', { className: 'sh-upload-hint' }, hint ?? '拖拽文件到此处，或点击选择（单个文件 ≤ 50MB）'),
        h('button', { className: 'sh-btn', type: 'button', disabled, onClick: () => inputRef.current?.click() }, '选择文件'),
        h('input', {
          ref: inputRef, type: 'file', multiple: true, className: 'sh-live',
          onChange: e => { pick(e.target.files); e.target.value = '' },
        }),
      )
    }

    /** 附件芯片列表：可下载 */
    function FileChips({ files, onRemove }) {
      if (!Array.isArray(files) || files.length === 0) return null
      return h('div', { className: 'sh-list', style: { marginTop: '8px' } }, files.map((file, index) => h('span', { className: 'sh-file-chip', key: `${file.path ?? file.name}-${index}` },
        h('span', null, '📄'),
        h('span', null, file.name),
        file.path ? h('a', { href: `${API}/attachment/download?path=${encodeURIComponent(file.path)}`, target: '_blank', rel: 'noreferrer' }, '下载') : null,
        onRemove ? h('button', { className: 'sh-btn danger', style: { padding: '0 5px', fontSize: '10px' }, onClick: () => onRemove(file, index), title: '删除该附件' }, '×') : null,
      )))
    }

    function ProjectForm({ initial, onClose, onSave }) {
      const [form, setForm] = React.useState(initial || { title: '', objective: '', scope: '', outOfScope: '', acceptance: '', startDate: '', endDate: '', manager: '', budget: '', milestones: [{ name: '', date: '' }] })
      const set = (key, value) => setForm(current => ({ ...current, [key]: value }))
      const save = () => onSave({
        title: form.title, objective: form.objective, scope: form.scope, outOfScope: form.outOfScope,
        acceptance: form.acceptance, startDate: form.startDate, endDate: form.endDate,
        manager: form.manager, budget: Number(form.budget) || 0, actualCost: Number(form.actualCost) || 0,
        stakeholders: Array.isArray(form.stakeholders) ? form.stakeholders : [], plan: form.plan || '',
        ...(initial ? { changeReason: form.changeReason, changeImpact: form.changeImpact } : {}),
        milestones: (form.milestones || []).filter(item => item.name),
      })
      return h(Modal, { title: initial ? '编辑项目章程' : '新建项目', onClose },
        h(Field, { label: '项目名称' }, h(Text, { value: form.title, onChange: v => set('title', v), placeholder: '例如：客户交付平台升级' })),
        h(Field, { label: '商业目标' }, h(Area, { value: form.objective, onChange: v => set('objective', v), placeholder: '要解决的业务问题与可衡量目标' })),
        h(Field, { label: '范围内' }, h(Area, { value: form.scope, onChange: v => set('scope', v) })),
        h(Field, { label: '明确不做' }, h(Area, { value: form.outOfScope, onChange: v => set('outOfScope', v) })),
        h(Field, { label: '验收标准' }, h(Area, { value: form.acceptance, onChange: v => set('acceptance', v) })),
        h(Field, { label: '起止日期' }, h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' } }, h(Text, { type: 'date', value: form.startDate, onChange: v => set('startDate', v) }), h(Text, { type: 'date', value: form.endDate, onChange: v => set('endDate', v) }))),
        h(Field, { label: '项目责任人' }, h(Text, { value: form.manager, onChange: v => set('manager', v) })),
        h(Field, { label: '预算' }, h(Text, { type: 'number', value: form.budget, onChange: v => set('budget', v) })),
        h('fieldset', null, h('legend', null, '里程碑'),
          (form.milestones || []).map((m,i) => h('div', { key: i, className: 'sh-actions' },
            h(Text, { value: m.name, placeholder: '里程碑名称', onChange: name => set('milestones', form.milestones.map((x,j) => i === j ? {...x,name} : x)) }),
            h(Text, { type: 'date', value: m.date, onChange: date => set('milestones', form.milestones.map((x,j) => i === j ? {...x,date} : x)) }),
            h('button', {className:'sh-btn',onClick:()=>set('milestones',form.milestones.filter((_,j)=>i!==j))},'移除'))),
          h('button',{className:'sh-btn',onClick:()=>set('milestones',[...(form.milestones||[]),{name:'',date:''}])},'增加里程碑')),
        initial && (initial.baselines?.length || initial.review?.status==='approved') ? h('div', null,
          h('p', null, '修改已批准的基准会暂停派单，须重新审议。'),
          h(Field,{label:'变更原因'},h(Area,{value:form.changeReason||'',onChange:v=>set('changeReason',v)})),
          h(Field,{label:'范围、进度、资源、费用、质量与验收影响'},h(Area,{value:form.changeImpact||'',onChange:v=>set('changeImpact',v)}))) : null,
        h(Field, { label: '计划正文' }, h(Area, { value: form.plan, onChange: v => set('plan', v), rows: 6, placeholder: '中书省形成的可审议计划；至少包含范围、进度、成本、质量、风险、资源和干系人安排' })),
        h('div', { className: 'sh-actions', style: { justifyContent: 'flex-end', marginTop: '14px' } }, h('button', { className: 'sh-btn', onClick: onClose }, '取消'), h('button', { className: 'sh-btn primary', onClick: save }, '保存')),
      )
    }

    function TaskForm({ projectId, onClose, onSave }) {
      const [form, setForm] = React.useState({ projectId, title: '', description: '', acceptance: '', department: 'bingbu', domain: '整合', priority: 'normal', dueDate: '', estimate: '' })
      const set = (key, value) => setForm(current => ({ ...current, [key]: value }))
      return h(Modal, { title: '新建工作包', onClose },
        h(Field, { label: '任务名称' }, h(Text, { value: form.title, onChange: v => set('title', v) })),
        h(Field, { label: '任务说明' }, h(Area, { value: form.description, onChange: v => set('description', v) })),
        h(Field, { label: '验收标准' }, h(Area, { value: form.acceptance, onChange: v => set('acceptance', v) })),
        h(Field, { label: '承办省部' }, h(Select, { value: form.department, onChange: v => set('department', v) }, Object.entries(ROLE_NAMES).map(([value, label]) => h('option', { key: value, value }, label)))),
        h(Field, { label: 'PMP 领域' }, h(Select, { value: form.domain, onChange: v => set('domain', v) }, ['整合','范围','进度','成本','质量','资源','沟通','风险','采购','干系人'].map(value => h('option', { key: value, value }, value)))),
        h(Field, { label: '优先级 / 期限' }, h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' } }, h(Select, { value: form.priority, onChange: v => set('priority', v) }, h('option', { value: 'high' }, '高'), h('option', { value: 'normal' }, '中'), h('option', { value: 'low' }, '低')), h(Text, { type: 'date', value: form.dueDate, onChange: v => set('dueDate', v) }))),
        h('div', { className: 'sh-actions', style: { justifyContent: 'flex-end', marginTop: '14px' } }, h('button', { className: 'sh-btn', onClick: onClose }, '取消'), h('button', { className: 'sh-btn primary', onClick: () => onSave({ ...form, estimate: Number(form.estimate) || 0 }) }, '登记')),
      )
    }

    function ChatDrawer({ state, project, onClose, notify }) {
      const [mode, setMode] = React.useState(state.config.chatMode === 'slow' ? 'slow' : 'fast')
      const [text, setText] = React.useState('')
      const [messages, setMessages] = React.useState([])
      const [busy, setBusy] = React.useState(false)
      const [recording, setRecording] = React.useState(false)
      const [voiceNote, setVoiceNote] = React.useState('')
      const [chatFiles, setChatFiles] = React.useState([])
      const [chatId, setChatId] = React.useState('')
      const [history, setHistory] = React.useState([])
      const [showHistory, setShowHistory] = React.useState(false)
      const bodyRef = React.useRef(null)
      const recorderRef = React.useRef(null)
      const recognitionRef = React.useRef(null)
      const chunksRef = React.useRef([])
      const baseTextRef = React.useRef('')

      React.useEffect(() => {
        const onKey = event => { if (event.key === 'Escape') onClose() }
        document.addEventListener('keydown', onKey)
        return () => document.removeEventListener('keydown', onKey)
      }, [onClose])
      React.useEffect(() => { if (bodyRef.current) bodyRef.current.scrollTop = bodyRef.current.scrollHeight }, [messages, busy])

      // ---- 加载历史会话列表 ----
      const loadHistory = async () => {
        try {
          const payload = await api('/chat/list', { projectId: project?.id ?? '' })
          setHistory(payload.result?.chats ?? [])
        } catch (error) { notify(error.message, true) }
      }
      const openHistory = async (targetId) => {
        try {
          const payload = await api('/chat/history', { chatId: targetId })
          const chat = payload.result ?? { messages: [] }
          setChatId(chat.id)
          setMode(chat.mode === 'slow' ? 'slow' : 'fast')
          setMessages((chat.messages ?? []).map(item => ({
            role: item.role,
            text: item.text ?? '',
            at: item.at,
            meta: item.meta ?? (item.role === 'assistant' ? `丞相 · ${item.mode === 'slow' ? '慢速流转' : '快速答复'}` : ''),
            files: item.files ?? [],
          })))
          setShowHistory(false)
          setVoiceNote(`已载入历史会话（${(chat.messages ?? []).length} 条消息）`)
        } catch (error) { notify(error.message, true) }
      }
      const deleteHistory = async (targetId) => {
        try {
          await api('/chat/delete', { chatId: targetId })
          if (targetId === chatId) { setChatId(''); setMessages([]) }
          await loadHistory()
          notify('会话已删除')
        } catch (error) { notify(error.message, true) }
      }
      const newConversation = () => {
        setChatId('')
        setMessages([])
        setVoiceNote('已开启新会话')
        setShowHistory(false)
      }

      // ---- 语音输入：Web Speech API 实时识别（主）+ MediaRecorder 录音（辅）----
      const startRecording = async () => {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
        if (SpeechRecognition !== undefined) {
          try {
            const recognition = new SpeechRecognition()
            recognition.lang = 'zh-CN'
            recognition.continuous = true
            recognition.interimResults = true
            baseTextRef.current = text
            recognition.onresult = event => {
              let transcript = ''
              for (let i = event.resultIndex; i < event.results.length; i++) {
                transcript += event.results[i][0].transcript
              }
              setText(`${baseTextRef.current}${baseTextRef.current ? ' ' : ''}${transcript}`)
            }
            recognition.onerror = event => {
              setVoiceNote(`语音识别出错：${event.error ?? '未知错误'}`)
              setRecording(false)
            }
            recognition.onend = () => {
              setRecording(false)
              setVoiceNote('识别结束，可继续编辑后发送')
            }
            recognition.start()
            recognitionRef.current = recognition
            setRecording(true)
            setVoiceNote('正在聆听…再次点击结束')
            return
          } catch (error) {
            notify(`语音识别启动失败：${error.message}`, true)
          }
        }
        // 回退：只录音频，结束后送服务端转写
        if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
          notify('当前浏览器不支持录音，请改用文字输入', true)
          return
        }
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
          const recorder = new MediaRecorder(stream)
          chunksRef.current = []
          recorder.ondataavailable = event => { if (event.data.size > 0) chunksRef.current.push(event.data) }
          recorder.onstop = async () => {
            stream.getTracks().forEach(track => track.stop())
            const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' })
            setRecording(false)
            setVoiceNote('正在转写…')
            try {
              const result = await transcribeVoice(blob, `voice-${Date.now()}.webm`)
              if (result?.text) {
                setText(current => `${current}${current ? '\n' : ''}${result.text}`)
                setVoiceNote('转写完成，可继续编辑后发送')
              } else {
                setVoiceNote(result?.note ?? '未能转写，已保留音频文件')
              }
            } catch (error) {
              setVoiceNote(`转写失败：${error.message}`)
            }
          }
          recorder.start()
          recorderRef.current = recorder
          setRecording(true)
          setVoiceNote('录音中…再次点击结束')
        } catch (error) {
          notify(`无法开始录音：${error.message}`, true)
        }
      }

      const stopRecording = () => {
        const recognition = recognitionRef.current
        if (recognition !== null && recognition !== undefined) {
          try { recognition.stop() } catch { /* 已停止 */ }
          recognitionRef.current = null
          return
        }
        if (recorderRef.current?.state === 'recording') recorderRef.current.stop()
      }

      const send = async () => {
        const message = text.trim()
        if (message === '' || busy) return
        setBusy(true)
        setText('')
        const attachmentNote = chatFiles.length > 0 ? `\n[附 ${chatFiles.length} 个文件]` : ''
        setMessages(current => [...current, { role: 'user', text: `${message}${attachmentNote}`, at: Date.now(), files: chatFiles }])
        try {
          const payload = await api('/chat/send', {
            message, mode, projectId: project?.id ?? '',
            department: mode === 'slow' ? 'shangshu' : 'chengxiang',
            chatId, files: chatFiles,
          })
          const reply = payload.result?.reply ?? ''
          if (payload.result?.chatId) setChatId(payload.result.chatId)
          setMessages(current => [...current, {
            role: 'assistant', text: reply, at: Date.now(),
            meta: mode === 'slow'
              ? `丞相已立旨 · ${payload.result?.roleName ?? '尚书省'} · 任务 ${payload.result?.taskId ?? ''}`
              : `丞相 · ${payload.result?.model || '默认模型'}${payload.result?.provider ? ` · ${payload.result.provider}` : ''}${payload.result?.local === true ? ' · 本机推理（较慢）' : ''}${payload.result?.local === false ? ' · 本机不可用，已回落云端' : ''}`,
          }])
          notify(mode === 'slow' ? '已按三省六部流程立旨派单' : '丞相已回复')
          void loadHistory()
        } catch (error) {
          setMessages(current => [...current, { role: 'assistant', text: `【无法回复】${error.message}`, at: Date.now(), meta: '系统' }])
          notify(error.message, true)
        } finally { setBusy(false); setChatFiles([]) }
      }

      const removeFile = async (file, index) => {
        try {
          if (file.path) {
            await api('/attachment/delete', { relativePath: file.path })
          }
          setChatFiles(current => current.filter((_, i) => i !== index))
          notify('附件已删除')
        } catch (error) { notify(error.message, true) }
      }

      return h('aside', { className: 'sh-chat', role: 'dialog', 'aria-modal': 'true', 'aria-label': '临朝议事' },
        h('div', { className: 'sh-chat-head' },
          h('span', { style: { fontSize: '22px', color: 'var(--qc-gold)' } }, '丞'),
          h('div', null, h('div', { className: 'sh-chat-title' }, '临朝议事'), h('div', { className: 'sh-muted' }, chatId ? '继续当前会话' : '默认与丞相对话')),
          h('div', { className: 'sh-chat-mode', role: 'group', 'aria-label': '议事模式' },
            h('button', { 'data-on': mode === 'fast' ? '1' : '0', onClick: () => setMode('fast'), title: '直接答复，关闭推理，响应更快' }, '快速'),
            h('button', { 'data-on': mode === 'slow' ? '1' : '0', onClick: () => setMode('slow'), title: '走三省六部流转生成回答' }, '慢速'),
          ),
          h('button', { className: 'sh-btn', onClick: () => { setShowHistory(current => !current); if (!showHistory) void loadHistory() }, title: '查看历史会话' }, '🕘'),
          h('button', { className: 'sh-btn', onClick: newConversation, title: '开启新会话' }, '＋'),
          h('button', { className: 'sh-btn', onClick: onClose, 'aria-label': '关闭议事' }, '×'),
        ),
        showHistory ? h('div', { className: 'sh-chat-history' },
          h('div', { className: 'sh-chat-history-head' }, h('span', null, '历史会话'), h('button', { className: 'sh-btn', onClick: () => setShowHistory(false) }, '收起')),
          history.length === 0 ? h('div', { className: 'sh-muted', style: { padding: '10px' } }, '暂无历史会话') : h('div', { className: 'sh-list' }, history.map(chat => h('div', { className: 'sh-chat-history-item', key: chat.id },
            h('button', { className: 'sh-chat-history-open', onClick: () => void openHistory(chat.id), title: chat.lastMessage },
              h('span', { className: 'sh-chat-history-title' }, chat.title || '未命名会话'),
              h('span', { className: 'sh-muted' }, `${chat.messageCount} 条 · ${new Date(chat.updatedAt ?? chat.createdAt).toLocaleString()}`),
            ),
            h('button', { className: 'sh-btn danger', onClick: () => void deleteHistory(chat.id), title: '删除该会话' }, '删除'),
          ))),
        ) : null,
        h('div', { className: 'sh-chat-body', ref: bodyRef },
          messages.length === 0 ? h('div', { className: 'sh-empty' }, h('div', null, mode === 'fast' ? '快速模式：直接向丞相提问，得到简明答复。' : '慢速模式：议题会转为工作包，经三省六部流转后回奏。'), h('div', { className: 'sh-muted', style: { marginTop: '8px' } }, mode === 'slow' ? (project === null ? '慢速模式需要先选择一个已准奏的项目。' : `当前项目：${project.title}`) : '当前项目：' + (project?.title ?? '未选择（快速模式不强制）'))) : messages.map((item, index) => h('div', { key: `${item.at}-${index}`, className: `sh-msg ${item.role}` }, item.meta ? h('div', { className: 'sh-msg-meta' }, item.meta) : null, item.text, h(FileChips, { files: item.files }))),
          busy ? h('div', { className: 'sh-msg assistant' }, h('div', { className: 'sh-msg-meta' }, '丞相'), mode === 'slow' ? '正在走三省六部流转…' : '正在拟旨…') : null,
        ),
        h('div', { className: 'sh-chat-input' },
          h('textarea', { className: 'sh-textarea', value: text, onChange: e => setText(e.target.value), placeholder: mode === 'fast' ? '问丞相一个问题…' : '下达一个需要执行的任务…', onKeyDown: e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void send() } } }),
          voiceNote ? h('div', { className: 'sh-voice-text', style: { marginTop: '6px' } }, voiceNote) : null,
          chatFiles.length > 0 ? h('div', { className: 'sh-list', style: { marginTop: '6px' } }, chatFiles.map((file, index) => h('span', { className: 'sh-file-chip', key: `${file.path ?? file.name}-${index}` },
            h('span', null, '📄'),
            h('span', null, file.name),
            file.path ? h('a', { href: `${API}/attachment/download?path=${encodeURIComponent(file.path)}`, target: '_blank', rel: 'noreferrer' }, '下载') : null,
            h('button', { className: 'sh-btn danger', style: { padding: '0 5px', fontSize: '10px' }, onClick: () => void removeFile(file, index), title: '删除该附件' }, '×'),
          ))) : null,
          h('div', { className: 'sh-chat-foot' },
            h('span', { className: 'sh-muted' }, mode === 'fast' ? '快速答复 · 已关闭思考 · ⌘/Ctrl+Enter 发送' : '走流转 · 需已准奏项目'),
            h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center' } },
              h('button', {
                className: 'sh-btn', disabled: busy, onClick: () => { if (recording) stopRecording(); else void startRecording() },
                title: recording ? '结束录音' : '语音输入（点击后说话）',
              }, recording ? h('span', null, h('span', { className: 'sh-rec-dot' }), ' 录音中') : '🎙️ 语音'),
              h('button', {
                className: 'sh-btn', disabled: busy, title: '上传附件',
                onClick: () => document.getElementById('sh-chat-file')?.click(),
              }, '📎 附件'),
              h('input', {
                id: 'sh-chat-file', type: 'file', multiple: true, className: 'sh-live',
                onChange: async e => {
                  const picked = Array.from(e.target.files ?? [])
                  e.target.value = ''
                  if (picked.length === 0) return
                  try {
                    const uploaded = []
                    for (const file of picked) {
                      const saved = await uploadFile(file, 'chat', project?.id ?? 'general')
                      uploaded.push({ name: saved.name, path: saved.relativePath, mime: saved.mime, size: saved.size })
                    }
                    setChatFiles(current => [...current, ...uploaded])
                    notify(`已上传 ${uploaded.length} 个附件`)
                  } catch (error) { notify(error.message, true) }
                },
              }),
              h('button', { className: 'sh-btn primary', disabled: busy || text.trim() === '', onClick: () => void send() }, busy ? '处理中…' : '奏呈'),
            ),
          ),
        ),
      )
    }

    function PmiPage({ knowledge, notify }) {
      const legacy = Array.isArray(knowledge) ? knowledge : []
      const [query, setQuery] = React.useState('')
      const [category, setCategory] = React.useState('')
      const [results, setResults] = React.useState(null)
      const [categories, setCategories] = React.useState([])
      const [detail, setDetail] = React.useState(null)
      const [busy, setBusy] = React.useState(false)

      const search = async (nextQuery = query, nextCategory = category) => {
        setBusy(true)
        try {
          const payload = await api('/pmi/search', { query: nextQuery, category: nextCategory, limit: 12 })
          setResults(payload.result?.results ?? [])
          setCategories(payload.result?.categories ?? [])
        } catch (error) {
          notify(error.message, true)
        } finally { setBusy(false) }
      }

      React.useEffect(() => { void search('', '') }, [])

      const open = async entryId => {
        setBusy(true)
        try {
          const payload = await api('/pmi/get', { id: entryId })
          setDetail(payload.result ?? null)
        } catch (error) { notify(error.message, true) } finally { setBusy(false) }
      }

      return h('div', null,
        h('div', { className: 'sh-panel', style: { marginBottom: '14px' } },
          h('h2', null, 'PMI 知识库'),
          h('div', { className: 'sh-muted', style: { marginBottom: '10px' } }, '检索十大知识领域、五大过程组、门禁清单、模板与公式速查；命中条目可展开原文，也可引用到任务卡。'),
          h('div', { className: 'sh-filters' },
            h('div', { style: { flex: 1, minWidth: '220px' } }, h(Text, { value: query, onChange: setQuery, placeholder: '搜索关键词，如：挣值分析 / 风险应对 / 关键路径' })),
            h('button', { className: 'sh-btn primary', disabled: busy, onClick: () => void search() }, '检索'),
          ),
        ),
        h('div', { className: 'sh-kb-layout' },
          h('div', { className: 'sh-kb-tree' },
            h('button', { 'data-on': category === '' ? '1' : '0', onClick: () => { setCategory(''); void search(query, '') } }, '全部'),
            categories.map(cat => h('button', { key: cat.dir, 'data-on': category === cat.dir ? '1' : '0', onClick: () => { setCategory(cat.dir); void search(query, cat.dir) } }, `${cat.label}（${cat.count}）`)),
          ),
          h('div', null,
            detail ? h('div', { className: 'sh-panel', style: { marginBottom: '12px' } },
              h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' } },
                h('div', null, h('h2', null, detail.title), h('div', { className: 'sh-muted' }, detail.summary)),
                h('button', { className: 'sh-btn', onClick: () => setDetail(null) }, '收起'),
              ),
              h('div', { className: 'sh-pre', style: { marginTop: '10px', maxHeight: '420px' } }, detail.body),
            ) : null,
            results === null
              ? h('div', { className: 'sh-empty' }, '正在加载知识库…')
              : results.length === 0
                ? h('div', { className: 'sh-empty' }, '没有匹配的知识条目，换个关键词试试。')
                : h('div', { className: 'sh-list' }, results.map(item => h('div', { className: 'sh-kb-item', key: item.id },
                  h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '10px', alignItems: 'flex-start' } },
                    h('div', null,
                      h('h3', null, item.title),
                      h('div', { className: 'sh-muted' }, item.summary),
                      (item.snippets ?? []).map((snippet, index) => h('div', { className: 'sh-kb-snippet', key: index }, snippet)),
                    ),
                    h('button', { className: 'sh-btn', onClick: () => void open(item.id) }, '展开'),
                  ),
                ))),
          ),
        ),
        legacy.length > 0 ? h('div', { style: { marginTop: '18px' } },
          h('h2', { style: { fontSize: '15px', color: 'var(--qc-gold2)', margin: '0 0 10px' } }, '速查卡'),
          h('div', { className: 'sh-pmi-grid' }, legacy.map(entry => h('div', { className: 'sh-pmi-card', key: entry.id },
            h('div', { className: 'sh-pmi-icon' }, entry.icon),
            h('h3', null, entry.title),
            h('div', { className: 'sh-muted' }, entry.summary),
            (entry.sections ?? []).map(section => h('div', { className: 'sh-pmi-section', key: section.name }, h('h4', null, section.name), h('ul', null, (section.items ?? []).map(item => h('li', { key: item }, item))))),
          ))),
        ) : null,
      )
    }

    function RoleSettings({ state, models, skills, onSave }) {
      const [saved, setSaved] = React.useState(false)
      const [roles, setRoles] = React.useState(state.config.roles)
      const [concurrency, setConcurrency] = React.useState(state.config.concurrency || 2)
      const [fastNoThinking, setFastNoThinking] = React.useState(state.config.fastNoThinking !== false)
      const [expanded, setExpanded] = React.useState({})
      const [filter, setFilter] = React.useState('all')
      const [probe, setProbe] = React.useState(null)
      const [probing, setProbing] = React.useState(false)
      const [localConfig, setLocalConfig] = React.useState(null)
      React.useEffect(() => {
        setRoles(state.config.roles)
        setConcurrency(state.config.concurrency || 2)
        setFastNoThinking(state.config.fastNoThinking !== false)
      }, [state.revision])
      // 进入页面时读取本机模型运行配置
      React.useEffect(() => { void loadLocalConfig() }, [])

      // 按 provider 分组模型
      const grouped = models.reduce((map, model) => {
        const bucket = map[model.provider] || (map[model.provider] = [])
        bucket.push(model)
        return map
      }, {})
      // 本机（Bionic）模型排最前，其后是各云端通道
      const providerOrder = Object.keys(grouped).sort((a, b) => {
        if (a === LOCAL_PROVIDER_ID) return -1
        if (b === LOCAL_PROVIDER_ID) return 1
        return a.localeCompare(b)
      })
      const localModels = grouped[LOCAL_PROVIDER_ID] ?? []
      const hasLocal = localModels.length > 0

      const update = (roleId, patch) => setRoles(current => ({ ...current, [roleId]: { ...current[roleId], ...patch } }))
      const toggleSkill = (roleId, skillName) => update(roleId, {
        skills: (roles[roleId].skills || []).includes(skillName)
          ? roles[roleId].skills.filter(name => name !== skillName)
          : [...(roles[roleId].skills || []), skillName],
      })

      // 批量设置：全部指向本机 Bionic
      const applyLocalToAll = () => {
        const pick = localModels[0]
        if (pick === undefined) {
          notify('未检测到本机 Bionic 模型通道，请先在 Bionic 中加载模型', true)
          return
        }
        setRoles(current => Object.fromEntries(Object.entries(current).map(([roleId, role]) => [
          roleId, { ...role, provider: LOCAL_PROVIDER_ID, model: pick.id },
        ])))
        notify('已把全部省部切到本机模型（保存后生效）')
      }
      // 批量设置：跟随宿主默认
      const applyFollowDefault = () => {
        setRoles(current => Object.fromEntries(Object.entries(current).map(([roleId, role]) => [
          roleId, { ...role, provider: '', model: '' },
        ])))
      }

      // 读取本机模型的运行配置（上下文、并行度）
      const loadLocalConfig = async () => {
        try {
          const payload = await api('/models/local-config')
          setLocalConfig(payload.instances ?? [])
        } catch { setLocalConfig([]) }
      }

      // 优化本机模型：按 8K 上下文重新加载，释放内存压力、提升并行度
      const optimizeLocal = async () => {
        setProbing(true)
        try {
          const payload = await api('/models/optimize', { contextLength: 8192 })
          const outcome = payload.result ?? {}
          const okRows = (outcome.results ?? []).filter(row => row.ok)
          const changedRows = (outcome.results ?? []).filter(row => row.changed)
          if (okRows.length > 0) {
            notify(changedRows.length > 0
              ? `已优化 ${changedRows.length} 个本机模型（上下文 8192，并行度提升）`
              : '本机模型运行配置已是推荐值')
          } else {
            notify(outcome.reason ?? '优化失败，请检查 Bionic 是否运行', true)
          }
          await loadLocalConfig()
          await probeLocal()
        } catch (error) {
          notify(error.message, true)
        } finally { setProbing(false) }
      }

      // 探测 + 一键应用：确保指向的模型确实能推理
      const probeAndApply = async () => {
        setProbing(true)
        try {
          const payload = await api('/models/probe-and-apply', { provider: LOCAL_PROVIDER_ID })
          const data = payload.result ?? {}
          const results = data.results ?? []
          const available = new Set(results.filter(row => row.ok).map(row => row.model))
          setProbe({ results, available })
          if (data.applied) {
            notify(`已实测并把全部省部切到本机模型：${data.model}`)
            await onSave({ roles: Object.fromEntries(Object.entries(roles).map(([roleId, role]) => [
              roleId, { ...role, provider: LOCAL_PROVIDER_ID, model: data.model },
            ])), concurrency, fastNoThinking })
          } else {
            notify(data.reason ?? '本机没有可用模型', true)
          }
        } catch (error) {
          notify(error.message, true)
        } finally { setProbing(false) }
      }

      // 探测本机模型是否真的能推理（LM Studio 里模型可能 not-loaded）
      const probeLocal = async () => {
        setProbing(true)
        try {
          // force=1 跳过缓存，用户显式点击时必须拿最新结果
          const payload = await api('/models/probe?force=1', { provider: LOCAL_PROVIDER_ID })
          const results = payload.results ?? []
          const available = new Set(payload.available ?? [])
          setProbe({ results, available })
          if (available.size > 0) {
            notify(`本机可用模型：${[...available].join('、')}`)
          } else {
            notify('本机 Bionic 没有可用模型，请检查 Bionic 是否已加载并能推理', true)
          }
        } catch (error) {
          notify(error.message, true)
        } finally { setProbing(false) }
      }

      const roleList = Object.entries(ROLE_NAMES).filter(([roleId]) => {
        if (filter === 'all') return true
        if (filter === 'local') return (roles[roleId]?.provider || '') === LOCAL_PROVIDER_ID
        if (filter === 'cloud') return (roles[roleId]?.provider || '') !== LOCAL_PROVIDER_ID
        return true
      })
      const localCount = Object.values(roles).filter(role => role?.provider === LOCAL_PROVIDER_ID).length

      return h('div', null,
        // ===== 全局配置条 =====
        h('div', { className: 'sh-panel', style: { marginBottom: '14px' } },
          h('div', { style: { display: 'flex', alignItems: 'flex-start', gap: '16px', flexWrap: 'wrap', marginBottom: '12px' } },
            h('div', { style: { flex: 1, minWidth: '260px' } },
              h('h2', { style: { marginBottom: '2px' } }, '各省部 · 模型与技能配置'),
              h('div', { className: 'sh-muted' }, '每个省部可独立指定本机或云端模型、角色提示词与技能。配置保存后对新派单与新会话生效。'),
            ),
            h('div', { className: 'sh-kb-tree', style: { padding: '10px 12px', minWidth: '230px' } },
              h('div', { className: 'sh-label', style: { marginBottom: '6px' } }, '当前分布'),
              h('div', { style: { fontSize: '12px', color: 'var(--qc-text2)' } },
                `本机推理：${localCount} / ${Object.keys(roles).length} 个省部`,
              ),
              h('div', { className: 'sh-muted', style: { fontSize: '11px', marginTop: '4px' } },
                hasLocal
                  ? `本机 Bionic 可见模型 ${localModels.length} 个${probe !== null ? `，实测可用 ${probe.available.size} 个` : '（未实测）'}`
                  : '⚠ 未检测到本机 Bionic 通道',
              ),
              h('div', { className: 'sh-muted', style: { fontSize: '11px', marginTop: '4px' } },
                '本机模型约 0.25 秒/token，且推理模型会先花大量 token 思考。若推理很慢，先点「⚡ 优化本机模型」把上下文降到 8K，可显著提速。本机不可用时快速模式会自动回落到云端通道。'),
              localConfig !== null && localConfig.length > 0 ? h('div', { className: 'sh-muted', style: { fontSize: '11px', marginTop: '4px' } },
                '当前运行配置：' + localConfig.map(row => `${row.model} 上下文 ${row.contextLength} / 并行 ${row.parallel}`).join('；'),
              ) : null,
              probe !== null && probe.available.size === 0 ? h('div', { className: 'sh-muted', style: { fontSize: '11px', marginTop: '4px', color: '#ff9c8a' } },
                '本机模型当前不可推理：可能是模型未加载或内存不足。可改用云端通道，或在 Bionic 中加载更小的文本模型。',
              ) : null,
            ),
          ),
          h('div', { style: { display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' } },
            h('button', {
              className: 'sh-btn', onClick: () => void probeAndApply(), disabled: probing || !hasLocal,
              title: '先实测本机 Bionic 哪些模型真能推理，再把所有省部切到可用模型',
            }, '⚡ 全部用本机模型（先探测）'),
            h('button', {
              className: 'sh-btn', onClick: () => void probeLocal(), disabled: probing || !hasLocal,
              title: '实测本机 Bionic 各模型是否真的能推理（模型未加载时能提前发现）',
            }, probing ? '探测中…' : '🔍 探测本机模型'),
            h('button', {
              className: 'sh-btn', onClick: () => void optimizeLocal(), disabled: probing || !hasLocal,
              title: '按 8K 上下文重新加载本机模型：释放内存占用、避免请求排队，推理可从分钟级降到秒级',
            }, '⚡ 优化本机模型'),
            h('button', { className: 'sh-btn', onClick: applyFollowDefault, title: '清空各省部的 provider/model，跟随宿主默认路由' }, '↩ 跟随宿主默认'),
            h('label', { className: 'sh-label', title: '快速模式关闭模型推理，并优先使用低延迟模型' },
              h('input', { type: 'checkbox', checked: fastNoThinking, onChange: e => setFastNoThinking(e.target.checked) }), ' 快速模式关闭思考',
            ),
            h('label', { className: 'sh-label', title: '同时执行的省部会话上限' },
              ' 并发数 ',
              h('input', { className: 'sh-input', style: { width: '64px', marginLeft: '6px' }, type: 'number', min: 1, max: 8, value: concurrency, onChange: e => setConcurrency(Number(e.target.value) || 1) }),
            ),
            h('button', {
              className: 'sh-btn primary',
              onClick: async () => { await onSave({ roles, concurrency, fastNoThinking }); setSaved(true); window.setTimeout(() => setSaved(false), 2600) },
            }, saved ? '✓ 已保存' : '保存配置'),
          ),
        ),

        // ===== 过滤条 =====
        h('div', { className: 'sh-filters', style: { marginBottom: '12px' } },
          h('button', { className: 'sh-btn', 'data-on': filter === 'all' ? '1' : '0', onClick: () => setFilter('all') }, `全部（${Object.keys(ROLE_NAMES).length}）`),
          h('button', { className: 'sh-btn', 'data-on': filter === 'local' ? '1' : '0', onClick: () => setFilter('local') }, `本机推理（${localCount}）`),
          h('button', { className: 'sh-btn', 'data-on': filter === 'cloud' ? '1' : '0', onClick: () => setFilter('cloud') }, `云端/远程（${Object.keys(roles).length - localCount}）`),
        ),

        // ===== 角色卡片 =====
        h('div', { className: 'sh-role-grid' }, roleList.map(([roleId, label]) => {
          const config = roles[roleId] || {}
          const profile = ROLE_PROFILES[roleId] ?? { tier: '—', scope: '', domains: [], advice: '' }
          const meta = providerMeta(config.provider)
          const isLocal = (config.provider || '') === LOCAL_PROVIDER_ID
          const isOpen = expanded[roleId] === true
          const modelOptions = Object.entries(grouped).flatMap(([provider, list]) => list.map(model => ({
            value: `${provider}::${model.id}`,
            label: `${model.name || model.id}`,
            provider,
            local: provider === LOCAL_PROVIDER_ID,
          })))
          const selectedValue = config.model ? `${config.provider || models.find(m => m.id === config.model)?.provider || ''}::${config.model}` : ''
          return h('div', { className: 'sh-role', key: roleId },
            // 头部：名称、层级、启用开关、当前路由徽标
            h('div', { className: 'sh-role-head' },
              h('div', null,
                h('h3', null,
                  h('span', { style: { color: '#a07aff', fontSize: '20px', marginRight: '8px' } }, ROLE_ICONS[roleId] || '◆'),
                  label,
                  h('span', { className: 'sh-chip', style: { marginLeft: '8px' } }, profile.tier),
                ),
                h('div', { className: 'sh-muted', style: { marginTop: '3px' } }, profile.scope),
              ),
              h('label', { className: 'sh-label' }, h('input', { type: 'checkbox', checked: config.enabled !== false, onChange: e => update(roleId, { enabled: e.target.checked }) }), ' 启用'),
            ),
            // 路由徽标：明确本机 vs 云端
            h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', margin: '8px 0 10px' } },
              h('span', {
                className: 'sh-chip',
                style: isLocal
                  ? { color: '#8fd6a4', borderColor: '#3f7d51', background: '#123020' }
                  : { color: '#f0b088', borderColor: '#9c5533', background: '#35200f' },
                title: meta.hint,
              }, isLocal ? '🏠 本机推理' : '☁ 云端/远程'),
              config.model ? h('span', { className: 'sh-chip', title: '当前模型' }, config.model) : h('span', { className: 'sh-chip' }, '跟随宿主默认'),
              config.enabled === false ? h('span', { className: 'sh-chip', style: { color: '#ff9c8a', borderColor: '#9c4436' } }, '已停用') : null,
            ),
            // 模型选择
            h('div', { className: 'sh-grid' },
              h(Field, { label: '提供方' }, h(Select, {
                value: config.provider || '',
                onChange: v => update(roleId, { provider: v, model: '' }),
              },
                h('option', { value: '' }, '跟随宿主默认'),
                providerOrder.map(provider => h('option', { key: provider, value: provider },
                  `${providerMeta(provider).label}${provider === LOCAL_PROVIDER_ID ? ' 🏠' : ' ☁'}`)),
              )),
              h(Field, { label: '模型' }, h(Select, {
                value: selectedValue,
                onChange: v => {
                  if (!v) return update(roleId, { model: '' })
                  const split = v.indexOf('::')
                  update(roleId, { provider: v.slice(0, split), model: v.slice(split + 2) })
                },
              },
                h('option', { value: '' }, '跟随默认模型'),
                modelOptions.map(option => {
                  const probed = option.local && probe !== null
                    ? (probe.available.has(option.value.split('::')[1]) ? ' ✓可用' : ' ⚠不可用')
                    : ''
                  return h('option', { key: option.value, value: option.value },
                    `${option.local ? '🏠' : '☁'} ${option.label}${probed}`)
                }),
              )),
            ),
            h('div', { className: 'sh-muted', style: { fontSize: '11px', marginTop: '-4px', marginBottom: '8px' } },
              `🏠 本机 = 离线推理，数据不出本机；☁ 云端 = 数据离开本机并消耗额度。当前：${meta.label}`),
            probe !== null ? h('div', { className: 'sh-role-detail', style: { marginTop: '0', marginBottom: '10px' } },
              h('div', { className: 'sh-label' }, '本机模型探测结果'),
              h('div', { className: 'sh-list' }, probe.results.map(row => h('div', { className: 'sh-item', key: row.model, style: { padding: '8px 10px' } },
                h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '8px' } },
                  h('span', null, row.model),
                  h('span', {
                    className: 'sh-chip',
                    style: row.ok
                      ? { color: '#8fd6a4', borderColor: '#3f7d51', background: '#123020' }
                      : { color: '#ff9c8a', borderColor: '#9c4436', background: '#351511' },
                  }, row.ok ? `✓ 可用（${row.ms}ms）` : '✕ 不可用'),
                ),
                row.ok ? null : h('div', { className: 'sh-muted', style: { fontSize: '11px', marginTop: '3px' } }, row.reason ?? ''),
              ))),
            ) : null,
            // 展开详情
            h('button', {
              className: 'sh-btn', style: { marginBottom: '8px' },
              onClick: () => setExpanded(current => ({ ...current, [roleId]: !isOpen })),
            }, isOpen ? '收起详情 ▲' : '展开详情 ▼'),
            isOpen ? h('div', { className: 'sh-role-detail' },
              h('div', { className: 'sh-label' }, '职责范围'),
              h('div', { className: 'sh-pre', style: { maxHeight: 'none' } }, profile.scope),
              h('div', { className: 'sh-label', style: { marginTop: '8px' } }, '擅长领域'),
              h('div', { className: 'sh-skill-grid' }, profile.domains.map(domain => h('span', { className: 'sh-chip', key: domain }, domain))),
              h('div', { className: 'sh-label', style: { marginTop: '8px' } }, '建议派单场景'),
              h('div', { className: 'sh-muted' }, profile.advice),
              h('div', { className: 'sh-label', style: { marginTop: '10px' } }, '角色提示词（覆盖默认职责描述）'),
              h(Area, { value: config.prompt || '', onChange: v => update(roleId, { prompt: v }), rows: 6, placeholder: '留空则使用该角色的默认职责提示词' }),
              h('div', { className: 'sh-label', style: { marginTop: '10px' } }, `技能（已选 ${(config.skills || []).length} 项）`),
              h('div', { className: 'sh-skill-grid' }, skills.map(skill => {
                const selected = (config.skills || []).includes(skill.name)
                return h('label', { key: skill.name, className: 'sh-skill', title: skill.description || '' },
                  h('input', { type: 'checkbox', checked: selected, onChange: () => toggleSkill(roleId, skill.name) }),
                  skill.name,
                )
              })),
            ) : null,
            // 未展开时也显示技能摘要
            !isOpen ? h('div', null,
              h('div', { className: 'sh-label' }, '技能'),
              h('div', { className: 'sh-skill-grid' }, (config.skills || []).map(name => h('span', { className: 'sh-chip', key: name }, name))),
            ) : null,
          )
        })),
      )
    }

    function TaskDrawer({ task, project, onClose, onChanged, notify }) {
      React.useEffect(() => {
        const onKey = event => { if (event.key === 'Escape') onClose() }
        document.addEventListener('keydown', onKey)
        return () => document.removeEventListener('keydown', onKey)
      }, [onClose])
      const [result, setResult] = React.useState(task.result || '')
      const [deliverable, setDeliverable] = React.useState({ title: '', kind: 'document', content: '' })
      const [pendingFiles, setPendingFiles] = React.useState([])
      const [comment, setComment] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const act = async fn => { setBusy(true); try { await fn(); await onChanged(); } catch (error) { notify(error.message, true) } finally { setBusy(false) } }
      const removeDeliverableFile = (deliverable, file, fileIndex) => act(async () => {
        if (file.path) await api('/attachment/delete', { relativePath: file.path })
        await api('/task/deliverable/remove-file', {
          id: task.id, deliverableId: deliverable.id, filePath: file.path, fileIndex,
        })
        notify('附件已删除')
      })
      const addDeliverable = () => act(async () => {
        const uploaded = []
        for (const file of pendingFiles) {
          const saved = await uploadFile(file, 'deliverable', task.id)
          uploaded.push({ name: saved.name, path: saved.relativePath, mime: saved.mime, size: saved.size })
        }
        await api('/task/deliverable', { id: task.id, ...deliverable, files: uploaded })
        setDeliverable({ title: '', kind: 'document', content: '' })
        setPendingFiles([])
      })
      const submitReview = () => act(async () => { await api('/task/update', { id: task.id, status: 'review', result }) })
      const accept = () => act(async () => { await api('/task/update', { id: task.id, status: 'done' }) })
      const dispatch = () => act(async () => { await api('/task/dispatch', { id: task.id, department: task.department }) })
      return h('div', { className: 'sh-drawer', role: 'dialog', 'aria-modal': 'true', 'aria-label': task.title, onMouseDown: e => { if (e.target === e.currentTarget) onClose() } },
        h('div', { className: 'sh-drawer-panel' },
          h('div', { className: 'sh-drawer-head' }, h('div', null, h('div', { className: 'sh-card-id' }, `JJC-${task.id.replace(/^task-/, '').slice(0, 8).toUpperCase()}`), h('h2', { style: { margin: '4px 0', fontSize: '22px' } }, task.title), h('div', { className: 'sh-sub' }, `${project?.title || ''} · ${ROLE_NAMES[task.department] || task.department}`)), h('button', { className: 'sh-btn', onClick: onClose, 'aria-label': '关闭' }, '×')),
          h('div', { className: 'sh-stage-banner' }, h('span', { className: 'icon' }, ROLE_ICONS[task.department] || '▤'), h('div', null, h('div', { className: 'name' }, ROLE_NAMES[task.department] || task.department), h('div', { className: 'action' }, `当前阶段：${STATUS_LABELS[task.status]} · ${project?.title || ''}`)), h('span', { className: 'sh-chip', style: { marginLeft: 'auto' } }, task.dispatch?.state === 'running' ? '● 执行中' : '● 台账已同步')),
          h(Pipeline, { task, full: true }),
          h('div',{className:'sh-actions'},
            h('button',{className:'sh-btn',disabled:busy || !project || project.review?.status!=='approved' || ['review','done'].includes(task.status) || !!task.blocked,
              onClick:()=>act(async()=>{
                if(task.dispatch?.edictId && !window.confirm('重新转办后旧奏折保留历史，不能再回写。继续吗？')) return
                await api('/libu/from-task',{taskId:task.id})
                notify('已创建奏折，请到编码编排确认执行')
              })},'转编码编排'),
            h('span',{className:'sh-muted'},project?.review?.status!=='approved'?'项目准奏后可转办':(task.edictHistory||[]).join(' → '))),
          h('div', { className: 'sh-grid' },
            h('div', { className: 'sh-panel' }, h('h2', null, '任务说明'), h('div', { className: 'sh-pre' }, task.description || '暂无说明'), h('h3', { style: { fontSize: '13px' } }, '验收标准'), h('div', { className: 'sh-pre' }, task.acceptance || '暂无')),
            h('div', { className: 'sh-panel' }, h('h2', null, '执行与回奏'), h(Field, { label: '结果说明' }, h(Area, { value: result, onChange: setResult })), h('div', { className: 'sh-actions' }, h('button', { className: 'sh-btn', disabled: busy || task.status === 'done', onClick: dispatch }, '派给' + (ROLE_NAMES[task.department] || '承办部')), h('button', { className: 'sh-btn primary', disabled: busy || task.status === 'done', onClick: submitReview }, '提交回奏'), task.status === 'review' ? h('button', { className: 'sh-btn primary', disabled: busy, onClick: accept }, '验收通过') : null)),
          ),
          h('div', { className: 'sh-panel full', style: { marginTop: '14px' } }, h('h2', null, '交付物'), (task.deliverables || []).length === 0 ? h('div', { className: 'sh-muted' }, '暂无交付物') : h('div', { className: 'sh-list' }, task.deliverables.map(item => h('div', { className: 'sh-item', key: item.id }, h('h3', null, item.title), item.content || item.ref ? h('div', { className: 'sh-pre' }, item.content || item.ref) : null, h(FileChips, { files: item.files, onRemove: (file, fileIndex) => removeDeliverableFile(item, file, fileIndex) }))))),
          h('div', { className: 'sh-panel full', style: { marginTop: '14px' } },
            h('h2', null, '登记新交付物'),
            h('div', { className: 'sh-grid' },
              h(Field, { label: '标题' }, h(Text, { value: deliverable.title, onChange: v => setDeliverable(c => ({ ...c, title: v })) })),
              h(Field, { label: '类型' }, h(Select, { value: deliverable.kind, onChange: v => setDeliverable(c => ({ ...c, kind: v })) }, DELIVERABLE_KINDS.map(v => h('option', { key: v, value: v }, v)))),
              h('div', { style: { gridColumn: '1/-1' } },
                h(Field, { label: '正文 / 证据' }, h(Area, { value: deliverable.content, onChange: v => setDeliverable(c => ({ ...c, content: v })), rows: 5 })),
                h('div', { style: { marginTop: '10px' } },
                  h('div', { className: 'sh-label', style: { marginBottom: '6px' } }, '附件'),
                  h(FileUpload, { disabled: busy, onPick: files => setPendingFiles(current => [...current, ...files]) }),
                  pendingFiles.length > 0
                    ? h('div', { className: 'sh-list', style: { marginTop: '8px' } }, pendingFiles.map((file, index) => h('span', { className: 'sh-file-chip', key: `${file.name}-${index}` },
                      h('span', null, '📄'),
                      h('span', null, file.name),
                      h('span', { className: 'sh-muted' }, `${Math.max(1, Math.round(file.size / 1024))}KB`),
                      h('button', { className: 'sh-btn', style: { padding: '1px 6px' }, onClick: () => setPendingFiles(current => current.filter((_, i) => i !== index)) }, '×'),
                    )))
                    : null,
                ),
              ),
            ),
            h('button', { className: 'sh-btn', disabled: busy || deliverable.title.trim().length < 2, onClick: addDeliverable }, '登记交付物'),
          ),
          h('div', { className: 'sh-panel full', style: { marginTop: '14px' } }, h('h2', null, '讨论与证据'), h('div', { className: 'sh-list' }, (task.comments || []).map(item => h('div', { className: 'sh-item', key: item.id }, h('h3', null, item.author), h('div', null, item.body)))), h('div', { style: { display: 'flex', gap: '8px', marginTop: '10px' } }, h('div', { style: { flex: 1 } }, h(Text, { value: comment, onChange: setComment, placeholder: '留下评论或待确认事项' })), h('button', { className: 'sh-btn', disabled: busy, onClick: () => act(async () => { await api('/task/comment', { id: task.id, body: comment, author: '项目经理' }); setComment('') }) }, '评论'))),
          h('div', { className: 'sh-panel full', style: { marginTop: '14px' } }, h('h2', null, `流转日志（${(task.history || []).length} 条）`), h('div', { className: 'sh-timeline' }, (task.history || []).map((item, index) => h('div', { className: 'sh-timeline-item', key: `${item.at}-${index}` }, h('div', { className: 'sh-timeline-time' }, new Date(item.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })), h('span', { className: 'sh-timeline-dot' }), h('div', { className: 'sh-timeline-content' }, h('div', { className: 'who' }, `${item.by} → ${STATUS_LABELS[item.status] || item.status}`), h('div', { className: 'note' }, item.note)))))), 
        ))
    }

    /** 双引擎切换栏：项目治理 (Engine A) / 编码编排 (Engine B) */
    function EngineSwitch({ engine, onSelect }) {
      const items = [
        { id: 'A', icon: '🏛️', label: '项目治理', gloss: 'PMP 章程 · 派单 · 验收 · 风险' },
        { id: 'B', icon: '⚔️', label: '编码编排', gloss: '丞相府 · 跨工具互审 · 隔离分支 · 国库' },
      ]
      return h('div', { className: 'sh-engine-switch', role: 'tablist', 'aria-label': '引擎切换' },
        items.map(item => h('button', {
          key: item.id,
          type: 'button',
          role: 'tab',
          className: `sh-engine-item${engine === item.id ? ' is-active' : ''}`,
          'aria-selected': engine === item.id ? 'true' : 'false',
          title: item.gloss,
          onClick: () => onSelect(item.id),
        },
          h('span', { className: 'sh-engine-icon' }, item.icon),
          h('span', { className: 'sh-engine-label' }, item.label),
        )),
      )
    }

    /** 编码编排视图：丞相府候旨队列 + 工具目录 + 国库概览 */
    function OrchestrationView({ state, projectId, notify, onReload }) {
      const [busy, setBusy] = React.useState(false)
      const [edicts, setEdicts] = React.useState([])
      const [treasury, setTreasury] = React.useState(null)
      const [catalog, setCatalog] = React.useState([])
      const [samples, setSamples] = React.useState([])
      const [activeSample, setActiveSample] = React.useState(null)

      const [failure,setFailure] = React.useState('')
      const [loading,setLoading] = React.useState(true)
      const [execution,setExecution] = React.useState({models:[]})
      const [model,setModel] = React.useState('')
      const [kind,setKind] = React.useState('code')
      const [brief,setBrief] = React.useState('')
      const [criteria,setCriteria] = React.useState('')
      const [mode,setMode] = React.useState('standard')
      const [filter,setFilter] = React.useState('全部')
      const load = React.useCallback(async () => {
        try {
          const [a,b,c,d,e] = await Promise.all([api('/libu/edicts?projectId='+encodeURIComponent(projectId||'')),api('/libu/treasury'),api('/libu/catalog'),api('/libu/samples'),api('/libu/execution')])
          if (![a.edicts,c.catalog,d.samples,e.models].every(Array.isArray)) throw new Error('返回数据不完整')
          setEdicts(a.edicts); setTreasury(b); setCatalog(c.catalog); setSamples(d.samples); setExecution(e)
          setModel(old=>e.models.includes(old)?old:e.models[0]||'')
          setFailure('')
        } catch(error) { setFailure(/403|401|forbidden/.test(error.message)?'无权访问，请检查宿主登录状态':error.message) }
        finally { setLoading(false) }
      }, [projectId])
      React.useEffect(()=>{
        void load()
        const timer=window.setInterval(load,5000)
        return ()=>window.clearInterval(timer)
      },[load])

      const totals = treasury?.totals || {}
      const needsYou = edicts.filter(item => item.status === 'awaiting-input' || item.status === 'awaiting-approval')
      const running = edicts.filter(item => item.status === 'running')
      const queued = edicts.filter(item => item.status === 'queued')

      const StatCard = ({ label, value, variant }) => h('div', { className: `sh-stat-card${variant ? ` is-${variant}` : ''}` },
        h('b', null, value),
        h('span', null, label),
      )

      const action = async (route,body,success) => {
        setBusy(true)
        try {
          const res=await api('/libu/'+route,body)
          notify(res.edict?.note || success)
          await onReload()
        } catch(error) { notify(error.message,true) }
        finally { setBusy(false); await load() }
      }
      if (loading) return h('div',{role:'status'},'正在读取编排数据…')
      if (failure) return h('div',{className:'sh-panel',role:'alert'},'加载失败 · '+failure,h('button',{className:'sh-btn',onClick:load},'重试'))
      const start=item=>{
        if(window.confirm('确认使用本机 Bionic 模型 '+model+'？仅在 '+execution.root+' 下新建空白隔离目录，允许读取和写入文件，不执行命令、不合并、不切换云端。耗时和资源成本未知。')) {
          void action('run',{edictId:item.id,confirm:true,model},'执行结束，请查看复核意见')
        }
      }
      const decide=(item,decision)=>{
        const note=window.prompt('请填写裁决理由')
        if(note) void action('decision',{edictId:item.id,note,decision},'已记录裁决')
      }
      const runSample = async (sample) => {
        setBusy(true)
        try {
          const payload = await api('/libu/sample', { sampleId: sample.id })
          setActiveSample(sample.id)
          await load()
          notify(`已入队，尚未执行：${sample.name}（${payload.edict.id}）`)
        } catch (error) {
          notify(error.message, true)
        } finally {
          setBusy(false)
        }
      }

      const SampleCard = ({ sample }) => h('div', { className: `sh-sample-card${activeSample === sample.id ? ' is-active' : ''}` },
        h('div', { className: 'sh-sample-head' },
          h('span', { className: 'sh-sample-icon' }, sample.icon),
          h('div', null,
            h('div', { className: 'sh-sample-name' }, sample.name),
            h('div', { className: 'sh-sample-cat' }, `${sample.category} · ${sample.mode === 'express' ? '急递' : '常朝'}`),
          ),
          h('button', {
            className: 'sh-btn primary',
            disabled: busy,
            onClick: () => void runSample(sample),
          }, '一键下旨'),
          h('button',{className:'sh-btn',onClick:()=>{if((brief||criteria)&&!window.confirm('替换当前草稿？'))return;setBrief(sample.brief);setCriteria(sample.criteria);setMode(sample.mode)}},'填入上方草稿'),
        ),
        h('div', { className: 'sh-sample-brief' }, sample.brief),
        h('div', { className: 'sh-sample-steps' },
          (sample.steps || []).map((step, index) => h('div', { className: 'sh-sample-step', key: `${step.role}-${index}` },
            h('span', { className: 'sh-sample-step-role' }, step.label),
            h('span', { className: 'sh-sample-step-detail' }, step.detail || ''),
          )),
        ),
        h('div', { className: 'sh-sample-expected' },
          h('b', null, '预期产出：'), sample.expected || '—',
        ),
        h('div', { className: 'sh-sample-note' }, '样例预期仅供参考。当前仅可生成隔离文件，不连接真实仓库。'),
      )

      return h('div', { className: 'sh-orchestration' },
        h('div', { className: 'sh-metrics' },
          h(StatCard, { label: '在朝', value: running.length, variant: running.length ? 'warn' : '' }),
          h(StatCard, { label: '候旨', value: queued.length }),
          h(StatCard, { label: '待你处理', value: needsYou.length, variant: needsYou.length ? 'seal' : '' }),
          h(StatCard, { label: '累计 Token', value: totals.input ? `${Math.round((totals.input + totals.output) / 1000)}K` : '—' }),
          h(StatCard, { label: '累计成本', value: totals.costUsd ? `$${totals.costUsd.toFixed(2)}` : '—' }),
        ),
        h('section',{className:'sh-panel'},
          h('h2',null,'临朝 · 新建独立任务'),
          h('div',{className:'sh-actions',style:{flexWrap:'wrap'}},['软件开发','产品设计','项目管理','研究分析','方案编制','办公协作','数据分析'].map((title,i)=>h('button',{key:title,className:'sh-btn',onClick:()=>{
            if((brief||criteria)&&!window.confirm('替换当前草稿？')) return
            setBrief(title+' · 请根据以下材料生成'+['实现方案与测试清单','产品需求文档','阶段计划与风险登记表','研究报告','建设方案','会议纪要','数据分析报告'][i]+'，缺失信息列为待确认。材料如下\n')
            setCriteria(['包含输入输出、异常、测试预期，区分实测与计划','覆盖用户、流程、权限、验收和异常','列出目标、任务、负责人、日期、依赖和风险','逐项注明来源、日期和不确定性','列范围、实施路径、成本、责任和验收','分清结论、分歧、责任人、时限和待确认事项','列口径、单位、缺失值、计算过程和局限'][i])
          }},title))),
          h(Field,{label:'任务与输入材料'},h(Area,{value:brief,onChange:setBrief})),
          h(Field,{label:'验收标准'},h(Area,{value:criteria,onChange:setCriteria})),
          h('div',{className:'sh-muted'},model?'本机 Bionic · 空目录 · 文件读写 · 不运行命令':'无可用本机模型。可以创建任务，暂不能执行。'),
          h('div',{className:'sh-actions',style:{flexWrap:'wrap'}},
            h('select',{'aria-label':'执行模式',value:mode,onChange:e=>setMode(e.target.value)},h('option',{value:'standard'},'常朝 · 拟制与审议'),h('option',{value:'express'},'急递 · 直接生成成果')),
            h('select',{'aria-label':'本机模型',value:model,onChange:e=>setModel(e.target.value)},execution.models.map(m=>h('option',{key:m,value:m},m))),
            h('select',{'aria-label':'登记类型',value:kind,onChange:e=>setKind(e.target.value)},['code','test','document','report'].map((k,i)=>h('option',{key:k,value:k},['代码','测试','文档','报告'][i]))),
            h('button',{className:'sh-btn primary',disabled:busy||!brief.trim()||!criteria.trim(),onClick:()=>action('edict',{brief,criteria,mode},'已创建，待确认执行')},'仅创建任务'))),
        h('div',{className:'sh-actions'},['全部','御案','朝堂'].map((v,i)=>h('button',{key:v,className:'sh-btn'+(filter===v?' primary':''),onClick:()=>setFilter(v)},['全部任务','御案 · 待处理','朝堂 · 执行中'][i]))),
        samples.length > 0 ? h('div', { className: 'sh-panel' },
          h('div', { className: 'sh-card-h' },
            h('h2', null, '起手式 · 测试样例'),
            h('div', { className: 'sh-muted' }, '样例展示预期流程。仅创建待办，不会修改原仓库或自动合并。'),
          ),
          h('div', { className: 'sh-sample-grid' },
            samples.map(sample => h(SampleCard, { key: sample.id, sample })),
          ),
        ) : null,
        h('div', { className: 'sh-grid' },
          h('div', { className: 'sh-panel' },
            h('h2', null, '丞相府 · 候旨队列'),
            h('div', { className: 'sh-muted', style: { marginBottom: '10px' } }, '创建不调用模型。执行、重试和复核会使用本机算力。'),
            edicts.length === 0
              ? h(Empty, { text: '暂无奏折。可从工作包转办或创建任务。' })
              : h('div', { className: 'sh-list' }, edicts.filter(item=>filter==='全部'||(filter==='御案'?['review','failed','awaiting-approval','interrupted'].includes(item.status):item.status==='running')).map(item => h('div', { key: item.id, className: 'sh-item' },
                  h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '10px' } },
                    h('h3', null, item.brief || item.title || item.id),
                    h('span', { className: `sh-chip${item.status === 'running' ? ' warn' : ''}` }, ({queued:'待执行',running:'执行中',interrupted:'中断',stopped:'已停止',failed:'失败',review:'待整改','awaiting-approval':'待裁决',done:'已签收'})[item.status] || item.status),
                  ),
                  h('div', { className: 'sh-muted' }, `${item.mode || 'standard'} · ${item.priority === 2 ? '急件' : item.priority === 0 ? '不急' : '平常'} · ${new Date(item.createdAt || Date.now()).toLocaleString()}`),
                  item.sourceTaskId
                    ? h('div', { className: 'sh-muted' }, `↩ 来自工作包 ${item.sourceTaskId}`)
                    : null,
                  h('div',{className:'sh-pre'},item.criteria, '\n',item.note, '\n',item.recheck?.issues?.join('；')),
                  item.workspace && h('div',{className:'sh-muted',style:{overflowWrap:'anywhere'}},item.workspace),
                  (item.steps||[]).map(s=>h('details',{key:s.seq},h('summary',null,s.seq+' · '+s.title+' · '+({done:'完成',failed:'失败',running:'执行中',blocked:'前置失败',pending:'等待'}[s.status]||s.status)),h('div',{className:'sh-pre'},s.deliverable,'\n',s.summary))),
                  h('div',{className:'sh-sample-actions',style:{flexWrap:'wrap'}},
                    ['queued','review','failed','interrupted','stopped'].includes(item.status) && h('button',{className:'sh-btn primary',disabled:busy||!model,onClick:()=>start(item)},item.status==='queued'?'确认执行':'新建隔离目录重试'),
                    item.status==='running' && ['paused','running','stopped'].map((v,i)=>h('button',{className:'sh-btn',key:v,onClick:()=>action('control',{edictId:item.id,state:v},'指令已登记')},['步骤结束后暂停','继续','步骤结束后停止'][i])),
                    item.status==='awaiting-approval' && h('button',{className:'sh-btn',disabled:busy,onClick:()=>decide(item,'reject')},'退回整改'),
                    item.status==='awaiting-approval' && !item.sourceTaskId && h('button',{className:'sh-btn',disabled:busy,onClick:()=>decide(item,'accept')},'人工签收'),
                    item.status==='awaiting-approval' && item.sourceTaskId && h('button',{className:'sh-btn',disabled:busy||!state.tasks.some(t=>t.projectId===projectId&&t.dispatch?.edictId===item.id&&!t.deliverables?.some(d=>d.edictId===item.id)),onClick:()=>action('to-deliverable',{edictId:item.id,taskId:item.sourceTaskId,kind},'已登记，请回原工作包提交验收')},'登记到原工作包'),
                  ),
                ))),
          ),
          h('div', { className: 'sh-panel' },
            h('h2', null, '群臣市场'),
            h('div', { className: 'sh-muted', style: { marginBottom: '10px' } }, '可接入的 AI 工具：安装、登录后即可排岗。'),
            catalog.length === 0
              ? h(Empty, { text: '工具目录为空。可在本机安装 Claude Code、Codex、Gemini CLI 等。' })
              : h('div', { className: 'sh-list' }, catalog.map(item => h('div', { key: item.id, className: 'sh-item' },
                  h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '10px' } },
                    h('h3', null, item.name),
                    h('span', { className: 'sh-chip' }, item.vendor || ''),
                  ),
                  h('div', { className: 'sh-muted' }, item.desc?.zh || item.desc || ''),
                ))),
          ),
        ),
      )
    }

    function AppPage() {
      const [state, setState] = React.useState(null)
      const [pmi, setPmi] = React.useState([])
      const [theme, setTheme] = React.useState('qianqing')
      const [chatOpen, setChatOpen] = React.useState(false)
      const [models, setModels] = React.useState([])
      const [skills, setSkills] = React.useState([])
      const [tab, setTab] = React.useState('board')
      const [engine, setEngine] = React.useState(() => {
        try { return window.localStorage.getItem('sansheng-liubu:engine') === 'B' ? 'B' : 'A' } catch { return 'A' }
      })
      const [projectId, setProjectId] = React.useState('')
      const [department, setDepartment] = React.useState('')
      const [search, setSearch] = React.useState('')
      const [openTask, setOpenTask] = React.useState(null)
      const [modal, setModal] = React.useState(null)
      const [toast, setToast] = React.useState(null)
      const [busy, setBusy] = React.useState(false)

      const notify = React.useCallback((message, error = false) => { setToast({ message, error }); if (notify.timer) window.clearTimeout(notify.timer); notify.timer = window.setTimeout(() => setToast(null), 3600) }, [])
      React.useEffect(() => () => { if (notify.timer) window.clearTimeout(notify.timer) }, [])
      const reload = React.useCallback(async () => {
        const payload = await api('/state')
        setState(payload.state)
        if (Array.isArray(payload.pmi)) setPmi(payload.pmi)
        if (payload.state.config.theme !== undefined) setTheme(payload.state.config.theme)
        setOpenTask(current => current === null ? null : payload.state.tasks.find(task => task.id === current.id) || null)
        if (!projectId && payload.state.projects[0]) setProjectId(payload.state.projects[0].id)
      }, [projectId])
      React.useEffect(() => { void reload().catch(error => notify(error.message, true)); void api('/models').then(payload => setModels(payload.models)).catch(() => notify('模型列表加载失败，可稍后刷新重试', true)); void api('/skills').then(payload => setSkills(payload.skills)).catch(() => notify('技能列表加载失败，可稍后刷新重试', true)) }, [])
      React.useEffect(() => { if (openTask !== null || modal !== null) return undefined; const timer = window.setInterval(() => { void reload().catch(() => {}) }, 12000); return () => window.clearInterval(timer) }, [reload, openTask, modal])

      const run = async fn => { setBusy(true); try { await fn(); await reload() } catch (error) { notify(error.message, true) } finally { setBusy(false) } }
      if (state === null) return h('div', { 'data-sansheng': '' }, h('style', null, CSS), h('div', { className: 'sh-body' }, '正在进入三省六部…'))
      const project = state.projects.find(item => item.id === projectId) || state.projects[0] || null
      const tasks = state.tasks.filter(task => (!project || task.projectId === project.id) && (!department || task.department === department) && (!search || `${task.title} ${task.description} ${task.assignee}`.toLowerCase().includes(search.toLowerCase())))
      const health = project?.health || { healthy: 0, warning: 0, attention: 0, overdue: 0, blocked: 0, highRisks: 0, progress: 0, total: 0, done: 0 }
      const metrics = [
        ['项目健康', project ? HEALTH[project.health?.health || 'healthy']?.label || '—' : '—', project?.health?.health || 'healthy'],
        ['总体进度', `${health.progress || 0}%`, 'healthy'],
        ['在办工作包', health.open || 0, 'healthy'],
        ['逾期', health.overdue || 0, health.overdue ? 'warning' : 'healthy'],
        ['阻塞', health.blocked || 0, health.blocked ? 'error' : 'healthy'],
        ['高风险', health.highRisks || 0, health.highRisks ? 'error' : 'healthy'],
      ]

      const Board = h('div', null,
        h('div', { className: 'sh-metrics' }, metrics.map(([label, value, tone]) => h('div', { className: 'sh-metric', key: label }, h('span', { className: 'sh-label' }, label), h('b', { style: { color: tone === 'healthy' ? 'inherit' : `var(--dsw-alias-state-${tone}-primary)` } }, value)))),
        h('div', { className: 'sh-filters' },
          h(Select, { value: project?.id || '', onChange: setProjectId }, state.projects.length === 0 ? h('option', { value: '' }, '暂无项目') : state.projects.map(item => h('option', { key: item.id, value: item.id }, item.title))),
          h(Select, { value: department, onChange: setDepartment }, h('option', { value: '' }, '全部省部'), Object.entries(ROLE_NAMES).map(([value, label]) => h('option', { key: value, value }, label))),
          h('div', { style: { minWidth: '220px', flex: 1 } }, h(Text, { value: search, onChange: setSearch, placeholder: '搜索任务、负责人…' })),
          h('button', { className: 'sh-btn', disabled: !project || busy, onClick: () => setModal({ type: 'task' }) }, '＋ 工作包'),
        ),
        h('div', { className: 'sh-board' }, tasks.length === 0 ? h('div', { className: 'sh-empty', style: { gridColumn: '1/-1' } }, '暂无旨意。先登记一张工作包。') : tasks.map(task => h('button', { className: 'sh-card', key: task.id, onClick: () => setOpenTask(task) },
          h(Pipeline, { task }),
          h('div', { className: 'sh-card-id' }, `JJC-${task.id.replace(/^task-/, '').slice(0, 8).toUpperCase()}`),
          h('div', { className: 'sh-card-title' }, task.title),
          h('div', { className: 'sh-card-meta' },
            h('span', { className: `sh-chip dept-${task.department}` }, ROLE_NAMES[task.department] || task.department),
            h('span', { className: 'sh-chip' }, task.domain),
            task.priority === 'high' ? h('span', { className: 'sh-chip error' }, '高优先') : null,
            task.blocked ? h('span', { className: 'sh-chip error' }, '阻塞') : null,
          ),
          h('div', { className: 'sh-muted' }, task.dispatch?.edictId ? `已转编码编排 · ${task.dispatch.edictId}` : task.dispatch?.roleName ? `${task.dispatch.roleName}正在处理` : `${ROLE_NAMES[task.department] || task.department} · ${STATUS_LABELS[task.status]}`),
          h('div', { className: 'sh-card-foot' }, h('span', null, task.dueDate ? `期限 ${task.dueDate}` : '未定期限'), h('span', { className: task.status === 'done' ? 'sh-chip success' : 'sh-chip' }, task.status === 'done' ? '✓ 已归档' : '● 流转中')),
        ))),
      )

      const Projects = h('div', { className: 'sh-grid' }, state.projects.map(item => {
        const gate = item.readiness || { ready: false, checks: [] }
        return h('div', { className: 'sh-panel', key: item.id }, h('div', { style: { display: 'flex', justifyContent: 'space-between' } }, h('h2', null, item.title), h('span', { className: 'sh-chip', style: { color: HEALTH[item.health?.health]?.color } }, HEALTH[item.health?.health]?.label || '—')), h('div', { className: 'sh-muted' }, `${item.code} · ${item.manager || '未指定责任人'} · ${item.startDate || '—'} → ${item.endDate || '—'}`), h('div', { className: 'sh-progress', style: { margin: '12px 0' } }, h('span', { style: { width: `${item.health?.progress || 0}%` } })), h('div', { className: 'sh-check-list' }, gate.checks.map(check => h('div', { className: 'sh-check', key: check.id }, h('span', null, check.label), h('span', { className: check.pass ? 'sh-chip success' : 'sh-chip warn' }, check.pass ? '已齐备' : '待补齐')))), h('div', { className: 'sh-actions', style: { marginTop: '12px' } }, h('button', { className: 'sh-btn', onClick: () => { setProjectId(item.id); setTab('board') } }, '查看看板'), h('button', { className: 'sh-btn', onClick: () => setModal({ type: 'project-edit', project: item }) }, '编辑'), h('button', { className: 'sh-btn', onClick: () => setModal({ type: 'review', project: item }) }, '门下审议')))
      }))

      const RiskChanges = h('div', { className: 'sh-grid' },
        h('div', { className: 'sh-panel' }, h('h2', null, '风险登记册'), h('button', { className: 'sh-btn', disabled: !project, onClick: () => setModal({ type: 'risk' }) }, '＋ 登记风险'), h('div', { className: 'sh-list', style: { marginTop: '10px' } }, (project?.risks || []).length === 0 ? h('div', { className: 'sh-muted' }, '暂无风险') : project.risks.map(risk => h('div', { className: 'sh-item', key: risk.id }, h('h3', null, risk.title), h('div', { className: 'sh-muted' }, `评分 ${risk.score} · ${risk.status}`), h('div', null, risk.response || '尚无应对'))))),
        h('div', { className: 'sh-panel' }, h('h2', null, '变更请求'), h('button', { className: 'sh-btn', disabled: !project, onClick: () => setModal({ type: 'change' }) }, '＋ 登记变更'), h('div', { className: 'sh-list', style: { marginTop: '10px' } }, (project?.changes || []).length === 0 ? h('div', { className: 'sh-muted' }, '暂无变更') : project.changes.map(change => h('div', { className: 'sh-item', key: change.id }, h('h3', null, change.title), h('div', { className: 'sh-muted' }, `${change.type} · ${change.status}`), h('div', null, change.reason))))),
      )

      const Memorials = h('div', { className: 'sh-list' }, state.tasks.filter(task => task.status === 'done').map(task => h('button', { className: 'sh-item sh-card', key: task.id, onClick: () => setOpenTask(task), style: { display: 'flex', alignItems: 'center', gap: '14px', textAlign: 'left' } }, h('span', { style: { fontSize: '28px', color: '#d5b273' } }, '▤'), h('div', { style: { flex: 1 } }, h('h3', null, h('span', { style: { color: '#2ecc8a', marginRight: '8px' } }, '✓'), task.title), h('div', { className: 'sh-muted' }, `JJC-${task.id.replace(/^task-/, '').slice(0, 8).toUpperCase()} · ${ROLE_NAMES[task.department] || task.department} · 流转 ${(task.history || []).length} 步`), h('div', { className: 'sh-card-meta', style: { marginTop: '8px' } }, h('span', { className: `sh-chip dept-${task.department}` }, ROLE_NAMES[task.department] || task.department), h('span', { className: 'sh-chip success' }, '已验收'))), h('span', { className: 'sh-muted' }, new Date(task.updatedAt).toLocaleString()))))

      const tabItems = [['board','▤ 旨意看板'],['projects','♛ 项目章程'],['risk','⚖ 风险与变更'],['memorials','▥ 奏折阁'],['pmi','◷ PMI 知识库'],['roles','⚙ 官员配置']]

      return h('div', { 'data-sansheng': '', 'data-theme': theme },
        h('style', null, CSS),
        h('header', { className: 'sh-head' },
          h(EngineSwitch, {
            engine,
            onSelect: (next) => {
              setEngine(next)
              setTab(next === 'A' ? 'board' : 'chancellor')
              try { window.localStorage.setItem('sansheng-liubu:engine', next) } catch { /* 隐私模式忽略 */ }
            },
          }),
          h('div', { className: 'sh-titlebar' }, h('div', { className: 'sh-brand' }, h('div', { className: 'sh-seal' }, '政'), h('div', null, h('h1', null, theme === 'qianqing' ? '乾清宫 · 三省六部朝议' : '军机处 · 三省六部总控台'), h('div', { className: 'sh-sub' }, `项目经理视角 · ${state.tasks.length} 道旨意 · ${state.projects.length} 个项目`))), h('div', { className: 'sh-actions' }, h('button', { className: 'sh-btn', onClick: () => setTheme(current => current === 'qianqing' ? 'edict' : 'qianqing'), title: '切换宫廷主题 / 原版墨紫主题' }, theme === 'qianqing' ? '墨紫' : '乾清宫'), h('button', { className: 'sh-btn', onClick: () => setChatOpen(true), title: '与丞相对话（支持快速 / 慢速模式）' }, '💬 临朝议事'), h('button', { className: 'sh-btn', onClick: () => void reload() }, '刷新'), engine === 'A' ? h('button', { className: 'sh-btn primary', onClick: () => setModal({ type: 'project' }) }, '＋ 新建项目') : null)),
          engine === 'A' ? h('nav', { className: 'sh-tabs', role: 'tablist' }, tabItems.map(([id, label]) => h('button', { key: id, className: 'sh-tab', role: 'tab', 'aria-selected': tab === id ? 'true' : 'false', onClick: () => setTab(id) }, label))) : null,
        ),
        h('main', { className: 'sh-body' },
          engine === 'B' ? h(OrchestrationView, { key: project?.id, projectId: project?.id, state, notify, onReload: reload }) : null,
          engine === 'A' && state.projects.length === 0 && tab !== 'roles' ? h(Empty, { text: '还没有项目。先建立项目章程，再由中书拟诏、门下审议。', action: '新建第一个项目', onAction: () => setModal({ type: 'project' }) }) : null,
          h('div', { id: 'sh-panel-host' },
          engine === 'B' ? null : tab === 'board' ? Board : null,
          tab === 'projects' && state.projects.length === 0 ? null : engine === 'A' && tab === 'projects' ? Projects : null,
          tab === 'risk' && project === null ? h(Empty, { text: '请先新建项目，再管理风险与变更。', action: '新建项目', onAction: () => setModal({ type: 'project' }) }) : engine === 'A' && tab === 'risk' ? RiskChanges : null,
          tab === 'memorials' && Memorials.props.children.filter(Boolean).length === 0 ? h(Empty, { text: '已验收的成果会归档到这里，形成可追溯的奏折。' }) : engine === 'A' && tab === 'memorials' ? Memorials : null,
          engine === 'A' && tab === 'pmi' ? h(PmiPage, { knowledge: pmi, notify }) : null,
          engine === 'A' && tab === 'roles' ? h(RoleSettings, { state, models, skills, onSave: payload => run(async () => { await api('/role/config', payload); notify('官员配置已保存') }) }) : null,
          ),
          h('div', { className: 'sh-live', 'aria-live': 'polite', role: 'status' }, toast?.message ?? ''),
        ),
        modal?.type === 'project' ? h(ProjectForm, { onClose: () => setModal(null), onSave: form => run(async () => { await api('/project/create', form); setModal(null); notify('项目已入册') }) }) : null,
        modal?.type === 'project-edit' ? h(ProjectForm, { initial: modal.project, onClose: () => setModal(null), onSave: form => run(async () => { await api('/project/update', { ...form, id: modal.project.id }); setModal(null); notify('项目已更新') }) }) : null,
        modal?.type === 'task' ? h(TaskForm, { projectId: project?.id, onClose: () => setModal(null), onSave: form => run(async () => { await api('/task/create', form); setModal(null); notify('工作包已登记') }) }) : null,
        modal?.type === 'review' ? h(ReviewForm, { project: modal.project, onClose: () => setModal(null), onSave: payload => run(async () => { await api('/project/review', payload); setModal(null); notify(payload.decision === 'approve' ? '已准奏，项目进入执行阶段' : '已封驳，中书省须重新拟诏') }) }) : null,
        modal?.type === 'risk' ? h(RiskForm, { projectId: project?.id, onClose: () => setModal(null), onSave: form => run(async () => { await api('/risk/add', form); setModal(null); notify('风险已登记') }) }) : null,
        modal?.type === 'change' ? h(ChangeForm, { projectId: project?.id, onClose: () => setModal(null), onSave: form => run(async () => { await api('/change/add', form); setModal(null); notify('变更已登记') }) }) : null,
        openTask !== null ? h(TaskDrawer, { task: openTask, project: state.projects.find(item => item.id === openTask.projectId), onClose: () => setOpenTask(null), onChanged: reload, notify }) : null,
        chatOpen ? h(ChatDrawer, { state, project, onClose: () => setChatOpen(false), notify }) : null,
        toast !== null ? h('div', { className: `sh-toast${toast.error ? ' error' : ''}`, role: 'status' }, toast.message) : null,
      )
    }

    function ReviewForm({ project, onClose, onSave }) {
      const [note, setNote] = React.useState('')
      const gate = project.readiness || { ready: false, checks: [], missing: [] }
      return h(Modal, { title: `门下审议 · ${project.title}`, onClose },
        h('div', { className: 'sh-panel' }, h('h2', null, 'PMP 门禁'), h('div', null, gate.checks.map(check => h('div', { className: 'sh-check', key: check.id }, h('span', null, check.label), h('span', { className: check.pass ? 'sh-chip success' : 'sh-chip warn' }, check.pass ? '通过' : '缺失'))))),
        h('div',{className:'sh-pre'},'当前草案 · '+project.scope+'\n'+project.plan+'\n验收 · '+project.acceptance),
        (project.changes||[]).filter(c=>c.changed&&c.status==='pending').map(c=>h('p',{key:c.id},c.reason+' · '+c.impact)),
        (project.baselines||[]).map(b=>h('details',{key:b.version},h('summary',null,'已批基准 '+b.version),h('pre',{className:'sh-pre'},JSON.stringify(b.data,null,2)))),
        h('div', { style: { marginTop: '12px' } }, h(Field, { label: '审议意见' }, h(Area, { value: note, onChange: setNote, rows: 5, placeholder: '写明阻断项、整改要求或批准依据' }))),
        h('div', { className: 'sh-actions', style: { justifyContent: 'flex-end', marginTop: '12px' } }, h('button', { className: 'sh-btn danger', onClick: () => onSave({ id: project.id, decision: 'reject', note }) }, '封驳'), h('button', { className: 'sh-btn primary', disabled: !gate.ready, onClick: () => onSave({ id: project.id, decision: 'approve', note }) }, '准奏')),
      )
    }

    function RiskForm({ projectId, onClose, onSave }) {
      const [form, setForm] = React.useState({ title: '', category: '项目风险', probability: 3, impact: 3, response: '', owner: '', trigger: '' })
      const set = (key, value) => setForm(current => ({ ...current, [key]: value }))
      return h(Modal, { title: '登记风险', onClose }, h(Field, { label: '风险名称' }, h(Text, { value: form.title, onChange: v => set('title', v) })), h(Field, { label: '类别' }, h(Text, { value: form.category, onChange: v => set('category', v) })), h(Field, { label: '概率 / 影响' }, h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' } }, h(Select, { value: form.probability, onChange: v => set('probability', Number(v)) }, [1,2,3,4,5].map(v => h('option', { key: v, value: v }, v))), h(Select, { value: form.impact, onChange: v => set('impact', Number(v)) }, [1,2,3,4,5].map(v => h('option', { key: v, value: v }, v))))), h(Field, { label: '应对策略' }, h(Area, { value: form.response, onChange: v => set('response', v) })), h(Field, { label: '责任人' }, h(Text, { value: form.owner, onChange: v => set('owner', v) })), h(Field, { label: '触发条件' }, h(Area, { value: form.trigger, onChange: v => set('trigger', v) })), h('div', { className: 'sh-actions', style: { justifyContent: 'flex-end' } }, h('button', { className: 'sh-btn', onClick: onClose }, '取消'), h('button', { className: 'sh-btn primary', onClick: () => onSave({ ...form, projectId }) }, '登记')))
    }

    function ChangeForm({ projectId, onClose, onSave }) {
      const [form, setForm] = React.useState({ title: '', type: '范围', reason: '', impact: '', estimatedCost: 0, requestedBy: '' })
      const set = (key, value) => setForm(current => ({ ...current, [key]: value }))
      return h(Modal, { title: '登记变更', onClose }, h(Field, { label: '变更名称' }, h(Text, { value: form.title, onChange: v => set('title', v) })), h(Field, { label: '类型' }, h(Select, { value: form.type, onChange: v => set('type', v) }, ['范围','进度','成本','质量','风险','资源'].map(v => h('option', { key: v, value: v }, v)))), h(Field, { label: '变更原因' }, h(Area, { value: form.reason, onChange: v => set('reason', v) })), h(Field, { label: '影响分析' }, h(Area, { value: form.impact, onChange: v => set('impact', v) })), h(Field, { label: '预计成本' }, h(Text, { type: 'number', value: form.estimatedCost, onChange: v => set('estimatedCost', v) })), h(Field, { label: '申请人' }, h(Text, { value: form.requestedBy, onChange: v => set('requestedBy', v) })), h('div', { className: 'sh-actions', style: { justifyContent: 'flex-end' } }, h('button', { className: 'sh-btn', onClick: onClose }, '取消'), h('button', { className: 'sh-btn primary', onClick: () => onSave({ ...form, projectId }) }, '登记')))
    }

    function Icon({ size = 16 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 36 36', fill: 'none', 'aria-hidden': true }, h('g', { stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: 'M7 11h22M10 11v15h16V11M8 27h20M14 15v7M22 15v7M12 8l6-3 6 3' }), h('path', { d: 'M6 30h24' })))
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const disposers = []
        disposers.push(ctx.locale.register(NS, { zh: { 'entry.label': '三省六部框架' }, en: { 'entry.label': 'Three Departments and Six Ministries' } }))
        const t = ctx.locale.bind(NS)
        disposers.push(ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL_ID }, AppPage)))
        disposers.push(ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: PANEL_ID, order: 12, label: () => t('entry.label') }, Icon)))
        const cleanup = () => { for (const dispose of disposers.splice(0).reverse()) dispose() }
        ctx.effect(() => cleanup)
        return cleanup
      },
    }
  },
})
