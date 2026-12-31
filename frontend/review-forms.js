    function ReviewForm({ project, onClose, onSave }) {
      const [note, setNote] = usePaperDraft('')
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
      const [form, setForm] = usePaperDraft({ title: '', category: '项目风险', probability: 3, impact: 3, response: '', owner: '', trigger: '' })
      const set = (key, value) => setForm(current => ({ ...current, [key]: value }))
      return h(Modal, { title: '登记风险', onClose }, h(Field, { label: '风险名称' }, h(Text, { value: form.title, onChange: v => set('title', v) })), h(Field, { label: '类别' }, h(Text, { value: form.category, onChange: v => set('category', v) })), h(Field, { label: '概率 / 影响' }, h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' } }, h(Select, { value: form.probability, onChange: v => set('probability', Number(v)) }, [1,2,3,4,5].map(v => h('option', { key: v, value: v }, v))), h(Select, { value: form.impact, onChange: v => set('impact', Number(v)) }, [1,2,3,4,5].map(v => h('option', { key: v, value: v }, v))))), h(Field, { label: '应对策略' }, h(Area, { value: form.response, onChange: v => set('response', v) })), h(Field, { label: '责任人' }, h(Text, { value: form.owner, onChange: v => set('owner', v) })), h(Field, { label: '触发条件' }, h(Area, { value: form.trigger, onChange: v => set('trigger', v) })), h('div', { className: 'sh-actions', style: { justifyContent: 'flex-end' } }, h('button', { className: 'sh-btn', onClick: onClose, title:'收起后本页保留草稿' }, '稍后继续'), h('button', { className: 'sh-btn primary', onClick: () => onSave({ ...form, projectId }) }, '登记')))
    }

    function ChangeForm({ projectId, onClose, onSave }) {
      const [form, setForm] = usePaperDraft({ title: '', type: '范围', reason: '', impact: '', estimatedCost: 0, requestedBy: '' })
      const set = (key, value) => setForm(current => ({ ...current, [key]: value }))
      return h(Modal, { title: '登记变更', onClose }, h(Field, { label: '变更名称' }, h(Text, { value: form.title, onChange: v => set('title', v) })), h(Field, { label: '类型' }, h(Select, { value: form.type, onChange: v => set('type', v) }, ['范围','进度','成本','质量','风险','资源'].map(v => h('option', { key: v, value: v }, v)))), h(Field, { label: '变更原因' }, h(Area, { value: form.reason, onChange: v => set('reason', v) })), h(Field, { label: '影响分析' }, h(Area, { value: form.impact, onChange: v => set('impact', v) })), h(Field, { label: '预计成本' }, h(Text, { type: 'number', value: form.estimatedCost, onChange: v => set('estimatedCost', v) })), h(Field, { label: '申请人' }, h(Text, { value: form.requestedBy, onChange: v => set('requestedBy', v) })), h('div', { className: 'sh-actions', style: { justifyContent: 'flex-end' } }, h('button', { className: 'sh-btn', onClick: onClose, title:'收起后本页保留草稿' }, '稍后继续'), h('button', { className: 'sh-btn primary', onClick: () => onSave({ ...form, projectId }) }, '登记')))
    }
