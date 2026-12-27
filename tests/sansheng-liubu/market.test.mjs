import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, access } from 'node:fs/promises'

test('发现索引使用同版本公开包，标题、兼容范围和图标可用', async () => {
  const root = new URL('../../', import.meta.url)
  const read = async file => JSON.parse(await readFile(new URL(file, root), 'utf8'))
  const [manifest, locale, index] = await Promise.all(['package.json', 'locale/zh.json', 'market/index.json'].map(read))
  assert.equal(index.format, 1)
  assert.equal(index.plugins.length, 1)
  const [entry] = index.plugins
  assert.equal(entry.name, 'dsh-sansheng-libu')
  assert.equal(entry.repository.url, 'https://github.com/jasonbenw/dsh-sansheng-libu')
  assert.equal(entry.title.zh, locale.meta.title)
  assert.equal(entry.description, locale.meta.description)
  const [release] = entry.versions
  assert.equal(release.version, manifest.version)
  assert.equal(release.engines.dsh, manifest.engines.dsh)
  assert.deepEqual(release.source, { type: 'npm', registry: 'https://registry.npmjs.org/' })
  assert.ok(Number.isSafeInteger(release.publishTimestamp) && release.publishTimestamp > 0)
  if (!manifest.private) {
    assert.equal(entry.name, manifest.name)
    await access(new URL(entry.icon, new URL('market/index.json', root)))
  }
})
