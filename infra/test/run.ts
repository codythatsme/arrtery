// Run the real command against simulated services, with a home folder and credentials of its own.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import type { TestContext } from 'node:test'
import { repo } from '../settings.ts'

export function fixture(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(), 'arrtery-infra-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const bin = join(home, 'bin')
  mkdirSync(bin)
  const program = (name: string, script: string) => {
    writeFileSync(join(bin, name), '#!/bin/sh\necho "$@" >> "$HOME/' + name + '.asked"\n' + script)
    chmodSync(join(bin, name), 0o755)
  }
  program('gh', `case "$1 $2" in
  'auth token') echo from-gh ;;
  'secret set') echo "$3=$(cat)" >> "$HOME/gh.secret" ;;
  api*) for last; do :; done; cat "$HOME/$(echo "$last" | sed 's/?.*//; s/[^a-zA-Z-]/_/g').json" ;;
esac
`)
  // Deliver a made-up token the way Bloodpact does, in the environment or on standard input.
  program('bloodpact', `env=
while [ "$1" != -- ]; do [ "$1" = --env ] && env=1; shift; done
shift
if [ -n "$env" ]; then CLOUDFLARE_API_TOKEN=from-bloodpact exec "$@"; else printf from-bloodpact | "$@"; fi
`)
  const file = join(home, 'cloud.json')
  const read = () => JSON.parse(readFileSync(file, 'utf8'))
  const save = (data: unknown) => writeFileSync(file, JSON.stringify(data))
  save({
    repo: {
      id: repo.repositoryId, name: repo.repository, full_name: repo.owner + '/' + repo.repository, default_branch: 'main',
      private: false, visibility: 'public', permissions: { admin: true }, archived: false,
    },
    reporting: false, environments: {}, workers: {}, tokens: [], writes: [],
  })
  const run = async (command: string, failure?: RegExp) => {
    const [action, ...args] = command.split(' ')
    const { code, output } = await new Promise<{ code: unknown, output: string }>(done =>
      execFile('npm', ['run', '--silent', 'infra:' + action, '--', ...args], {
        cwd: join(import.meta.dirname, '../..'),
        timeout: 60_000,
        env: {
          HOME: home, NO_COLOR: '1', PATH: `${bin}:${dirname(process.execPath)}:/usr/bin:/bin`,
          NODE_OPTIONS: '--import=' + new URL('cloud.ts', import.meta.url),
          // The command must use the credentials it fetched and not these.
          GITHUB_TOKEN: 'inherited', GH_TOKEN: 'inherited', GITHUB_ACCESS_TOKEN: 'inherited', CLOUDFLARE_API_TOKEN: 'inherited',
        },
      }, (error, stdout, stderr) => done({ code: error?.code ?? (error ? 'killed' : 0), output: stdout + stderr })))
    if (failure) {
      assert.notEqual(code, 0, output)
      assert.match(output, failure)
    } else assert.equal(code, 0, output)
    return output
  }
  const asked = (name: string) => existsSync(join(home, name)) ? readFileSync(join(home, name), 'utf8') : ''
  return { home, read, save, run, asked }
}
