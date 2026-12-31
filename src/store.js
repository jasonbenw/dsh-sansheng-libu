import { AsyncLocalStorage } from 'node:async_hooks'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { initialRoles, initialState, validateRoleConfig, DEFAULT_LOCAL_PROVIDER, DEFAULT_LOCAL_MODEL } from './domain.js'

/** Own application ledger. Session events remain owned by DSH; this is project metadata only. */
export class ProjectStore {
  constructor(file) {
    this.file = file
    this.state = initialState()
    this.chain = Promise.resolve()
    this.transaction = new AsyncLocalStorage()
    this.ready = this.load()
  }
  async load() {
    try {
      const raw = await readFile(this.file, 'utf8')
      const saved = JSON.parse(raw)
      if (saved?.schema !== 1 && saved?.schema !== 2 && saved?.schema !== 3) throw new Error('不支持的项目台账版本')
      const defaults = initialState()
      this.state = {
        ...defaults, ...saved,
        schema: 3,
        attachmentsMeta: { root: 'sansheng-liubu-attachments', version: 1, ...(saved.attachmentsMeta ?? {}) },
        config: {
          ...defaults.config, ...(saved.config ?? {}),
          concurrency: Math.min(8, Math.max(1, Number(saved.config?.concurrency) || 2)),
          theme: saved.config?.theme === 'edict' ? 'edict' : 'qianqing',
          chatMode: saved.config?.chatMode === 'slow' ? 'slow' : 'fast',
          roles: Object.fromEntries(Object.entries(defaults.config.roles).map(([roleId, role]) => {
            const savedRole = saved.config?.roles?.[roleId] ?? {}
            const validated = validateRoleConfig({ [roleId]: {...role,...savedRole} })[roleId] ?? {}
            return [roleId, {
              ...role,
              ...savedRole,
              ...validated,
              // 旧数据中 provider/model 为空时，回填本地默认模型（schema 3 迁移）
              provider: validated.followDefault ? '' : validated.provider || savedRole.provider || DEFAULT_LOCAL_PROVIDER,
              model: validated.followDefault ? '' : validated.model || savedRole.model || DEFAULT_LOCAL_MODEL,
            }]
          })),
        },
        audit: Array.isArray(saved.audit) ? saved.audit : [],
        chats: Array.isArray(saved.chats) ? saved.chats : [],
      }
      this.disk = raw
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error
    }
  }
  async refresh() {
    const run = this.chain.then(async () => {
      await this.ready
      const raw = await this.readDisk()
      if (raw !== undefined && raw !== this.disk) await this.load()
    })
    this.chain = run.catch(() => {})
    return run
  }
  async readDisk() {
    try { return await readFile(this.file,'utf8') }
    catch (error) { if (error.code!=='ENOENT') throw error }
  }
  snapshot() { return this.transaction.getStore() ?? this.state }
  async mutate(change) {
    const run = this.chain.then(async () => {
      await this.ready
      await mkdir(dirname(this.file), { recursive: true })
      const lock = this.file + '.writing'
      try { await mkdir(lock) } catch (error) {
        if (error.code !== 'EEXIST') throw error
        throw Error('台账正在写入，稍后刷新再试。若持续出现，请检查其他实例和写入锁。')
      }
      try {
        const raw = await this.readDisk()
        if (raw !== this.disk) {
          if (raw === undefined) throw Error('台账文件已移走，已停止写入，请恢复后刷新')
          await this.load()
          throw Error('另一窗口已更新台账，请核对最新内容后重试')
        }
        const draft = structuredClone(this.state)
        const value = await this.transaction.run(draft, change, draft)
        draft.revision = this.state.revision + 1
        draft.updatedAt = Date.now()
        // 临时文件名唯一化，避免同进程并发写互相抢文件导致 rename ENOENT
        const tmp = `${this.file}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`
        try {
          const next = JSON.stringify(draft, null, 2)
          await writeFile(tmp, next, {encoding:'utf8',mode:0o600})
          if (raw !== undefined) {
            const previous = tmp + '.prev'
            try {
              // 删除密奏后，恢复副本也不再包含已删除的会话。
              const retained = new Set(draft.chats.map(chat => chat.id))
              const chats = this.state.chats.filter(chat => retained.has(chat.id))
              const backup = chats.length === this.state.chats.length ? raw :
                JSON.stringify({...JSON.parse(raw),chats},null,2)
              await writeFile(previous, backup, {encoding:'utf8',mode:0o600})
              await rename(previous, this.file+'.previous')
            } finally { await rm(previous,{force:true}).catch(()=>{}) }
          }
          await rename(tmp, this.file)
          this.disk = next
          this.state = draft
        } catch (error) {
          await rm(tmp, { force: true }).catch(() => {})
          throw error
        }
        return value
      } finally {
        await rm(lock, {recursive:true,force:true})
      }
    })
    this.chain = run.then(() => undefined, () => undefined)
    return run
  }
  close() { return this.chain }
}
