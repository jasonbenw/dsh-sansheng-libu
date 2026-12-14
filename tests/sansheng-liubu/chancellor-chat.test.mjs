import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { DEFAULT_ROLES, PMI_KNOWLEDGE, initialState } from '../../src/domain.js'

const host = await readFile(new URL('../../index.js', import.meta.url), 'utf8')
const client = await readFile(new URL('../../client.js', import.meta.url), 'utf8')

test('PMI knowledge covers lifecycle, materials, gates, roles, EVM and risk', () => {
  const ids = PMI_KNOWLEDGE.map(entry => entry.id)
  for (const expected of ['lifecycle', 'materials', 'gates', 'roles', 'evm', 'risk']) {
    assert.ok(ids.includes(expected), `missing PMI knowledge section: ${expected}`)
  }
  for (const entry of PMI_KNOWLEDGE) {
    assert.ok(entry.title.length > 1)
    assert.ok(entry.summary.length > 5)
    assert.ok(entry.sections.length > 0)
    for (const section of entry.sections) {
      assert.ok(section.items.length > 0, `empty section: ${entry.id}/${section.name}`)
    }
  }
})

test('host exposes PMI knowledge and chat routes', () => {
  assert.match(host, /pmi: PMI_KNOWLEDGE/)
  assert.match(host, /'\/chat\/send'/)
  assert.match(host, /'\/chat\/history'/)
  assert.match(host, /runChatTurn/)
  assert.match(host, /readAssistantReply/)
})

test('chat has fast and slow modes with distinct behaviour', () => {
  assert.match(host, /mode === 'fast'/)
  assert.match(host, /mode === 'slow'/)
  assert.match(client, /'快速'/)
  assert.match(client, /'慢速'/)
  // slow mode must create a real task and dispatch it through the flow
  assert.match(host, /createTask\(/)
  assert.match(host, /dispatchTask\(task\.id/)
})

test('chancellor is the default conversation target', () => {
  assert.ok(DEFAULT_ROLES.some(role => role.id === 'chengxiang'))
  assert.match(host, /runChatTurn\('chengxiang'/)
  assert.match(client, /默认与丞相对话/)
})

test('宫墙、工作台和暗色模式使用当前主题配色', () => {
  assert.match(client, /--qc-wall:#1b0f10/)
  assert.match(client, /--qc-desk:#f4f4f2/)
  assert.ok(client.includes('--qc-bg:var(--qc-desk)'))
  assert.match(client, /--qc-gold:#b08a3c/)
  assert.match(client, /--qc-info:#2e6f9e/)
  assert.ok(client.includes('--qc-blue:var(--qc-info)'))
  assert.match(client, /--qc-gold:#7fa6e8/)
  assert.match(client, /data-theme="edict"/)
  assert.match(client, /乾清宫/)
})

test('chat and PMI surfaces exist in the page', () => {
  assert.match(client, /className: 'sh-chat'/)
  assert.match(client, /临朝议事/)
  assert.match(client, /PmiPage/)
  assert.match(client, /PMI 知识/)
})

test('state keeps chat history and theme configuration', () => {
  const state = initialState()
  assert.equal(state.config.theme, 'qianqing')
  assert.equal(state.config.chatMode, 'fast')
  assert.ok(Array.isArray(state.chats))
})
