/**
 * 史馆/教训 - 移植自竞品 annals.mjs
 * 跨奏折的经验沉淀、教训沉淀
 */
import fs from 'node:fs'
import path from 'node:path'

const MAX_ANNALS = 1000

export function createAnnals(root) {
  const file = path.join(root, 'annals', 'lessons.json')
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

  function addLesson(lesson) {
    const entry = {
      id: `lesson-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ...lesson,
      createdAt: Date.now(),
      updatedAt: Date.now()
    }
    data.entries.push(entry)
    if (data.entries.length > MAX_ANNALS) data.entries.splice(0, data.entries.length - MAX_ANNALS)
    save()
    return entry
  }

  function getLessons(filter = {}) {
    let entries = data.entries
    if (filter.projectId) {
      entries = entries.filter(e => e.projectId === filter.projectId)
    }
    if (filter.category) {
      entries = entries.filter(e => e.category === filter.category)
    }
    if (filter.since) {
      entries = entries.filter(e => e.createdAt >= filter.since)
    }
    if (filter.until) {
      entries = entries.filter(e => e.createdAt <= filter.until)
    }
    return entries.sort((a, b) => b.createdAt - a.createdAt)
  }

  function searchLessons(query) {
    const q = String(query || '').toLowerCase()
    if (!q) return []
    return data.entries.filter(e =>
      e.title?.toLowerCase().includes(query) ||
      e.content?.toLowerCase().includes(query) ||
      e.tags?.some(t => t.toLowerCase().includes(query))
    )
  }

  return { file, addLesson, getLessons, searchLessons, entries: () => data.entries }
}

export default createAnnals
