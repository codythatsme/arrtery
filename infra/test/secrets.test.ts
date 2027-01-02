import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, test } from 'node:test'
import { fixture } from './run.ts'

const listed = (...names: string[]) => JSON.stringify({ secrets: names.map(name => ({ name, updated_at: '2027-01-02T08:00:00Z' })) })

describe('secrets', { concurrency: 4 }, () => {
  test('lists what is set, what is missing and what nobody declared', async t => {
    const { home, run } = fixture(t)
    const answer = (path: string, ...names: string[]) =>
      writeFileSync(join(home, `repos_codythatsme_arrtery_${path}.json`), listed(...names))
    answer('environments_www-production_secrets', 'CLOUDFLARE_API_TOKEN')
    answer('environments_tvdb-production_secrets', 'CLOUDFLARE_API_TOKEN', 'TVDB_API_KEY')
    answer('actions_secrets')
    assert.equal((await run('secrets')).match(/set 2027-01-02/g)?.length, 3)
    answer('environments_tvdb-production_secrets', 'CLOUDFLARE_API_TOKEN')
    assert.match(await run('secrets', /./), /TVDB_API_KEY +MISSING\. Run npm run infra:secrets -- set TVDB_API_KEY/)
    answer('environments_tvdb-production_secrets', 'CLOUDFLARE_API_TOKEN', 'TVDB_API_KEY')
    answer('actions_secrets', 'FORGOTTEN')
    assert.match(await run('secrets', /./), /\(repository\) +FORGOTTEN +UNKNOWN/)
  })

  test('sends a secret from Bloodpact to GitHub without showing it', async t => {
    const { run, asked } = fixture(t)
    const output = await run('secrets set TVDB_API_KEY')
    assert.equal(asked('gh.secret'), 'TVDB_API_KEY=from-bloodpact\n')
    assert.match(asked('gh.asked'), /^secret set TVDB_API_KEY --repo codythatsme\/arrtery --env tvdb-production$/m)
    assert.ok(!(output + asked('gh.asked') + asked('bloodpact.asked')).includes('from-bloodpact'))
  })

  test('sets only declared secrets that no stack owns', async t => {
    const { run, asked } = fixture(t)
    await run('secrets set CLOUDFLARE_API_TOKEN', /The website stack sets/)
    await run('secrets set OTHER', /no secret called OTHER/)
    assert.equal(asked('bloodpact.asked'), '')
  })
})
