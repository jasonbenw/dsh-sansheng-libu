/**
 * 统一 Git 操作层 - 融合竞品 git.mjs + 原有 git 操作
 * 支持项目级 worktree + 奏折级 worktree 双层隔离
 */
import { spawn } from 'node:child_process'
import { join, resolve, dirname, basename } from 'node:path'
import { mkdir, readFile, writeFile, rename, rm, readdir } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'

/**
 * GitOps 统一类 - 融合竞品 git.mjs 完整功能
 * 支持：
 * - 项目级 worktree (Engine A: PMP 项目级隔离)
 * - 奏折级 worktree (Engine B: 编码编排隔离)
 * - 分支管理、合并、变基
 * - 变更检测、补丁生成、合并请求
 */
export class GitOps {
  constructor(rootDir) {
    this.root = rootDir
    this.worktreesDir = join(rootDir, '.git-worktrees')
  }

  // ========== 核心 Git 命令执行 ==========
  
  async git(args, cwd = this.root) {
    return new Promise((resolve, reject) => {
      const child = spawn('git', args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] })
      let stdout = ''
      let stderr = ''
      child.stdout.on('data', d => stdout += d.toString())
      child.stderr.on('data', d => stderr += d.toString())
      child.on('close', code => {
        if (code === 0) resolve(stdout.trim())
        else reject(new Error(`git ${args.join(' ')} failed: ${stderr}`))
      })
    })
  }

  // ========== 仓库基础操作 ==========
  
  async isGitRepo(path = this.root) {
    try {
      await this.git(['rev-parse', '--git-dir'], path)
      return true
    } catch {
      return false
    }
  }

  async getRepoRoot() {
    return this.git(['rev-parse', '--show-toplevel'])
  }

  async getCurrentBranch() {
    return this.git(['branch', '--show-current'])
  }

  async getStatus() {
    const output = await this.git(['status', '--porcelain'])
    const lines = output.split('\n').filter(l => l.trim())
    return lines.map(line => {
      const [status, ...rest] = line.split(' ')
      return { status: status.trim(), file: rest.join(' ').trim() }
    })
  }

  // ========== Worktree 管理 ==========

  /**
   * 创建项目级 worktree (Engine A: 项目级隔离)
   */
  async createProjectWorktree(projectId, branchName) {
    const worktreePath = join(this.root, 'projects', projectId, '.git-worktree', branchName)
    await this.ensureDir(dirname(worktreePath))
    
    // 创建 worktree
    await this.git(['worktree', 'add', '-b', branchName, worktreePath], this.root)
    
    const info = {
      id: `project-wt-${projectId}-${branchName}`,
      path: worktreePath,
      branch: branchName,
      type: 'project',
      ownerId: projectId,
      createdAt: Date.now(),
      lastActiveAt: Date.now()
    }
    
    return info
  }

  async removeProjectWorktree(projectId) {
    const worktreesDir = join(this.root, 'projects', projectId, '.git-worktree')
    try {
      const entries = await readdir(worktreesDir, { withFileTypes: true })
      for (const entry of entries) {
        if (entry.isDirectory()) {
          const wtPath = join(worktreesDir, entry.name)
          await this.git(['worktree', 'remove', '--force', wtPath])
          await rm(join(this.root, 'projects', projectId, '.git-worktree', entry.name), { recursive: true, force: true })
        }
      }
    } catch {
      // 目录不存在或已清理
    }
  }

  async listProjectWorktrees() {
    // 通过 git worktree list 解析
    const output = await this.git(['worktree', 'list', '--porcelain'])
    const worktrees = this.parseWorktreeList(output)
    return worktrees.filter(wt => wt.path.includes('/projects/'))
  }

  /**
   * 创建奏折级 worktree (Engine B: 编码编排隔离)
   */
  async createEdictWorktree(edictId, branchName) {
    const edictsDir = join(this.root, 'edicts')
    const worktreePath = join(this.root, 'edicts', edictId, '.git-worktree', branchName)
    await this.ensureDir(dirname(worktreePath))
    
    // 从主分支创建新分支
    await this.git(['worktree', 'add', '-b', branchName, worktreePath], this.root)
    
    // 初始化奏折目录结构
    const edictDir = join(this.root, 'edicts', edictId)
    await this.ensureDir(join(this.root, 'edicts', edictId, 'artifacts'))
    await this.ensureDir(join(this.root, 'edicts', edictId, 'events'))
    await this.ensureDir(join(this.root, 'edicts', edictId, 'git'))
    
    const info = {
      id: `edict-wt-${edictId}-${branchName}`,
      path: worktreePath,
      branch: branchName,
      type: 'edict',
      ownerId: edictId,
      createdAt: Date.now(),
      lastActiveAt: Date.now()
    }
    
    return info
  }

  async removeEdictWorktree(edictId) {
    const worktreesDir = join(this.root, 'edicts', edictId, '.git-worktree')
    try {
      const output = await this.git(['worktree', 'list', '--porcelain'])
      const worktrees = this.parseWorktreeList(output)
      const edictWorktrees = worktrees.filter(wt => wt.path.includes(`/edicts/${edictId}/`))
      
      for (const wt of edictWorktrees) {
        await this.git(['worktree', 'remove', '--force', wt.path])
        await rm(wt.path, { recursive: true, force: true })
      }
    } catch (error) {
      console.warn('Remove edict worktree failed:', error.message)
    }
  }

  async listEdictWorktrees(projectId) {
    const output = await this.git(['worktree', 'list', '--porcelain'])
    const worktrees = this.parseWorktreeList(output)
    return worktrees.filter(wt => wt.path.includes('/edicts/'))
  }

  parseWorktreeList(output) {
    const worktrees = []
    const blocks = output.trim().split('\n\n')
    for (const block of blocks) {
      const lines = block.split('\n')
      const wt = {}
      for (const line of lines) {
        if (line.startsWith('worktree ')) wt.path = line.slice(9)
        else if (line.startsWith('HEAD ')) wt.head = line.slice(5)
        else if (line.startsWith('branch ')) wt.branch = line.slice(7).replace('refs/heads/', '')
        else if (line === 'detached') wt.detached = true
      }
      if (wt.path) worktrees.push(wt)
    }
    return worktrees
  }

  async getWorktreePath(id) {
    // 通过 ID 解析路径
    if (id.startsWith('project-wt-')) {
      const parts = id.split('-')
      return join(this.root, 'projects', parts[2], '.git-worktree', parts.slice(3).join('-'))
    }
    if (id.startsWith('edict-wt-')) {
      const parts = id.split('-')
      return join(this.root, 'edicts', parts[2], '.git-worktree', parts.slice(3).join('-'))
    }
    return null
  }

  async getWorktreeBranch(id) {
    // 从 ID 解析分支名
    const parts = id.split('-')
    return parts.slice(-1)[0]
  }

  // ========== 分支管理 ==========

  async createBranch(branchName, from = 'HEAD') {
    await this.git(['branch', branchName, from])
    return { name: branchName, from }
  }

  async deleteBranch(branchName, force = false) {
    const flag = force ? '-D' : '-d'
    await this.git(['branch', flag, branchName])
    return { deleted: true, name: branchName }
  }

  async merge(fromBranch, intoBranch, options = {}) {
    const currentBranch = await this.getCurrentBranch()
    await this.git(['checkout', intoBranch])
    const result = await this.git(['merge', fromBranch, '--no-ff', '--no-edit'])
    await this.git(['checkout', currentBranch])
    return { merged: true, from: fromBranch, into: intoBranch, output: result }
  }

  async rebase(branchName, ontoBranch) {
    const currentBranch = await this.getCurrentBranch()
    await this.git(['checkout', branchName])
    await this.git(['rebase', ontoBranch])
    await this.git(['checkout', currentBranch])
    return { rebased: true, branch: branchName, onto: ontoBranch }
  }

  // ========== 变更检测 ==========

  async getEdictChanges(edictId, since) {
    const worktreePath = await this.getEdictWorktreePath(edictId)
    if (!worktreePath) return []
    
    const output = await this.git(['diff', '--name-status', '--since', new Date(since).toISOString()], worktreePath)
    return this.parseDiffOutput(output)
  }

  async getProjectChanges(projectId, since) {
    const projectPath = join(this.root, 'projects', projectId)
    const output = await this.git(['diff', '--name-status', '--since', new Date(since).toISOString()], projectPath)
    return this.parseDiffOutput(output)
  }

  async getDiff(filePath, options = {}) {
    const args = ['diff']
    if (options.cached) args.push('--cached')
    if (options.noColor) args.push('--no-color')
    args.push(filePath)
    return this.git(args)
  }

  // ========== 补丁/合并 ==========

  async generateEdictPatch(edictId) {
    const worktreePath = await this.getEdictWorktreePath(edictId)
    if (!worktreePath) throw new Error('Edict worktree not found')
    
    const patch = await this.git(['diff', 'HEAD'], worktreePath)
    return patch
  }

  async applyPatch(patch, targetPath) {
    // 使用 git apply
    const child = spawn('git', ['apply', '--whitespace=nowarn'], { 
      cwd: targetPath, 
      stdio: ['pipe', 'pipe', 'pipe'] 
    })
    child.stdin.write(patch)
    child.stdin.end()
    
    return new Promise((resolve, reject) => {
      let stderr = ''
      child.stderr.on('data', d => stderr += d.toString())
      child.on('close', code => {
        if (code === 0) resolve({ applied: true })
        else reject(new Error(`git apply failed: ${stderr}`))
      })
    })
  }

  async createMergeRequest(edictId) {
    const edict = await this.getEdictDetail(edictId)
    return {
      id: `mr-${edictId}-${Date.now()}`,
      edictId,
      title: `Merge edict ${edictId}`,
      sourceBranch: edict.branch,
      targetBranch: 'main',
      status: 'open',
      createdAt: Date.now()
    }
  }

  async mergeEdict(edictId, seal = true) {
    if (!seal) {
      // 只是关闭，不合并
      return { merged: false, sealed: false }
    }
    
    const edict = await this.getEdictDetail(edictId)
    const worktreePath = await this.getEdictWorktreePath(edictId)
    
    // 切回主分支并合并
    await this.git(['checkout', 'main'], this.root)
    const result = await this.git(['merge', '--no-ff', '--no-edit', edict.branch], this.root)
    
    // 删除 worktree
    const worktreesDir = join(this.root, 'edicts', edictId, '.git-worktree')
    try {
      await this.git(['worktree', 'remove', '--force', worktreePath])
      await rm(worktreePath, { recursive: true, force: true })
    } catch {}
    
    return { merged: true, sealed: true, output: result }
  }

  async rejectEdict(edictId, reason) {
    // 删除 worktree，保留奏折记录
    const worktreePath = await this.getEdictWorktreePath(edictId)
    try {
      await this.git(['worktree', 'remove', '--force', worktreePath])
      await rm(worktreePath, { recursive: true, force: true })
    } catch {}
    
    return { rejected: true, reason }
  }

  // ========== 辅助方法 ==========

  async getEdictWorktreePath(edictId) {
    const edictDir = join(this.root, 'edicts', edictId)
    const gitDir = join(edictDir, '.git-worktree')
    try {
      const entries = await import('node:fs/promises').then(fs => fs.readdir(gitDir, { withFileTypes: true }))
      const dirs = entries.filter(e => e.isDirectory()).map(e => e.name)
      if (dirs.length > 0) {
        return join(edictDir, '.git-worktree', dirs[0])
      }
    } catch {
      return null
    }
    return null
  }

  async getEdictDetail(edictId) {
    const file = join(this.root, 'edicts', edictId, 'edict.json')
    try {
      return JSON.parse(await import('node:fs/promises').then(fs => fs.readFile(join(this.root, 'edicts', edictId, 'edict.json'), 'utf8')))
    } catch {
      return null
    }
  }

  async ensureDir(dir) {
    await import('node:fs/promises').then(fs => fs.mkdir(dir, { recursive: true }))
  }
}

// ========== 辅助函数 ==========

function readJson(file, fallback) {
  return import('node:fs/promises').then(fs => fs.readFile(file, 'utf8')).then(JSON.parse).catch(() => fallback)
}

async function writeJson(file, value) {
  const fs = await import('node:fs/promises')
  await fs.mkdir(dirname(file), { recursive: true })
  // 临时文件名唯一化：同进程并发写同一文件时共用固定 tmp 会互相抢走文件，rename 报 ENOENT
  const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`
  try {
    await fs.writeFile(tmp, JSON.stringify(value, null, 2), 'utf8')
    await fs.rename(tmp, file)
  } catch (error) {
    await fs.rm(tmp, { force: true }).catch(() => {})
    throw error
  }
}

export default GitOps
