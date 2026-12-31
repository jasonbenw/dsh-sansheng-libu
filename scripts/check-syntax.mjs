import './sync-client.mjs'
import { readdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
const files = ['scripts/sync-client.mjs','index.js', 'client.js', 'scripts/check-syntax.mjs',
  ...readdirSync('src', { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile() && /\.m?js$/.test(entry.name))
    .map(entry => entry.parentPath + '/' + entry.name)]
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], { stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}
console.log('语法检查通过，共 ' + files.length + ' 个文件')
