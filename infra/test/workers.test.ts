import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, test } from 'node:test'
import { cloudflareAccount, provisioner } from '../settings.ts'
import { fixture } from './run.ts'

const repository = { owner: 'codythatsme', repository: 'arrtery' }

describe('the Worker stacks', { concurrency: 4 }, () => {
  test('give each Worker its own domain, token and GitHub environment', async t => {
    const { home, run, read, asked } = fixture(t)
    await run('apply github website tvdb --new')
    const { workers, tokens, environments, writes } = read()
    assert.deepEqual(Object.keys(workers), ['arrtery-www', 'arrtery-tvdb'])
    for (const [name, domain, environment] of [
      ['arrtery-www', 'arrtery.app', 'www-production'], ['arrtery-tvdb', 'tvdb.arrtery.app', 'tvdb-production'],
    ]) {
      assert.equal(workers[name].domain, domain)
      assert.equal(workers[name].enabled, false)
      assert.equal(workers[name].previews_enabled, false)
      const { policies } = tokens.find((token: { name: string }) => token.name === name + '-production')
      assert.equal(policies.length, 1)
      assert.equal(policies[0].permission_groups.length, 1)
      assert.deepEqual(policies[0].resources, {
        ['com.cloudflare.api.account.' + cloudflareAccount]: {
          ['com.cloudflare.edge.worker.script.' + workers[name].tag]: '*',
        },
      })
      assert.deepEqual(environments[environment].policies.map((p: { name: string }) => p.name), ['main'])
      assert.deepEqual(environments[environment].variables, { CLOUDFLARE_ACCOUNT_ID: cloudflareAccount })
      assert.deepEqual(environments[environment].secrets, { CLOUDFLARE_API_TOKEN: true })
    }

    // One approval for both. The token travels in the environment and never as an argument.
    const approvals = asked('bloodpact.asked').split('give ').filter(Boolean)
    assert.equal(approvals.length, 1)
    assert.ok(approvals[0].startsWith(`--title ${provisioner} --env CLOUDFLARE_API_TOKEN=password --for Alchemy apply for arrtery.app and tvdb.arrtery.app `))

    // The saved identity of everything that is live. Another name, type or property makes Alchemy replace or overwrite it,
    // and for a Worker that puts the placeholder over the last release.
    const saved = (stack: string, resource: string) => {
      const { resourceType: type, props } = JSON.parse(
        readFileSync(join(home, '.local/state/arrtery-infra/state', stack, 'production', resource + '.json'), 'utf8'))
      return { type, props }
    }
    assert.deepEqual(readdirSync(join(home, '.local/state/arrtery-infra/state')).sort(), ['ArrteryGitHub', 'ArrteryTvdb', 'ArrteryWebsite'])
    assert.equal(saved('ArrteryGitHub', 'Repository').type, 'Infra.PublicRepository')
    assert.equal(saved('ArrteryGitHub', 'Main').type, 'GitHub.BranchProtection')
    const assets = { directory: 'empty', notFoundHandling: '404-page' }
    assert.deepEqual(saved('ArrteryWebsite', 'Website'), {
      type: 'Cloudflare.Worker',
      props: { name: 'arrtery-www', domain: 'arrtery.app', workersDev: false, assets, isExternal: true },
    })
    assert.deepEqual(saved('ArrteryTvdb', 'Catalogue'), {
      type: 'Cloudflare.Worker',
      props: {
        name: 'arrtery-tvdb', domain: 'tvdb.arrtery.app', workersDev: false, assets, isExternal: true,
        observability: { enabled: false, logs: { enabled: false, invocationLogs: false } },
      },
    })
    for (const [stack, place] of [['ArrteryGitHub', 'www-production'], ['ArrteryTvdb', 'tvdb-production']]) {
      assert.deepEqual(saved(stack, 'Production'), {
        type: 'GitHub.Environment',
        props: { ...repository, name: place, deploymentBranchPolicy: { customBranchPolicies: ['main'] } },
      })
    }
    for (const [stack, place] of [['ArrteryWebsite', 'www-production'], ['ArrteryTvdb', 'tvdb-production']]) {
      assert.equal(saved(stack, 'Publisher').type, 'Cloudflare.ApiToken.AccountApiToken')
      assert.deepEqual(saved(stack, 'Account'), {
        type: 'GitHub.Variable',
        props: { ...repository, environment: place, name: 'CLOUDFLARE_ACCOUNT_ID', value: cloudflareAccount },
      })
      const { type, props: { value, ...props } } = saved(stack, 'PublisherSecret')
      assert.ok(value)
      assert.deepEqual({ type, props }, {
        type: 'GitHub.Secret', props: { ...repository, environment: place, name: 'CLOUDFLARE_API_TOKEN' },
      })
    }

    // The state has both publishing tokens, so only its owner may read it.
    for (const entry of readdirSync(join(home, '.local/state/arrtery-infra'), { recursive: true })) {
      assert.equal(statSync(join(home, '.local/state/arrtery-infra', String(entry))).mode & 0o077, 0, String(entry))
    }

    // Publish something else from a workflow. Managing the Worker again must leave it alone.
    const plan = await run('plan')
    assert.equal(plan.match(/no changes/g)?.length, 3, plan)
    await run('apply website tvdb')
    assert.deepEqual(read().writes, writes)
  })

  test('refuse to take missing state for a missing Worker', async t => {
    const { run, read, asked } = fixture(t)
    await run('plan', /no saved state for website/)
    await run('apply tvdb', /no saved state for tvdb/)
    await run('apply', /Name the stacks/)
    await run('apply www', /Unknown stack www/)
    assert.deepEqual(read().writes, [])
    assert.equal(asked('bloodpact.asked'), '')
  })
})
