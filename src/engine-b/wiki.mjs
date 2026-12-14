/**
 * Wiki 知识库 - 移植自竞品 wiki.mjs
 * 跨奏折知识沉淀
 */
import fs from 'node:fs'
import path from 'node:path'

const MAX_WIKI = 2000

export function createWiki(root) {
  const file = path.join(root, 'wiki', 'entries.json')
  let data
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    data = { version: 1, entries: [] }
  }
  if (!Array.isArray(data.entries)) data.entries = []

  const save = () => {
    // 临时文件名唯一化：并发 save 会互相抢走固定 .tmp 文件导致 rename ENOENT
    const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`
    try {
      fs.writeFileSync(tmp, JSON.stringify(data), 'utf8')
      fs.renameSync(tmp, file)
    } catch (error) {
      try { fs.rmSync(tmp, { force: true }) } catch { /* 清理失败不掩盖原始错误 */ }
      throw error
    }
  }

  function addEntry(entry) {
    const entryWithId = {
      id: `wiki-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ...entry,
      createdAt: Date.now(),
      updatedAt: Date.now()
    }
    data.entries.push(entryWithId)
    if (data.entries.length > 2000) data.entries.splice(0, data.entries.length - 2000)
    save()
    return entryWithId
  }

  function search(query) {
    const q = String(query || '').toLowerCase()
    if (!q) return []
    return data.entries.filter(e =>
      e.title?.toLowerCase().includes(query) ||
      e.content?.toLowerCase().includes(query) ||
      e.tags?.some(t => t.toLowerCase().includes(query))
    )
  }

  function get(id) {
    return data.entries.find(e => e.id === id)
  }

  function update(id, updates) {
    const idx = data.entries.findIndex(e => e.id === id)
    if (idx >= 0) {
      data.entries[idx] = { ...data.entries[idx], ...updates, updatedAt: Date.now() }
      save()
      return data.entries[idx]
    }
    return null
  }

  function remove(id) {
    const idx = data.entries.findIndex(e => e.id === id)
    if (idx >= 0) {
      data.entries.splice(idx, 1)
      save()
      return true
    }
    return false
  }

  function list(filter = {}) {
    let entries = data.entries
    if (filter.category) {
      entries = entries.filter(e => e.category === filter.category)
    }
    if (filter.tags) {
      entries = entries.filter(e => e.tags?.some(t => filter.tags.includes(t)))
    }
    return entries.sort((a, b) => b.updatedAt - a.updatedAt)
  }

  return { file, addEntry, get, update, remove, list, search }
}

export default createWiki
