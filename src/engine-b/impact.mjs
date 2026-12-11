/**
 * 影响分析 - 移植自竞品 impact.mjs
 * 分析差事的影响范围、风险评估
 */
import fs from 'node:fs'
import path from 'node:path'
import { parseOutput } from './treasury.mjs'
import { pressureOf } from './prompts.mjs'

/**
 * 分析差事的影响范围
 */
export async function impactOf(edict, step, result, runtime) {
  const findings = []
  
  // 1. 检查是否修改了核心文件
  const changedFiles = runtime.changedFiles ? runtime.changedFiles(edict) : []
  const corePatterns = [
    /package\.json$/,
    /tsconfig\.json$/,
    /\.(ts|tsx)$/,
    /\.config\.(js|ts|json)$/,
    /docker-compose\.ya?ml$/,
    /Dockerfile/,
    /\.github\/workflows\//,
    /\.gitignore$/,
    /README\.md$/,
    /CHANGELOG\.md$/,
  ]
  
  const coreChanges = changedFiles.filter(f => 
    corePatterns.some(p => p.test(f))
  )
  
  if (coreChanges.length > 0) {
    return {
      level: 'high',
      reason: `修改了 ${coreChanges.length} 个核心配置/源文件`,
      files: coreChanges,
      risk: 'high'
    }
  }
  
  // 2. 检查是否修改了测试文件
  const testFiles = changedFiles.filter(f => 
    /\.(test|spec)\.(ts|tsx|js|jsx)$/.test(f) || 
    /__(tests?|specs?)__\//.test(f)
  )
  
  // 3. 检查是否有新增依赖
  const packageJsonChanges = runtime.changedFiles ? runtime.changedFiles(edict).filter(f => f.includes('package.json')) : []
  
  return {
    level: testFiles.length > 0 ? 'medium' : 'low',
    reason: testFiles.length > 0 ? '修改了测试文件，建议运行测试验证' : '常规代码变更',
    files: changedFiles,
    testFiles,
    risk: testFiles.length > 0 ? 'medium' : 'low'
  }
}

/**
 * 计算变更压力指数
 */

export function analyzeImpact(edict, step, result, runtime) {
  return impactOf(null, null, null, { changedFiles: () => [] })
}

export default { impactOf, pressureOf, analyzeImpact }
