/**
 * PMI 知识库模块 — 扫描 knowledge/ 目录构建结构化索引，支持关键词检索。
 */
import { readdir, readFile } from 'node:fs/promises'
import { join, extname } from 'node:path'

const CATEGORIES = [
  { dir: 'domains', label: '十大知识领域' },
  { dir: 'process-groups', label: '五大过程组' },
  { dir: 'gates', label: '门禁清单' },
  { dir: 'templates', label: '模板' },
  { dir: 'formulas', label: '公式速查' },
]

/** 从 markdown 文件提取结构：frontmatter + 标题 + 摘要 */
function parseKnowledgeFile(raw, category, filename) {
  const frontmatter = /^---\n([\s\S]*?)\n---\n?/.exec(raw)
  let title = filename.replace(/\.md$/, '').replace(/[-_]/g, ' ')
  let tags = ''
  let summary = ''
  let body = raw
  if (frontmatter) {
    const fm = frontmatter[1]
    title = /^title:\s*(.+)$/m.exec(fm)?.[1]?.trim() || title
    tags = /^tags:\s*(.+)$/m.exec(fm)?.[1]?.trim() || ''
    summary = /^summary:\s*(.+)$/m.exec(fm)?.[1]?.trim() || ''
    body = raw.slice(frontmatter[0].length)
  }
  // 取 body 前 200 字作为摘要补充
  if (!summary) {
    const firstPara = body.split(/\n\s*\n/).find(p => p.trim().length > 20 && !p.trim().startsWith('#'))
    summary = firstPara ? firstPara.trim().slice(0, 200) : ''
  }
  return { id: `${category}/${filename.replace(/\.md$/, '')}`, category, title, tags, summary, body, filename }
}

/** 扫描 knowledge/ 目录，构建知识库索引 */
export async function loadKnowledgeBase(knowledgeRoot) {
  const entries = []
  for (const cat of CATEGORIES) {
    const dir = join(knowledgeRoot, cat.dir)
    let files = []
    try {
      files = (await readdir(dir)).filter(f => extname(f) === '.md')
    } catch { continue }
    for (const file of files) {
      try {
        const raw = await readFile(join(dir, file), 'utf8')
        entries.push(parseKnowledgeFile(raw, cat.dir, file))
      } catch { /* 跳过无法读取的文件 */ }
    }
  }
  return {
    entries,
    categories: CATEGORIES.map(c => ({ ...c, count: entries.filter(e => e.category === c.dir).length })),
    total: entries.length,
  }
}

/** 关键词检索知识库 */
export function searchKnowledge(kb, query, options = {}) {
  const q = String(query || '').trim().toLowerCase()
  if (!q) return []
  const terms = q.split(/\s+/).filter(t => t.length > 0)
  const limit = options.limit || 10
  const category = options.category || ''

  const scored = kb.entries
    .filter(e => !category || e.category === category)
    .map(e => {
      const haystack = `${e.title} ${e.tags} ${e.summary} ${e.body}`.toLowerCase()
      let score = 0
      for (const term of terms) {
        if (e.title.toLowerCase().includes(term)) score += 10
        if (e.tags.toLowerCase().includes(term)) score += 5
        if (e.summary.toLowerCase().includes(term)) score += 3
        const bodyCount = haystack.split(term).length - 1
        score += Math.min(bodyCount, 5)
      }
      return { ...e, score }
    })
    .filter(e => e.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)

  // 返回时去掉完整 body，只保留摘要和匹配片段
  return scored.map(e => {
    const snippets = []
    for (const term of terms) {
      const idx = e.body.toLowerCase().indexOf(term)
      if (idx >= 0) {
        snippets.push(e.body.slice(Math.max(0, idx - 80), Math.min(e.body.length, idx + term.length + 120)).trim())
      }
      if (snippets.length >= 3) break
    }
    return { id: e.id, category: e.category, title: e.title, tags: e.tags, summary: e.summary, score: e.score, snippets }
  })
}

/** 获取单条知识的完整内容 */
export async function getKnowledgeEntry(knowledgeRoot, entryId) {
  const [category, filename] = String(entryId).split('/')
  if (!category || !filename) throw new Error('无效的知识条目 ID')
  if (!CATEGORIES.some(c => c.dir === category)) throw new Error('无效的知识分类')
  const safeName = filename.replace(/[^\w-]/g, '')
  const file = join(knowledgeRoot, category, `${safeName}.md`)
  if (!file.startsWith(knowledgeRoot)) throw new Error('非法路径')
  const raw = await readFile(file, 'utf8')
  return parseKnowledgeFile(raw, category, `${safeName}.md`)
}
