import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { test } from 'node:test'
import { json, KEY, start, TOKEN } from './workerd.ts'

const SEARCH = '/v4/search?type=series&query=Harbour%20Lights'
const REMOTE = '/v4/search/remoteid/'
const DETAILS = '/v4/series/501/extended?meta=translations&short=true'
const ORDER = '/v4/series/501/episodes/official/eng?page='
const SITE = 'GET api4.thetvdb.com'
const hit = { tvdb_id: '501', name: 'Harbour Lights', year: '2021', remote_ids: [{ id: 'tt501', sourceName: 'IMDB' }] }
const episode = { id: 9001, seriesId: 501, seasonNumber: 1, number: 1, aired: '2021-03-04', name: 'Fog', runtime: 45 }
const listing = (links: object) => ({ status: 'success', data: { series: { secret: 'no' }, episodes: [episode] }, links })

test('the requests keep their path, query and response format', async (t) => {
  const tvdb = await start(t, ({ url }, response) => {
    if (url.includes('/remoteid/')) return json(response, { status: 'success', data: [{ series: { id: 501, name: 'Harbour Lights' } }] })
    if (url.includes('/search')) return json(response, { status: 'success', data: [{ ...hit, year: null, objectID: 'x' }], links: {} })
    if (url.includes('/extended')) {
      return json(response, { data: {
        id: 501, name: 'Harbour Lights', originalCountry: 'usa', aliases: [{ language: 'deu', name: 'Hafenlichter' }],
        translations: { nameTranslations: [{ name: 'Harbour Lights', isPrimary: true }], overviewTranslations: [] },
        genres: [{ id: 1, name: 'Animation' }], status: { id: 2, name: 'Ended' }, averageRuntime: null, lists: [1],
      } })
    }
    return json(response, listing({ prev: null, self: 'x', next: null, total_items: 1, page_size: 500 }))
  })

  const found = await tvdb.get(SEARCH, { headers: { Authorization: 'Bearer theirs', Cookie: 'a=b', 'X-Forwarded-For': '192.0.2.9' } })
  assert.equal(found.status, 200)
  assert.equal(found.headers.get('cache-control'), 'public, max-age=3600')
  assert.match(found.headers.get('content-type')!, /^application\/json/)
  assert.equal(found.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(found.headers.get('x-release'), 'test')
  const { year, ...rest } = hit
  assert.deepEqual(await found.json(), { status: 'success', data: [rest] })

  assert.deepEqual(await (await tvdb.get(DETAILS)).json(), { status: 'success', data: {
    id: 501, name: 'Harbour Lights', originalCountry: 'usa', aliases: [{ name: 'Hafenlichter' }],
    translations: { nameTranslations: [{ name: 'Harbour Lights' }] }, genres: [{ name: 'Animation' }], status: { name: 'Ended' },
  } })
  const order = await tvdb.get(ORDER + '0')
  assert.equal(order.headers.get('cache-control'), 'public, max-age=3600')
  assert.deepEqual(await order.json(), {
    status: 'success', data: { episodes: [episode] }, links: { next: null, total_items: 1, page_size: 500 },
  })
  // Reserved characters stay inside the one value.
  await tvdb.get('/v4/search?type=series&query=%20Lights%26type%3Dmovie%23%2B%C3%A9+')
  for (const id of ['tt0000501', '1399']) {
    const match = await tvdb.get(REMOTE + id)
    assert.equal(match.headers.get('cache-control'), 'public, max-age=3600')
    assert.deepEqual(await match.json(), { status: 'success', data: [{ series: { id: 501 } }] })
  }

  assert.deepEqual(tvdb.asked.map((a) => a.url), [
    'POST api4.thetvdb.com/v4/login', SITE + SEARCH, SITE + DETAILS, SITE + ORDER + '0',
    SITE + '/v4/search?type=series&query=Lights%26type%3Dmovie%23%2B%C3%A9%2B', SITE + REMOTE + 'tt0000501', SITE + REMOTE + '1399',
  ])
  assert.deepEqual(JSON.parse(tvdb.asked[0].body), { apikey: KEY })
  for (const { headers, body } of tvdb.asked.slice(1)) {
    assert.equal(headers.authorization, 'Bearer ' + TOKEN)
    assert.equal(headers.cookie, undefined)
    assert.equal(headers['x-forwarded-for'], undefined)
    assert.equal(body, '')
  }
})

test('a remote ID only names the series it belongs to', async (t) => {
  let data: unknown
  const tvdb = await start(t, (_, response) => json(response, { status: 'success', data }))
  const series = (id: number) => ({ series: { id, name: 'Harbour Lights', overview: 'private' } })
  for (const [given, told] of [
    [[{ movie: { id: 7 } }, series(501), { episode: { id: 8 }, series: null }, { people: { id: 9 } }, series(502)], [501, 502]],
    [[{ movie: { id: 7 } }], []],
    [[], []],
    [null, []],
  ] as [unknown, number[]][]) {
    data = given
    const reply = await tvdb.get(REMOTE + '1399')
    assert.equal(reply.status, 200)
    assert.deepEqual(await reply.json(), { status: 'success', data: told.map((id) => ({ series: { id } })) })
  }
})

test('every page of a long listing comes straight from TheTVDB', async (t) => {
  const tvdb = await start(t, ({ url }, response) => {
    const page = Number(url.at(-1))
    const next = page < 2 ? 'https://api4.thetvdb.com/v4/series/501/episodes/official/eng?page=' + (page + 1) : ''
    json(response, listing({ next, total_items: 3, page_size: 1 }))
  })
  for (const page of [0, 1, 2]) {
    const reply = await tvdb.get(ORDER + page)
    assert.equal(reply.headers.get('cache-control'), 'no-store')
    const { links } = await reply.json() as { links: object }
    assert.deepEqual(links, { next: page < 2 ? tvdb.origin + ORDER + (page + 1) : null, total_items: 3, page_size: 1 })
  }
})

test('nothing else reaches TheTVDB', async (t) => {
  const tvdb = await start(t, (_, response) => json(response, { data: [] }))
  for (const path of [
    '/', '/v4', '/v4/login', '/v4/series/501', '/v4/series/501/extended', '/v3' + SEARCH.slice(3), '/' + SEARCH,
    DETAILS + '&page=1', DETAILS + '&', DETAILS.replace('501', '0'), DETAILS.replace('501', '0501'), DETAILS.replace('501', '12345678901'),
    DETAILS.replace('501', '501%2F..'), DETAILS.replace('meta=translations&short=true', 'short=true&meta=translations'),
    DETAILS.replace('translations', 'episodes'), DETAILS.replace('translations', 'transl%61tions'),
    ORDER, ORDER + '-1', ORDER + '01', ORDER + '1000', ORDER + '1&page=2', ORDER.replace('eng', 'deu') + '0', ORDER.replace('official', 'dvd') + '0',
    '/v4/search?type=series&query=', '/v4/search?type=series&query=%20', '/v4/search?type=series&query=%E0%A4%A',
    '/v4/search?type=series&query=' + 'x'.repeat(257), '/v4/search?type=movie&query=x', '/v4/search?query=x&type=series',
    SEARCH + '&limit=5000', SEARCH + '&query=x', SEARCH + '&remote_id=tt1',
    '/v4/search?type=series&remote_id=tt1', REMOTE, REMOTE + 'tt', REMOTE + 'tt1/', REMOTE + 'tt1?x=1', REMOTE + 'TT1', REMOTE + 'nm0000001',
    REMOTE + 'tt' + '1'.repeat(13), REMOTE + '1'.repeat(11), REMOTE + '0', REMOTE + '01', REMOTE + '-1', REMOTE + '1%202', REMOTE + '%74t1',
  ]) {
    const reply = await tvdb.get(path)
    assert.equal(reply.status, 400, path)
    assert.equal(reply.headers.get('cache-control'), 'no-store')
    assert.deepEqual(await reply.json(), { status: 'failure', message: 'Unsupported request', data: null })
  }
  for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS', 'HEAD']) {
    const reply = await tvdb.get(SEARCH, { method })
    assert.equal(reply.status, 405)
    assert.equal(reply.headers.get('allow'), 'GET')
  }
  assert.deepEqual(tvdb.asked, [])
  assert.deepEqual(tvdb.limited, [])
  assert.equal((await tvdb.get('/v4/search?type=series&query=' + 'x'.repeat(256))).status, 200)
})

test('one login serves every request until TheTVDB rejects its token', async (t) => {
  let valid = 'first'
  const tvdb = await start(t, ({ headers }, response) => {
    if (headers.authorization !== 'Bearer ' + valid) return json(response, { message: 'Unauthorized' }, 401)
    json(response, { data: [] })
  })
  tvdb.state.login = async (_, response) => {
    await wait(200)
    json(response, { data: { token: valid } })
  }
  const logins = () => tvdb.asked.filter((a) => a.url.startsWith('POST')).length
  const many = () => Promise.all(Array.from({ length: 8 }, async () => (await tvdb.get(SEARCH)).status))

  // The first caller leaves during the login. The others still get its token.
  const gone = new AbortController()
  const first = assert.rejects(tvdb.get(SEARCH, { signal: gone.signal }))
  await wait(50)
  gone.abort()
  await first
  await wait(50)
  const others = many()
  assert.deepEqual(await others, Array(8).fill(200))
  assert.equal(logins(), 1)

  valid = 'second'
  assert.deepEqual(await many(), Array(8).fill(200))
  assert.equal(logins(), 2)

  // A key that logs in and is then refused must not loop.
  tvdb.state.login = (_, response) => json(response, { data: { token: 'useless' } })
  valid = 'third'
  tvdb.asked.length = 0
  assert.equal((await tvdb.get(SEARCH)).status, 502)
  assert.equal(tvdb.asked.length, 3)
})

test('a failed login says nothing about the key and is tried again', async (t) => {
  const tvdb = await start(t, (_, response) => json(response, { data: [] }))
  const good = tvdb.state.login
  for (const [login, status, message] of [
    [(_, response) => json(response, { message: 'InvalidAPIKey: ' + KEY }, 401), 502, 'TheTVDB login failed'],
    [(_, response) => json(response, {}, 429, { 'Retry-After': '7' }), 429, 'TheTVDB has reached its request limit'],
    [(_, response) => json(response, { data: { token: 'a\r\nb' } }), 502, 'TheTVDB returned an unexpected answer'],
    [(_, response) => json(response, { data: null }), 502, 'TheTVDB returned an unexpected answer'],
    [(_, response) => response.destroy(), 502, 'TheTVDB is unavailable'],
  ] as [typeof good, number, string][]) {
    tvdb.state.login = login
    const reply = await tvdb.get(SEARCH)
    assert.equal(reply.status, status)
    assert.deepEqual(await reply.json(), { status: 'failure', message, data: null })
  }
  tvdb.state.login = good
  assert.equal((await tvdb.get(SEARCH)).status, 200)
})

test('errors from TheTVDB become short answers that are not cached', async (t) => {
  let reply: Parameters<typeof start>[1] = () => {}
  const tvdb = await start(t, (asked, response) => reply(asked, response))
  const check = async (path: string, status: number, answer: typeof reply) => {
    reply = answer
    const got = await tvdb.get(path)
    assert.equal(got.status, status)
    const body = await got.text()
    assert.equal(JSON.parse(body).status, 'failure')
    assert.doesNotMatch(body, /private|invented/)
    assert.equal(got.headers.get('cache-control'), status === 404 ? 'public, max-age=300' : 'no-store')
    return got.headers.get('retry-after')
  }
  await check(DETAILS, 404, (_, r) => json(r, { message: 'private' }, 404))
  await check(REMOTE + 'tt0000501', 404, (_, r) => json(r, { message: 'private' }, 404))
  for (const status of [400, 403, 500, 503]) await check(DETAILS, 502, (_, r) => json(r, { message: 'private' }, status))
  for (const [said, told] of [['12', '12'], ['86400', '60'], ['-1', '1'], ['Fri, 01 Jan 2027 00:00:00 GMT', '5']]) {
    assert.equal(await check(DETAILS, 429, (_, r) => json(r, {}, 429, { 'Retry-After': said })), told)
  }
  await check(DETAILS, 502, (_, r) => r.writeHead(302, { Location: 'https://private.example/' }).end())
  await check(DETAILS, 502, (_, r) => r.destroy())
  await check(DETAILS, 502, (_, r) => r.writeHead(200).end('<html>private'))
  await check(DETAILS, 502, (_, r) => r.writeHead(200).end('{"data":{"id":501,"name":"cut'))
  await check(DETAILS, 502, (_, r) => r.writeHead(200).end(' '.repeat(9 * 1024 * 1024) + '{"data":{"id":501,"name":"x"}}'))
  for (const body of [null, [], {}, { data: [] }, { data: { id: '501', name: 'x' } }, { data: { id: 501 } }, { data: { id: 501, name: 'x', aliases: {} } }]) {
    await check(DETAILS, 502, (_, r) => json(r, body))
  }
  for (const body of [{ data: null }, { data: {} }, { data: [{ name: 'x' }] }, { data: [{ ...hit, year: 2021 }] }]) {
    await check(SEARCH, 502, (_, r) => json(r, body))
  }
  for (const body of [null, { data: {} }, { data: ['private'] }, { data: [{ series: {} }] }, { data: [{ series: { id: '501' } }] }]) {
    await check(REMOTE + '1399', 502, (_, r) => json(r, body))
  }
  for (const body of [{ data: { episodes: [] } }, { data: [], links: {} }, { data: { episodes: [{ ...episode, number: -1 }] }, links: {} }]) {
    await check(ORDER + '0', 502, (_, r) => json(r, body))
  }
  // No redirect was followed.
  assert.ok(tvdb.asked.every((a) => a.headers.host === 'api4.thetvdb.com'))
})

test('a busy client or location has to wait', async (t) => {
  const tvdb = await start(t, (_, response) => json(response, { data: [] }))
  const from = (address: string) => tvdb.get(SEARCH, { headers: { 'CF-Connecting-IP': address } })
  await from('192.0.2.7')
  await from('2001:db8:1:2:aaaa:bbbb:cccc:dddd')
  await from('2001:db8::1')
  assert.deepEqual(tvdb.limited, [
    '/client/192.0.2.7', '/location/all', '/client/2001:db8:1:2', '/location/all', '/client/2001:db8:0:0', '/location/all',
  ])
  tvdb.asked.length = 0
  for (const limit of ['client', 'location']) {
    tvdb.refused.clear()
    tvdb.refused.add(limit)
    const reply = await from('192.0.2.7')
    assert.equal(reply.status, 429)
    assert.equal(reply.headers.get('retry-after'), '20')
    assert.equal(reply.headers.get('cache-control'), 'no-store')
  }
  assert.deepEqual(tvdb.asked, [])
})
