import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { initialRoles, initialState, validateRoleConfig, DEFAULT_LOCAL_PROVIDER, DEFAULT_LOCAL_MODEL } from './domain.js'

/** Own application ledger. Session events remain owned by DSH; this is project metadata only. */
export class ProjectStore {
  constructor(file) {
    this.file = file
    this.state = initialState()
    this.chain = Promise.resolve()
    this.ready = this.load()
  }
  async load() {
    try {
      const saved = JSON.parse(await readFile(this.file, 'utf8'))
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
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error
    }
  }
  snapshot() { return this.state }
  async mutate(change) {
    const run = this.chain.then(async () => {
      await this.ready
      const backup = structuredClone(this.state)
      try {
        const value = await change(this.state)
        this.state.revision = backup.revision + 1
        this.state.updatedAt = Date.now()
        await mkdir(dirname(this.file), { recursive: true })
        // 临时文件名唯一化，避免同进程并发写互相抢文件导致 rename ENOENT
        const tmp = `${this.file}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`
        try {
          await writeFile(tmp, JSON.stringify(this.state, null, 2), 'utf8')
          await rename(tmp, this.file)
        } catch (error) {
          await rm(tmp, { force: true }).catch(() => {})
          throw error
        }
        return value
      } catch (error) {
        this.state = backup
        throw error
      }
    })
    this.chain = run.then(() => undefined, () => undefined)
    return run
  }
  close() { return this.chain }
}
