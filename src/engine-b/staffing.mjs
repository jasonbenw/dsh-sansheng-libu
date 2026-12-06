/**
 * 排岗系统 - 移植自竞品 staffing.mjs
 * 工具 → 岗位自动映射、技能标签、自动排岗
 */
import { ROLE_IDS, MINISTRY_IDS } from './i18n.mjs'
import { OFFICES, holderOf } from './regime.mjs'


// 各家所长：按工具的「特长」标签与岗位职掌对上号
const FIT = [
  [/审查|审议|测试|评审|异构|review|test|audit/i, ['menxia', 'justice', 'yushi']],
  [/实现|代码|编码|构建|implement|code|build/i, ['war', 'works']],
  [/规划|架构|方案|plan|architect/i, ['zhongshu']],
  [/数据|表格|报表|excel|data|sheet/i, ['revenue']],
  [/文书|文档|写作|ppt|汇报|中文|docs?|writ|slide/i, ['rites']],
  [/界面|设计|ui|design/i, ['works']],
  [/配置|账号|权限|运维|config|ops/i, ['personnel']],
]

function fitScore(agent, roleId) {
  let score = 0
  for (const trait of agent.traits || []) {
    for (const [pattern, offices] of FIT) if (pattern.test(trait) && offices.includes(roleId)) score += 1
  }
  return score
}


/** 自动排岗：把可用工具按特长分配到岗位 */
export function autoStaff({ agents = [], roles = {}, rules = {} }) {
  const offices = OFFICES.filter(roleId => roleId !== 'yushi' || roles.yushi)
  const result = {}
  const used = new Set()
  const freeAgents = agents.filter(a => a.enabled !== false && (a.adapter === 'cli' || a.adapter === 'self'))
  
  // 先给已有 agent 的岗位
  for (const roleId of OFFICES) {
    const role = roles[roleId] || {}
    if (role.agentId) {
      const agent = agents.find(a => a.id === role.agentId)
      if (agent && agent.enabled !== false && (agent.adapter === 'cli' || agent.adapter === 'self')) {
        result[roleId] = { agentId: agent.id, agent: agent.name, reason: '已配置' }
        used.add(agent.id)
      }
    }
  }
  
  // 剩余岗位按特长分配空闲工具
  const idle = freeAgents.filter(a => !result[OFFICES.find(r => roles[r]?.agentId === a.id)])
  for (const roleId of OFFICES) {
    if (result[roleId]) continue
    const candidates = idle
      .map(agent => ({ agent, score: fitScore(agent, roleId) }))
      .filter(c => c.score > 0)
      .sort((a, b) => b.score - a.score)
    if (candidates.length) {
      const best = candidates[0]
      result[roleId] = { agentId: best.agent.id, agent: best.agent.name, reason: `特长匹配 (${best.score})` }
      idle.splice(idle.indexOf(best.agent), 1)
    }
  }
  
  return result
}

/** 排岗差异对比 */
export function staffingDiff(current, proposed) {
  const changes = { added: [], removed: [], changed: [] }
  const allKeys = new Set([...Object.keys(current), ...Object.keys(proposed)])
  for (const key of allKeys) {
    if (!current[key] && proposed[key]) changes.added.push({ roleId: key, ...proposed[key] })
    else if (current[key] && !proposed[key]) changes.removed.push({ roleId: key, ...current[key] })
    else if (JSON.stringify(current[key]) !== JSON.stringify(proposed[key])) changes.changed.push({ roleId: key, from: current[key], to: proposed[key] })
  }
  return changes
}


export default { autoStaff, staffingDiff, holderOf, OFFICES }
