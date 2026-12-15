import test from 'node:test'
import assert from 'node:assert/strict'

const source = await import('node:fs').then(fs => fs.readFileSync('sansheng-liubu/index.js', 'utf8'))
const client = await import('node:fs').then(fs => fs.readFileSync('sansheng-liubu/client.js', 'utf8'))

const ROUTES = ['/project/create','/project/update','/project/review','/risk/add','/change/add','/task/create','/task/update','/task/deliverable','/task/comment','/task/block','/task/unblock','/task/dispatch','/role/config','/chat/send','/chat/history']

test('host declares every route the client calls', () => {
  for (const route of ROUTES) assert.match(source, new RegExp(`'${route.replace(/\//g, '\\/')}'`), `host route missing: ${route}`)
  const calls = [...client.matchAll(/api\('([a-z\/-]+)'/g)].map(m => m[1])
  const reads = ['/state', '/models', '/skills']
  const writeCalls = calls.filter(call => !reads.includes(call))
  for (const call of writeCalls) assert.ok(ROUTES.includes(call), `client calls undeclared route: ${call}`)
})

test('client requests only host side routes', () => {
  const calls = [...client.matchAll(/api\('([a-z\/-]+)'/g)].map(m => m[1])
  const reads = calls.filter(c => c === '/state' || c === '/models' || c === '/skills')
  const writes = calls.filter(c => ROUTES.includes(c))
  assert.equal(calls.length, reads.length + writes.length)
  assert.ok(reads.includes('/state'), 'client must read /state')
  assert.ok(writes.includes('/task/dispatch'), 'client must dispatch')
})

test('agent tools exist with output contracts', () => {
  for (const name of ['sansheng_task_list','sansheng_task_get','sansheng_task_update','sansheng_task_deliverable','sansheng_task_comment','sansheng_project_get','sansheng_risk_add','sansheng_change_add']) {
    assert.match(source, new RegExp(`toolDefinition\\('${name}'`), `tool missing: ${name}`)
  }
  assert.match(source, /output:\s*\{\s*\n\s*schema:/, 'tools must declare output schema')
  assert.match(source, /source: \{ kind: 'user' \}/, 'dispatch must use user source')
})

test('dispatch uses configured per-role model and skills', () => {
  assert.match(source, /agentOptions/, 'dispatch must pass agentOptions')
  assert.match(source, /makeWorkOrder/, 'dispatch must build work order')
  assert.match(source, /skills\.register/, 'plugin must register PMP skills')
  assert.match(source, /listModels/, 'host must enumerate host models')
})
