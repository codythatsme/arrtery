// A release tag always points at the main commit that passed CD. Only the build's copy gets stamped.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PROCESSORS, semver, version } from './pack.ts'
import { ROOT } from './schemas.ts'
import { main as checkSignature } from './signature.ts'

const run = (cmd: string, ...args: string[]) =>
  execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 4_000_000 }).trim()
const git = (root: string, ...args: string[]) => run('git', '-C', root, ...args)

export function plan(root = ROOT, floor = version()) {
  if (!semver.test(floor)) throw Error('Invalid source version')
  const last = git(root, 'tag', '--list', 'v*', '--sort=-v:refname')
    .split('\n')
    .find((tag) => semver.test(tag.slice(1)))
  if (!last) return floor
  const head = git(root, 'rev-parse', 'HEAD')
  const previous = git(root, 'rev-parse', last + '^{commit}')
  if (previous === head) return last.slice(1)
  const base = git(root, 'merge-base', head, previous)
  if (base === head) return '' // A later commit shipped while this run was waiting or being retried.
  if (base !== previous) throw Error(last + ' is outside the history of main')
  const [major, minor, patch] = last.slice(1).split('.').map(BigInt)
  const [a, b, c] = floor.split('.').map(BigInt)
  if (a > major || (a === major && (b > minor || (b === minor && c > patch)))) return floor
  return [major, minor, patch + 1n].join('.')
}

export function stamp(next: string, root = ROOT) {
  if (!semver.test(next)) throw Error('Invalid release version')
  const path = join(root, 'server/arrtery/web.blood')
  const source = readFileSync(path, 'utf8')
  const declaration = /pub const VERSION: str = "[^"]+"/
  if (!declaration.test(source)) throw Error('Cannot find VERSION')
  writeFileSync(path, source.replace(declaration, `pub const VERSION: str = "${next}"`))
}

export function checksums(folder: string, next: string, commit: string) {
  const files: string[] = []
  let sums = ''
  for (const kind of Object.keys(PROCESSORS).sort()) {
    const file = `arrtery-${kind}.tar.gz`
    const path = join(folder, file)
    const hash = createHash('sha256').update(readFileSync(path)).digest('hex')
    const line = hash + '  ' + file + '\n'
    if (readFileSync(path + '.sha256', 'utf8') !== line) throw Error('Wrong checksum for ' + file)
    const build = JSON.parse(run('tar', '-xOzf', path, `arrtery-${next}-${kind}/build.json`))
    if (build.version !== next || build.commit !== commit || build.target !== kind)
      throw Error('Wrong build in ' + file)
    files.push(file, file + '.sha256')
    sums += line
  }
  return { files: [...files, 'SHA256SUMS'], sums }
}

const gh = (...args: string[]) => run('gh', ...args)
type Release = {
  isDraft: boolean
  isPrerelease: boolean
  targetCommitish: string
  assets: { name: string; state: string; size: number }[]
}
export function upload(tag: string, release: Release, files: string[], command = gh) {
  if (!release.isDraft) return
  const missing = files.filter((file) => {
    const asset = release.assets.find((a) => a.name === file)
    if (!asset) return true
    if (asset.state === 'uploaded') return false
    // GitHub can leave an empty reservation after an interrupted upload.
    if (asset.state !== 'starter' || asset.size !== 0) throw Error('Incomplete upload of ' + file)
    command('release', 'delete-asset', tag, file, '--yes')
    return true
  })
  if (missing.length) command('release', 'upload', tag, ...missing.map((file) => 'archives/' + file))
}
export function publish(next: string) {
  const commit = git(ROOT, 'rev-parse', 'HEAD')
  if (
    process.env.GITHUB_REF !== 'refs/heads/main' ||
    commit !== process.env.GITHUB_SHA ||
    process.env.GITHUB_EVENT_NAME !== 'push'
  )
    throw Error('Only the checked main commit can be published')
  const current = plan()
  if (!current) throw Error('A newer commit already shipped. This run is superseded.')
  if (next !== current) throw Error('Release plan changed. Run all jobs again.')
  const tag = 'v' + next
  const { files, sums } = checksums('archives', next, commit)
  writeFileSync('archives/SHA256SUMS', sums)
  console.log(sums)
  const repo = 'repos/' + process.env.GITHUB_REPOSITORY
  const tagged = git(ROOT, 'tag', '--list', tag)
  if (!tagged) gh('api', repo + '/git/refs', '-f', 'ref=refs/tags/' + tag, '-f', 'sha=' + commit)
  // The list includes drafts. A failed request must never be mistaken for a missing release.
  const found =
    tagged &&
    gh(
      'api',
      repo + '/releases?per_page=100',
      '--paginate',
      '--jq',
      `.[] | select(.tag_name == "${tag}") | .id`,
    )
  if (!found) {
    const notes = readFileSync('CHANGELOG.md', 'utf8')
      .split(/^## /m)
      .slice(1)
      .find((section) => section.startsWith(next + '\n'))
      ?.slice(next.length)
      .trim()
    gh(
      'release',
      'create',
      tag,
      '--verify-tag',
      '--target',
      commit,
      '--draft',
      '--title',
      'arrtery ' + next,
      ...(notes ? ['--notes', notes] : ['--generate-notes']),
    )
  }
  const release: Release = JSON.parse(
    gh('release', 'view', tag, '--json', 'isDraft,isPrerelease,targetCommitish,assets'),
  )
  if (release.isPrerelease || release.targetCommitish !== commit) throw Error('Unexpected release for ' + tag)
  upload(tag, release, files)
  gh('release', 'download', tag, '--dir', 'remote')
  const remote = checksums('remote', next, commit)
  if (readFileSync('remote/SHA256SUMS', 'utf8') !== remote.sums) throw Error('Wrong SHA256SUMS')
  checkSignature(['check', 'remote/SHA256SUMS'])
  if (release.isDraft) {
    if (remote.sums !== sums) throw Error('Draft archives differ from tested builds')
    gh('release', 'edit', tag, '--draft=false', '--latest')
  }
  if (gh('api', repo + '/releases/latest', '--jq', '.tag_name') !== tag)
    throw Error(tag + ' is not the latest release')
  console.log('Published ' + tag + ' at ' + commit)
}

if (import.meta.main) {
  const [, , command, next] = process.argv
  if (command === 'plan') console.log(plan())
  else if (command === 'stamp') stamp(next)
  else if (command === 'publish') publish(next)
  else throw Error('Expected plan, stamp VERSION or publish VERSION')
}
