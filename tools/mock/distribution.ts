// Mock installations and release variants used by the update tests.
import * as fs from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash, sign, createPrivateKey } from 'node:crypto'
import { MACHINE } from '../fetch.ts'
import { ROOT } from '../schemas.ts'
import { archive, tree, version } from '../pack.ts'
import * as next from '../next_release.ts'
const NEW = next.version(),
  OLD = version(),
  filename = `arrtery-${MACHINE}.tar.gz`
// RFC 8032 test vector
export const SIGNING_KEY = Buffer.from(
  '302e020100300506032b6570042204209d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60', // check: invented
  'hex',
)
export const PUBLIC_KEY = 'd75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a' // check: invented
function page(folder: string, version: string, full: boolean) {
  const index = join(folder, 'index.html'),
    files = join(folder, 'files.json'),
    title = `<title>arrtery ${version}</title>`
  fs.mkdirSync(folder, { recursive: true })
  if (full) {
    fs.cpSync(join(ROOT, 'out/web'), folder, { recursive: true })
    fs.writeFileSync(index, fs.readFileSync(index, 'utf8').replace(/<title>.*?<\/title>/, title))
    const listed = JSON.parse(fs.readFileSync(files, 'utf8'))
    Object.assign(
      listed.files.find((f) => f.name === 'index.html'),
      { br: null, gz: null },
    )
    fs.writeFileSync(files, JSON.stringify(listed))
  } else {
    fs.writeFileSync(index, '<!doctype html>' + title)
    fs.writeFileSync(
      files,
      JSON.stringify({
        pages: [],
        scripts: [],
        files: [{ name: 'index.html', forever: false, br: null, gz: null }],
      }),
    )
  }
}
function install(base: string, binary: string, full: boolean) {
  if (process.geteuid!() === 0) throw Error('Use an ordinary account for the mock install')
  const old = join(base, 'share/arrtery', `arrtery-${OLD}-${MACHINE}`)
  if (!fs.existsSync(old)) {
    page(join(old, 'web'), OLD, full)
    fs.copyFileSync(binary, join(old, 'arrtery'))
  }
  const link = join(base, 'bin/arrtery')
  fs.mkdirSync(join(base, 'bin'), { recursive: true })
  fs.rmSync(link, { force: true })
  fs.symlinkSync(join(old, 'arrtery'), link)
}
function pack(how: string) {
  const programs = {
    folder: '#!/bin/sh\n',
    library: '#!/bin/sh\necho no such library >&2; exit 127\n',
    version: '#!/bin/sh\necho arrtery 0.0.9\n',
    database: `#!/bin/sh\nif [ "$1" = version ]; then echo arrtery ${NEW}; exit 0; fi\necho the disk of my dreams; exit 1\n`,
  }
  const dir = fs.mkdtempSync(join(tmpdir(), 'arrtery-page-'))
  try {
    const prefix = `arrtery-${how === 'folder' ? '0.0.9' : NEW}-${MACHINE}`
    page(join(dir, 'web'), NEW, how === 'app')
    return archive(
      [
        {
          name: prefix + '/arrtery',
          body: programs[how] ? Buffer.from(programs[how]) : fs.readFileSync(next.PROGRAM),
          executable: true,
        },
        ...tree(dir, prefix, false),
      ],
      0,
      1,
    )
  } finally {
    fs.rmSync(dir, { recursive: true })
  }
}
function publish(dir: string, how: string) {
  let body = pack(how)
  if (how === 'truncated') body = body.subarray(0, body.length / 2)
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(join(dir, filename), body)
  const digest = how === 'checksum' ? 'ab'.repeat(32) : createHash('sha256').update(body).digest('hex')
  const sums = join(dir, 'SHA256SUMS'),
    signature = sums + '.sig'
  fs.writeFileSync(
    sums,
    '0'.repeat(64) + '  arrtery-other.tar.gz\n' + (how === 'missing' ? '' : digest + '  ' + filename + '\n'),
  )
  fs.rmSync(signature, { force: true })
  if (['signed', 'changed', 'bad'].includes(how)) {
    const key = createPrivateKey({ key: SIGNING_KEY, format: 'der', type: 'pkcs8' })
    fs.writeFileSync(signature, how === 'bad' ? Buffer.alloc(64) : sign(null, fs.readFileSync(sums), key))
  }
  if (how === 'changed') fs.appendFileSync(sums, '\n')
}
if (import.meta.main) {
  const [cmd, dir, arg, kind] = process.argv.slice(2)
  if (cmd === 'install') {
    await next.build()
    install(join(dir, 'somebody/.local'), arg, kind === 'app')
    console.log(JSON.stringify({ kind: MACHINE, version: NEW, archive: filename, public: PUBLIC_KEY }))
  } else if (cmd === 'publish') publish(join(dir, 'releases'), arg)
  else throw Error('Expected install or publish')
}
