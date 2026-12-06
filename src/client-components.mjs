/**
 * 共享组件库 - 双引擎共用（项目治理 / 编码编排）
 * 样式类前缀统一为 .ssl-*，颜色全部取 DSH 语义 token，自动适配明暗主题。
 */
export function createSSLComponents(React) {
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

export default createSSLComponents
