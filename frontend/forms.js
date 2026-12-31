    function ProjectForm({ initial, onClose, onSave }) {
      const [form, setForm] = usePaperDraft(initial || { title: '', objective: '', scope: '', outOfScope: '', acceptance: '', startDate: '', endDate: '', manager: '', budget: '', milestones: [{ name: '', date: '' }] })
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
        h('div', { className: 'sh-actions', style: { justifyContent: 'flex-end', marginTop: '14px' } }, h('button', { className: 'sh-btn', onClick: onClose, title:'收起后本页保留草稿' }, '稍后继续'), h('button', { className: 'sh-btn primary', onClick: save }, '保存')),
      )
    }

    function TaskForm({ projectId, onClose, onSave,draft }) {
      const [form, setForm] = usePaperDraft({ projectId, title: '', description: '', acceptance: '', department: 'bingbu', domain: '整合', priority: 'normal', dueDate: '', estimate: '', ...draft })
      const set = (key, value) => setForm(current => ({ ...current, [key]: value }))
      return h(Modal, { title: '新建工作包', onClose },
        h(Field, { label: '任务名称' }, h(Text, { value: form.title, onChange: v => set('title', v) })),
        h(Field, { label: '任务说明' }, h(Area, { value: form.description, onChange: v => set('description', v) })),
        h(Field, { label: '验收标准' }, h(Area, { value: form.acceptance, onChange: v => set('acceptance', v) })),
        h(Field, { label: '承办省部' }, h(Select, { value: form.department, onChange: v => set('department', v) }, Object.entries(ROLE_NAMES).map(([value, label]) => h('option', { key: value, value }, label)))),
        h(Field, { label: 'PMP 领域' }, h(Select, { value: form.domain, onChange: v => set('domain', v) }, ['整合','范围','进度','成本','质量','资源','沟通','风险','采购','干系人'].map(value => h('option', { key: value, value }, value)))),
        h(Field, { label: '优先级 / 期限' }, h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' } }, h(Select, { value: form.priority, onChange: v => set('priority', v) }, h('option', { value: 'high' }, '高'), h('option', { value: 'normal' }, '中'), h('option', { value: 'low' }, '低')), h(Text, { type: 'date', value: form.dueDate, onChange: v => set('dueDate', v) }))),
        h('div', { className: 'sh-actions', style: { justifyContent: 'flex-end', marginTop: '14px' } }, h('button', { className: 'sh-btn', onClick: onClose, title:'收起后本页保留草稿' }, '稍后继续'), h('button', { className: 'sh-btn primary', onClick: () => onSave({ ...form, estimate: Number(form.estimate) || 0 }) }, '登记')),
      )
    }
