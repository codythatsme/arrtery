// Exercise the release planner against real tags, and the upload set against real tarballs.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { archive, PROCESSORS } from '../../tools/pack.ts'
import { checksums, plan, stamp } from '../../tools/release.ts'

const root = process.argv[2]
process.chdir(root)
const git = (...args: string[]) =>
  execFileSync(
    'git',
    [
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@example.com',
      '-c',
      'commit.gpgsign=false',
      '-c',
      'tag.gpgsign=false',
      ...args,
    ],
    { encoding: 'utf8' },
  ).trim()
git('init', '-q')
git('commit', '-qm', 'initial', '--allow-empty')
const first = git('rev-parse', 'HEAD')
assert.equal(plan(root, '0.1.0'), '0.1.0')
git('tag', 'v0.1.9')
git('commit', '-qm', 'next', '--allow-empty')
git('tag', 'v0.2.0-rc1')
assert.equal(plan(root, '0.1.0'), '0.1.10')
assert.equal(plan(root, '0.2.0'), '0.2.0')
git('tag', 'v0.1.10')
assert.equal(plan(root, '0.1.0'), '0.1.10')
git('checkout', '-q', '--detach', first)
assert.equal(plan(root, '0.1.0'), '')
mkdirSync('server/arrtery', { recursive: true })
const source = 'server/arrtery/web.blood'
writeFileSync(source, 'pub const VERSION: str = "0.1.0"\n')
assert.throws(() => stamp('../bad', root))
stamp('0.1.10', root)
assert.equal(readFileSync(source, 'utf8'), 'pub const VERSION: str = "0.1.10"\n')

const files: string[] = []
let sums = ''
for (const target of Object.keys(PROCESSORS).sort()) {
  const file = 'arrtery-' + target + '.tar.gz'
  const build = { version: '0.1.10', commit: first, target }
  const data = archive([
    { name: 'arrtery-0.1.10-' + target + '/build.json', body: Buffer.from(JSON.stringify(build)) },
  ])
  const line = createHash('sha256').update(data).digest('hex') + '  ' + file + '\n'
  writeFileSync(file, data)
  writeFileSync(file + '.sha256', line)
  files.push(file, file + '.sha256')
  sums += line
}
assert.deepEqual(checksums(root, '0.1.10', first), { files: [...files, 'SHA256SUMS'], sums })
assert.throws(() => checksums(root, '0.1.10', 'another commit'), /Wrong build/)
writeFileSync(files[0], 'truncated')
assert.throws(() => checksums(root, '0.1.10', first), /Wrong checksum/)
