// An invented release with one more schema step. The long statement lets tests interrupt an update.
import * as fs from 'node:fs'
import { join, dirname } from 'node:path'
import { homedir } from 'node:os'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { ROOT } from './schemas.ts'
import { lock } from './slot.ts'
import { version as current } from './pack.ts'
const there = join(ROOT, 'out/next'),
  sources = ['server', 'tools', 'tests', 'workspace.blood', 'package.lock']
export const PROGRAM = join(ROOT, 'out/arrtery-next')
const table = 'CREATE TABLE next_release(id INTEGER PRIMARY KEY, said TEXT NOT NULL) STRICT;'
const step =
  table +
  `
    INSERT INTO next_release(said) WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM n WHERE x < 1500000) SELECT 'counted to ' || max(x) FROM n;
    INSERT INTO next_release(said) SELECT 'the owner is ' || name FROM owner;
    INSERT INTO next_release(said) SELECT NULL FROM setting WHERE name = 'no upgrade';`
export function version() {
  const [major, minor] = current().split('.')
  return `${major}.${Number(minor) + 1}.0`
}
function replace(file: string, pattern: RegExp, change: (...args: string[]) => string) {
  const path = join(there, 'server', file),
    source = fs.readFileSync(path, 'utf8')
  if (!pattern.test(source)) throw Error('tools/next_release.ts cannot find ' + pattern)
  fs.writeFileSync(path, source.replace(pattern, change))
}
export async function build() {
  const held = await lock(join(ROOT, 'out/.next.lock'))
  try {
    const files = execFileSync('git', ['ls-files', '-coz', '--exclude-standard', '--', ...sources], {
      cwd: ROOT,
      encoding: 'utf8',
    })
      .split('\0')
      .filter((f) => f && fs.existsSync(join(ROOT, f)))
      .sort()
    const hash = createHash('sha256')
    for (const f of files) hash.update(f + '\0').update(fs.readFileSync(join(ROOT, f)))
    const digest = hash.digest('hex'),
      mark = join(there, 'built-from')
    if (fs.existsSync(PROGRAM) && fs.existsSync(mark) && fs.readFileSync(mark, 'utf8') === digest) return
    for (const f of sources) fs.rmSync(join(there, f), { recursive: true, force: true })
    for (const f of files) {
      fs.mkdirSync(dirname(join(there, f)), { recursive: true })
      fs.copyFileSync(join(ROOT, f), join(there, f))
    }
    replace(
      'arrtery/web.blood',
      /pub const VERSION: str = "[^"]+"/,
      () => `pub const VERSION: str = "${version()}"`,
    )
    replace(
      'store/schema.blood',
      /(priv const SCHEMA: str = ".*?)\n"/s,
      (_, body) => `${body}\n    ${table}\n"`,
    )
    replace(
      'store/upgrade.blood',
      /priv const STEPS: \[str; (\d+)\] = \[(.*?)\]\n/s,
      (_, n, body) => `priv const STEPS: [str; ${Number(n) + 1}] = [${body.trimEnd()}\n    "${step}"\n]\n`,
    )
    execFileSync(
      process.execPath,
      [join(ROOT, 'tools/slot.ts'), 'blood', 'build', 'app.dev.main', '--dev', '-o', PROGRAM + '.part'],
      {
        cwd: there,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, PATH: join(homedir(), '.blood/bin') + ':' + process.env.PATH },
      },
    )
    fs.renameSync(PROGRAM + '.part', PROGRAM)
    fs.writeFileSync(mark, digest)
  } finally {
    held.close()
  }
}
if (import.meta.main) {
  await build()
  console.log('= arrtery ' + version())
}
