// Repository checks. Each rule can also run on a small test repository in ARRTERY_ROOT.
import * as fs from 'node:fs'
import { join, dirname, basename, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { isIP, BlockList } from 'node:net'
import * as schemas from './schemas.ts'
const root = resolve(process.env.ARRTERY_ROOT ?? schemas.ROOT)
const read = (file: string) => fs.readFileSync(join(root, file), 'utf8')
const glob = (pattern: string) => fs.globSync(pattern, { cwd: root, exclude: ['**/.blood/**'] }).sort()
const uncomment = (s: string) =>
  s.replace(/"(?:\\.|[^"\\\n])*"|\/\/[^\n]*/g, (m) => (m.startsWith('"') ? m : ''))
class Skip extends Error {}
const MAY_USE: Record<string, string[] | null> = {
  arrtery: [],
  parse: [],
  media: [],
  captions: ['html'],
  core: ['arrtery', 'parse'],
  native: ['arrtery', 'C', 'digest'],
  console: ['arrtery', 'native', 'digest'],
  store: ['arrtery', 'core', 'native', 'digest'],
  trial: ['arrtery'],
  'trial/*': ['arrtery', 'trial'],
  'shared/*': ['arrtery', 'digest'],
  'extensions/*': ['digest', 'arrtery', 'sites', 'torrents', 'nzb', 'yenc', 'par2', 'unpack'],
  app: null,
}
const FIXED =
  /(?<![\w.])([\w.]+(?:\(\))?)\[\s*(?:(?:\d[\d_]*)?\s*\.\.=?\s*\d[\d_]*|([1-9][\d_]*)\s*\.\.[^\]\n]*)\s*\]/g
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}\b/g
const FINE_EMAIL =
  /@(?:[\w-]+\.)*(?:example\.(?:com|org|net)|\w+\.example|example|test|invalid|localhost)$|^git@github\.com$|@users\.noreply\.github\.com$/
const V4 = /(?<![\w.])(\d{1,3}(?:\.\d{1,3}){3})(?!\.?\w)(\/\d+)?/g
const V6 = /(?<![\w:.])([0-9A-Fa-f]{1,4}(?::[0-9A-Fa-f]{0,4}){3,7})(?![\w:.])/g
const HEX = /(?<!\w)(?=[0-9a-f]*\d)(?=\d*[a-f])[0-9a-f]{32,128}(?!\w)/gi
const FINE_HEX = /\b\w*(?:sha|rev|commit|checksum|digest|integrity|sums?)\w*\b|\bcloudflareAccount\b|^\s*(?:- )?uses: /i
const SECRET =
  /\bgh[pousr]_\w{20,}|\bgithub_pat_\w{20,}|\bsk-[\w-]{20,}|\bxox[abp]-[\w-]{10,}|\bAKIA[0-9A-Z]{16}\b|-----BEGIN [A-Z ]*PRIVATE KEY-----|\bops_[\w-]{40,}/g
const HOME =
  /(?<!\w)\/(?:Users|home)\/(?!(?:you|me|someone|somebody|runner|user|arrtery|name|<|\$|\{|\.|\*)\b|[<${.*])[\w.-]+\//g
const HOSTS = /\b[\w-]+\.(?:ts\.net|duckdns\.org|myds\.me|synology\.me|plex\.direct)\b/gi
const CHECKSUMS = /(^|\/)(?:[\w-]+\.lock|pins\.ts|released\/\d+\.sql|digest\/package\.blood)$/
function listed(text: string, field: string) {
  const match = new RegExp('\\b' + field + '\\s*:\\s*\\[').exec(text)
  if (!match) return []
  const start = match.index + match[0].length
  let depth = 1,
    end = start
  while (depth && end < text.length) {
    const ch = text[end++]
    if (ch === '[') depth++
    if (ch === ']') depth--
  }
  return text
    .slice(start, end)
    .split(/\bDep\s*\{/)
    .slice(1)
    .map((piece) => [
      piece.match(/\bname\s*:\s*"([^"]+)"/)?.[1] ?? '?',
      piece.match(/\bsource\s*:\s*\.(\w+)/)?.[1] ?? 'ours',
    ])
}
function* packages() {
  const found = [...glob('server/*/package.blood'), ...glob('server/*/*/package.blood')]
  if (!found.length) throw new Skip('there are no packages in server/')
  const fakes = new Set(['trial', ...glob('server/trial/*/package.blood').map((f) => basename(dirname(f)))])
  for (const here of found) {
    const folder = dirname(here).slice(7),
      text = uncomment(read(here)),
      above = folder.split('/')[0],
      row = above === folder ? folder : above + '/*'
    const name = text.match(/\bname\s*:\s*"([^"]+)"/)?.[1]
    if (name && name.split('.').at(-1) !== basename(folder))
      yield `${here}: is called ${name} but lives in ${folder}`
    if (!(row in MAY_USE) && above in MAY_USE)
      MAY_USE[row] = MAY_USE[above] === null ? null : [...MAY_USE[above], above]
    if (!(row in MAY_USE)) {
      yield `${here}: MAY_USE in tools/rules.ts does not list ${folder}`
      continue
    }
    const allowed = MAY_USE[row]
    for (const field of ['deps', 'test_deps'])
      for (const [dep, source] of listed(text, field)) {
        if (!['ours', 'Path', 'Blood'].includes(source)) {
          yield `${here}: ${dep} comes from somewhere else. Only our own packages and Blood's`
          continue
        }
        if (
          !allowed ||
          (field === 'test_deps' &&
            (source === 'Blood' || fakes.has(dep) || (dep === 'native' && row === 'extensions/*')))
        )
          continue
        if (source === 'Blood' && allowed.length) continue
        if (!allowed.includes(dep))
          yield `${here}: ${folder} may not use ${dep}. It may use ${allowed.length ? [...allowed, "Blood's packages"].sort().join(', ') : 'nothing'}`
      }
    if (/\bffi\s*:(?!\s*Ffi\s*\{\s*\})/.test(text) && allowed && !allowed.includes('C'))
      yield `${here}: ${folder} may not call C`
  }
}
function* checkSource(words: boolean) {
  const folders = words ? ['core', 'arrtery'] : ['extensions', 'app', 'core', 'store', 'arrtery']
  if (!folders.some((f) => fs.existsSync(join(root, 'server', f))))
    throw new Skip(words ? 'there is no server/core or server/arrtery' : 'there is nothing in server/')
  for (const folder of folders)
    for (const file of glob(`server/${folder}/**/*.blood`)) {
      if (!words && file.endsWith('_tests.blood')) continue
      for (const [i, line] of uncomment(read(file)).split('\n').entries()) {
        const place = `${file}:${i + 1}: `
        if (words) {
          const match =
            line.match(
              /torrent|(?<![a-z])(?:usenet|nntp|nzb\w*|newznab|torznab|plex|jellyfin|emby|sabnzbd|sonarr|radarr|prowlarr|bazarr|opensubtitles)(?![a-rt-z])/i,
            ) ?? line.match(/(?<=[a-z])(?:Nzb|Plex|Sabnzbd|Jellyfin|Newznab|Usenet)/)
          if (match) yield place + `says '${match[0]}'. Protocols and products belong in an extension`
        } else
          for (const m of line.matchAll(FIXED)) {
            if (
              m[1].endsWith('.view_of()') ||
              line.slice(0, m.index).endsWith('from_utf8_lossy(') ||
              line.slice(m.index + m[0].length).startsWith(' == b"') ||
              (m[2] && line.includes('starts_with('))
            )
              continue
            yield (
              place +
              m[0] +
              ' may end in the middle of a letter, and that ends arrtery. arrtery.cut() gives nothing then'
            )
          }
      }
    }
}
function files() {
  return execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
    cwd: root,
    encoding: 'utf8',
  })
    .split('\0')
    .filter(
      (f) =>
        f &&
        !f.startsWith('server/native/vendor/') &&
        !f.startsWith('server/native/digest/vendor/') &&
        fs.statSync(join(root, f), { throwIfNoEntry: false })?.isFile(),
    )
}
const safe = new BlockList()
for (const [ip, bits] of [
  ['127.0.0.0', 8],
  ['192.0.2.0', 24],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
] as const)
  safe.addSubnet(ip, bits)
for (const ip of [
  '0.0.0.0',
  '255.255.255.255',
  '10.0.0.0',
  '172.16.0.0',
  '192.168.0.0',
  '169.254.0.0',
  '100.64.0.0',
])
  safe.addAddress(ip)
safe.addAddress('::1', 'ipv6')
safe.addAddress('::', 'ipv6')
safe.addSubnet('2001:db8::', 32, 'ipv6')
function* privacy() {
  for (const file of files()) {
    const data = fs.readFileSync(join(root, file))
    if (data.subarray(0, 8192).includes(0) || data.subarray(0, 3).toString('hex') === 'ffd8ff') continue
    for (const [i, line] of data.toString().split('\n').entries()) {
      if (line.includes('check: invented') || line.length > 20000) continue
      const place = `${file}:${i + 1}: `
      for (const [mail] of line.matchAll(EMAIL))
        if (!FINE_EMAIL.test(mail)) yield place + 'an e-mail address: ' + mail
      for (const [, ip] of line.matchAll(V4))
        if (isIP(ip) === 4 && !safe.check(ip))
          yield place + 'an IP address (documentation has 192.0.2.x, 198.51.100.x and 203.0.113.x): ' + ip
      for (const [, ip] of line.matchAll(V6))
        if (isIP(ip) === 6 && !safe.check(ip, 'ipv6'))
          yield place + 'an IP address (documentation has 2001:db8::): ' + ip
      if (!CHECKSUMS.test(file))
        for (const m of line.matchAll(HEX))
          if (!FINE_HEX.test(line.slice(0, m.index) + ' ' + line.slice(m.index + m[0].length)))
            yield place + 'something like a key: ' + m[0].slice(0, 8) + '…'
      for (const [pattern, what] of [
        [SECRET, 'a secret: '],
        [HOME, "somebody's home folder: "],
        [HOSTS, "somebody's address: "],
      ] as const)
        for (const [bit] of line.matchAll(pattern))
          yield place + what + bit.slice(0, 14) + (bit.length > 14 ? '…' : '')
    }
  }
}
function* contract() {
  const found = glob('contract/**/*.json')
  if (!found.length) throw new Skip('there is no contract/ yet')
  for (const file of found) {
    const text = read(file)
    try {
      JSON.parse(text)
    } catch (e) {
      yield file + ': ' + e.message
      continue
    }
    // JSON.parse keeps only the last value. Inspect key tokens in each object separately.
    const stack: Set<string>[] = []
    for (const [token] of text.matchAll(/[{}]|"(?:\\.|[^"\\])*"\s*:?/g)) {
      if (token === '{') stack.push(new Set())
      else if (token === '}') stack.pop()
      else if (token.endsWith(':')) {
        const key = JSON.parse(token.slice(0, -1)),
          keys = stack.at(-1)!
        if (keys.has(key)) {
          yield `${file}: says ${key} twice`
          break
        }
        keys.add(key)
      }
    }
  }
}
const blank = (m: string) => m.replace(/[^\n]/g, ' ')
const prose = (s: string) => s.replace(/^(```|~~~).*?^\1/gms, blank).replace(/`[^`\n]*`/g, blank)
const slug = (h: string) =>
  h
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_ -]/gu, '')
    .replaceAll(' ', '-')
function* links() {
  for (const file of files().filter((f) => f.endsWith('.md'))) {
    for (const [i, line] of prose(read(file)).split('\n').entries()) {
      for (const m of line.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)|(?:src|href)="([^"]+)"/g)) {
        const target = m[1] ?? m[2]
        if (/^[a-z][a-z0-9+.-]*:/.test(target)) continue
        const [path, anchor] = target.split('#'),
          there = path ? join(dirname(file), path) : file
        if (!fs.existsSync(join(root, there))) yield `${file}:${i + 1}: ${target} is not there`
        else if (
          anchor &&
          there.endsWith('.md') &&
          ![...prose(read(there)).matchAll(/^#+\s+(.*?)\s*#*$/gm)].some((m) => slug(m[1]) === anchor)
        )
          yield `${file}:${i + 1}: ${path || file} has no heading #${anchor}`
      }
    }
  }
}
function* pins() {
  const blood = read('tools/pins.ts').match(/\bBLOOD\s*=\s*['"]([^'"]+)/)?.[1]
  const said = uncomment(read('workspace.blood')).match(/toolchain\s*:\s*"([^"]+)"/)?.[1]
  if (!said || said !== blood) yield `workspace.blood asks for Blood ${said}, tools/pins.ts has ${blood}`
}
const rules = {
  packages,
  words: () => checkSource(true),
  cuts: () => checkSource(false),
  private: privacy,
  contract,
  links,
  pins,
  schemas: () => schemas.wrong(root, true),
}
const args = process.argv.slice(2)
if (args.includes('--list')) console.log(Object.keys(rules).join(' '))
else
  for (const name of args.length ? args : Object.keys(rules)) {
    try {
      const errors = [...rules[name]()]
      if (errors.length) {
        console.log(errors.join('\n'))
        process.exitCode = 1
      } else console.log('ok   ' + name)
    } catch (e) {
      if (e instanceof Skip) console.log(`skip ${name}: ${e.message}`)
      else throw e
    }
  }
