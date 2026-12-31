import { mkdir, readdir, rmdir, unlink, writeFile } from 'node:fs/promises'
import { hostname } from 'node:os'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'

const host = Buffer.from(hostname()).toString('hex')
const busy = () => Error('台账正在写入，请稍后刷新重试。若持续出现，请检查其他实例和写入锁。')

// 只清理可证实已退出的同机进程。唯一标记防止竞争清理者误删新持有者。
async function reclaim(dir) {
  const entries = await readdir(dir)
  if (entries.length !== 1) throw busy()
  const [machine,pid,nonce,extra] = entries[0].split('.')
  if (machine !== host || !/^[1-9]\d*$/.test(pid) || !/^[a-f0-9-]{36}$/.test(nonce) || extra !== undefined) throw busy()
  try { process.kill(Number(pid),0); throw busy() }
  catch (error) { if (error.code !== 'ESRCH') throw busy() }
  await unlink(join(dir,entries[0]))
  await rmdir(dir)
}

export async function lockLedger(file) {
  const dir = file+'.writing'
  const marker = join(dir,[host,process.pid,randomUUID()].join('.'))
  try { await mkdir(dir,{mode:0o700}) }
  catch (error) {
    if (error.code !== 'EEXIST') throw error
    try { await reclaim(dir); await mkdir(dir,{mode:0o700}) }
    catch { throw busy() }
  }
  try { await writeFile(marker,'',{flag:'wx',mode:0o600}) }
  catch (error) { await rmdir(dir).catch(()=>{}); throw error }
  return async () => {
    await unlink(marker)
    await rmdir(dir)
  }
}
