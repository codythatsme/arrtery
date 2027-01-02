// Answers the four TheTVDB v4 requests arrtery makes, so the API key never leaves this Worker.
// Node strips the types when publishing. Keep this file free of imports.

const SITE = 'https://api4.thetvdb.com/v4'
const MAX_BYTES = 8 * 1024 * 1024
// Cloudflare caches these in front of the Worker. A cached answer costs no CPU and counts towards no limit.
const FRESH = 'public, max-age=3600'
const MISSING = 'public, max-age=300'

interface Limiter {
  limit(options: { key: string }): Promise<{ success: boolean }>
}
interface Env {
  TVDB_API_KEY: string
  RELEASE: string
  PER_CLIENT: Limiter
  PER_LOCATION: Limiter
}
interface Context {
  waitUntil(promise: Promise<unknown>): void
}

/** What the caller may know about a failure. Never include text from TheTVDB. */
class Failure extends Error {
  status: number
  retryAfter?: number
  constructor(status: number, message: string, retryAfter?: number) {
    super(message)
    this.status = status
    this.retryAfter = retryAfter
  }
}

// ---- Answers ---------------------------------------------------------------
// Only these fields leave the Worker. They mirror server/extensions/tvdb/facts.blood.

type Check = (value: unknown) => unknown
const unexpected = () => new Failure(502, 'TheTVDB returned an unexpected answer')
const text: Check = (value) => {
  if (typeof value !== 'string') throw unexpected()
  return value
}
const count: Check = (value) => {
  if (!Number.isSafeInteger(value) || Number(value) < 0) throw unexpected()
  return value
}
const optional = (check: Check): Check => (value) => value === undefined || value === null ? undefined : check(value)
const list = (check: Check): Check => (value) => {
  if (!Array.isArray(value)) throw unexpected()
  return value.map((item) => check(item))
}
const record = (fields: Record<string, Check>): Check => (value) => {
  if (typeof value !== 'object' || value === null) throw unexpected()
  const all = value as Record<string, unknown>
  return Object.fromEntries(Object.entries(fields).map(([name, check]) => [name, check(all[name])]))
}

const named = record({ name: optional(text) })
const remoteIds = optional(list(record({ id: text, sourceName: optional(text) })))
const search = record({
  data: list(record({
    tvdb_id: text,
    name: text,
    year: optional(text),
    country: optional(text),
    overview: optional(text),
    image_url: optional(text),
    remote_ids: remoteIds,
  })),
})
// An ID can belong to a film, an episode or a person too. Only say which series it is.
const matches = record({
  data: (value) => (optional(list(record({ series: optional(record({ id: count })) })))(value) as { series?: object }[] ?? [])
    .filter((match) => match.series),
})
const details = record({
  data: record({
    id: count,
    name: text,
    originalCountry: optional(text),
    originalLanguage: optional(text),
    firstAired: optional(text),
    remoteIds,
    aliases: optional(list(named)),
    translations: optional(record({ nameTranslations: optional(list(named)) })),
    image: optional(text),
    overview: optional(text),
    genres: optional(list(named)),
    status: optional(named),
    averageRuntime: optional(count),
  }),
})
const episodes = record({
  data: record({
    episodes: list(record({
      id: count,
      seriesId: count,
      seasonNumber: count,
      number: count,
      absoluteNumber: optional(count),
      aired: optional(text),
      name: optional(text),
      runtime: optional(count),
    })),
  }),
  links: record({ next: optional(text), total_items: optional(count), page_size: optional(count) }),
})

// ---- Requests --------------------------------------------------------------

/** Accept one spelling of each request. Another order or encoding would get its own place in the cache. */
function route(asked: string): { path: string; check: Check; page?: number } {
  const found = /^\/v4\/search\?type=series&query=([^&]+)$/.exec(asked)
  if (found) {
    let words = ''
    try {
      words = decodeURIComponent(found[1]).trim()
    } catch {}
    // Every folder name fits. Most systems stop at 255 bytes.
    if (words && words.length <= 256) {
      return { path: '/search?type=series&query=' + encodeURIComponent(words), check: search }
    }
  }
  // IMDb or TMDB. The search above answers its remote_id parameter with HTTP 400.
  if (/^\/v4\/search\/remoteid\/(tt\d{1,12}|[1-9]\d{0,9})$/.test(asked)) {
    return { path: asked.slice(3), check: matches }
  }
  if (/^\/v4\/series\/[1-9]\d{0,9}\/extended\?meta=translations&short=true$/.test(asked)) {
    return { path: asked.slice(3), check: details }
  }
  const listing = /^\/v4\/series\/[1-9]\d{0,9}\/episodes\/official\/eng\?page=(0|[1-9]\d{0,2})$/.exec(asked)
  if (listing) return { path: asked.slice(3), check: episodes, page: Number(listing[1]) }
  // TheTVDB alone answers 404. A caller takes that to mean there is no such series.
  throw new Failure(400, 'Unsupported request')
}

/** One home usually holds a whole IPv6 /64. */
function client(address: string) {
  return address.includes(':') ? `${address.split('::')[0]}:0:0:0`.split(':').slice(0, 4).join(':') : address
}

async function read(reply: Response) {
  const decoder = new TextDecoder()
  let json = ''
  let size = 0
  for await (const chunk of reply.body ?? []) {
    size += chunk.length
    if (size > MAX_BYTES) throw unexpected()
    json += decoder.decode(chunk, { stream: true })
  }
  return JSON.parse(json + decoder.decode())
}

function refused(reply: Response, problem: string) {
  if (reply.status !== 429) return new Failure(502, problem)
  const seconds = Number(reply.headers.get('Retry-After')) || 5
  return new Failure(429, 'TheTVDB has reached its request limit', Math.min(Math.max(Math.ceil(seconds), 1), 60))
}

// Requests in one isolate share this login. A token lasts a month, longer than an isolate.
let session: Promise<string> | undefined

async function signIn(env: Env) {
  const reply = await fetch(SITE + '/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ apikey: env.TVDB_API_KEY }),
    redirect: 'manual',
    signal: AbortSignal.timeout(8_000),
  })
  if (reply.status !== 200) throw refused(reply, 'TheTVDB login failed')
  const token = (await read(reply))?.data?.token
  if (typeof token !== 'string' || !/^[\x21-\x7e]+$/.test(token)) throw unexpected()
  return token
}

async function ask(path: string, env: Env, context: Context) {
  const signal = AbortSignal.timeout(20_000)
  for (let again = true; ; again = false) {
    if (!session) {
      const login = signIn(env)
      session = login
      // Others may be waiting for this login. Finish it even when the first caller leaves.
      context.waitUntil(login.catch(() => (session = undefined)))
    }
    const used = session
    const reply = await fetch(SITE + path, {
      headers: { Accept: 'application/json', Authorization: 'Bearer ' + (await used) },
      redirect: 'manual',
      signal,
    })
    if (reply.status !== 401 || !again) return reply
    // Another request may already have replaced the rejected token.
    if (session === used) session = undefined
  }
}

async function answer(request: Request, env: Env, context: Context) {
  if (request.method !== 'GET') throw new Failure(405, 'Only GET is supported')
  const { origin, pathname, search } = new URL(request.url)
  const { path, check, page } = route(pathname + search)
  const key = client(request.headers.get('CF-Connecting-IP') ?? '')
  if (!(await env.PER_CLIENT.limit({ key })).success || !(await env.PER_LOCATION.limit({ key: 'all' })).success) {
    throw new Failure(429, 'Too many requests', 20)
  }

  const reply = await ask(path, env, context)
  if (reply.status === 404) throw new Failure(404, 'TheTVDB has no such series')
  if (reply.status !== 200) throw refused(reply, 'TheTVDB is unavailable')
  const body = check(await read(reply)) as { links?: { next?: string | null } }
  let cache = FRESH
  if (body.links && page !== undefined) {
    // Pages cached at different times could disagree on the number of episodes. Only keep a listing that is one page.
    if (body.links.next || page > 0) cache = 'no-store'
    body.links.next = body.links.next ? `${origin}${pathname}?page=${page + 1}` : null
  }
  return Response.json({ status: 'success', ...body }, { headers: { 'Cache-Control': cache } })
}

export default {
  async fetch(request: Request, env: Env, context: Context) {
    const response = await answer(request, env, context).catch((error: unknown) => {
      // Timeouts, network failures and invalid JSON have no message of ours.
      const { status, message, retryAfter } = error instanceof Failure ? error : new Failure(502, 'TheTVDB is unavailable')
      const headers = new Headers({ 'Cache-Control': status === 404 ? MISSING : 'no-store' })
      if (retryAfter) headers.set('Retry-After', String(retryAfter))
      if (status === 405) headers.set('Allow', 'GET')
      return Response.json({ status: 'failure', message, data: null }, { status, headers })
    })
    response.headers.set('X-Content-Type-Options', 'nosniff')
    response.headers.set('X-Release', env.RELEASE)
    return response
  },
}
