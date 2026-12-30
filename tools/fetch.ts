// Verify every download before unpacking it. Install by rename so concurrent checkouts never see a partial tool.
import * as fs from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync, spawnSync } from 'node:child_process'
import * as pins from './pins.ts'
const root = resolve(import.meta.dirname, '..')
export const TOOLS = process.env.ARRTERY_TOOLS || join(homedir(), '.cache/arrtery/tools')
export const MACHINE = (
  { 'darwin-arm64': 'macos-arm64', 'linux-arm64': 'linux-arm64', 'linux-x64': 'linux-x86_64' } as const
)[`${process.platform}-${process.arch}`]
function download(url: string, digest: string, file: string) {
  console.error('fetching ' + url)
  execFileSync('curl', ['-fsSL', '--retry', '2', '--max-time', '180', '-o', file, url], { stdio: 'inherit' })
  const got = createHash('sha256').update(fs.readFileSync(file)).digest('hex')
  if (got !== digest)
    throw Error(`${url} is not the file we pinned.\n  expected ${digest}\n  got      ${got}`)
}
function place(name: string, unpack: (dir: string) => void) {
  const final = join(TOOLS, name)
  if (!fs.existsSync(final)) {
    fs.mkdirSync(TOOLS, { recursive: true })
    const part = fs.mkdtempSync(join(TOOLS, '.part-'))
    try {
      unpack(part)
      try {
        fs.renameSync(part, final)
      } catch (e) {
        if (!fs.existsSync(final)) throw e
      }
    } finally {
      fs.rmSync(part, { force: true, recursive: true })
    }
  }
  return final
}
function blood() {
  const version = pins.BLOOD,
    archives = pins.BLOOD_SHA256,
    installer = pins.BLOOD_INSTALLER_SHA256
  const home = join(homedir(), '.blood')
  if (!fs.existsSync(join(home, 'toolchains', 'v' + version, 'std-store/sysroot.k2'))) {
    const t = fs.mkdtempSync(join(tmpdir(), 'arrtery-blood-'))
    try {
      const archive = `blood-${version}-${MACHINE}.tar.gz`
      download(
        `https://raw.githubusercontent.com/anomalyco/blood/v${version}/tools/install/install.sh`,
        installer,
        join(t, 'install.sh'),
      )
      download(
        `https://github.com/anomalyco/blood/releases/download/v${version}/${archive}`,
        archives[MACHINE],
        join(t, archive),
      )
      fs.writeFileSync(join(t, 'sums'), `${archives[MACHINE]}  ${archive}\n`)
      execFileSync(
        'sh',
        [
          join(t, 'install.sh'),
          '--version',
          version,
          '--archive',
          join(t, archive),
          '--checksums',
          join(t, 'sums'),
          ...(fs.existsSync(join(home, 'default')) ? ['--no-default'] : []),
        ],
        { stdio: ['inherit', 2, 2] },
      )
    } finally {
      fs.rmSync(t, { recursive: true, force: true })
    }
  }
  return join(home, 'bin/blood')
}
export function chrome() {
  if (process.env.ARRTERY_CHROME) return process.env.ARRTERY_CHROME
  const where = { 'macos-arm64': 'mac-arm64', 'linux-x86_64': 'linux64', 'linux-arm64': 'linux-arm64' }[
    MACHINE
  ]
  const name = 'chrome-headless-shell-' + where
  const dir = place('chrome-' + pins.CHROME, (part) => {
    const file = join(part, 'chrome.zip')
    download(
      `https://storage.googleapis.com/chrome-for-testing-public/${pins.CHROME}/${where}/${name}.zip`,
      pins.CHROME_SHA256[MACHINE],
      file,
    )
    execFileSync('unzip', ['-q', file, '-d', part])
    fs.unlinkSync(file)
  })
  const program = join(dir, name, 'chrome-headless-shell')
  const result = spawnSync(program, ['--version'], { encoding: 'utf8' })
  if (result.status !== 0)
    throw Error(
      `The headless browser does not start: ${result.error || result.stderr}\nOn Debian and Ubuntu: sudo apt-get install ${aptNames().join(' ')}`,
    )
  return program
}
function npm() {
  const name = 'npm-' + pins.NPM
  return join(
    place(name, (part) => {
      const file = join(part, name + '.tgz')
      download(`https://registry.npmjs.org/npm/-/${name}.tgz`, pins.NPM_SHA256, file)
      execFileSync('tar', ['-xzf', file, '-C', part])
      fs.unlinkSync(file)
    }),
    'package/bin/npm-cli.js',
  )
}
export function aptNames(file = '/etc/os-release') {
  const release = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''
  const major = Number(/^VERSION_ID="?(\d+)/m.exec(release)?.[1] ?? 99)
  const old = major < (/^ID(?:_LIKE)?=.*\bubuntu\b/m.test(release) ? 24 : 13)
  return pins.APT.map((n) => (old ? n.replace(/t64$/, '') : n))
}
export function system(machine = MACHINE, names = aptNames()) {
  const missing = []
  const [major, minor] = process.versions.node.split('.').map(Number)
  if (major < 22 || (major === 22 && minor < 18)) missing.push('Node 22.18 or newer')
  const installed = (bin: string) => !spawnSync(bin, ['--version']).error
  for (const command of ['curl', 'openssl', 'xz', 'unzip', 'tar'])
    if (!installed(command)) missing.push(command)
  if (!['clang', 'clang-18', 'clang-17', 'clang-16'].some(installed))
    missing.push(
      'clang (16 or newer): ' +
        (machine === 'macos-arm64' ? 'xcode-select --install' : 'sudo apt-get install clang'),
    )
  if (machine !== 'macos-arm64') {
    if (
      !['', 'x86_64-linux-gnu/', 'aarch64-linux-gnu/'].some((p) =>
        fs.existsSync('/usr/include/' + p + 'curl/curl.h'),
      )
    )
      missing.push('libcurl headers: sudo apt-get install libcurl4-openssl-dev')
    if (installed('dpkg-query')) {
      const packages = names.slice(2)
      const have = spawnSync('dpkg-query', ['-W', '-f', '\${Package} \${Status}\n', ...packages], {
        encoding: 'utf8',
      }).stdout.split('\n')
      const lacks = packages.filter((n) => !have.includes(n + ' install ok installed'))
      if (lacks.length)
        missing.push('libraries for the app and its tests: sudo apt-get install ' + lacks.join(' '))
    }
  }
  if (missing.length) {
    console.error('Please install:\n  ' + missing.join('\n  '))
    process.exit(1)
  }
}
function packages() {
  const env = {
    ...process.env,
    PATH: join(homedir(), '.blood/bin') + ':' + process.env.PATH,
    BLOOD_CALLS: 'off',
    NO_COLOR: '1',
  }
  execFileSync(process.execPath, [join(root, 'tools/slot.ts'), '--alone', 'blood', 'pkg', 'fetch'], {
    cwd: root,
    env,
    stdio: ['inherit', 2, 2],
  })
}
function install(folder: string) {
  execFileSync(process.execPath, [npm(), 'ci', '--ignore-scripts', '--no-audit', '--no-fund'], {
    cwd: join(root, folder),
    stdio: 'inherit',
  })
}
if (import.meta.main) {
  if (!MACHINE) throw Error('arrtery builds on macOS arm64, Linux x86-64 and Linux arm64.')
  const tasks = { system, blood, packages, ui: () => install('ui'), chrome, apt: () => aptNames().join(' ') }
  for (const name of process.argv.length > 2
    ? process.argv.slice(2)
    : ['system', 'blood', 'packages', 'ui', 'chrome']) {
    const path = tasks[name]()
    if (path) console.log(path)
  }
}
