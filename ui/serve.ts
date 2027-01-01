import { isDeepStrictEqual } from 'node:util'
import * as fs from 'node:fs'
import * as paths from 'node:path'
import { createHash } from 'node:crypto'
import {
  nowSeconds,
  elapsed,
  isRecord,
  present,
  orElse,
  countOf,
  take,
  clear,
  contains,
  compare,
  by,
  range,
  enumerate,
  integer,
  roundTo,
  splitOnce,
  formatFields,
  addDays,
} from '../tools/mock/fixtures.ts'
import * as http from 'node:http'
import { parseArgs } from 'node:util'
import { iso } from '../tools/mock/clock.ts'
const REPO = paths.resolve(import.meta.dirname, '..'),
  CONTRACT = paths.join(REPO, 'contract')
function example(name: string) {
  return moved(JSON.parse(fs.readFileSync(paths.join(CONTRACT, name), 'utf8')))
}
const mime = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain',
}

// Serve the browser app with a mock server behind it that answers from contract/.
//
//     node ui/serve.ts [--port N] [--web DIR] [--fresh] [--cut]        ./dev look builds the app and runs this
//
// For looking at the app without the real server. It remembers just enough to walk through setup: --fresh
// starts before there is an owner, and after setup the first day passes in half a minute. A password or key that says "wrong" is refused. --cut breaks the line in
// the middle of the app the first time, as a busy machine or a bad network does. It only answers this machine. `POST /dev/changed` with a list of names sends that event; `POST /dev/drop` cuts every event line.
export const SINCE = integer(nowSeconds()) - 1798141200
export const MOMENTS = new Set([
  'at',
  'until',
  'next_try',
  'since',
  'added',
  'made',
  'used',
  'posted',
  'began',
  'ended',
  'last',
  'looked',
  'next',
])
export const DAYS = new Set(['day', 'airs', 'out', 'from'])
export function moved(value, key = '') {
  if (isRecord(value)) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, moved(v, k)]))
  }
  if (Array.isArray(value)) {
    return value.map((v) => moved(v, key))
  }
  if (contains(MOMENTS, key) && Number.isInteger(value)) {
    return value + SINCE
  }
  if (contains(DAYS, key) && typeof value === 'string') {
    return addDays(value, roundTo(SINCE / 86400))
  }
  return value
}
export class MockServer {
  declare setup
  declare signed_in
  declare checked: Record<string, any>
  declare connected
  declare folders: Record<string, any>
  declare made: Record<string, any>
  declare requestPage
  declare naming
  declare quality
  declare languages
  declare advanced
  declare cleanup
  declare backups
  declare updates
  declare people
  declare keys
  declare blocks
  declare downloads
  musicSettings = example('music.off.json')
  music = example('music.json')
  declare untracked_downloads
  declare suggestions
  declare questions
  declare cards
  declare monitoring: Record<string, any>
  declare tags: Record<string, string>
  declare next_tag
  declare assigned: Record<string, Set<number>>
  declare unclear
  declare day_one
  declare dry
  declare address
  declare theme
  declare imports: Record<string, any>
  declare knocks: number
  declare sure: boolean
  declare settled: Set<any>
  declare asked: any[]
  declare ears: any[]

  // What the mock server knows.
  constructor(fresh) {
    this.setup = present(fresh) ? 'owner' : 'done'
    this.signed_in = !present(fresh)
    this.checked = {}
    this.connected = present(fresh) ? [] : example('connections.json').connections
    this.folders = example(present(fresh) ? 'folders.empty.json' : 'folders.json')
    this.made = {}
    this.requestPage = example('requests.json')
    this.naming = example('naming.json')
    this.quality = example('quality.json')
    this.languages = present(fresh)
      ? { ...example('languages.json'), subtitles: ['en'] }
      : example('languages.json')
    this.advanced = example('advanced.json')
    this.cleanup = example('cleanup.json')
    this.backups = example(present(fresh) ? 'backups.none.json' : 'backups.json')
    this.updates = example('updates.json')
    this.people = example('requesters.json').requesters
    this.keys = example('keys.json').keys
    this.blocks = example('blocklist.json').blocks
    this.downloads = example('downloads.json')
    this.music.downloads = []
    this.music.songs = []
    this.music.albums[0].wanted = false
    this.music.artists[0].following = false
    this.untracked_downloads = example('untracked-downloads.json').untracked_downloads
    this.suggestions = example('suggestions.json').suggestions
    this.questions = present(fresh) ? [] : example('questions.json').questions
    this.cards = example('titles.json')
    this.monitoring = {}
    this.tags = Object.fromEntries(example('tags.json').tags.map((t) => [t.id, t.name]))
    this.next_tag = Math.max(...Object.keys(this.tags).map(Number), 0) + 1
    this.assigned = Object.fromEntries(
      [example('title.json'), example('title.film.json')].map((p) => [
        p.id,
        new Set(p.tags.map((t) => t.id)),
      ]),
    )
    this.unclear = !present(fresh) ? [] : example('recognition.first.json').unclear
    this.day_one = null
    this.dry = example('dry-run.json')
    this.address = example('address.json')
    this.theme = example('theme.json')
    this.imports = {}
    this.knocks = 0
    this.sure = false
    this.settled = new Set()
    this.asked = []
    this.ears = []
  }
  tell(...what) {
    for (const ear of [...this.ears]) {
      ear.write('event: changed\ndata: ' + JSON.stringify({ what }) + '\n\n')
    }
  }
  monitor(title, ask) {
    const mode = ask.monitor
    const partial = contains(ask, 'unit') || contains(ask, 'season')
    if (!present(partial)) {
      title.monitor = mode
    } else if (mode !== 'none' && title.monitor === 'none') {
      title.monitor = 'some'
    }
    for (const season of title.seasons) {
      if (contains(ask, 'season') && season.number !== ask.season) {
        continue
      }
      for (const unit of season.units) {
        if (!present(unit.listed) || (contains(ask, 'unit') && unit.id !== ask.unit)) {
          continue
        }
        const upcoming = unit.status === 'not_out'
        const enabled = mode !== 'none' && (mode !== 'new' || upcoming)
        unit.monitored = enabled
        if (!present(unit.file) && !present(upcoming)) {
          Object.assign(unit, {
            status: present(enabled) ? 'wanted' : 'unwanted',
            said: null,
            got: null,
            bytes: null,
          })
        }
      }
    }
  }
  tag_named(name) {
    for (const [number, label] of Object.entries(this.tags).map(
      ([id, name]) => [Number(id), name] as const,
    )) {
      if (label.toLowerCase() === name.toLowerCase()) {
        return number
      }
    }
    return null
  }
  add_tag(name) {
    let number = this.tag_named(name)
    if (number == null) {
      number = this.next_tag
      this.next_tag += 1
      this.tags[number] = name
    }
    return number
  }
  connect(part, name, settings) {
    const item = example('parts.json').parts.filter((p) => p.id === part)[0] ?? null
    const connection = {
      id: Math.max(...[...[0], ...this.connected.map((c) => c.id)]) + 1,
      part,
      name: name || item.name,
      role: item.role,
      settings,
      problem: null,
      hints: [],
      found: {},
      list: null,
    }
    this.connected.push(connection)
    return connection
  }
  begin_day_one() {
    this.day_one = elapsed()
    const timer = setInterval(() => {
      this.tell('recognition')
      if (!this.recognition().busy) clearInterval(timer)
    }, 1000)
  }
  recognition() {
    let now = example('recognition.json')
    if (this.day_one != null) {
      const whole = example('recognition.first.json')
      const part = Math.min(1, (elapsed() - this.day_one) / 30)
      const some = whole.fresh.length * part
      now = {
        ...whole,
        first: part < 1,
        busy: part < 1,
        known: integer(whole.of * part),
        left_s: part < 1 ? integer(30 * (1 - part)) : null,
        fresh: whole.fresh.slice(whole.fresh.length - integer(some)),
      }
    }
    const seasons = Object.fromEntries(
      this.still_unsure(example('title.unsure.json')).map((d) => [d.season, d.videos.length]),
    )
    const episodes = now.episodes
      .filter((e) => e.title.id === 24 && contains(seasons, e.season))
      .map((e) => ({ ...e, videos: seasons[e.season] }))
    return {
      ...now,
      unclear: this.unclear,
      more: 0,
      episodes,
      titles: this.unclear.length + Number(present(episodes)),
    }
  }
  still_unsure(page) {
    const left = page.unsure.map((d) => ({
      ...d,
      videos: d.videos.filter((v) => !contains(this.settled, v.name)),
    }))
    return left.filter((d) => present(d.videos))
  }
  health() {
    const kept = ['id', 'part', 'name', 'role', 'problem']
    const roots = Object.entries(this.folders)
      .filter(([k, f]) => present(f))
      .map(([k, f]) => ({ id: k, path: f.path, there: true, free_bytes: f.free_bytes, problem: null }))
    return {
      connections: this.connected.map((c) => ({
        ...Object.fromEntries(kept.map((k) => [k, c[k]])),
        traffic:
          c.role === 'source'
            ? {
                search_mode: c.settings.search_mode || 'all',
                hourly_limit: Number(c.settings.hourly_limit || 60),
                daily_limit: Number(c.settings.daily_limit || 500),
                hourly_used: 0,
                daily_used: 0,
                retry_at: null,
                provider_limited: false,
              }
            : null,
      })),
      roots,
      backups: Object.fromEntries(['last', 'problem'].map((k) => [k, this.backups[k]])),
    }
  }
  find(words, kind) {
    // What there is by these words: the examples, and whatever else is in the library.
    const have = Object.fromEntries(this.cards.titles.map((c) => [c.title, c]))
    const out = []
    for (const f of example('find.json').found) {
      const card = have[f.title] ?? null
      out.push({ ...f, id: present(card) ? card.id : null, status: present(card) ? card.status : null })
    }
    const named = new Set(out.map((f) => f.title))
    out.push(
      ...Object.values(have)
        .filter((c) => !contains(named, c.title))
        .map((c) => ({
          kind: c.kind,
          ids: [{ key: 'tmdb', value: String(c.id) }],
          title: c.title,
          year: c.year,
          poster: c.poster,
          about: '',
          out: null,
          id: c.id,
          status: c.status,
        })),
    )
    if (words === 'letters') {
      const rows = JSON.parse(fs.readFileSync(paths.join(REPO, 'ui/letters.json')).toString())
      return enumerate(rows).map(([i, row]) => ({
        ...row,
        ids: [{ key: 'tmdb', value: String(9900 + i) }],
        poster: null,
        about: '',
        out: null,
        id: null,
        status: null,
      }))
    }
    words = words.toLowerCase().trim().split(/\s+/).filter(Boolean)
    return out.filter(
      (f) =>
        [null, f.kind].includes(kind) && words.map((w) => contains(f.title.toLowerCase(), w)).every(Boolean),
    )
  }
}
export class Handler {
  res: http.ServerResponse
  command: string
  mock: MockServer
  headers: http.IncomingHttpHeaders
  constructor(req: http.IncomingMessage, res: http.ServerResponse, mock: MockServer) {
    this.res = res
    this.command = req.method!
    this.mock = mock
    this.headers = req.headers
  }
  send(
    status: number,
    body: Buffer | string,
    kind = 'application/json',
    headers: Record<string, string> = {},
  ) {
    this.res
      .writeHead(status, { 'Content-Type': kind, 'Content-Length': Buffer.byteLength(body), ...headers })
      .end(body)
  }
  json(value: unknown, status = 200) {
    const body = JSON.stringify(value)
    this.send(status, body, 'application/json', {
      'Cache-Control': 'no-store',
      'X-Arrtery-Revision': createHash('sha256').update(body).digest('hex'),
    })
  }
  refuse(status: number, code: string, said: string, field: string | null = null) {
    this.json({ error: { code, said, field } }, status)
  }
  events() {
    const res = this.res
    this.mock.ears.push(res)
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-store',
      Connection: 'close',
    })
    res.write(': hello\n\n')
    const timer = setInterval(() => res.write(': still here\n\n'), 15000)
    res.on('close', () => {
      clearInterval(timer)
      this.mock.ears = this.mock.ears.filter((ear) => ear !== res)
    })
  }
  file(path: string) {
    if (this.command !== 'GET') return this.send(405, 'method not allowed', 'text/plain')
    const name =
      path === '/' || pages.some((pattern) => pattern.test(path))
        ? 'index.html'
        : decodeURIComponent(path.slice(1))
    if (!files.has(name)) return this.send(404, 'not here', 'text/plain')
    let place = paths.resolve(web, name)
    const kind = mime[paths.extname(name)] ?? 'application/octet-stream'
    const headers: Record<string, string> = { Vary: 'Accept-Encoding' }
    for (const [way, end] of [
      ['br', '.br'],
      ['gzip', '.gz'],
    ]) {
      if (this.headers['accept-encoding']?.includes(way) && fs.existsSync(place + end)) {
        headers['Content-Encoding'] = way
        place += end
        break
      }
    }
    if (
      !fs.existsSync(place) ||
      !fs.realpathSync(place).startsWith(web + paths.sep) ||
      !fs.statSync(place).isFile()
    )
      return this.send(404, 'not here', 'text/plain')
    headers['Cache-Control'] = ['index.html', 'app.webmanifest', 'licences.txt'].includes(name)
      ? 'no-cache'
      : 'public, max-age=31536000, immutable'
    if (name === 'index.html') {
      const allowed = listing.scripts.map((s) => "'" + s + "'").join(' ')
      headers['Content-Security-Policy'] =
        `default-src 'self'; script-src 'self' ${allowed}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`
    }
    const body = fs.readFileSync(place)
    if (cut && name.endsWith('.js')) {
      cut = false
      this.res
        .writeHead(200, {
          'Content-Type': kind,
          'Content-Length': body.length,
          Connection: 'close',
          ...headers,
        })
        .end(body.subarray(0, body.length / 2))
    } else this.send(200, body, kind, headers)
  }
  async answer(req: http.IncomingMessage) {
    const url = new URL(req.url!, 'http://localhost')
    if (!/^\/(api|dev)\//.test(url.pathname)) return this.file(url.pathname)
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(chunk)
    const ask = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}
    const bits = url.pathname.replace(/^\/|\/$/g, '').split('/')
    if (bits[0] === 'dev') {
      if (bits[1] === 'changed') this.mock.tell(...ask)
      if (bits[1] === 'drop') for (const ear of this.mock.ears) ear.end()
      return this.json(this.mock.asked)
    }
    if (bits[1] === 'events') return this.events()
    if (this.command !== 'GET' && this.headers['x-arrtery'] !== '1')
      return this.refuse(403, 'no_header', 'Not from the app')
    this.mock.asked.push(this.command + ' ' + req.url)
    this.api(bits.slice(1), Object.fromEntries(url.searchParams), ask)
  }
  api(bits, query, ask) {
    const [w, way] = [this.mock, this.command]
    if (compare(bits, ['state']) === 0) {
      return this.json({
        ...example(present(w.signed_in) ? 'state.json' : 'state.signed_out.json'),
        setup: w.setup,
        music: !!w.signed_in && w.musicSettings.enabled,
        dry_run: present(w.signed_in) ? w.dry.only : null,
      })
    }
    if (compare(bits, ['setup', 'owner']) === 0) {
      if (w.setup !== 'owner') {
        return this.refuse(409, 'owned', 'Already set up')
      }
      ;[w.setup, w.signed_in] = ['folders', true]
      return this.json({ name: ask.name })
    }
    if (compare(bits, ['session']) === 0) {
      if (way === 'DELETE') {
        w.signed_in = false
        return this.json({})
      }
      if (contains(ask.password, 'wrong')) {
        return this.json(example('error.json'), 401)
      }
      w.signed_in = true
      return this.json({ name: ask.name })
    }
    if (!present(w.signed_in)) {
      return this.refuse(401, 'signed_out', 'Not signed in')
    }
    if (compare(bits, ['reviews']) === 0) {
      let [effects, changes, deferred, review] = [[], [], [], null]
      const [op, data] = [ask.operation, orElse(ask.input, {})]
      if (op === 'PUT folders') {
        for (const [root, old] of Object.entries(w.folders)) {
          var path = old && old.path
          const replaced = contains(data.anew ?? [], root)
          const trust = contains(data.sure ?? [], root)
          if (path !== data[root]) {
            changes.push({ path: root, before: path, after: data[root] })
          }
          if (replaced || trust || (old && path !== data[root])) {
            effects.push({
              kind: 'change_folder',
              root,
              path,
              videos: old && old.videos,
              replaced,
              trust_type: trust,
            })
          }
        }
        deferred.push('Check the disk, detected media type and write access when saving.')
      }
      if (op === 'PUT cleanup' && (data.reviewed ?? null)) {
        effects.push({
          kind: 'cleanup',
          root: data.root,
          recycle: data.recycle,
          purge: data.purge,
          days: data.days,
        })
      }
      if (op === 'DELETE tags/:id') {
        var tag = integer(ask.target)
        const ids = Object.entries(w.assigned)
          .filter(([title, assigned]) => contains(assigned, tag))
          .map(([title, assigned]) => title)
        effects.push({
          kind: 'remove_tag',
          id: tag,
          name: w.tags[tag],
          titles: countOf(ids),
          affected_titles: ids,
        })
        effects.push({ kind: 'keep', said: 'Keep the titles and their media files.' })
      }
      if (
        op === 'PUT quality' &&
        (this.headers['x-arrtery-revision'] ?? null) !==
          createHash('sha256')
            .update(Buffer.from(JSON.stringify(w.quality)))
            .digest('hex')
      ) {
        return this.refuse(
          409,
          'changed',
          'This changed while you were editing. Read it again before saving.',
        )
      }
      if (op === 'POST setup/step' && (data.at ?? null) === 'done' && w.setup !== 'done') {
        changes.push({ path: 'setup', before: w.setup, after: 'done' })
        effects.push({ kind: 'close_imports', said: 'Finishing setup closes imports for films, shows and connections.' })
      }
      if (op === 'POST setup/import') {
        let hasSites = false
        for (const choice of data.choices) {
          const app = choice.ticket
          if (app === 'prowlarr' && choice.links.length) hasSites = true
          const titles = w.imports[app].titles.filter((t) => t.root === choice.root)
          effects.push({
            kind: 'import',
            app,
            dry_run: true,
            titles: titles.length,
            local: choice.local,
            root: choice.root,
            blocks: choice.blocks,
            naming: choice.naming,
            history: choice.history,
            links: choice.links,
            paused_destinations: choice.notifications ?? [],
            missing_releases: titles
              .filter((t) => contains(choice.missing, t.id))
              .map((t) => t.missing)
              .reduce((total, item) => total + Number(item), 0),
            held: titles
              .filter((t) => choice.quality && t.warnings && !contains(choice.relaxed, t.id))
              .map((t) => t.id),
          })
        }
        if (hasSites) {
          effects.push({
            kind: 'search_quota',
            said: 'Arrtery contacts the selected search sites directly and shares account quota with Prowlarr.',
          })
        }
        deferred.push('Check credentials, folder conflicts and local edits when applying. Dry run stays on.')
      }
      if (op === 'PUT dry-run' && !present(data.only ?? null)) {
        effects.push({ kind: 'resume', said: 'File changes and downloads can start immediately.' })
      }
      if (
        op === 'PUT owner' ||
        (op === 'POST keys' && !present(data.read_only ?? null)) ||
        present(effects)
      ) {
        review = example('review.json').review
      }
      return this.json({ effects, review, changes, deferred })
    }
    if (compare(bits, ['music', 'settings']) === 0) {
      if (way === 'PUT') Object.assign(w.musicSettings, ask)
      return this.json(w.musicSettings)
    }
    if (bits[0] === 'music') {
      const music = w.music
      if (bits[1] === 'find' || bits[1] === 'tracks') {
        const result = example(bits[1] === 'tracks' ? 'music.tracks.json' :
          query.kind === 'album' ? 'music.albums.json' : query.kind === 'song' ? 'music.songs.json' : 'music.find.json')
        for (const state of result.states) state.wanted = !!music.songs.find((s) => s.mbid === state.mbid)?.wanted
        return this.json(result)
      }
      if (way === 'DELETE') {
        music.artists = []
        music.albums = []
        music.songs = []
        return this.json({})
      }
      if (way === 'POST') {
        if (bits[1] === 'scan') return this.json({})
        if (!music.artists.length) {
          const sample = example('music.json')
          music.artists = [{ ...sample.artists[0], following: false }]
          music.albums = [{ ...sample.albums[0], wanted: false }]
        }
        if (bits[1] === 'artists') music.artists[0].following = ask.follow
        if (bits[1] === 'albums') music.albums[0].wanted = ask.wanted ?? true
        if (bits[1] === 'songs') {
          if (bits[2]) {
            const row = music.songs.find((s) => s.id === Number(bits[2]))
            if (row) row.wanted = ask.wanted
          } else {
            for (const { recording: { song } } of example('music.tracks.json').tracks) {
              if (!ask.recordings.includes(song.mbid)) continue
              const row = music.songs.find((s) => s.mbid === song.mbid)
              if (row) row.wanted = true
              else music.songs.push({ ...example('music.json').songs[0], ...song, id: 11 + music.songs.length })
            }
          }
        }
        return this.json(bits[2] ? {} : example('music.added.json'))
      }
      const q = (query.q ?? '').toLowerCase()
      const albums = music.albums.filter((b) =>
        (query.show === 'wanted' ? b.wanted : !query.show || query.show === 'all') &&
        (b.title + ' ' + music.artists[0].name).toLowerCase().includes(q),
      )
      const songs = music.songs.filter((s) =>
        (query.show === 'wanted' ? s.wanted : !query.show || ['all','songs'].includes(query.show)) &&
        (s.title + ' ' + music.artists[0].name).toLowerCase().includes(q),
      )
      const artists = albums.length || songs.length ? music.artists : []
      return this.json({ ...music, artists, albums, songs, total: artists.length, folder: w.musicSettings.folder, scanned: w.musicSettings.folder ? music.scanned : 0 })
    }
    if (compare(bits, ['dry-run']) === 0) {
      if (way === 'PUT') {
        w.dry = example(present(ask.only) ? 'dry-run.on.json' : 'dry-run.json')
      }
      return this.json(w.dry)
    }
    if (compare(bits, ['theme']) === 0) {
      if (way === 'PUT') {
        const browser = ask.browser
        if (present(browser)) {
          w.theme.browsers = w.theme.browsers.filter((b) => b.id !== browser)
          w.theme.browsers.push({ id: browser, theme: ask.theme === 'inherit' ? null : ask.theme })
        } else {
          w.theme.theme = ask.theme
        }
      }
      return this.json(w.theme)
    }
    if (compare(bits, ['address']) === 0) {
      if (way === 'PUT') {
        Object.assign(w.address, ask)
      }
      return this.json(w.address)
    }
    if (compare(bits, ['setup', 'import']) === 0) {
      const action = ask.action
      var page = example('import.json')
      if (!present(ask.history ?? null) || !['sonarr', 'radarr'].includes(ask.app ?? null)) {
        page.history = null
      } else {
        page.history.first += SINCE
      }
      if (['find', 'read'].includes(action)) {
        const ticket = ask.app
        if (ticket === 'lidarr') {
          Object.assign(page, {
            roots: ['/media/music'], profiles: [], notifications: [], naming: null, retention: null,
            omissions: [], links: [], blocks: [], block_notice: '',
          })
          Object.assign(page.titles[0], {
            name: 'Summer Parade', root: '/media/music', seasons: [], present: 0, missing: 1, upcoming: 0,
            warnings: [], profile: '', profile_id: 0, resolution: '', allowed: [], tagged: false,
          })
        }
        if (ticket === 'radarr') {
          page.roots = ['/media/films']
          Object.assign(page.titles[0], {
            name: 'Paper Lanterns',
            root: '/media/films',
            seasons: [],
            present: 1,
            future: false,
            missing: 0,
            upcoming: 0,
          })
          page.blocks[0].release = 'Paper.Lanterns.2024.1080p.WEB-GULL'
          page.blocks[1].release = 'Paper.Lanterns.2024.720p.WEB-SAIL'
          page.naming = {
            films: { folder: 'tmdb', year: true, resolution: false, separator: 'dash' },
            series: null,
            included: ['Film folders', 'Film files'],
            notes: ['Clean titles use arrtery’s punctuation rules.'],
          }
        }
        if (ticket === 'prowlarr') {
          Object.assign(page, {
            roots: [],
            titles: [],
            profiles: [],
            notifications: [],
            naming: null,
            retention: null,
            omissions: [],
            links: [
              {
                part: 'newznab',
                name: 'Example Index',
                user: '',
                category: '',
                address: 'https://index.example',
                needs_key: true,
              },
            ],
          })
        }
        if (!present(ask.blocklist ?? null) || ticket === 'prowlarr') {
          Object.assign(page, { blocks: [], block_notice: '' })
        }
        if (action === 'find') {
          Object.assign(page, { addresses: ['http://media.example'] })
        }
        w.imports[ticket] = { ...page, ticket }
        return this.json({ ...page, ticket, state: 'reading' })
      }
      if (action === 'poll') {
        if (!contains(w.imports, ask.ticket)) {
          return this.refuse(400, 'expired', 'Reconnect the app and try again.')
        }
        return this.json(w.imports[ask.ticket])
      }
      if (action === 'discard') {
        take(w.imports, ask.ticket ?? null)
        return this.json({ ...page, state: 'discarded' })
      }
      for (const choice of ask.choices) {
        const preview = w.imports[choice.ticket]
        if (choice.ticket === 'lidarr' && choice.root) {
          const a = preview.titles[0]
          const tracking = choice.tracking && !choice.paused.includes(a.id)
          w.music.artists[0].following = tracking && choice.upcoming && !choice.stop_future.includes(a.id)
          w.music.albums[0].wanted = tracking && choice.missing.includes(a.id)
        }
        for (const selected of choice.links) {
          const link = preview.links[selected.index]
          const address = (selected.address ?? null) || link.address
          w.connect(link.part, link.name, { address, key: { set: true } })
        }
        if (present(choice.naming)) {
          const proposal = preview.naming
          for (const kind of ['series', 'films']) {
            if (present(proposal[kind])) {
              w.naming[kind] = proposal[kind]
            }
          }
        }
      }
      clear(w.imports)
      return this.json({ ...page, state: 'applied' })
    }
    if (compare(bits, ['setup', 'step']) === 0) {
      w.setup = ask.at
      if (w.setup === 'done') {
        w.begin_day_one()
      }
      return this.json({})
    }
    if (compare(bits, ['owner']) === 0) {
      if (way === 'PUT' && contains(ask.password, 'wrong')) {
        return this.refuse(422, 'wrong_password', 'Wrong current password', 'password')
      }
      if (way === 'PUT') {
        w.keys = present(ask.end_keys ?? null) ? [] : w.keys
        return this.json({ name: 'Robin', keys: w.keys.length })
      }
      return this.json({ name: 'Robin' })
    }
    if (bits[0] === 'keys') {
      if (way === 'POST') {
        w.keys.push({
          id: w.keys.length + 10,
          name: ask.name,
          made: integer(nowSeconds()),
          used: null,
          read_only: present(ask.read_only ?? null),
          music_only: false,
        })
        return this.json({ ...example('key.json'), id: w.keys.at(-1).id, name: ask.name })
      }
      if (way === 'DELETE') {
        w.keys = w.keys.filter((k) => String(k.id) !== bits[1])
        return this.json({})
      }
      return this.json({ keys: w.keys })
    }
    if (compare(bits, ['naming']) === 0) {
      if (way === 'PUT') {
        w.naming = ask
      }
      return this.json(w.naming)
    }
    if (compare(bits, ['cleanup']) === 0) {
      if (way === 'PUT') {
        for (const library of w.cleanup.libraries) {
          if (library.root === ask.root) {
            Object.assign(library, {
              recycle: ask.recycle,
              purge: ask.purge,
              days: ask.days,
              revision: library.revision + 1,
              scheduled: 0,
            })
          }
        }
      }
      return this.json(w.cleanup)
    }
    if (compare(bits, ['advanced']) === 0) {
      if (way === 'PUT') {
        w.advanced = ask
      }
      return this.json(w.advanced)
    }
    if (compare(bits, ['backups']) === 0) {
      if (way === 'PUT') {
        Object.assign(w.backups, {
          folder: ask.folder || '/config/backups',
          named: present(ask.folder),
          keep: ask.keep,
        })
      }
      if (way === 'POST') {
        const now = integer(nowSeconds())
        w.backups.backups.splice(0, 0, {
          name: iso(nowSeconds(), 'arrtery-%Y-%m-%d-%H%M%S.db'),
          at: now,
          bytes: 21430272,
        })
        w.backups.last = now
      }
      return this.json(w.backups)
    }
    if (compare(bits, ['updates']) === 0) {
      if (way === 'PUT') {
        w.updates = present(ask.tell) ? example('updates.newer.json') : example('updates.json')
      }
      if (way === 'POST') {
        w.updates = example('updates.downloading.json')
      }
      return this.json(w.updates)
    }
    if (bits[0] === 'requesters') {
      if (way === 'PUT') {
        if (contains(ask, 'same_as')) {
          w.people = w.people.filter((p) => String(p.id) !== bits[1])
        } else {
          ;(w.people.filter((p) => String(p.id) === bits[1])[0] ?? null).approve = ask.approve
        }
        return this.json({})
      }
      return this.json({ requesters: w.people })
    }
    if (compare(bits, ['health']) === 0) {
      return this.json(w.health())
    }
    if (compare(bits, ['recognition']) === 0 && way === 'POST') {
      return this.json({})
    }
    if (bits[0] === 'recognition') {
      if (way === 'POST') {
        const whole = w.unclear
          .filter((u) => String(u.id) === bits[1] && (ask.folder ?? null))
          .map((u) => u.folder)
        w.unclear = w.unclear.filter((u) => String(u.id) !== bits[1] && !contains(whole, u.folder))
        return this.json({})
      }
      return this.json(w.recognition())
    }
    if (way === 'POST' && bits[0] === 'titles' && compare(bits.slice(2), ['not-it']) === 0) {
      page = example(bits[1] === '14' ? 'title.film.json' : 'title.json')
      w.unclear = [
        {
          id: 90,
          kind: page.kind,
          name: splitOnce(ask.path, '/', true).at(-1),
          path: ask.path,
          videos: page.folders.filter((f) => f.path === ask.path).map((f) => f.videos)[0] ?? null,
          files: [],
          folder: null,
          said: `Marked as not ${page.title} (${page.year})`,
          guesses: w.find('moth', page.kind),
        },
      ]
      return this.json({ id: 90 })
    }
    if (compare(bits, ['find']) === 0) {
      return this.json({
        looking: false,
        found: w.find(query.words ?? '', query.kind ?? null),
        problem: null,
      })
    }
    if (bits[0] === 'find') {
      let key
      ;[page, key] = [
        example(bits[1] === 'film' ? 'found.film.json' : 'found.json'),
        decodeURIComponent(bits[2]),
      ]
      for (const f of [...w.find('', null), ...w.find('letters', null)]) {
        if (`${f.ids[0].key}:${f.ids[0].value}` === key) {
          Object.assign(page, f)
        }
      }
      return this.json(page)
    }
    if (compare(bits, ['folders']) === 0) {
      if (way === 'PUT') {
        const found = example('folders.json')
        w.folders = Object.fromEntries(
          ['tv', 'films'].map((k) => [k, present(ask[k] ?? null) ? { ...found[k], path: ask[k] } : null]),
        )
      }
      return this.json(w.folders)
    }
    if (compare(bits, ['browse']) === 0 && way === 'POST') {
      var made = ask.names.map((n) => n.trim())
      if (made.map((n) => contains(n, '/') || n.startsWith('.')).some(Boolean)) {
        return this.refuse(422, 'bad_name', `“${made[0]}” is not a valid folder name`, 'names')
      }
      ;(w.made[ask.path] ??= []).push(...made.filter((n) => !contains(w.made[ask.path] ?? [], n)))
      query = { path: ask.path }
    }
    if (compare(bits, ['browse']) === 0) {
      path = (query.path ?? null) || '/'
      made = [...(w.made[path] ?? [])]
        .sort(compare)
        .map((n) => ({ name: n, path: String(paths.join(path, n)) }))
      if (path === '/') {
        return this.json({ path: '/', up: null, folders: [...[{ name: 'media', path: '/media' }], ...made] })
      }
      if (path === '/media') {
        page = example('browse.json')
        return this.json({ ...page, folders: [...page.folders, ...made] })
      }
      return this.json({ path, up: String(paths.dirname(path)), folders: made })
    }
    if (bits[0] === 'connections') {
      return this.connections(bits.slice(1), ask)
    }
    if (compare(bits, ['quality']) === 0) {
      if (way === 'PUT') {
        const held = w.quality.holds
        if (present(ask.resume_scores ?? null)) {
          if (ask.resume_scores !== held.shows + held.films) {
            return this.refuse(409, 'changed', 'Reload Quality and review the new counts.')
          }
          Object.assign(held, { shows: 0, films: 0 })
        }
        Object.assign(w.quality, { tv: ask.tv, films: ask.films, exclude: ask.exclude ?? w.quality.exclude })
      }
      return this.json(w.quality)
    }
    if (compare(bits, ['languages']) === 0) {
      if (way === 'PUT') {
        w.languages = ask
      }
      return this.json(w.languages)
    }
    if (bits[0] === 'tags') {
      if (way === 'GET') {
        return this.json({
          tags: Object.keys(w.tags)
            .map(Number)
            .sort(by((i) => w.tags[i].toLowerCase(), false))
            .map((i) => ({
              id: i,
              name: w.tags[i],
              titles: Object.values(w.assigned)
                .map((ids) => contains(ids, i))
                .reduce((total, item) => total + Number(item), 0),
            })),
        })
      }
      tag = bits.length > 1 ? integer(bits[1]) : null
      if (tag != null && !contains(w.tags, tag)) {
        return this.refuse(404, 'nothing', 'Tag no longer available. Refresh the list and try again.')
      }
      if (way === 'DELETE') {
        take(w.tags, tag)
        for (const ids of Object.values(w.assigned)) {
          ids.delete(tag)
        }
      } else {
        var name = ask.name.trim()
        if (!present(name) || Buffer.from(name).length > 160 || /[\r\n]/.test(name)) {
          return this.refuse(400, 'bad_input', 'Enter a shorter name on one line.', 'name')
        }
        const existing = w.tag_named(name)
        if (existing != null && existing !== tag) {
          return this.refuse(400, 'bad_input', 'That tag already exists. Choose another name.', 'name')
        }
        if (tag == null) {
          w.add_tag(name)
        } else {
          w.tags[tag] = name
        }
      }
      w.tell('tags')
      return this.json({})
    }
    if (compare(bits, ['titles']) === 0 && way === 'POST') {
      var fresh = w.find('', null).filter((f) => isDeepStrictEqual(f.ids, ask.ids))[0] ?? null
      var card = {
        ...w.cards.titles[0],
        id: 900 + w.cards.titles.length,
        status: 'wanted',
        said: 'Searching',
        here: 0,
        ...Object.fromEntries(['kind', 'title', 'year', 'poster'].map((k) => [k, fresh[k]])),
      }
      w.cards.titles.splice(0, 0, card)
      w.cards.total += 1
      return this.json({ id: card.id })
    }
    if (compare(bits, ['titles']) === 0) {
      page = JSON.parse(JSON.stringify(w.cards).toString())
      var words = (query.words ?? '').toLowerCase()
      page.titles = page.titles.filter(
        (t) => [null, t.kind].includes(query.kind ?? null) && contains(t.title.toLowerCase(), words),
      )
      if (contains(query, 'tag')) {
        page.titles = page.titles.filter((t) => contains(w.assigned[t.id] ?? [], integer(query.tag)))
        Object.assign(page, { unknown: 0, unnamed: [] })
      }
      if (contains(query, 'after')) {
        page.titles = []
      }
      if ((query.status ?? null) === 'missing') {
        page.titles = page.titles.filter((t) =>
          ['wanted', 'ordered', 'fetching', 'filing'].includes(t.status),
        )
      } else if (present(query.status ?? null)) {
        page.titles = page.titles.filter((t) => t.status === query.status)
      }
      if (['added', 'year'].includes(query.sort ?? null)) {
        page.titles.sort(by((t) => -(t[query.sort] || 0), false))
      }
      if (
        words ||
        contains(query, 'kind') ||
        contains(query, 'after') ||
        contains(query, 'status') ||
        contains(query, 'tag')
      ) {
        Object.assign(page, {
          total: page.titles.length,
          here: page.titles.map((t) => t.here > 0).reduce((total, item) => total + Number(item), 0),
          next: null,
        })
      }
      return this.json(page)
    }
    if (bits[0] === 'titles' && way === 'DELETE') {
      take(w.assigned, integer(bits[1]))
      w.cards.titles = w.cards.titles.filter((c) => String(c.id) !== bits[1])
      w.cards.total -= 1
      w.tell('tags', 'titles')
      return this.json({})
    }
    if (bits[0] === 'titles' && way !== 'GET') {
      if (bits[2] === 'monitor' && contains(w.monitoring, bits[1])) {
        w.monitor(w.monitoring[bits[1]], ask)
      }
      if (bits[2] === 'tags') {
        if (ask.tags.map((i) => !contains(w.tags, i)).some(Boolean)) {
          return this.refuse(404, 'nothing', 'Tag no longer available. Refresh the list and try again.')
        }
        w.assigned[integer(bits[1])] = new Set<number>([
          ...ask.tags,
          ...ask.create.map((name) => w.add_tag(name)),
        ])
        w.tell('tags')
      }
      if (bits[2] === 'match') {
        w.sure = w.sure || bits[1] !== '24'
        Object.assign(
          w.settled,
          (ask.all ?? [ask]).map((a) => a.name),
        )
      }
      return this.json({})
    }
    if (bits[0] === 'titles') {
      card = w.cards.titles.filter((c) => String(c.id) === bits[1])[0] ?? null
      fresh = card && card.id >= 900
      page = example(
        bits[1] === '14'
          ? 'title.film.json'
          : bits[1] === '31' || (fresh && card.kind === 'film')
            ? 'title.wanted.json'
            : bits[1] === '24'
              ? 'title.unsure.json'
              : 'title.json',
      )
      page.unsure = w.still_unsure(page)
      page.tags = [...(w.assigned[integer(bits[1])] ?? [])]
        .sort(by((i) => w.tags[i].toLowerCase(), false))
        .map((i) => ({ id: i, name: w.tags[i] }))
      if (present(card)) {
        Object.assign(page, Object.fromEntries(['id', 'title', 'year', 'poster'].map((k) => [k, card[k]])))
      }
      if (present(fresh)) {
        Object.assign(page, Object.fromEntries(['status', 'said', 'here'].map((k) => [k, card[k]])), {
          bytes: 0,
          asked_by: [],
        })
        for (const unit of page.seasons.flatMap((s) => s.units)) {
          Object.assign(unit, {
            status: unit.status !== 'not_out' ? 'wanted' : 'not_out',
            said: null,
            file: null,
            got: null,
            bytes: null,
            watched_by: [],
          })
        }
        for (const season of page.seasons) {
          season.here = 0
        }
      }
      if (w.sure || fresh) {
        page.unsure = []
      }
      Object.assign(page, (w.monitoring[bits[1]] ??= { monitor: page.monitor, seasons: page.seasons }))
      return this.json(page)
    }
    if (bits[0] === 'units' && bits[2] === 'subtitles') {
      if (way === 'POST') {
        return this.json({})
      }
      page = example(bits[1] === '1400' ? 'subtitles.json' : 'subtitles.looking.json')
      return this.json({ ...page, unit: integer(bits[1]), language: query.language ?? page.language })
    }
    if (compare(bits, ['languages', 'outlook']) === 0) {
      const known = query.subtitles == null ? w.languages.subtitles : query.subtitles.split(',')
      return this.json(
        present(new Set(known).difference(new Set(['en', ''])))
          ? example('outlook.json')
          : { linked_files: w.recognition().known, files: 0, texts: 0, unseen: 0, per_day: 20, said: '' },
      )
    }
    if (bits[0] === 'tracks') {
      return this.json({})
    }
    if (bits[0] === 'blocklist') {
      if (way === 'GET') {
        words = (query.words ?? '').toLowerCase()
        return this.json({
          blocks: w.blocks.filter((b) =>
            Object.values(b)
              .map((v) => contains(String(v).toLowerCase(), words))
              .some(Boolean),
          ),
          next: null,
        })
      }
      if (way === 'DELETE') {
        w.blocks = w.blocks.filter((b) => b.id !== integer(bits[1]))
      } else {
        const o = example('offers.json').offers.filter((x) => x.id === ask.offer)[0] ?? null
        w.blocks.splice(0, 0, {
          id: Math.max(...w.blocks.map((b) => b.id), 0) + 1,
          title: 31,
          name: 'Moth Season',
          release: o.name,
          reason: ask.reason,
          origin: 'owner',
          at: integer(nowSeconds()),
          way: o.way,
          site: o.source,
        })
      }
      return this.json({})
    }
    if (bits[0] === 'units') {
      page = example('offers.json')
      for (const o of page.offers) {
        const block = w.blocks.filter((b) => b.release === o.name)[0] ?? null
        if (present(block)) {
          Object.assign(o, { block: block.id, verdict: 'blocked', said: block.reason })
        } else if (present(o.block)) {
          Object.assign(o, { block: null, verdict: 'no', said: 'Cam recording' })
        }
      }
      return this.json(way === 'GET' ? { ...page, unit: integer(bits[1]) } : {})
    }
    if (compare(bits, ['downloads']) === 0 && way === 'POST') {
      return this.json({})
    }
    if (bits[0] === 'posters') {
      const picture = paths.join(CONTRACT, 'posters', integer(bits[1]) + '.webp')
      if (!fs.existsSync(picture)) {
        return this.refuse(404, 'no_poster', 'No poster')
      }
      return this.send(200, fs.readFileSync(picture), 'image/webp', {
        'Cache-Control': 'private, max-age=86400',
      })
    }
    if (compare(bits, ['requests']) === 0) {
      return this.json({
        ...w.requestPage,
        requests: w.requestPage.requests.filter(
          (x) => !present(query.state ?? null) || x.state === query.state,
        ),
      })
    }
    if (bits[0] === 'requests') {
      for (const x of w.requestPage.requests) {
        if (String(x.id) === bits[1]) {
          x.state = ask.do === 'approve' ? 'approved' : 'declined'
        }
      }
      return this.json({})
    }
    if (compare(bits, ['downloads']) === 0) {
      return this.json(w.downloads)
    }
    if (bits[0] === 'downloads' && way === 'DELETE') {
      w.downloads.now = w.downloads.now.filter((o) => o.id !== bits[1])
      w.questions = w.questions.filter((q) => q.download !== bits[1])
      return this.json({})
    }
    if (['untracked-downloads', 'questions', 'suggestions'].includes(bits[0])) {
      name = bits[0].replaceAll('-', '_')
      var all = w[name]
      if (way === 'POST') {
        all.splice(0, all.length, ...all.filter((x) => String(x.id) !== decodeURIComponent(bits[1])))
        return this.json({})
      }
      return this.json({ [name]: all })
    }
    if (compare(bits, ['plays']) === 0 && contains(query, 'after')) {
      const old = example('plays.json').plays
      return this.json({
        plays: query.after.endsWith('-5507')
          ? old.map((p) => ({ ...p, id: p.id - 100, began: p.began - 21 * 86400 }))
          : [],
        next: null,
      })
    }
    if (compare(bits, ['plays']) === 0) {
      page = example('plays.json')
      page.plays = page.plays.filter(
        (p) =>
          [null, String(p.who.id)].includes(query.who ?? null) &&
          [null, String(p.title.id)].includes(query.title ?? null),
      )
      return this.json(!contains(query, 'title') ? page : { ...page, next: null })
    }
    if (compare(bits, ['plays', 'totals']) === 0) {
      all = example('plays.totals.json')
      const mine = all.people.filter((p) => [null, String(p.who.id)].includes(query.who ?? null))
      const part = mine.map((p) => p.minutes).reduce((total, item) => total + Number(item), 0) / all.minutes
      for (const few of part < 1 ? [all.days, all.titles] : []) {
        for (const x of few) {
          x.minutes = roundTo(x.minutes * part)
        }
      }
      return this.json({
        ...all,
        people: mine,
        minutes: mine.map((p) => p.minutes).reduce((total, item) => total + Number(item), 0),
        plays: mine.map((p) => p.plays).reduce((total, item) => total + Number(item), 0),
      })
    }
    if (bits[0] === 'traces') {
      page = example('trace.json')
      page.trace.retry_at += SINCE
      return this.json(decodeURIComponent(bits.at(-1)) === page.trace.id ? page : { trace: null })
    }
    if (compare(bits, ['history']) === 0) {
      const base = example('history.json').events[0]
      let rows = [
        {
          ...base,
          id: 46,
          at: 1798130600 + SINCE,
          action: 'download.submit',
          outcome: 'failure',
          duration_ms: 1085,
          said: 'Send to downloader · connection #2 · offline · attempt 2 · Salt and Satellites',
          trace: 'run:reed',
        },
        {
          ...base,
          id: 45,
          at: 1798130597 + SINCE,
          action: 'import.completed',
          said: 'Download imported · The Lantern Keepers',
          title: 12,
          trace: 'download:6',
          job: 'download:6',
        },
        {
          ...base,
          id: 44,
          at: 1798130544 + SINCE,
          action: 'scan.completed',
          duration_ms: 5320,
          title: null,
          said: 'Scan completed · TV shows',
          job: 'scan:tv',
          trace: 'scan:tv:1',
        },
        {
          ...base,
          id: 43,
          at: 1798130500 + SINCE,
          action: 'download.submit',
          outcome: 'failure',
          duration_ms: 75,
          said: 'Send to downloader · connection #2 · offline · Salt and Satellites',
          trace: 'run:brook',
        },
        { ...base, said: 'Queued with downloader · Salt and Satellites' },
        {
          ...base,
          id: 41,
          at: 1798130398 + SINCE,
          action: 'request.created',
          outcome: 'pending',
          title: 12,
          said: 'Approval needed · The Lantern Keepers',
          job: 'request:8',
          trace: 'request:8',
        },
        {
          ...base,
          id: 40,
          at: 1798022210 + SINCE,
          source: 'sonarr',
          historical: true,
          action: 'file.renamed',
          said: 'Renamed file · Series #9 · The Lantern Keepers',
          title: 12,
          job: 'sonarr:20',
          trace: '',
        },
      ]
      rows.push(
        ...range(1, 40).map((i) => ({
          ...base,
          id: i,
          at: 1798022210 + SINCE - 900 * i,
          source: 'radarr',
          historical: true,
          title: null,
          said: 'Grabbed release · Movie #7',
          job: `radarr:${i}`,
          trace: '',
        })),
      )
      const before = [...(query.before ?? '253402300799:1').split(':').map((v) => integer(v))]
      const exact = ['source', 'action', 'outcome', 'job', 'trace', 'title', 'id']
      rows = rows.filter(
        (r) =>
          !exact.map((k) => contains(query, k) && query[k] !== String(r[k])).some(Boolean) &&
          compare([r.at, r.id], before) < 0 &&
          integer(query.since ?? 0) <= r.at &&
          r.at < integer(query.until ?? 253402300799) &&
          contains(
            ['said', 'source', 'action', 'job', 'trace']
              .map((k) => r[k])
              .join(' ')
              .toLowerCase(),
            (query.q ?? '').toLowerCase(),
          ),
      )
      const limit = integer(query.limit ?? 50)
      const cursor = rows.length > limit ? formatFields('{at}:{id}', { ...rows[limit - 1] }) : null
      return this.json({ events: rows.slice(0, limit), next: cursor })
    }
    if (compare(bits, ['news']) === 0 && contains(query, 'after')) {
      return this.json({ news: [], next: null })
    }
    for (const row of example('index.json')) {
      if (!contains(row, 'when') && row.ask.split('?')[0] === `${way} /api/${bits.join('/')}`) {
        return this.json(example(row.answer))
      }
    }
    this.refuse(404, 'nothing', 'Not found')
  }
  connections(bits, ask) {
    const w = this.mock
    if (!present(bits) && this.command === 'GET') {
      return this.json({ connections: w.connected })
    }
    if (compare(bits, ['try']) === 0) {
      const given = ask.settings
      if (
        Object.values(given)
          .map((v) => contains(String(v), 'wrong'))
          .some(Boolean)
      ) {
        return this.json(example('try.failed.json'))
      }
      var part = example('parts.json').parts.filter((p) => p.id === ask.part)[0] ?? null
      const receipt = example('try.json').test
      w.checked[receipt.id] = ask
      return this.json({
        test: receipt,
        ok: true,
        said: 'Connected',
        hints: [],
        field: null,
        list: null,
        waits: null,
        name: part.role === 'source' ? 'Example Index' : null,
      })
    }
    if (compare(bits, ['door']) === 0) {
      w.knocks = 0
      return this.json(example('door.json'))
    }
    if (compare(bits.slice(0, 1), ['door']) === 0) {
      w.knocks += 1
      return this.json(example(w.knocks > 1 ? 'door.passed.json' : 'door.waiting.json'))
    }
    if (compare(bits, ['order']) === 0) {
      const first = [...w.connected.filter((c) => contains(ask.ids, c.id))].sort(
        by((c) => ask.ids.indexOf(c.id), false),
      )
      w.connected = w.connected.map((c) => (contains(ask.ids, c.id) ? first.shift() : c))
      return this.json({})
    }
    if (this.command === 'DELETE') {
      w.connected = w.connected.filter((c) => String(c.id) !== bits[0])
      return this.json({})
    }
    const tested = take(w.checked, ask.test ?? null)
    if (!present(tested) || (bits.length && String(tested.id ?? null) !== bits[0])) {
      return this.refuse(410, 'gone', 'Test the connection again.')
    }
    ask = { ...tested, ...ask }
    const was = w.connected.filter((c) => bits.length && String(c.id) === bits[0])[0] ?? null
    part = example('parts.json').parts.filter((p) => p.id === ask.part)[0] ?? null
    const secret = new Set(part.settings.filter((s) => s.input === 'secret').map((s) => s.key))
    const settings = Object.fromEntries(
      Object.entries(ask.settings)
        .filter(([k, v]) => v != null)
        .map(([k, v]) => [k, contains(secret, k) ? { set: true } : v]),
    )
    if (present(ask.ticket ?? null)) {
      settings.token = { set: true }
    }
    if (present(was)) {
      Object.assign(was, {
        settings: {
          ...Object.fromEntries(
            Object.entries(was.settings).filter(
              ([k, v]) => contains(secret, k) && !contains(ask.settings, k),
            ),
          ),
          ...settings,
        },
        problem: null,
        name: (ask.name ?? null) || was.name,
      })
      return this.json(was)
    }
    return this.json(w.connect(part.id, ask.name ?? null, settings))
  }
}
const { values } = parseArgs({
  options: {
    port: { type: 'string', default: '0' },
    web: { type: 'string' },
    fresh: { type: 'boolean' },
    cut: { type: 'boolean' },
  },
})
const web = fs.realpathSync(values.web ?? paths.join(REPO, 'out/web'))
const listing = JSON.parse(fs.readFileSync(paths.join(web, 'files.json'), 'utf8'))
const files = new Set(listing.files.map((item) => item.name))
const pages = listing.pages.map(
  (path) =>
    new RegExp(
      '^' +
        path
          .split('/')
          .map((p) => (p.startsWith('{') ? '[^/]+' : p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
          .join('/') +
        '$',
    ),
)
const mock = new MockServer(values.fresh)
let cut = values.cut
const server = http.createServer((req, res) => {
  new Handler(req, res, mock).answer(req).catch((e) => {
    console.error(e)
    if (!res.headersSent) res.writeHead(500)
    res.end()
  })
})
server.listen(Number(values.port), '127.0.0.1', () =>
  console.log(`http://127.0.0.1:${(server.address() as import('node:net').AddressInfo).port}/`),
)
