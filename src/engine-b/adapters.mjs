/**
 * 适配器 - 移植自竞品 adapters.mjs
 * 把不同形态的桌面工具统一成「接一道旨意 → 交一份结果」的调用
 * 
 * adapter 类型：
 * - cli: 命令行 agent，spawn 子进程，prompt 走 stdin 或参数
 * - self: DSH 本体（新预设已改成 cli）
 * - manual: 只有图形界面（如千问办公）：生成工单，人工完成后回填
 */
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { parseOutput, tailLine } from './treasury.mjs'
import { fallbackCommand } from './setup.mjs'
import { catalogEntry, catalogOfAgent, catalogSignedIn, catalogInstallPlan, installText, openTerminal, locateEntry } from './catalog.mjs'

// 插件根目录：参数里的 {pluginDir} 换成它（如 dsh headless 的 --patch 文件）
export const PLUGIN_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

// 只收参数的 CLI：参数里放这一句，提示词全文在 {promptFile}
export const READ_FILE = 'Read the task in the file {promptFile} and carry it out exactly. The file is the full instruction.'
// Gemini CLI / Qwen Code：-p 的内容接在标准输入后面
export const AFTER_STDIN = 'Carry out the instructions above.'

// 插件根目录：参数里的 {pluginDir} 换成它（如 dsh headless 的 --patch 文件）

// 下旨时选的权限 → DSH 自己的 DSH_PERMISSION_MODE（与 DSH 输入框里的三档一致）
const DSH_PERMISSION = { read: 'read-only', workspace: 'workspace-write', full: 'danger-full-access' }

const MAX_OUTPUT = 400 * 1024 // 单个 agent 输出上限，防止把上下文撑爆
const IS_WIN = process.platform === 'win32'

// cmd.exe 元字符
const CMD_META = /([()\][%!^"`<>&|;, *?])/g

function escapeCmdCommand(command) {
  return String(command).replace(CMD_META, '^$1')
}

function escapeCmdArg(arg, doubleEscape) {
  let text = String(arg).replace(/\r?\n/g, ' ')
  text = text.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\*)$/, '$1$1')
  text = `"${text}"`.replace(CMD_META, '^$1')
  return doubleEscape ? text.replace(CMD_META, '^$1') : text
}

function resolveCommand(command) {
  const cmd = String(command || '').trim()
  if (!cmd) return ''
  if (cmd.includes('/') || cmd.includes('\\')) {
    return fs.existsSync(cmd) ? path.resolve(cmd) : ''
  }
  const finder = IS_WIN ? 'where.exe' : 'which'
  const res = spawnSync(finder, [cmd], { encoding: 'utf8', windowsHide: true, timeout: 5000 })
  if (res.status !== 0) return cmd === 'dsh' ? findDshCli() : fallbackCommand(cmd)
  const lines = String(res.stdout || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean)
  if (!IS_WIN) return lines[0] || ''
  return lines.find(line => /\.(exe|com|cmd|bat)$/i.test(line)) || lines[0] || ''
}

export function probeAgent(agent) {
  if (!agent) return { ok: false, detail: '未配置' }
  if (agent.adapter !== 'cli') return { ok: true, detail: `适配器 ${agent.adapter}，无需命令` }
  try {
    const resolved = resolveCommand(agent.command)
    return resolved
      ? { ok: true, detail: resolved }
      : { ok: false, detail: `未找到 ${agent.command}（PATH 里没有，或绝对路径不存在）` }
  } catch (err) {
    return { ok: false, detail: String(err && err.message ? err.message : err) }
  }
}

function findDshCli() {
  const tail = ['resources', 'runtime', 'cli', 'bin', IS_WIN ? 'dsh.cmd' : 'dsh']
  const roots = []
  let dir = path.dirname(process.execPath)
  for (let i = 0; i < 5; i += 1) {
    roots.push(dir)
    const up = path.dirname(dir)
    if (up === dir) break
    dir = up
  }
  if (IS_WIN) {
    const bases = [path.join(process.env.LOCALAPPDATA || '', 'Programs'), process.env.ProgramFiles, process.env['ProgramFiles(x86)']]
    for (const base of bases.filter(Boolean)) roots.push(path.join(base, 'DeepSeek Harness'))
    roots.push(...dshInstallLocations())
  } else {
    roots.push('/Applications/DeepSeek Harness.app/Contents')
  }
  const candidates = [process.env.DSH_CLI, ...roots.map(root => path.join(root, ...tail))].filter(Boolean)
  return candidates.find(file => fs.existsSync(file)) || ''
}

function dshInstallLocations() {
  const found = []
  for (const hive of ['HKCU', 'HKLM']) {
    const key = `${hive}\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall`
    const search = spawnSync('reg', ['query', key, '/s', '/f', 'DeepSeek Harness', '/d'], { encoding: 'utf8', windowsHide: true, timeout: 5000 })
    const keys = String(search.stdout || '').split(/\r?\n/).map(line => line.trim()).filter(line => /^HKEY_/i.test(line))
    for (const sub of keys) {
      const value = spawnSync('reg', ['query', sub, '/v', 'InstallLocation'], { encoding: 'utf8', windowsHide: true, timeout: 5000 })
      const match = /InstallLocation\s+REG_\w+\s+(.+)/i.exec(String(value.stdout || ''))
      if (match) found.push(match[1].trim())
    }
  }
  return found
}

/** 调用一个 agent */
export async function runAgent(agent, prompt, options = {}) {
  if (!agent) return { ok: false, output: '', error: '未配置 agent' }
  if (agent.enabled === false) return { ok: false, output: '', error: `${agent.name} disabled / 已停用` }
  if (agent.adapter === 'self') {
    return { ok: true, output: '', handedOff: true, note: String(options.locale || '').startsWith('en')
      ? 'Handed to DSH itself: the main agent (sansheng_fill) or you fill in the result'
      : '交由 DSH 本体：主 agent（sansheng_fill）或你本人回填结果' }
  }
  if (agent.adapter === 'manual') {
    return { ok: true, output: '', handedOff: true, note: String(options.locale || '').startsWith('en')
      ? `${agent.name} only has a graphical interface. A work order was issued; do it by hand and fill in the result`
      : `${agent.name} 只有图形界面，已生成工单，请人工完成后回填` }
  }
  return runCli(agent, prompt, options)
}

function killTree(child) {
  if (!child || !child.pid || child.exitCode !== null) return
  if (IS_WIN) {
    try {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => {})
      return
    } catch {
      /* 落回下面的 kill */
    }
  }
  try {
    child.kill('SIGKILL')
  } catch {
    /* ignore */
  }
}

function buildSpawn(command, args) {
  if (!IS_WIN) return { file: command, args, shell: false }
  const resolved = resolveCommand(command)
  if (resolved && /\.(exe|com)$/i.test(resolved)) return { file: resolved, args, shell: false }
  const isBatch = /\.(cmd|bat)$/i.test(resolved)
  return {
    file: escapeCmdCommand(resolved || command),
    args: args.map(arg => escapeCmdArg(arg, isBatch)),
    shell: true,
  }
}

/**
 * @param {object} options
 * @param {string} options.session  要续接的会话 id（agent.resumeArgs 里的 {session}）；续接时 prompt 只需写增量
 * @param {number} options.stallMs  锦衣卫看守：这么久没有任何输出就拿下（结束进程，记为失败）
 */
function runCli(agent, prompt, { cwd, timeoutMs, signal, model, effort, onData, autonomous, extraArgs, session, stallMs, permission } = {}) {
  return new Promise((resolve) => {
    const mode = agent.promptMode || 'stdin'
    const format = agent.outputFormat || 'text'
    let promptFile = ''
    if (mode === 'file') {
      promptFile = path.join(os.tmpdir(), `sansheng-prompt-${crypto.randomBytes(6).toString('hex')}.md`)
      try {
        fs.writeFileSync(promptFile, prompt, 'utf8')
      } catch (err) {
        return resolve({ ok: false, output: '', error: `prompt file / 提示词文件写不了：${err.message}` })
      }
    }
    const args = (agent.args || []).map(arg => String(arg).replaceAll('{prompt}', prompt).replaceAll('{promptFile}', promptFile).replaceAll('{pluginDir}', PLUGIN_DIR))
    const env = { ...process.env, ...(agent.env || {}) }
    if (Array.isArray(agent.formatArgs)) args.push(...agent.formatArgs.map(String))
    if (session && Array.isArray(agent.resumeArgs) && agent.resumeArgs.length) {
      args.push(...agent.resumeArgs.map(arg => String(arg).replaceAll('{session}', session)))
    }
    if (autonomous && Array.isArray(agent.autoArgs)) args.push(...agent.autoArgs.map(String))
    else if (Array.isArray(extraArgs)) args.push(...extraArgs.map(String))
    const chosenModel = String(model || '').trim()
    if (chosenModel && Array.isArray(agent.modelArgs) && agent.modelArgs.length) {
      args.push(...agent.modelArgs.map(arg => String(arg).replaceAll('{model}', chosenModel)))
    }
    const chosenEffort = String(effort || '').trim()
    if (chosenEffort && Array.isArray(agent.effortArgs) && agent.effortArgs.length
      && (!Array.isArray(agent.efforts) || !agent.efforts.length || agent.efforts.includes(chosenEffort))) {
      args.push(...agent.effortArgs.map(arg => String(arg).replaceAll('{effort}', chosenEffort)))
    }
    if (chosenModel && agent.modelEnv) env[agent.modelEnv] = chosenModel
    if (agent.permissionEnv && DSH_PERMISSION[permission]) env[agent.permissionEnv] = DSH_PERMISSION[permission]

    if (signal && signal.aborted) {
      if (promptFile) try { fs.rmSync(promptFile, { force: true }); } catch { /* 删不掉就留给系统清理 */ }
      return resolve({ ok: false, output: '', error: 'cancelled / 已取消' })
    }

    let child
    try {
      const plan = buildSpawn(agent.command, args)
      child = spawn(plan.file, plan.args, {
        cwd: cwd || undefined,
        env,
        shell: plan.shell,
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      })
    } catch (err) {
      if (promptFile) try { fs.rmSync(promptFile, { force: true }); } catch { /* 删不掉就留给系统清理 */ }
      return resolve({ ok: false, output: '', error: `spawn failed / 启动失败：${err.message}` })
    }

    let out = ''
    let errText = ''
    let pending = ''
    let done = false
    let timer = null
    let stallTimer = null
    let onAbort = null
    const startedAt = Date.now()

    const finish = (ok, error, extra = {}) => {
      if (done) return
      done = true
      if (timer) clearTimeout(timer)
      if (stallTimer) clearTimeout(stallTimer)
      if (signal && onAbort) signal.removeEventListener('abort', onAbort)
      if (promptFile) try { fs.rmSync(promptFile, { force: true }); } catch { /* 删不掉就留给系统清理 */ }
      const parsed = parseOutput(format, out, prompt)
      resolve({
        ok: ok && !parsed.isError,
        output: String(parsed.text || '').trim(),
        raw: out,
        usage: parsed.usage,
        sessionId: parsed.sessionId || '',
        durationMs: Date.now() - startedAt,
        error: error || (parsed.isError ? String(parsed.text || 'error').slice(-1200) : undefined),
        ...extra,
      })
    }

    const armStall = () => {
      if (!stallMs) return
      if (stallTimer) clearTimeout(stallTimer)
      stallTimer = setTimeout(() => {
        killTree(child)
        finish(false, `stalled ${Math.round(stallMs / 1000)}s / 锦衣卫：${Math.round(stallMs / 1000)} 秒无动静，已拿下`, { stalled: true })
      }, stallMs)
    }
    armStall()

    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (text) => {
      if (out.length < MAX_OUTPUT) out += text
      armStall()
      if (!onData) return
      if (format === 'text') { onData(text); return }
      pending += text
      const lines = pending.split(/\r?\n/)
      pending = lines.pop()
      for (const line of lines) {
        const shown = tailLine(format, line)
        if (shown) onData(`${shown}\n`)
      }
    })
    child.stderr.on('data', (text) => {
      if (errText.length < 40_000) errText += text
      armStall()
    })
    child.stdin.on('error', () => {})
    child.on('error', (err) => finish(false, `process error / 子进程错误：${err.message}`))
    child.on('close', (code) => {
      if (code === 0) finish(true)
      else finish(false, `exit ${code}${errText ? `: ${errText.trim().slice(-1200)}` : ''}`)
    })

    const limit = Number(timeoutMs || agent.timeoutMs || 600000)
    timer = setTimeout(() => {
      killTree(child)
      finish(false, `timeout ${Math.round(limit / 1000)}s / 超时已终止`)
    }, limit)

    if (signal) {
      onAbort = () => {
        killTree(child)
        finish(false, 'cancelled / 已取消')
      }
      signal.addEventListener('abort', onAbort, { once: true })
    }

    if (mode === 'arg' || mode === 'file') {
      child.stdin.end()
    } else {
      child.stdin.end(prompt)
    }
  })
}

// ========== 导出 ==========
export { resolveCommand, findDshCli, locateEntry, catalogEntry, catalogOfAgent, catalogSignedIn, catalogInstallPlan, installText, openTerminal }
export default runAgent
