// Build a reproducible release archive. The version is inside a stable download name.
import * as fs from 'node:fs'
import { join, resolve, basename } from 'node:path'
import { gzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { parseArgs } from 'node:util'
import { MACHINE } from './fetch.ts'
import { BLOOD } from './pins.ts'
const root = resolve(import.meta.dirname, '..')
export const PROCESSORS = {
  'macos-arm64': 'Apple M1 or newer',
  'linux-x86_64': 'any 64-bit Intel or AMD',
  'linux-arm64': 'any 64-bit ARM',
}
export const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
export function version() {
  return fs
    .readFileSync(join(root, 'server/arrtery/web.blood'), 'utf8')
    .match(/pub const VERSION: str = "([^"]+)"/)![1]
}
const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
function details(release = version()) {
  if (!semver.test(release)) throw Error('Invalid release version')
  const changed = git('status', '--porcelain', '--untracked-files=no') ? '+' : ''
  return {
    version: release,
    commit: git('rev-parse', 'HEAD') + changed,
    made: Number(git('log', '-1', '--format=%ct')),
    target: MACHINE,
    processor: PROCESSORS[MACHINE],
    blood: BLOOD,
  }
}
export type Entry = { name: string; body?: Buffer; executable?: boolean }
// ustar with fixed owners and times. An absent body denotes a directory.
export function archive(entries: Entry[], at = 0, level = 9) {
  const blocks: Buffer[] = []
  for (const { name, body, executable } of entries) {
    const header = Buffer.alloc(512)
    function octal(offset: number, value: number, width = 7) {
      header.write(value.toString(8).padStart(width, '0'), offset)
    }
    let path = body ? name : name + '/'
    if (Buffer.byteLength(path) > 100) {
      const split = path.indexOf('/', path.length - 100)
      if (
        split < 0 ||
        Buffer.byteLength(path.slice(0, split)) > 155 ||
        Buffer.byteLength(path.slice(split + 1)) > 100
      )
        throw Error('Path too long: ' + path)
      header.write(path.slice(0, split), 345)
      path = path.slice(split + 1)
    }
    header.write(path)
    octal(100, !body || executable ? 0o755 : 0o644)
    octal(108, 0)
    octal(116, 0)
    octal(124, body?.length ?? 0, 11)
    octal(136, at, 11)
    header.fill(32, 148, 156)
    header.write(body ? '0' : '5', 156)
    header.write('ustar\0' + '00', 257)
    octal(
      148,
      header.reduce((sum, b) => sum + b, 0),
      6,
    )
    header[154] = 0
    blocks.push(header)
    if (body) blocks.push(body, Buffer.alloc(-body.length & 511))
  }
  blocks.push(Buffer.alloc(1024))
  return gzipSync(Buffer.concat(blocks), { level })
}
export function tree(folder: string, prefix: string, dirs = true): Entry[] {
  const entries: Entry[] = []
  if (dirs) entries.push({ name: prefix })
  for (const file of fs.readdirSync(folder, { recursive: true, encoding: 'utf8' }).sort()) {
    const path = join(folder, file),
      name = join(prefix, file)
    if (fs.statSync(path).isDirectory()) {
      if (dirs) entries.push({ name })
    } else entries.push({ name, body: fs.readFileSync(path), executable: file === 'arrtery' })
  }
  return entries
}
if (import.meta.main) {
  if (process.argv[2] === '--version') {
    console.log(version())
    process.exit(0)
  }
  if (!MACHINE) throw Error(`arrtery is not made for ${process.platform} on ${process.arch}`)
  const { values } = parseArgs({
    options: {
      'release-version': { type: 'string' },
      out: { type: 'string' },
      program: { type: 'string' },
      web: { type: 'string' },
    },
  })
  const out = resolve(values.out ?? join(root, 'out')),
    web = values.web ?? join(root, 'out/web'),
    about = details(values['release-version'])
  const folder = join(out, `arrtery-${about.version}-${MACHINE}`),
    program = join(folder, 'arrtery')
  fs.rmSync(folder, { force: true, recursive: true })
  fs.mkdirSync(folder, { recursive: true })
  fs.copyFileSync(values.program ?? join(root, 'out/arrtery-release'), program)
  fs.chmodSync(program, 0o755)
  fs.cpSync(web, join(folder, 'web'), { recursive: true })
  fs.writeFileSync(join(folder, 'build.json'), JSON.stringify(about, null, 2) + '\n')
  fs.copyFileSync(join(root, 'LICENSE'), join(folder, 'LICENSE'))
  fs.copyFileSync(join(web, 'licences.txt'), join(folder, 'LICENCES.txt'))
  const repo = fs
    .readFileSync(join(root, 'server/app/updates.blood'), 'utf8')
    .match(/priv const MADE_AT: str = "([^"]+)"/)![1]
  fs.writeFileSync(
    join(folder, 'README.txt'),
    `arrtery ${about.version}

Start arrtery   ./arrtery start
Open it         http://localhost:4747 within the first hour to create your account
List commands   ./arrtery --help
Check access    ./arrtery status --json
Explore         ./arrtery help --search subtitles
Shell setup     ./arrtery completion bash  (also zsh and fish)
Remote use      ./arrtery status --server https://media.example --json
Reference       https://github.com/${repo}/blob/main/docs/cli-reference.md

https://github.com/${repo}
`,
  )
  const said = execFileSync(program, ['version'], { encoding: 'utf8', timeout: 30000 })
  if (!said.includes(about.commit.slice(0, 12)) || !said.split('\n')[0].endsWith(' ' + about.version))
    throw Error('it does not know what it was made from:\n' + said)
  const file = `arrtery-${MACHINE}.tar.gz`,
    data = archive(tree(folder, basename(folder)), about.made)
  const checksum = createHash('sha256').update(data).digest('hex') + '  ' + file + '\n'
  fs.writeFileSync(join(out, file), data)
  fs.writeFileSync(join(out, file + '.sha256'), checksum)
  console.log(`${said}${checksum}= ${file} ${(data.length / 1e6).toFixed(1)} MB`)
}
