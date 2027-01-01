// Exercise the built executable one action at a time from an unrelated
// directory. The loopback stub accepts exactly the requests in the web
// contract. Never include a private request or response in test output.
import { spawn } from 'node:child_process'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { once } from 'node:events'
import {
  closeSync,
  existsSync,
  fchmodSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomBytes } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { commands, type Entry } from './catalogue.ts'
import { pairing, reads, writes, type ParametersByEndpoint, type Write } from '../app/api/contract.ts'
import { forms, reviewable } from '../app/api/operations.ts'

const exe = resolve(process.argv[2]!)
const work = mkdtempSync(join(tmpdir(), 'arrtery-cli-'))
const fixture = (path: string) => readFileSync(new URL('../../contract/' + path, import.meta.url))
const sample = (path: string) => JSON.parse(fixture(path).toString())
const examples = sample('index.json') as { ask: string; answer: string; status?: number }[]
const operations = [
  ...Object.keys(reads).map((k) => 'GET ' + k),
  ...Object.keys(writes),
  'GET events',
  'GET posters/:id',
  'GET licences.txt',
]
const pattern = (k: string) => new RegExp('^' + k.replace(/:\w+/g, '[^/]+') + '$')
const outputs = new Map(
  operations.map((k) => [
    k,
    examples.filter(
      (item) => pattern(k).test(item.ask.replace('/api/', '').split('?')[0]!) && (item.status ?? 200) < 300,
    ),
  ]),
)
const unique = () => randomBytes(24).toString('hex')
const privateValues = new Set<string>()
const secret = () => {
  const v = unique()
  privateValues.add(v)
  return v
}
const login = secret()
const password = secret()
const test = secret()
const approval = secret()
const source = secret()
const siteSource = secret()
const key = secret()
const ticket = secret()
const signin = 'https://consent.example/' + secret()
const stamp = unique()
let current = ''
let expected = ''
let occurred: string[] = []
// A new optional field can pass validation even if the terminal never sends it.
// Collect the named fields of the browser contract, including union variants
// and rows in lists. Provider-defined maps have no fixed keys here.
const pending = new Set<string>()
function expectFields(path: string, schema: unknown) {
  if (schema instanceof z.ZodObject) {
    for (const [name, field] of Object.entries(schema.shape)) {
      pending.add(path + '.' + name)
      expectFields(path + '.' + name, field)
    }
  } else if (schema instanceof z.ZodArray) expectFields(path + '[]', schema.element)
  else if (schema instanceof z.ZodOptional || schema instanceof z.ZodNullable)
    expectFields(path, schema.unwrap())
  else if (schema instanceof z.ZodUnion) for (const option of schema.options) expectFields(path, option)
  else if (schema instanceof z.ZodIntersection) {
    expectFields(path, schema.def.left)
    expectFields(path, schema.def.right)
  }
}
for (const [route, operation] of Object.entries(writes))
  if (!(route in pairing)) expectFields(route, operation.body)
function sent(path: string, value: unknown) {
  if (Array.isArray(value)) for (const row of value) sent(path + '[]', row)
  else if (value && typeof value === 'object')
    for (const [name, field] of Object.entries(value)) {
      pending.delete(path + '.' + name)
      sent(path + '.' + name, field)
    }
}
let requested: unknown
let destination: number | undefined
let query: Record<string, string> | undefined
let intervene: ((route: string, req: IncomingMessage, res: ServerResponse) => boolean) | undefined
// Supplying *every* optional filter makes a new web parameter a compile error
// until a CLI example demonstrates that it reaches the right wire field.
type QueryFields<K extends keyof ParametersByEndpoint> = {
  [F in keyof ParametersByEndpoint[K] as K extends `${string}:${F & string}${string}` ? never : F]-?: string
}
type QueryExamples = {
  [K in keyof ParametersByEndpoint as keyof QueryFields<K> extends never ? never : K]: [
    path: string,
    args: string[],
    expected: QueryFields<K>,
  ]
}
const phrase = 'Cloud & Moon + ½'
const cursor = '7+9/%12=='
const queries: QueryExamples = {
  state: ['status', [], { observe: 'true' }],
  music: [
    'music list',
    ['--q', phrase, '--show', 'wanted', '--artist', '4', '--page', '2'],
    { q: phrase, show: 'wanted', artist: '4', page: '2' },
  ],
  'music/find': ['music find', [phrase, '--kind', 'song'], { q: phrase, kind: 'song' }],
  'music/tracks': ['music album tracks', [phrase], { mbid: phrase }],
  browse: ['settings folders browse', ['/media/' + phrase], { path: '/media/' + phrase }],
  titles: [
    'titles list',
    [
      '--tag',
      '2',
      '--kind',
      'film',
      '--words',
      phrase,
      '--status',
      'missing',
      '--sort',
      'year',
      '--after',
      cursor,
    ],
    { tag: '2', kind: 'film', words: phrase, status: 'missing', sort: 'year', after: cursor },
  ],
  find: ['search', [phrase, '--kind', 'show'], { words: phrase, kind: 'show' }],
  'languages/outlook': [
    'settings languages outlook',
    ['--subtitle', 'en', '--subtitle', 'pt-br', '--foreign', 'false'],
    { subtitles: 'en,pt-br', foreign: 'false' },
  ],
  'units/:id/subtitles': [
    'subtitles list',
    ['7', '--language', 'nl', '--foreign-only'],
    { language: 'nl', foreign: 'true' },
  ],
  'plays/totals': ['watching totals', ['--days', '31', '--who', '9'], { days: '31', who: '9' }],
  plays: [
    'watching list',
    [
      '--who',
      '9',
      '--title',
      '7',
      '--kind',
      'show',
      '--media-server',
      '4',
      '--from',
      '0',
      '--until',
      '20',
      '--after',
      cursor,
    ],
    { who: '9', title: '7', kind: 'show', server: '4', from: '0', until: '20', after: cursor },
  ],
  history: [
    'activity list',
    [
      '--action',
      'import.failed',
      '--outcome',
      'failure',
      '--source',
      'sonarr',
      '--title',
      '12',
      '--job',
      'job:3',
      '--trace',
      'run:1',
      '--id',
      '2',
      '--q',
      phrase,
      '--since',
      '0',
      '--until',
      '230',
      '--before',
      cursor,
      '--limit',
      '50',
    ],
    {
      action: 'import.failed',
      outcome: 'failure',
      source: 'sonarr',
      title: '12',
      job: 'job:3',
      trace: 'run:1',
      id: '2',
      q: phrase,
      since: '0',
      until: '230',
      before: cursor,
      limit: '50',
    },
  ],
  blocklist: ['blocklist list', ['--words', phrase, '--after', cursor], { words: phrase, after: cursor }],
  news: ['news', ['--after', cursor], { after: cursor }],
  requests: ['requests list', ['--state', 'declined'], { state: 'declined' }],
  'DELETE titles/:id': [
    'titles remove',
    ['14', '--files', 'bin', '--revision', '0'],
    { files: 'bin', revision: '0' },
  ],
  'DELETE downloads/:id': ['downloads cancel', ['abc', '--then', 'stop'], { then: 'stop' }],
}
const errors: string[] = []
function check(good: unknown, note: string) {
  if (!good) errors.push(current + ' — ' + note)
}
function same(a: unknown, b: unknown, why: string) {
  check(isDeepStrictEqual(a, b), why)
}
const generic = (wire: string) => {
  const row = outputs.get(wire)?.[0]
  if (!row) throw Error('No response fixture for ' + wire)
  return sample(row.answer)
}
async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url!, 'http://127.0.0.1')
  check(url.pathname.startsWith('/proxy/'), 'omitted the target prefix')
  const raw = req.method + ' ' + url.pathname.replace(/^\/proxy\/(api\/)?/, '')
  const route = operations.find((k) => pattern(k).test(raw))
  if (!route) throw Error('No matching operation')
  occurred.push(route)
  if (route === expected && query) {
    same(Object.fromEntries(url.searchParams), query, 'wrong query parameters')
    same(url.searchParams.size, Object.keys(query).length, 'duplicate query parameter')
  }
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : undefined
  const modifies = req.method !== 'GET'
  if (modifies) {
    check(req.headers['x-arrtery'] === '1', 'missing write header')
    const model = writes[route as Write].body
    const parsed = model.safeParse(body)
    if (!parsed.success)
      check(
        false,
        'invalid ' + route + ' body at ' + parsed.error.issues.map((x) => x.path.join('/')).join(','),
      )
    else {
      same(parsed.data, body, 'extra ' + route + ' fields')
      if (!intervene) sent(route, parsed.data)
    }
  }
  if (route === expected && requested !== undefined) same(body, requested, 'incorrect request values')
  if (intervene?.(route, req, res)) return
  if (route !== 'POST session' && route !== 'POST setup/owner' && route !== 'GET licences.txt') {
    check(req.headers.cookie === 'arrtery-session=' + login, 'missing session on ' + route)
  }
  if (route === 'POST reviews') {
    same(body.operation, expected, 'wrong review operation')
    if (expected in forms) check(req.headers['x-arrtery-revision'] === stamp, 'missing preview revision')
    check(!JSON.stringify(body).includes(password), 'password in a review')
  }
  if (route in forms) check(req.headers['x-arrtery-revision'] === stamp, 'missing revision for ' + route)
  if (route === 'POST session' || route === 'POST setup/owner') {
    check(body.password === password, 'wrong password input')
    res.setHeader('Set-Cookie', 'arrtery-session=' + login + '; Path=/; HttpOnly')
  }
  res.setHeader('X-Arrtery-Revision', stamp)
  if (route === 'GET events') {
    res.setHeader('Content-Type', 'text/event-stream')
    res.end('event: changed\ndata: {"what":["titles"]}\n\nevent: playing\ndata: {"playbacks":[]}\n\n')
    return
  }
  if (route === 'GET licences.txt') {
    res.setHeader('Content-Type', 'text/plain')
    res.end('Invented notices\n')
    return
  }
  if (route === 'GET posters/:id') {
    res.setHeader('Content-Type', 'image/webp')
    res.end(fixture('posters/12.webp'))
    return
  }
  res.setHeader('Content-Type', 'application/json')
  let reply = generic(route)
  if (route === 'GET state')
    same(url.searchParams.get('observe'), 'true', 'status can change the inferred server URL')
  if (route === 'GET find') reply.looking = false
  if (route === 'GET questions') reply = sample('questions.json')
  if (route === 'GET requests') reply = sample('requests.json')
  if (route === 'POST setup/import') {
    const site = body.app === 'prowlarr' || body.ticket === siteSource
    reply.ticket = site ? siteSource : source
    if (site) {
      reply.roots = []
      reply.titles = []
      reply.profiles = []
      reply.blocks = []
      reply.links = [
        {
          part: 'newznab',
          name: 'Example Index',
          address: 'https://index.example',
          user: '',
          category: '',
          needs_key: false,
        },
      ]
    }
    if (body.action === 'find' || body.action === 'read') reply.state = 'reading'
    if (body.action === 'read') same(body.key, password, 'missing app credential')
    if (body.action === 'poll' || body.action === 'discard')
      same(body.ticket, reply.ticket, 'wrong import reference')
    if (body.action === 'apply') {
      same(body.choices[0].ticket, source, 'wrong import ticket')
      same(
        body.choices[0].links,
        [{ index: 0, address: 'https://provider.example', folder: '/shared', key: password }],
        'wrong import connection',
      )
      same(body.choices[1].ticket, siteSource, 'wrong site import ticket')
      same(
        body.choices[1].links,
        [
          {
            index: 0,
            address: '',
            folder: '',
            key: '',
            search_mode: 'feed',
            hourly_limit: 7,
            daily_limit: 84,
          },
        ],
        'wrong imported site limits or search mode',
      )
    }
  }
  if (route === 'POST keys') reply.key = key
  if (route === 'POST connections/try') {
    if (body.part === 'plex') same(body.ticket, ticket, 'wrong provider sign-in')
    reply = sample('try.json')
    reply.test = { id: test, expires_in_s: 300 }
  }
  if (route === 'POST connections' || route === 'PUT connections/:id')
    same(body.test, test, 'not the tested form')
  if (route === 'POST connections/door') reply = { url: signin, ticket }
  if (route === 'POST connections/door/:ticket') {
    check(url.pathname.endsWith('/' + ticket), 'wrong sign-in ticket')
    reply = sample('door.several.json')
  }
  if (route === 'POST reviews') reply.review = { id: approval, expires_in_s: 300 }
  if (
    route === expected &&
    (reviewable as readonly string[]).includes(route) &&
    (!['POST setup/import', 'POST setup/step'].includes(route) ||
      body.action === 'apply' ||
      body.at === 'done') &&
    reviewed
  ) {
    check(req.headers['x-arrtery-review'] === approval, 'missing review')
  }
  res.end(JSON.stringify(reply))
}
const mock = createServer((q, r) => {
  handle(q, r).catch(() => {
    check(false, 'mock could not serve request')
    r.writeHead(500)
    r.end()
  })
})
mock.listen(0, '127.0.0.1')
await once(mock, 'listening')
const bound = mock.address()
if (!bound || typeof bound === 'string') throw Error('No test port')
const target = 'http://127.0.0.1:' + bound.port + '/proxy'
const env = {
  HOME: work,
  PATH: '/usr/bin:/bin',
  ARRTERY_SERVER: target,
  ARRTERY_CLIENT_HOME: join(work, 'cli'),
}
async function call(words: string[], stream = false, code = 0) {
  const child = spawn(exe, [...words, ...(stream ? [] : ['--json'])], {
    cwd: work,
    env,
    timeout: 5000,
    stdio: ['pipe', 'pipe', 'pipe', 'pipe', 'pipe', destination ?? 'pipe'],
  })
  const out: Buffer[] = [],
    err: Buffer[] = []
  child.stdout!.on('data', (b) => out.push(b))
  child.stderr!.on('data', (b) => err.push(b))
  const delivery: Buffer[] = []
  const sink = child.stdio.at(5) as NodeJS.ReadableStream | null | undefined
  sink?.on('data', (b) => delivery.push(b))
  const done = once(child, 'close')
  for (const id of [0, 3, 4]) {
    const input = child.stdio[id] as NodeJS.WritableStream
    input.on('error', () => {})
    input.end(password + '\n')
  }
  const [exit] = await done
  const delivered = Buffer.concat(delivery).toString()
  if (code === 0 && words.includes('--out-fd') && !words.includes('--preview'))
    check(delivered === key + '\n', 'wrong key delivery')
  else check(!delivered, 'unexpected key delivery')
  const raw = Buffer.concat(out).toString()
  const diagnostic = Buffer.concat(err).toString()
  for (const v of privateValues) check(!raw.includes(v) && !diagnostic.includes(v), 'private data on output')
  check(!diagnostic, 'unexpected error output')
  if (stream) {
    const rows = raw
      .trim()
      .split('\n')
      .map((s) => JSON.parse(s))
    check(exit === 0 && rows.length === 2, 'missing live events')
    return rows
  }
  check(raw.trim().split('\n').length === 1, 'expected one line')
  const result = JSON.parse(raw || 'null')
  check(exit === code, 'expected exit ' + code + ', got ' + exit)
  check(result?.ok === (code === 0), 'exit code and response disagree')
  return result
}
let reviewed = false
const catalogue = new Map<string, Entry>(commands.map((c) => [c.path, c]))
type Help = { examples: string[][]; options: { name: string }[]; output_schema: Record<string, unknown> }
const help = new Map<string, Help>()
const seen = new Set<string>()
let exercised = 0
async function run(path: string, args?: string[]) {
  current = path
  const c = catalogue.get(path)!
  expected = c.route
  occurred = []
  const doc = help.get(path)!
  const model = z.fromJSONSchema(doc.output_schema)
  const stream = c.path === 'events'
  const words = args
    ? [...path.split(' '), ...args]
    : doc.examples[0]!.slice(1).filter((x: string) => x !== '--preview')
  const input = doc.options.map((o: { name: string }) => o.name)
  reviewed = input.includes('confirm')
  if (reviewed) {
    const preview = await call([...words, '--preview'])
    check(model.safeParse(preview).success, 'preview schema disagrees')
    check(!occurred.includes(c.route) || path === 'setup import apply', 'preview changed a resource')
    if (!preview?.data?.review?.id) return
    words.push('--confirm', preview.data.review.id)
    occurred = []
  }
  const result = await call(words, stream)
  for (const answer of stream ? result : [result]) {
    const decoded = model.safeParse(answer)
    check(decoded.success, 'output schema disagrees')
    if (!stream && result?.ok) {
      check(result.meta.server === target, 'lost server metadata')
      for (const line of result.next) {
        check(
          line[0] === 'arrtery' && line.includes('--json') && line.includes(target),
          'unsafe inspection suggestion',
        )
      }
    }
  }
  if (c.route !== 'client') {
    check(occurred.includes(c.route), 'did not issue ' + c.route)
    if (!c.route.startsWith('GET') && c.route !== 'POST setup/import') {
      same(occurred.filter((x) => x === c.route).length, 1, 'mutation count')
    }
  }
  seen.add(path)
  exercised++
  return result?.data
}
async function refuse(name: string, args: string[], code: number) {
  current = name
  expected = catalogue.get(name)!.route
  occurred = []
  const result = await call([...name.split(' '), ...args], false, code)
  check(z.fromJSONSchema(help.get(name)!.output_schema).safeParse(result).success, 'wrong error envelope')
  return result
}

// Exercise the alternate input shapes, including array replacements, an
// empty override, and every kind of answer to a question. Check the exact
// wire values as well as their types.
async function variants() {
  const album = 'fc81d1ab-bb1e-4e22-be09-58d5c1290668'
  const recordings = ['7c560b48-464c-4043-bba4-f614ed804b4f', 'f724815c-c075-4619-ad16-a0269f18a004']
  const all = [
    { name: 'Tide.mkv', units: [3, 8] },
    { name: 'Moon.mkv', never: true },
    { name: 'Cloud.mkv', unlisted: true },
  ]
  const cases: [string, string[] | Record<string, unknown>, unknown][] = [
    [
      'settings folders set',
      ['--tv', '/tv', '--films', '/films', '--replaced', 'tv', '--trust-type', 'films'],
      { tv: '/tv', films: '/films', anew: ['tv'], sure: ['films'] },
    ],
    [
      'settings theme set',
      ['inherit', '--browser', 'aabbccddeeff'],
      { theme: 'inherit', browser: 'aabbccddeeff' },
    ],
    ['settings dry-run off', ['--only-new'], { only: false, only_new: true }],
    ['music song add', [...recordings, '--album', album], { recordings, album }],
    ['recognition ignore', ['7', '--folder'], { never: true, folder: true }],
    [
      'titles add',
      [
        'show',
        'tvdb:9000018',
        '--monitor',
        'season',
        '--season',
        '1',
        '--early',
        '--resolution',
        '720p',
        '--size',
        'small',
      ],
      {
        kind: 'show',
        ids: [{ key: 'tvdb', value: '9000018' }],
        monitor: 'season',
        season: 1,
        early: true,
        quality: { resolution: '720p', size: 'small' },
      },
    ],
    ['titles monitor', ['31', 'all', '--early'], { monitor: 'all', early: true }],
    ['downloads file', ['23', '--unit', '7', '--unit', '9'], { do: 'file', units: [7, 9] }],
    ['titles match', { id: 31, all }, { all }],
    ['titles match', ['31', '--name', phrase, '--ignore'], { name: phrase, never: true }],
    ['titles match', ['31', '--name', phrase, '--unlisted'], { name: phrase, unlisted: true }],
    ['titles tags', { id: 31, tag: [2, 7], create: [phrase] }, { tags: [2, 7], create: [phrase] }],
    ['titles tags', ['31', '--clear'], { tags: [], create: [] }],
    ['titles languages', ['31', '--inherit'], { own: null }],
    ['titles languages', ['31', '--no-subtitles'], { own: [] }],
    ['titles monitor', ['31', 'none', '--unit', '21'], { monitor: 'none', unit: 21 }],
    ['titles monitor', { id: 31, monitor: 'season', season: 0 }, { monitor: 'season', season: 0 }],
    [
      'titles quality',
      { id: 31, resolution: '4k', size: 'small' },
      { own: { resolution: '4k', size: 'small' } },
    ],
    [
      'requests approve',
      ['71', '--only', 'new', '--resolution', '4k', '--size', 'small'],
      { do: 'approve', only: 'new', resolution: '4k', size: 'small' },
    ],
    [
      'subtitles search',
      ['7', '--language', 'en', '--foreign-only'],
      { do: 'search', language: 'en', foreign_only: true },
    ],
    [
      'subtitles take',
      ['7', 'abc', '--language', 'en', '--foreign-only'],
      { do: 'take', id: 'abc', language: 'en', foreign_only: true },
    ],
    ['questions answer', ['p41', 'retry'], { removed: false }],
    ['questions answer', ['p41', 'removed'], { removed: true }],
    ['questions answer', ['p41', 'unlock', '--password-fd', '0'], { password }],
    ['questions answer', ['p41', 'match', '--unit', '11', '--unit', '12'], { units: [11, 12] }],
    ['questions answer', ['p41', 'ignore'], { never: true }],
    ['questions answer', ['p41', 'continue'], { go_on: true }],
    ['questions answer', ['p41', 'stop'], { go_on: false }],
  ]
  for (const [path, input, body] of cases) {
    if (!Array.isArray(input)) writeFileSync(join(work, 'input.json'), JSON.stringify(input))
    requested = body
    await run(path, Array.isArray(input) ? input : ['--input', 'input.json'])
    requested = undefined
  }
}

async function recovery() {
  destination = openSync(join(work, 'unsafe.key'), 'wx')
  try {
    fchmodSync(destination, 0o644)
    intervene = (route, _req, res) => {
      if (route !== 'POST reviews') return false
      res.end(JSON.stringify({ ...generic(route), review: null }))
      return true
    }
    await refuse('keys create', ['Monitor', '--access', 'read-only', '--out-fd', '5'], 2)
    check(!occurred.includes('POST keys'), 'key created with an unsafe destination')
  } finally {
    closeSync(destination)
    destination = undefined
  }
  intervene = (route, req, res) => {
    same(route, 'GET state', 'retried refused key')
    check(req.headers.authorization === 'Bearer ' + password && !req.headers.cookie, 'wrong key or fallback')
    res.writeHead(401).end(
      JSON.stringify({
        error: { code: 'bad_key', said: 'Refused ' + password, details: { echo: password } },
      }),
    )
    return true
  }
  await refuse('status', ['--key-fd', '0'], 3)
  same(occurred, ['GET state'], 'retried after refusal')
  intervene = (_, _req, res) => {
    res.writeHead(307, { Location: '/other/' }).end()
    return true
  }
  await refuse('status', [], 1)
  same(occurred, ['GET state'], 'followed redirect')
  intervene = (_, _req, res) => {
    res
      .writeHead(429, { 'Retry-After': '15' })
      .end(JSON.stringify({ error: { code: 'busy', said: 'Try later' } }))
    return true
  }
  const delayed = await refuse('news', [], 8)
  same(delayed.error?.retry_after_s, 15, 'missing retry delay')
  same(occurred, ['GET news'], 'busy request repeated')
  intervene = (_, _req, res) => {
    res
      .writeHead(403)
      .end(JSON.stringify({ error: { code: 'forbidden', said: 'Denied ' + login, field: login } }))
    return true
  }
  await refuse('owner show', [], 4)
  intervene = (route, _req, res) => {
    if (route !== 'POST session') return false
    res
      .writeHead(200, { 'Set-Cookie': 'arrtery-session=' + login + '; HttpOnly' })
      .end(JSON.stringify({ name: password }))
    return true
  }
  await refuse('login', ['Robin', '--password-fd', '0'], 9)
  for (const path of ['GET quality', 'POST reviews']) {
    intervene = (route, _req, res) => {
      if (route !== path) return false
      res.end(JSON.stringify(path === 'GET quality' ? { films: { size: 'small' } } : { review: null }))
      return true
    }
    await refuse('settings quality set', ['--films-resolution', '4k'], 1)
    check(!occurred.includes('PUT quality'), 'applied a change after a malformed ' + path)
  }
  intervene = (_route, _req, res) => {
    res.end(JSON.stringify({ signed_in: true, access: 'unexpected' }))
    return true
  }
  await refuse('status', [], 1)
  for (const cause of ['dropped', 'truncated', 'proxy', 'wrong shape']) {
    intervene = (route, _req, res) => {
      if (route === 'POST reviews') {
        res.end(JSON.stringify({ ...generic(route), review: null }))
        return true
      }
      if (route !== 'PUT quality') return false
      if (cause === 'dropped') res.destroy()
      else if (cause === 'proxy') res.writeHead(504).end('Gateway timeout')
      else if (cause === 'wrong shape') res.end(JSON.stringify({ ok: true }))
      else res.writeHead(200).end('{"broken":')
      return true
    }
    const change = await refuse('settings quality set', ['--films-resolution', '4k'], 9)
    same(change.error?.code, 'outcome_unknown', 'failed to distinguish an ambiguous write')
    same(
      occurred.filter((x) => x === 'PUT quality'),
      ['PUT quality'],
      'unexpected writes ' + occurred.join(' > '),
    )
  }

  intervene = (route, _req, res) => {
    if (route === 'POST reviews') {
      res.end(JSON.stringify({ ...generic(route), review: null }))
      return true
    }
    if (route !== 'PUT folders') return false
    res.destroy()
    return true
  }
  const folder = await refuse('settings folders set', ['--tv', '/tv'], 9)
  same(folder.error?.code, 'outcome_unknown', 'lost the uncertain folder write')
  check(folder.error?.said.includes('network volumes'), 'missing macOS folder guidance')
  same(
    folder.next,
    [['arrtery', 'settings', 'folders', 'show', '--server', target, '--json']],
    'folder check',
  )
  same(occurred, ['GET folders', 'POST reviews', 'PUT folders'], 'repeated an uncertain folder change')

  let created = false
  intervene = (route, _req, res) => {
    if (route === 'POST reviews') {
      res.end(JSON.stringify({ ...generic(route), review: null }))
      return true
    }
    if (route === 'GET keys') {
      const record = { id: 1001, name: 'Lantern', made: 1, used: null, read_only: true, music_only: false }
      const keys = [record]
      if (created)
        keys.push(
          { ...record, id: 1002 },
          { ...record, id: 1003, read_only: false },
          { ...record, id: 1004, name: 'Unrelated' },
        )
      res.end(JSON.stringify({ keys }))
      return true
    }
    if (route !== 'POST keys') return false
    created = true
    res.destroy()
    return true
  }
  const lost = await refuse('keys create', ['Lantern', '--access', 'read-only', '--out', 'unknown.key'], 9)
  same(lost.error?.code, 'outcome_unknown', 'wrong key delivery failure')
  same(lost.error?.details?.possible_key_ids, [1002], 'unexpected IDs after lost key creation')
  same(occurred.filter((r) => r === 'POST keys').length, 1, 'unexpected key requests ' + occurred.join(' > '))
  check(!existsSync(join(work, 'unknown.key')), 'reserved an empty key file')
  intervene = undefined
}
try {
  for (const c of commands) {
    current = c.path
    const doc = (await call([...c.path.split(' '), '--help'])).data
    help.set(c.path, doc)
    same(doc.path, c.path.split(' '), 'wrong help')
    check(
      doc.options.every((f: { name: string }) => typeof f.name === 'string'),
      'unnamed option',
    )
    check(doc.input_schema && typeof doc.input_schema === 'object', 'missing input schema')
    z.fromJSONSchema(doc.output_schema)
  }
  check(occurred.length === 0, 'help made a request')
  await run('setup owner')
  await run('login')
  for (const c of commands) {
    if (
      c.route === 'local' ||
      c.path.startsWith('setup import ') ||
      ['login', 'setup owner', 'logout'].includes(c.path) ||
      c.path.startsWith('connections ')
    )
      continue
    const override: Record<string, string[]> = {
      'owner password': ['--password-fd', '3', '--new-password-fd', '4'],
      'requests show': ['71'],
      'questions show': ['p41'],
    }
    await run(c.path, override[c.path])
  }
  for (const [wire, [name, args, params]] of Object.entries(queries)) {
    query = params
    await run(name, args)
    same(expected, wire.startsWith('DELETE ') ? wire : 'GET ' + wire, 'query on the wrong endpoint')
    query = undefined
  }
  const read = await run('setup import read', [
    'sonarr',
    '--address',
    'http://media.example',
    '--secret-fd',
    'key=3',
    '--history',
    '--blocklist',
  ])
  const sites = await run('setup import read', [
    'prowlarr',
    '--address',
    'http://indexers.example',
    '--secret-fd',
    'key=3',
  ])
  await run('setup import list')
  if (read?.ref && sites?.ref) {
    await run('setup import show', [read.ref, '--section', 'summary', '--wait'])
    await run('setup import list', ['--verify'])
    await run('setup import show', [read.ref, '--section', 'titles', '--page', '1'])
    for (const section of ['quality', 'blocks', 'links', 'omissions'])
      await run('setup import show', [read.ref, '--section', section])
    await run('setup import draft', [read.ref, sites.ref, '--out', 'choices.json'])
    const path = join(work, 'choices.json')
    const draft = JSON.parse(readFileSync(path, 'utf8'))
    draft.choices[0].retention_days = 14
    draft.choices[0].links.push({ index: 0, address: 'https://provider.example', folder: '/shared' })
    draft.choices[1].links.push({ index: 0, search_mode: 'feed', hourly_limit: 7, daily_limit: 84 })
    writeFileSync(path, JSON.stringify(draft))
    await run('setup import apply', ['--input', 'choices.json', '--secret-fd', 'links.0.0.key=3'])
  }
  const scan = await run('setup import find')
  if (scan?.ref) await run('setup import discard', [scan.ref])
  for (const path of [
    'connections list',
    'connections types',
    'connections fields',
    'connections remove',
    'connections order',
  ])
    await run(path)
  await run('connections show', ['3'])
  await run('connections test')
  const edit = await run('connections test', ['--id', '4', 'alone=true'])
  if (edit?.test) {
    requested = { test, name: 'Evenings', begin: 'none' }
    await run('connections set', ['4', '--tested', edit.test.id, '--name', 'Evenings', '--begin', 'none'])
    requested = undefined
  }
  const add = await run('connections test', ['--part', 'plex.watchlist', '--secret-fd', 'token=0'])
  if (add?.test) {
    requested = { test, name: 'Mornings', begin: 'new' }
    await run('connections add', [
      'plex.watchlist',
      '--tested',
      add.test.id,
      '--name',
      'Mornings',
      '--begin',
      'new',
    ])
    requested = undefined
  }
  const consent = await run('connections sign-in')
  if (consent?.ref) {
    const passed = await run('connections poll', [consent.ref, '--wait'])
    const choice = passed?.choices?.[1]?.id
    if (choice)
      await run('connections test', ['--part', 'plex', '--sign-in', consent.ref, '--choice', choice])
  }
  await run('keys create', ['Lantern', '--access', 'read-only', '--out-fd', '5'])
  await variants()
  await recovery()
  await run('logout')
  for (const field of pending) errors.push('Missing write field ' + field)
  for (const c of commands) if (c.route !== 'local' && !seen.has(c.path)) errors.push('Missing ' + c.path)
  console.log(
    help.size + ' descriptions, ' + seen.size + ' remote and client commands, ' + exercised + ' executions',
  )
  if (errors.length) {
    for (const e of errors.slice(0, 35)) console.log(e)
    process.exitCode = 1
  }
} finally {
  mock.close()
  rmSync(work, { recursive: true, force: true })
}
