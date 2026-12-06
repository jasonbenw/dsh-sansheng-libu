/**
 * 工作流模板 - 移植自竞品 workflows.mjs
 * 标准/急递/钦定/直办/并行等多种工作流模式
 */
import { MINISTRY_IDS } from '../i18n-regime.mjs'

export const WORKFLOW_TEMPLATES = {
  // 标准流程：完整的中书-门下-尚书-六部流程
  standard: {
    name: '标准朝会',
    description: '完整的三省六部流程：中书拟旨→门下封驳→尚书派单→六部并行→御史巡查→门下复核→批红合并',
    steps: [
      { ministry: 'zhongshu', title: '中书拟旨', parallel: false },
      { ministry: 'menxia', title: '门下封驳', parallel: false },
      { ministry: 'shangshu', title: '尚书派单', parallel: false },
      { ministry: 'personnel', title: '吏部·人事配置', parallel: true },
      { ministry: 'revenue', title: '户部·数据报表', parallel: true },
      { ministry: 'rites', title: '礼部·文书汇报', parallel: true },
      { ministry: 'war', title: '兵部·代码实现', parallel: true },
      { ministry: 'justice', title: '刑部·测试审查', parallel: true },
      { ministry: 'works', title: '工部·界面基建', parallel: true },
      { ministry: 'yushi', title: '监察御史·巡查', parallel: false },
      { ministry: 'menxia', title: '门下省复核', parallel: false },
    ],
  },

  // 急递：仅一步直达
  express: {
    name: '急递',
    description: '急件直办：不拟旨、不封驳、不复核，直接派给一个部门',
    steps: [
      { ministry: 'war', title: '急递·代码实现', parallel: false },
    ],
  },

  // 钦定流程：皇帝已定部门和次序
  direct: {
    name: '钦定流程',
    description: '皇帝已定部门与次序，中书照抄、门下复核，省去拟旨封驳往返',
    steps: [
      { ministry: 'zhongshu', title: '中书复核', parallel: false },
      { ministry: 'menxia', title: '门下复核', parallel: false },
      { ministry: 'personnel', title: '吏部·人事配置', parallel: true },
      { ministry: 'revenue', title: '户部·数据报表', parallel: true },
      { ministry: 'war', title: '兵部·代码实现', parallel: true },
      { ministry: 'justice', title: '刑部·测试审查', parallel: true },
      { ministry: 'works', title: '工部·界面基建', parallel: true },
    ],
  },

  // 直办：跳过拟旨封驳
  straight: {
    name: '直办',
    description: '直办模式：省去中书拟旨、门下封驳两轮，直接派单执行，仍保留复核',
    steps: [
      { ministry: 'shangshu', title: '尚书派单', parallel: false },
      { ministry: 'personnel', title: '吏部·人事配置', parallel: true },
      { ministry: 'revenue', title: '户部·数据报表', parallel: true },
      { ministry: 'war', title: '兵部·代码实现', parallel: true },
      { ministry: 'justice', title: '刑部·测试审查', parallel: true },
      { ministry: 'works', title: '工部·界面基建', parallel: true },
    ],
  },

  // 并行：标记可并行的步骤
  parallel: {
    name: '并行办差',
    description: '标记可并行的步骤，依赖关系自动解析',
    steps: [
      { ministry: 'zhongshu', title: '中书拟旨', parallel: false },
      { ministry: 'menxia', title: '门下封驳', parallel: false },
      { ministry: 'shangshu', title: '尚书派单', parallel: false },
      { ministry: 'personnel', title: '吏部·人事配置', parallel: true },
      { ministry: 'revenue', title: '户部·数据报表', parallel: true },
      { ministry: 'war', title: '兵部·代码实现', parallel: true },
      { ministry: 'justice', title: '刑部·测试审查', parallel: true },
      { ministry: 'works', title: '工部·界面基建', parallel: true },
    ],
  },

  // 现代模式工作流
  modern: {
    name: '一人公司',
    description: '现代企业流程：CEO决策 → CRO风控 → COO派单 → 部门并行 → QA验收 → 部署',
    steps: [
      { ministry: 'ceo', title: 'CEO下令', parallel: false },
      { ministry: 'cro', title: 'CRO风控审核', parallel: false },
      { ministry: 'coo', title: 'COO派单', parallel: false },
      { ministry: 'cto', title: 'CTO·技术实现', parallel: true },
      { ministry: 'cpo', title: 'CPO·产品验收', parallel: true },
      { ministry: 'cro', title: 'CRO·风控验收', parallel: true },
    ],
  },

  // 罗马元老院流程
  roman: {
    name: '罗马元老院',
    description: '古罗马流程：执政官提案→保民官否决→前任执政官执行→六行政官并行→裁判官巡查→盖印批准',
    steps: [
      { ministry: 'consul', title: '执政官提案', parallel: false },
      { ministry: 'tribune', title: '保民官否决', parallel: false },
      { ministry: 'proconsul', title: '前任执政官执行', parallel: false },
      { ministry: 'quaestor', title: '财务官·数据报表', parallel: true },
      { ministry: 'legate', title: '军团长·代码实现', parallel: true },
      { ministry: 'praetor', title: '裁判官·测试审查', parallel: true },
      { ministry: 'aedile', title: '建筑师·界面基建', parallel: true },
    ],
  },

  // 极简模式
  minimal: {
    name: '极简流程',
    description: '极简流程：起草 → 审核 → 执行 → 巡查 → 批准',
    steps: [
      { ministry: 'zhongshu', title: '起草', parallel: false },
      { ministry: 'menxia', title: '审核', parallel: false },
      { ministry: 'shangshu', title: '执行', parallel: false },
      { ministry: 'yushi', title: '巡查', parallel: false },
      { ministry: 'shangshu', title: '批准', parallel: false },
    ],
  },
}

/**
 * 解析工作流步骤
 * @param {Array} rawSteps - 原始步骤数组
 * @param {number} maxSteps - 最大步骤数
 * @param {Set} ministryIds - 合法部门 ID 集合
 * @param {Object} options - 选项
 * @returns {Array} 标准化后的步骤数组
 */
export function resolveWorkflow(rawSteps, maxSteps, ministryIds, options = {}) {
  const { sequential = false, untitled = '未命名差事', parallel = [] } = options || {}
  const list = Array.isArray(rawSteps) ? rawSteps : []
  const steps = []
  const seqOf = new Map()
  
  let group = []
  let groupSeq = 0
  
  list.forEach((item, position) => {
    if (steps.length >= maxSteps || !item || typeof item !== 'object') return
    const ministry = String(item.ministry || '').trim()
    if (!ministryIds.has(ministry)) return
    
    const seq = steps.length + 1
    let after
    if (Array.isArray(item.after)) {
      after = [...new Set(item.after.map(Number).filter(n => n >= 1 && n <= position && seqOf.has(n)).map(n => n))]
    } else if (sequential && parallel[position] === true && steps.length) {
      after = [...steps[steps.length - 1].after]
    } else if (sequential) {
      after = group.length ? [...group] : (steps.length ? [steps.length] : [])
    } else {
      after = steps.length ? [steps.length] : []
    }
    
    steps.push({
      seq: steps.length + 1,
      ministry,
      title: String(item.title || '').slice(0, 120) || '未命名差事',
      instruction: String(item.instruction || '').slice(0, 6000),
      deliverable: String(item.deliverable || '').slice(0, 500),
      after,
      status: 'pending',
      summary: '',
      depth: 0,
    })
  })
  return steps
}

export default { WORKFLOW_TEMPLATES, resolveWorkflow }
