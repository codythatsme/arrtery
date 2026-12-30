// Compile the static shell and prepare the manifest that the Blood file server reads.
import * as fs from 'node:fs'
import { resolve, join } from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { parseArgs, promisify } from 'node:util'
import { gzip, brotliCompress, constants } from 'node:zlib'
import { text } from '../tools/licences.ts'
const ui = import.meta.dirname,
  repo = resolve(ui, '..'),
  client = join(ui, 'dist/client')
const hash = (body: Buffer | string) => createHash('sha256').update(body).digest('hex')
function madeFrom() {
  const inputs = [
    'LICENSE',
    'tools/licences.ts',
    'tools/pins.ts',
    'ui/{package.json,package-lock.json,vite.config.ts,tsconfig.json,build.ts,cli/shaders.ts}',
    'assets/icon*',
    'ui/{app,web}/**/*',
  ]
  const h = createHash('sha256')
  for (const file of fs.globSync(inputs, { cwd: repo }).sort()) {
    const path = join(repo, file)
    if (fs.statSync(path).isFile()) h.update(file + ' ' + hash(fs.readFileSync(path)) + '\n')
  }
  return h.digest('hex')
}
const { values } = parseArgs({
  options: { out: { type: 'string', default: join(repo, 'out/web') }, again: { type: 'boolean' } },
})
const out = resolve(values.out),
  stage = out + '.making',
  last = join(out, 'files.json')
if (
  !values.again &&
  fs.existsSync(last) &&
  fs.existsSync(join(client, '.vite/licenses.json')) &&
  JSON.parse(fs.readFileSync(last, 'utf8')).made_from === madeFrom()
) {
  console.log('= no changes to ' + out)
  process.exit()
}
execFileSync(process.execPath, ['../tools/slot.ts', 'node', 'node_modules/vite/bin/vite.js', 'build'], {
  cwd: ui,
  stdio: 'inherit',
})
fs.rmSync(stage, { recursive: true, force: true })
fs.cpSync(join(client, 'assets'), join(stage, 'assets'), { recursive: true })
function icon(name: string) {
  const body = fs.readFileSync(join(repo, 'assets', name)),
    fresh = name.replace('.', '.' + hash(body).slice(0, 12) + '.')
  fs.writeFileSync(join(stage, fresh), body)
  return fresh
}
const manifest = fs
  .readFileSync(join(ui, 'web/app.webmanifest'), 'utf8')
  .replaceAll('{icon}', icon('icon.svg'))
  .replaceAll('{touch}', icon('icon-180.png'))
fs.writeFileSync(join(stage, 'app.webmanifest'), JSON.stringify(JSON.parse(manifest)))
fs.writeFileSync(join(stage, 'licences.txt'), text())
const page = fs.readFileSync(join(client, 'index.html'), 'utf8')
fs.writeFileSync(join(stage, 'index.html'), page)
const files = await Promise.all(
  fs
    .globSync('**/*', { cwd: stage })
    .sort()
    .filter((name) => fs.statSync(join(stage, name)).isFile())
    .map(async (name) => {
      const path = join(stage, name),
        body = fs.readFileSync(path)
      const row = {
        name,
        bytes: body.length,
        forever: !['index.html', 'app.webmanifest', 'licences.txt'].includes(name),
      }
      if (/\.(png|webp|mp3|woff2)$/.test(name)) return row
      const [gz, br] = await Promise.all([
        promisify(gzip)(body, { level: 9 }),
        promisify(brotliCompress)(body, {
          params: {
            [constants.BROTLI_PARAM_QUALITY]: 11,
            [constants.BROTLI_PARAM_LGWIN]: 24,
            [constants.BROTLI_PARAM_SIZE_HINT]: body.length,
          },
        }),
      ])
      fs.writeFileSync(path + '.gz', gz)
      fs.writeFileSync(path + '.br', br)
      return { ...row, gz: gz.length, br: br.length }
    }),
)
const scripts = [...page.matchAll(/<script[^>]*>(.*?)<\/script>/gs)]
  .filter((m) => m[1])
  .map((m) => 'sha256-' + createHash('sha256').update(m[1]).digest('base64'))
const pages = JSON.parse(fs.readFileSync(join(client, '.vite/pages.json'), 'utf8'))
fs.writeFileSync(
  join(stage, 'files.json'),
  JSON.stringify({ made_from: madeFrom(), pages, scripts, files }, null, 2) + '\n',
)
fs.rmSync(out, { recursive: true, force: true })
fs.renameSync(stage, out)
console.log(`= ${files.length} browser files in ${out}`)
