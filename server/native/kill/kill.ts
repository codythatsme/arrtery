// Kill a database writer between commits and check every complete line it reported.
import * as fs from 'node:fs'
import { join, resolve } from 'node:path'
import { homedir, tmpdir } from 'node:os'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { Random } from '../../../tools/mock/fixtures.ts'
export function build(name: string, folder: string) {
  const root = resolve(import.meta.dirname, '../../..'),
    program = join(folder, 'writer')
  const slot = [process.execPath, join(root, 'tools/slot.ts')]
  execFileSync(slot[0], [slot[1], '--alone', ...slot, 'blood', 'build', name, '--dev', '-o', program], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, PATH: join(homedir(), '.blood/bin') + ':' + process.env.PATH },
  })
  return program
}
if (import.meta.main) {
  const args = process.argv.slice(2),
    rounds = Number(args.find((a) => /^\d+$/.test(a)) ?? 40)
  const name = args.find((a) => !/^\d+$/.test(a)) ?? 'native.kill.main'
  const folder = fs.mkdtempSync(join(tmpdir(), 'arrtery-kill-'))
  const dice = new Random(process.env.SEED ?? String(Date.now()))
  let told = 0
  try {
    const program = build(name, folder),
      safe = new Set<string>()
    for (let turn = 0; turn < rounds; turn++) {
      if (turn % 10 === 0) safe.clear()
      const database = join(folder, Math.floor(turn / 10) + '.db')
      const writer = spawn(program, [database, 'write'], { stdio: ['ignore', 'pipe', 'inherit'] })
      const done = once(writer, 'close'),
        chunks: Buffer[] = []
      writer.stdout.on('data', (b) => chunks.push(b))
      await delay(dice.uniform(20, 400))
      writer.kill('SIGKILL')
      if ((await done)[1] !== 'SIGKILL') throw Error(`round ${turn}: the writer ended by itself`)
      for (const line of Buffer.concat(chunks).toString().split('\n').slice(0, -1)) {
        safe.add(line)
        told++
      }
      if (!fs.existsSync(database)) continue
      const [sound, ...there] = execFileSync(program, [database, 'check'], {
        encoding: 'utf8',
        timeout: 60000,
        maxBuffer: 64000000,
      }).split('\n')
      if (sound !== 'sound') throw Error(`round ${turn}: the database is ${sound}`)
      const lost = safe.difference(new Set(there))
      if (lost.size) throw Error(`round ${turn}: ${lost.size} things were reported safe and are gone`)
    }
    if (told < rounds) throw Error('the writer was killed before it wrote anything, so this proved nothing')
    console.log(`= killed ${rounds} times: ${told} things reported safe, all there, every file sound`)
  } finally {
    fs.rmSync(folder, { recursive: true, force: true })
  }
}
