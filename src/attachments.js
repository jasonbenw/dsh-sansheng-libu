/**
 * 附件管理模块 — 处理文件上传、存储与下载。
 * 存储布局：~/.dsh/sansheng-liubu-attachments/<kind>/<refId>/<filename>
 */
import { mkdir, writeFile, readFile, readdir, stat, rm } from 'node:fs/promises'
import { join, dirname, extname, basename } from 'node:path'
import { randomBytes } from 'node:crypto'

const MAX_FILE_BYTES = 50 * 1024 * 1024 // 50MB 单文件上限
const ALLOWED_MIME_PREFIXES = [
  'image/', 'audio/', 'video/', 'text/', 'application/pdf',
  'application/json', 'application/zip', 'application/x-zip',
  'application/msword', 'application/vnd.openxmlformats-officedocument',
  'application/vnd.ms-excel', 'application/vnd.ms-powerpoint',
  'application/octet-stream',
]

export function attachmentsRoot(dshHomeFn) {
  return dshHomeFn('sansheng-liubu-attachments')
}

function safeFilename(name) {
  // 保留中日韩文字、字母数字、点、下划线、连字符；替换路径分隔符等危险字符
  const cleaned = basename(String(name ?? 'file'))
    .replace(/[/\\?%*:|"<>\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120)
  return cleaned === '' ? 'file' : cleaned
}

function mimeAllowed(mime) {
  if (!mime || typeof mime !== 'string') return true
  return ALLOWED_MIME_PREFIXES.some(prefix => mime.startsWith(prefix))
}

export async function parseMultipart(req, maxBytes = 60 * 1024 * 1024) {
  const contentType = req.headers['content-type'] || ''
  const match = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType)
  if (!match) throw new Error('请求不是 multipart/form-data')
  const boundary = (match[1] || match[2]).trim()
  if (boundary === '') throw new Error('multipart 缺少 boundary')

  const chunks = []
  let bytes = 0
  for await (const chunk of req) {
    bytes += chunk.length
    if (bytes > maxBytes) throw new Error('上传内容过大（超过 60MB）')
    chunks.push(chunk)
  }
  const buffer = Buffer.concat(chunks)
  const delimiter = Buffer.from(`--${boundary}`, 'utf8')

  const fields = {}
  const files = []
  let cursor = buffer.indexOf(delimiter)
  while (cursor !== -1) {
    const partStart = cursor + delimiter.length
    // 结束标记 "--" 表示最后一段
    if (buffer.slice(partStart, partStart + 2).toString('latin1') === '--') break
    // 跳过分隔符后的 CRLF
    let bodyStart = partStart
    if (buffer.slice(bodyStart, bodyStart + 2).toString('latin1') === '\r\n') bodyStart += 2

    const next = buffer.indexOf(delimiter, bodyStart)
    const partEnd = next === -1 ? buffer.length : next
    // 去掉结尾的 CRLF
    let realEnd = partEnd
    if (buffer.slice(realEnd - 2, realEnd).toString('latin1') === '\r\n') realEnd -= 2

    const headerEnd = buffer.indexOf('\r\n\r\n', bodyStart)
    if (headerEnd !== -1 && headerEnd < realEnd) {
      const rawHeaders = buffer.slice(bodyStart, headerEnd).toString('utf8')
      const bodyBuffer = buffer.slice(headerEnd + 4, realEnd)

      const nameMatch = /name="([^"]+)"/.exec(rawHeaders)
      const fileMatch = /filename="([^"]*)"/.exec(rawHeaders)
      const typeMatch = /content-type:\s*(.+)/i.exec(rawHeaders)
      if (nameMatch) {
        if (fileMatch && fileMatch[1]) {
          // RFC 5987: filename*=UTF-8''<percent-encoded>
          const extended = /filename\*=\s*UTF-8''([^;\r\n]+)/i.exec(rawHeaders)
          const decodedName = extended !== null
            ? decodeURIComponent(extended[1].trim())
            : fileMatch[1]
          files.push({
            field: nameMatch[1],
            filename: decodedName,
            mime: typeMatch ? typeMatch[1].trim() : 'application/octet-stream',
            data: bodyBuffer,
          })
        } else {
          fields[nameMatch[1]] = bodyBuffer.toString('utf8')
        }
      }
    }
    cursor = next
  }
  return { fields, files }
}

export async function saveAttachment(root, kind, refId, file) {
  if (!mimeAllowed(file.mime)) throw new Error(`不支持的文件类型：${file.mime}`)
  if (file.data.length === 0) throw new Error('文件内容为空')
  if (file.data.length > MAX_FILE_BYTES) throw new Error('单个文件超过 50MB 限制')

  const safeRef = String(refId || 'misc').replace(/[^\w-]/g, '_').slice(0, 80)
  const dir = join(root, String(kind || 'misc').replace(/[^\w-]/g, '_').slice(0, 40), safeRef)
  await mkdir(dir, { recursive: true })

  const ext = extname(file.filename).slice(0, 16)
  const unique = randomBytes(4).toString('hex')
  const filename = `${Date.now()}-${unique}${ext}`
  const safeName = safeFilename(file.filename)
  const filePath = join(dir, filename)
  await writeFile(filePath, file.data)

  return {
    id: `att-${unique}`,
    name: safeName,
    storedAs: filename,
    path: filePath,
    relativePath: join(String(kind), safeRef, filename),
    mime: file.mime,
    size: file.data.length,
    uploadedAt: Date.now(),
  }
}

export async function listAttachments(root, kind, refId) {
  const dir = join(root, String(kind || 'misc').replace(/[^\w-]/g, '_').slice(0, 40), String(refId || '').replace(/[^\w-]/g, '_').slice(0, 80))
  try {
    const entries = await readdir(dir)
    const out = []
    for (const entry of entries) {
      const full = join(dir, entry)
      const s = await stat(full)
      if (s.isFile()) out.push({ name: entry, path: full, size: s.size, mtime: s.mtimeMs })
    }
    return out
  } catch (error) {
    if (error?.code === 'ENOENT') return []
    throw error
  }
}

export async function readAttachment(root, relativePath) {
  const full = join(root, relativePath)
  if (!full.startsWith(root)) throw new Error('非法路径')
  return readFile(full)
}

export async function removeAttachments(root, kind, refId) {
  const dir = join(root, String(kind || 'misc').replace(/[^\w-]/g, '_').slice(0, 40), String(refId || '').replace(/[^\w-]/g, '_').slice(0, 80))
  await rm(dir, { recursive: true, force: true })
}

/** 删除单个附件文件（按相对路径），返回删除结果。路径穿越会被拦截。 */
export async function removeAttachment(root, relativePath) {
  const full = join(root, relativePath)
  if (!full.startsWith(root)) throw new Error('非法路径')
  try {
    await rm(full, { force: false })
    return { path: relativePath, deleted: true }
  } catch (error) {
    if (error?.code === 'ENOENT') return { path: relativePath, deleted: false, note: '文件已不存在' }
    throw error
  }
}