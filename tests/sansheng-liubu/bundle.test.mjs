import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const root = new URL('../../', import.meta.url)

test('bundle manifest exposes host, client, locale and icon', async () => {
  const manifest = JSON.parse(await readFile(new URL('package.json', root), 'utf8'))
  assert.ok(['@local/sansheng-liubu', 'dsh-sansheng-libu'].includes(manifest.name))
  assert.equal(manifest.exports['.'], './index.js')
  assert.equal(manifest.exports['./client'], './client.js')
  assert.equal(manifest.exports['./icon'], './icon.svg')
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
  assert.ok(manifest.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-sidebar'))
})

test('patch mounts the package by its exact manifest name', async () => {
  const patch = await readFile(new URL('cordis.patch.yml', root), 'utf8')
  const manifest = JSON.parse(await readFile(new URL('package.json', root), 'utf8'))
  assert.deepEqual(patch.split('\n').map(line => line.trim()).filter(line => line.startsWith('name:')), [`name: '${manifest.name}'`])
  assert.doesNotMatch(patch, /name:\s*sansheng-liubu\s*$/m)
})

test('six PMP skills are packaged with valid frontmatter', async () => {
  for (const name of ['pmp-charter', 'pmp-wbs', 'pmp-schedule', 'pmp-cost', 'pmp-quality', 'pmp-risk']) {
    const body = await readFile(new URL(`skills/${name}/SKILL.md`, root), 'utf8')
    assert.match(body, new RegExp(`name: ${name}`))
    assert.match(body, /description:/)
  }
})
