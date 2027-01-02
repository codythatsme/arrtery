// Stand in for the Cloudflare API while Alchemy publishes. Load this with --import.
// Only a version and its deployment may be written, and only for this Worker. No requests leave this process.
import assert from 'node:assert/strict'
import { compatibilityDate, script } from '../release.ts'

const { CLOUDFLARE_ACCOUNT_ID, GITHUB_SHA, TVDB_API_KEY } = process.env
const worker = '/scripts/arrtery-tvdb'
const version = '01234567-89ab-cdef-0123-456789abcdef'
const ok = (result: unknown) => Response.json({ success: true, errors: [], messages: [], result })
const written: string[] = []

async function simulate(input: RequestInfo | URL, init?: RequestInit) {
  const request = new Request(input, init)
  // A fresh Alchemy installation checks for CLI updates before it plans.
  if (request.url === 'https://registry.npmjs.org/-/package/alchemy/dist-tags') {
    assert.equal(request.method, 'GET')
    assert.ok(!request.headers.has('authorization'))
    return Response.json({})
  }
  const { origin, pathname } = new URL(request.url)
  const prefix = '/client/v4/accounts/' + CLOUDFLARE_ACCOUNT_ID + '/workers'
  assert.equal(origin, 'https://api.cloudflare.com')
  assert.ok(pathname.startsWith(prefix))
  const call = request.method + ' ' + pathname.slice(prefix.length)
  if (request.method !== 'GET') written.push(call)
  switch (call) {
    case 'GET ' + worker + '/subdomain':
      return ok({ enabled: false, previews_enabled: false })
    case 'GET ' + worker + '/deployments':
      return ok({ deployments: [] })
    case 'GET /scripts':
      return ok([{ id: 'arrtery-tvdb', tag: '1'.repeat(32) }])
    case 'POST ' + worker + '/versions': {
      const form = await request.formData()
      const part = form.get('metadata')
      assert.ok(part)
      const metadata = JSON.parse(typeof part === 'string' ? part : await part.text())
      assert.equal(metadata.compatibility_date, compatibilityDate)
      assert.deepEqual(metadata.cache_options, { enabled: true })
      assert.equal(metadata.annotations['workers/tag'], GITHUB_SHA)
      const bindings = new Map(metadata.bindings.map(({ name, ...binding }: { name: string }) => [name, binding]))
      assert.deepEqual([...bindings.keys()].filter((name) => !String(name).startsWith('ALCHEMY_')).sort(), [
        'PER_CLIENT', 'PER_LOCATION', 'RELEASE', 'TVDB_API_KEY',
      ])
      assert.deepEqual(bindings.get('PER_CLIENT'), { type: 'ratelimit', namespace_id: '474701', simple: { limit: 240, period: 60 } })
      assert.deepEqual(bindings.get('PER_LOCATION'), { type: 'ratelimit', namespace_id: '474702', simple: { limit: 600, period: 60 } })
      assert.deepEqual(bindings.get('RELEASE'), { type: 'plain_text', text: GITHUB_SHA })
      assert.deepEqual(bindings.get('TVDB_API_KEY'), { type: 'secret_text', text: TVDB_API_KEY })
      // The key is in its one secret binding and nowhere else.
      assert.equal(JSON.stringify(metadata).split(TVDB_API_KEY!).length, 2)
      const module = form.get(metadata.main_module)
      assert.ok(module instanceof File)
      assert.equal(await module.text(), script)
      assert.equal([...form.keys()].length, 2)
      return ok({ id: version, number: 2 })
    }
    case 'POST ' + worker + '/deployments':
      assert.deepEqual((await request.json()).versions, [{ version_id: version, percentage: 100 }])
      return ok({ id: 'production' })
    default:
      assert.fail('Unexpected Cloudflare API request: ' + call)
  }
}

// Report a contract mismatch immediately. The SDK retries network failures.
globalThis.fetch = (input, init) => simulate(input, init).catch((error) => {
  console.error(error)
  process.exit(1)
})
process.on('exit', (code) => {
  if (code === 0) assert.deepEqual(written, ['POST ' + worker + '/versions', 'POST ' + worker + '/deployments'])
})
