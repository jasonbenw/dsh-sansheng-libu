// 双引擎联动与测试样例测试
// 覆盖：样例库 API、一键下旨、工作包→奏折、编码产出→交付物
import { test } from 'node:test'

import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const tempHome = await mkdtemp(join(tmpdir(), 'sansheng-link-test-'))
process.env.DSH_HOME = tempHome

export const { apply } = await import('../../index.js')
test.after(()=>rm(tempHome,{recursive:true,force:true,maxRetries:3}))

export function createHarness() {
  const routes = []
  const skills = []
  const tools = []
  const registry = {
    webServer: { register: (route) => { routes.push(route); return () => {} } },
    skills: { register: (skill) => { skills.push(skill); return () => {} } },
    tools: { register: (tool) => { tools.push(tool); return () => {} } },
    systemPrompt: { section: () => () => {} },
    agents: { on: () => () => {} },
    agentPresets: {},
    agentDefaultModel: {},
  }
  const ctx = {
    ...registry,
    get: (name) => registry[name],
    effect: (fn) => { const dispose = fn(); return dispose },
    inject: (deps, fn) => {
      const scoped = { ...registry }
      const first = registry[deps[0]]
      if (first && typeof first.on === 'function' && typeof scoped.on !== 'function') {
        scoped.on = (...args) => first.on(...args)
      }
      return fn(scoped)
    },
  }
  return { ctx, routes, skills, tools }
}

function createRes() {
  const chunks = []
  return {
    statusCode: 200,
    headers: {},
    writeHead(status, headers) { this.statusCode = status; this.headers = headers || {}; return this },
    end(payload) { if (payload !== undefined) chunks.push(String(payload)); this.body = chunks.join('') },
    write(chunk) { chunks.push(String(chunk)) },
  }
}

export async function callApi(harness, method, pathname, body, requestOptions={}) {
  const route = harness.routes.find(item => item.kind === 'prefix')
  const res = createRes()
  const req = {
    method,
    url: pathname,
    headers: { 'content-type': 'application/json' },
    ...requestOptions,
    async *[Symbol.asyncIterator]() {
      if (body !== undefined) yield Buffer.from(JSON.stringify(body))
    },
  }
  await route.handler(req, res, {principal:{kind:'owner'},signal:new AbortController().signal})
  return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : null }
}
