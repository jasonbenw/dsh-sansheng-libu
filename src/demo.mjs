// 无需真实台账的首次接入演示，退出后清除演示数据。
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = await mkdtemp(join(tmpdir(),'sansheng-demo-'))
try {
  const id = 'edict-demo'
  const dir = join(root,'sansheng-data','edicts',id)
  await mkdir(dir,{recursive:true})
  await writeFile(join(dir,'edict.json'),JSON.stringify({
    id,status:'review',stage:'rechecking',steps:[{status:'done'},{status:'done'}],recheck:{verdict:'reject'}
  }))
  await mkdir(join(root,'sansheng-readers'))
  await writeFile(join(root,'sansheng-readers','demo.json'),JSON.stringify({version:1,edicts:[id]}))
  process.env.DSH_HOME = root
  process.env.SANSHENG_READER = 'demo'
  delete process.env.SANSHENG_DRAFTS
  await import('./mcp.mjs')
} finally {
  await rm(root,{recursive:true,force:true})
}
