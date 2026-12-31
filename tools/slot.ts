// An exclusive SQLite transaction is a portable process lock. The OS releases it even on a crash.
import { DatabaseSync } from 'node:sqlite'
import { homedir, setPriority } from 'node:os'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'

export async function lock(dir: string, count = 1, report = false) {
  mkdirSync(dir, { recursive: true })
  const slots = Array.from({ length: count }, (_, i) => new DatabaseSync(resolve(dir, `${i}.sqlite`)))
  let tell = Date.now() + 5000
  for (;;) {
    for (const slot of slots) {
      try {
        slot.exec('BEGIN EXCLUSIVE')
      } catch (e) {
        if (e.errcode === 5) continue
        throw e
      }
      for (const other of slots) if (other !== slot) other.close()
      return slot
    }
    if (report && Date.now() > tell) {
      console.error('waiting for a build slot')
      tell = Infinity
    }
    await delay(100)
  }
}
if (import.meta.main) {
  const args = process.argv.slice(2)
  let held: DatabaseSync | undefined
  if (args[0] === '--alone') {
    args.shift()
    held = await lock(resolve(import.meta.dirname, '../.dev/blood-lock'))
  } else if (!process.env.ARRTERY_IN_SLOT) {
    held = await lock(
      resolve(homedir(), '.cache/arrtery/slots'),
      Math.max(1, Number(process.env.ARRTERY_SLOTS || 2)),
      true,
    )
    process.env.ARRTERY_IN_SLOT = '1'
    // Yield to interactive work locally. On CI the timed tests share a runner with the other suites.
    if (!process.env.CI) setPriority(10)
  }
  if (!args.length) throw Error('Usage: ./dev slot COMMAND…')
  const child = spawn(args[0], args.slice(1), { stdio: 'inherit' })
  for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => child.kill(sig))
  child.on('exit', (code) => {
    held?.close()
    process.exitCode = code ?? 1
  })
}
