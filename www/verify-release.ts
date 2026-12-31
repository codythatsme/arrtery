import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'

const origin = 'https://' + process.env.ARRTERY_WWW_DOMAIN
const home = readFileSync('dist/index.html', 'utf8')
const installer = readFileSync('dist/install.sh', 'utf8')
const missing = readFileSync('dist/404.html', 'utf8')

async function check(path: string, status: number, expected: string) {
  const response = await fetch(origin + path, { redirect: 'error', signal: AbortSignal.timeout(10_000) })
  assert.equal(response.status, status, 'Unexpected status for ' + path)
  assert.ok(await response.text() === expected, 'Different content at ' + path)
}

// Different Cloudflare locations can briefly serve the preceding version.
for (let attempt = 1; ; attempt++) {
  try {
    await check('/', 200, home)
    await check('/install.sh', 200, installer)
    await check('/missing-' + process.env.GITHUB_SHA, 404, missing)
    console.log('Verified the deployed homepage, installer and custom 404 at ' + origin)
    break
  } catch (error) {
    if (attempt >= 10) throw error
    await wait(5000)
  }
}
