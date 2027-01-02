// Ask the published Worker for each of its four answers. This is the first use of the real key.
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'

const site = 'https://tvdb.arrtery.app/v4'
const series = 81189

async function get(path: string, status: number) {
  const response = await fetch(site + path, { redirect: 'error', signal: AbortSignal.timeout(30_000) })
  const body = await response.json() as any
  assert.equal(response.status, status, path + ' — ' + body.message)
  assert.equal(response.headers.get('x-release'), process.env.GITHUB_SHA, 'Another version answered ' + path)
  return body
}

// Different Cloudflare locations can briefly serve the preceding version.
for (let attempt = 1; ; attempt++) {
  try {
    await get('/login', 400)
    const found = await get('/search?type=series&query=Breaking%20Bad', 200)
    assert.ok(found.data.some((hit: { tvdb_id: string }) => hit.tvdb_id === String(series)))
    const matched = await get('/search/remoteid/tt0903747', 200)
    assert.ok(matched.data.some((match: { series: { id: number } }) => match.series.id === series))
    const details = await get(`/series/${series}/extended?meta=translations&short=true`, 200)
    assert.equal(details.data.id, series)
    const order = await get(`/series/${series}/episodes/official/eng?page=0`, 200)
    assert.ok(order.data.episodes.length > 0)
    console.log('Verified search, remote IDs, details and episodes at ' + site)
    break
  } catch (error) {
    if (attempt >= 10) throw error
    await wait(5000)
  }
}
