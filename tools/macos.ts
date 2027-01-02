// Only a complete diff of known platform-independent paths may omit the Mac.
import { execFileSync } from 'node:child_process'
import { matchesGlob } from 'node:path'

const portable = [
  '*.md',
  'LICENSE',
  'docs/**/*.md',
  'assets/**/*.{png,svg,webp}',
  'contract/**/*.{json,md,txt,webp}',
  'worker/**',
  '.github/workflows/tvdb.yml',
  'www/*.{css,html,md}',
  'www/{examples,test,test-files}.ts',
  'www/{assets,public}/**/*.{css,html,jpg,js,png,svg,txt,webp,woff2}',
  'www/builder/{benchmarks,content,measurements,measurements_tests,tour}.blood',
  'infra/**',
  '.github/workflows/infra.yml',
  'ui/app/**/*.{css,mp3,svg,ts,tsx,webp,wgsl}',
  'ui/web/app.webmanifest',
  'server/{captions,core,media,parse}/*.blood',
  'server/extensions/*/*.blood',
  'server/app/{activity,api_types,blocklist,catalogues,history,people,preferences,searching,tags,theme}.blood',
]

function needsMac(path: string) {
  // Package inputs and platform-specific filesystem behavior take precedence.
  if (matchesGlob(path, '**/package.blood')) return true
  if (matchesGlob(path, 'server/core/{files,filing,nfc,path_mapping,recognition}*.blood')) return true
  if (path.startsWith('server/extensions/usenet/')) return true
  return !portable.some((pattern) => matchesGlob(path, pattern))
}

// Compare the merge tree CI tests with its first parent. Treat renames as a
// deletion and an addition so moving a native file into docs still selects Mac.
const diff = execFileSync('git', ['diff', '--no-renames', '--name-only', '-z', process.argv[2], 'HEAD'])
const paths = diff.toString().split('\0').filter(Boolean)
const reason = paths.find(needsMac)
if (reason) console.error('Requiring macOS for ' + JSON.stringify(reason))
else if (!paths.length) console.error('Empty diff. Requiring macOS.')
else console.error('Linux and web checks cover all ' + paths.length + ' changed paths.')
console.log(Boolean(reason) || paths.length === 0)
