/**
 * 模型可调用工具注册 — 从 index.js 拆分出来。
 * 每个 sansheng_* 工具在此定义，包括输出渲染（支持 text/file/image 块）。
 */
import { clean, id, projectById, taskById, readiness, auditEvent, addRisk as _addRisk, addChange as _addChange } from './domain.js'

export function makeToolRegistrar(ctx, deps) {
  const { store, mutate, updateTask, deliver, comment } = deps

  function toolDefinition(name, description, properties, required, execute) {
    return {
      name,
      description,
      parameters: { type: 'object', properties, ...(required.length > 0 ? { required } : {}), additionalProperties: false },
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: (_args, value) => {
          if (value?.__file) {
            return [{ type: 'file', path: value.__file.path, name: value.__file.name, mime: value.__file.mime, size: value.__file.size }]
          }
          if (value?.__image) {
            return [{ type: 'image', path: value.__image, source: { type: 'file', path: value.__image } }]
          }
          if (Array.isArray(value?.blocks)) return value.blocks
          return [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }]
        },
      },
      execute,
    }
  }

  return function registerTools() {
    const tools = []
    const add = definition => tools.push(ctx.tools.register(definition))

    add(toolDefinition('sansheng_task_list', '列出当前项目的工作包及其状态、部门和负责人。', { projectId: { type: 'string', description: '项目 ID 或项目编号（PRJ-xxxxxx），留空列出全部' } }, [], async args => {
      await store.ready
      const tasks = deps.publicState(store.snapshot()).tasks.filter(task => !args.projectId || task.projectId === args.projectId || task.projectCode === args.projectId)
      return { count: tasks.length, tasks }
    }))

    add(toolDefinition('sansheng_task_get', '读取一张任务卡的说明、验收标准、交付物、评论和流转历史。', { id: { type: 'string', description: '任务卡 ID' } }, ['id'], async args => {
      await store.ready
      return taskById(store.snapshot(), args.id)
    }))

    add(toolDefinition('sansheng_task_update', '更新任务卡并推进状态。提交回奏前必须已有结果说明和至少一项交付物。', { id: { type: 'string' }, status: { type: 'string', enum: ['planned', 'working', 'review', 'done'] }, result: { type: 'string' }, title: { type: 'string' } }, ['id'], async args => mutate(state => updateTask(args, '执行智能体'))))

    add(toolDefinition('sansheng_task_deliverable', '给任务卡登记一项真实交付物。支持文本内容或附件文件引用。', {
      id: { type: 'string' },
      title: { type: 'string' },
      kind: { type: 'string', enum: ['document', 'plan', 'report', 'code', 'test', 'meeting', 'file', 'image', 'audio', 'other'] },
      content: { type: 'string' },
      ref: { type: 'string', description: '外部引用或附件路径' },
      fileName: { type: 'string', description: '附件文件名（如有附件）' },
      filePath: { type: 'string', description: '附件存储路径（由 /upload 返回）' },
      fileMime: { type: 'string' },
      fileSize: { type: 'number' },
    }, ['id', 'title'], async args => mutate(state => {
      const task = taskById(state, clean(args.id, 80))
      const deliverable = deliver(args, '执行智能体')
      if (args.filePath) {
        deliverable.files = [{ name: clean(args.fileName, 200) || '附件', path: clean(args.filePath, 500), mime: clean(args.fileMime, 100), size: Number(args.fileSize) || 0, uploadedAt: Date.now() }]
      }
      return deliverable
    })))

    add(toolDefinition('sansheng_task_comment', '给任务卡留下评论、证据摘要或待确认事项。', { id: { type: 'string' }, body: { type: 'string' }, author: { type: 'string' } }, ['id', 'body'], async args => mutate(state => comment(args, '执行智能体'))))

    add(toolDefinition('sansheng_project_get', '读取项目章程、计划、里程碑、PMP 门禁和风险变更。id 可用项目 ID 或项目编号（PRJ-xxxxxx）。', { id: { type: 'string', description: '项目 ID 或项目编号' } }, ['id'], async args => {
      await store.ready
      const state = store.snapshot()
      const project = state.projects.find(row => row.id === args.id || row.code === args.id)
      if (project === undefined) throw new Error(`没有找到项目「${args.id}」，可用项目编号：${state.projects.map(row => row.code).join('、') || '（暂无）'}`)
      return { ...project, readiness: readiness(project) }
    }))

    add(toolDefinition('sansheng_risk_add', '在项目风险登记册中登记一项风险。', { projectId: { type: 'string' }, title: { type: 'string' }, probability: { type: 'number' }, impact: { type: 'number' }, response: { type: 'string' }, owner: { type: 'string' } }, ['projectId', 'title'], async args => mutate(state => {
      const project = projectById(state, args.projectId)
      const risk = _addRisk(project, args)
      auditEvent(state, { action: 'risk.add', target: risk.id, detail: `${project.title} / ${risk.title}`, by: '执行智能体' })
      return risk
    })))

    add(toolDefinition('sansheng_change_add', '登记一项范围、进度、成本、质量或风险变更。', { projectId: { type: 'string' }, title: { type: 'string' }, reason: { type: 'string' }, impact: { type: 'string' } }, ['projectId', 'title'], async args => mutate(state => {
      const project = projectById(state, args.projectId)
      const change = _addChange(project, args)
      auditEvent(state, { action: 'change.add', target: change.id, detail: `${project.title} / ${change.title}`, by: '执行智能体' })
      return change
    })))

    add(toolDefinition('sansheng_task_export', '把任务卡的全部交付物信息导出为 JSON 文件，可下载归档。', { id: { type: 'string', description: '任务卡 ID' } }, ['id'], async args => {
      await store.ready
      const task = taskById(store.snapshot(), args.id)
      const payload = {
        exportedAt: new Date().toISOString(),
        task: {
          id: task.id, title: task.title, status: task.status,
          department: task.department, domain: task.domain,
          description: task.description, acceptance: task.acceptance,
          result: task.result, deliverables: task.deliverables, comments: task.comments,
          history: task.history, dispatch: task.dispatch,
        },
      }
      return {
        blocks: [
          { type: 'text', text: `任务「${task.title}」共有 ${(task.deliverables || []).length} 项交付物、${(task.comments || []).length} 条评论。完整数据如下：` },
          { type: 'text', text: JSON.stringify(payload, null, 2) },
        ],
        exportData: payload,
      }
    }))

    add(toolDefinition('sansheng_pmi_search', '在 PMI 知识库中检索相关知识条目，返回匹配的标题、摘要和片段。', {
      query: { type: 'string', description: '检索关键词，如 "挣值分析" "风险应对" "WBS"' },
      category: { type: 'string', enum: ['domains', 'process-groups', 'gates', 'templates', 'formulas'], description: '限定分类，留空搜全部' },
      limit: { type: 'number', description: '返回条数，默认 5' },
    }, ['query'], async args => {
      const kb = deps.getKnowledgeBase()
      if (!kb) throw new Error('PMI 知识库尚未加载')
      const { searchKnowledge } = await import('./knowledge.js')
      const results = searchKnowledge(kb, args.query, { category: args.category, limit: Math.min(Number(args.limit) || 5, 20) })
      return { count: results.length, results }
    }))

    return () => { for (const dispose of tools.splice(0).reverse()) dispose() }
  }
}