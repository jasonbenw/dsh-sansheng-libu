import { createHash } from 'node:crypto'

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')

// 每个插件实例只保留最近的摘要，不缓存正文。重启或游标淘汰后自动回到全量。
export function createListDelta(limit = 24) {
  const snapshots = new Map()
  return (scope, cursor, payload, field) => {
    if (cursor === null) return payload
    const { [field]: rows, ...meta } = payload
    const ids = rows.map(row => row.id)
    if (ids.some(id => !id || typeof id !== 'string') || new Set(ids).size !== ids.length) return payload
    const hashes = new Map(rows.map(row => [row.id, digest(row)]))
    const header = Object.fromEntries(Object.entries(meta).map(([key,value])=>[key,digest([value])]))
    const next = digest([scope, header, [...hashes]])
    const prior = snapshots.get(cursor)
    snapshots.delete(next)
    snapshots.set(next, { scope, header, hashes })
    if (snapshots.size > limit) snapshots.delete(snapshots.keys().next().value)
    if (prior?.scope !== scope) return { ...payload, cursor:next }
    if (next === cursor) return { cursor:next, unchanged:true }
    return {
      cursor:next, base:cursor, ids,
      changes:rows.filter(row => prior.hashes.get(row.id) !== hashes.get(row.id)),
      meta:Object.fromEntries(Object.entries(meta).filter(([key])=>prior.header[key]!==header[key])),
      removed:Object.keys(prior.header).filter(key=>!Object.hasOwn(header,key)),
    }
  }
}
