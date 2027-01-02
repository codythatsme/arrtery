import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { globSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

const folder = join(import.meta.dirname, '..')
const KEY = 'invented-release-key'

function publish(env: Record<string, string>) {
  const cli = ['deploy', '--stage', 'production', '--yes', '--no-input']
  const { status, stdout, stderr } = spawnSync(process.execPath, ['--import', './test/cloudflare.ts', './node_modules/.bin/alchemy', ...cli], {
    cwd: folder,
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      CI: 'true',
      ALCHEMY_TELEMETRY_DISABLED: '1',
      CLOUDFLARE_ACCOUNT_ID: '0'.repeat(32),
      CLOUDFLARE_API_TOKEN: 'offline',
      CLOUDFLARE_WORKERS_SUBDOMAIN: 'disabled',
      GITHUB_SHA: 'b'.repeat(40),
      ...env,
    },
  })
  return { status, output: stdout + stderr }
}

test('a release adds one version whose key reaches only its secret binding', () => {
  const { status, output } = publish({ TVDB_API_KEY: KEY })
  assert.equal(status, 0, output)
  assert.ok(!output.includes(KEY))
  // Alchemy keeps a log here. There must be no state, and the log must not have the key.
  const kept = globSync('.alchemy/**/*', { cwd: folder }).filter((file) => statSync(join(folder, file)).isFile())
  assert.ok(kept.length > 0)
  for (const file of kept) {
    assert.ok(!file.includes('state'), file)
    assert.ok(!readFileSync(join(folder, file)).includes(KEY), file)
  }
})

test('a release without a key stops before it uploads anything', () => {
  const { status, output } = publish({})
  assert.notEqual(status, 0)
  assert.match(output, /TVDB_API_KEY/)
  assert.doesNotMatch(output, /Uploading version/)
})
