// Interrupt each filing step on either side, then interrupt recovery too.
import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join, basename } from 'node:path'
import { execFile } from 'node:child_process'
import { deepStrictEqual } from 'node:assert'
import { build } from '../../native/kill/kill.ts'
const tales = ['film', 'pack', 'lent', 'linked', 'better', 'better-linked', 'taken', 'taken-here']
const folder = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'arrtery-kill-')))
function runner(program: string, dir: string) {
  fs.mkdirSync(dir)
  return (action: string, ...args: (number | string)[]) =>
    new Promise<string[]>((resolve, reject) => {
      execFile(
        program,
        [dir, action, ...args.slice(0, 2).map(String)],
        { timeout: 60000 },
        (error, out, err) => {
          const interrupted = action === 'go' && args.length
          if (
            error
              ? !interrupted || error.signal !== 'SIGKILL'
              : interrupted && action === 'go' && args[2] !== 'optional'
          )
            return reject(
              Error(
                `${action} ended with ${error?.signal ?? error?.code ?? 0}: ${out.slice(-500)}${err.slice(-500)}`,
              ),
            )
          resolve(out.trimEnd().split('\n'))
        },
      )
    })
}
function report(lines: string[]) {
  return [
    ...lines.filter((l) => !l.startsWith('news ')),
    ...new Set(lines.filter((l) => l.startsWith('news '))),
  ].sort()
}
function disk(lines: string[]) {
  const out: Record<string, string> = {}
  for (const line of lines) {
    const m = line.match(/^disk (\S+) (.+)$/)
    if (m && !m[2].endsWith('/.arrtery-folder')) out[m[2]] = m[1]
  }
  return out
}
type Disk = ReturnType<typeof disk>
function watchable(files: Disk) {
  return Object.keys(files).filter((p) => /^(films|tv)\/.*\.(mkv|avi)$/.test(p) && !p.includes('/down/'))
}
function look(before: Disk, after: Disk, there: Disk) {
  const known = new Set(Object.values(before)),
    whole = new Set<string>()
  for (const [path, what] of Object.entries(there)) {
    if (/^\.arrtery-.*\.part$/.test(basename(path))) continue
    if (!known.has(what)) throw Error(path + ' is not whole')
    whole.add(what)
  }
  for (const what of Object.values(after))
    if (!whole.has(what))
      throw Error('a file that should be here in the end is nowhere, not even where it came from')
  for (const [path, what] of Object.entries(before))
    if (after[path] === what && there[path] !== what)
      throw Error(path + ' was changed, and nobody asked for that')
  if (watchable(there).length < watchable(before).length)
    throw Error('an old copy is gone before there is another')
}
async function tell(program: string, tale: string) {
  const home = join(folder, tale)
  fs.mkdirSync(home)
  const first = runner(program, join(home, 'first')),
    calm = runner(program, join(home, 'calm'))
  await first('set', tale)
  const before = disk(await first('check'))
  await calm('set', tale)
  const said = await calm('go')
  if (said.length !== 1 || !/^steps \d+$/.test(said[0])) throw Error(tale + ': ' + said.join(' '))
  const steps = Number(said[0].split(' ')[1]),
    end = report(await calm('check')),
    after = disk(end)
  let index = 0
  async function worker() {
    while (index < steps * 2) {
      const i = index++,
        step = Math.floor(i / 2) + 1,
        when = i % 2 ? 'after' : 'before',
        dir = join(home, step + '-' + when)
      const run = runner(program, dir)
      try {
        await run('set', tale)
        await run('go', step, when)
        look(before, after, disk(await run('check')))
        await run('go', Math.max(1, Math.floor(step / 2)), 'after', 'optional')
        look(before, after, disk(await run('check')))
        await run('go')
        deepStrictEqual(report(await run('check')), end)
      } catch (e) {
        throw Error(`${tale}, killed ${when} step ${step} of ${steps}: ${e}`)
      } finally {
        fs.rmSync(dir, { recursive: true, force: true })
      }
    }
  }
  const results = await Promise.allSettled(Array.from({ length: 4 }, worker))
  for (const r of results) if (r.status === 'rejected') throw r.reason
  return steps
}
try {
  const program = process.env.ARRTERY_FILER || build('app.kill.main', folder)
  const names = process.argv.length > 2 ? process.argv.slice(2) : tales
  let total = 0
  for (const name of names) {
    if (!tales.includes(name)) throw Error('Unknown tale ' + name)
    const steps = await tell(program, name)
    console.log(`${name}: ${steps} steps`)
    total += steps
  }
  console.log(
    `= killed before and after each of ${total} steps in ${names.length} tales: every file whole, none lost, none twice`,
  )
} finally {
  fs.rmSync(folder, { recursive: true, force: true })
}
