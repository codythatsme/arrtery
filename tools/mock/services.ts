import * as fs from 'node:fs'
import * as paths from 'node:path'
import {
  present,
  take,
  methodOf,
  contains,
  compare,
  roundTo,
  partition,
  trimChars,
  queryPairs,
  parseUrl,
  copy,
  removeTree,
  canonical,
  walk,
} from './fixtures.ts'
import * as control from './control.ts'
import * as news from './news.ts'
import * as posts from './posts.ts'
import * as video from './video.ts'
import { PEOPLE, Catalogue } from './catalogue.ts'
import { Clock, iso } from './clock.ts'
import { Github } from './github.ts'
import { Hook } from './hook.ts'
import { SetupSource } from './imports.ts'
import { Jellyfin } from './jellyfin.ts'
import { Indexer } from './newznab.ts'
import { OpenSubtitles } from './opensubtitles.ts'
import { Plex } from './plex.ts'
import { PlexTv } from './plextv.ts'
import { Qbittorrent } from './qbittorrent.ts'
import { Sabnzbd } from './sabnzbd.ts'
import { Reply, Trouble } from './serve.ts'
import { Swarm } from './swarm.ts'
import { Tmdb } from './tmdb.ts'
import { Torznab } from './torznab.ts'
import { Transmission } from './transmission.ts'
import { MusicBrainz } from './music.ts'
import { Tvmaze } from './tvmaze.ts'

// The mock server itself: what everybody shares, and which service answers which address.
export const HOSTS = {
  'api.themoviedb.org': 'tmdb',
  'image.tmdb.org': 'tmdb',
  'api.tvmaze.com': 'tvmaze',
  'musicbrainz.org': 'musicbrainz',
  'static.tvmaze.com': 'tvmaze',
  'plex.tv': 'plextv',
  'clients.plex.tv': 'plextv',
  'app.plex.tv': 'plextv',
  'discover.provider.plex.tv': 'plextv',
  'metadata.provider.plex.tv': 'plextv',
  'community.plex.tv': 'plextv',
  'rss.plex.tv': 'plextv',
  'api.github.com': 'github',
  'github.com': 'github',
  'release-assets.githubusercontent.com': 'github',
  'api.opensubtitles.com': 'opensubtitles',
  'vip-api.opensubtitles.com': 'opensubtitles',
  'www.opensubtitles.com': 'opensubtitles',
}
export const PICTURES = paths.join(paths.dirname(paths.resolve(import.meta.filename)), 'posters')
export class MockServer {
  declare home
  declare clock: Clock
  declare birth
  declare base: string
  declare catalogue: Catalogue
  declare posts
  declare far: Record<string, any>
  declare troubles: Record<string, any>
  declare snares: any[]
  declare asked: any[]
  declare count: number
  declare _hashes: Record<string, any>
  declare _by_id: Record<string, any>
  declare guarded: any[]
  declare plextv: PlexTv
  declare plex: Plex
  declare jellyfin: Jellyfin
  declare sabnzbd: Sabnzbd
  declare opensubtitles: OpenSubtitles
  declare swarm: Swarm
  declare given: Record<string, any>
  declare news
  declare newsroom
  declare sharers: Record<string, any>
  declare services: Record<string, any>

  constructor(home, at = null, clock_file = null, stopped = false, birth = null) {
    this.home = canonical(home)
    fs.mkdirSync(this.home, { recursive: true })
    this.clock = new Clock(at, clock_file, stopped)
    this.birth = birth || this.clock.now()
    this.base = ''
    this.catalogue = new Catalogue(this.birth)
    this.posts = posts.make(this.catalogue)
    this.far = {}
    ;[this.troubles, this.snares, this.asked, this.count] = [{}, [], [], 0]
    ;[this._hashes, this._by_id, this.guarded] = [{}, {}, []]
    this.plextv = new PlexTv(this)
    ;[this.plex, this.jellyfin, this.sabnzbd] = [new Plex(this), new Jellyfin(this), new Sabnzbd(this)]
    this.opensubtitles = new OpenSubtitles(this)
    this.swarm = new Swarm(this)
    this.given = {}
    this.news = news.make(this)
    this.newsroom = new news.Room(this, [...Object.values<any>(this.news)])
    this.sharers = { qbittorrent: new Qbittorrent(this), transmission: new Transmission(this) }
    this.services = {
      'setup-source': new SetupSource(this),
      newznab: new Indexer(this, 'newznab'),
      newznab2: new Indexer(this, 'newznab2'),
      sabnzbd: this.sabnzbd,
      plex: this.plex,
      plextv: this.plextv,
      jellyfin: this.jellyfin,
      tmdb: new Tmdb(this),
      tvmaze: new Tvmaze(this),
      musicbrainz: new MusicBrainz(),
      opensubtitles: this.opensubtitles,
      hook: new Hook(),
      github: new Github(this),
      torznab: new Torznab(this),
      ...this.sharers,
      ...this.news,
    }
  }
  now() {
    return this.clock.now()
  }
  day(at) {
    return iso(at, '%Y-%m-%d')
  }
  tick() {
    this.sabnzbd.tick()
    for (const s of Object.values(this.sharers)) {
      s.tick()
    }
    for (const s of Object.values<any>(this.news)) {
      s.pace.tick()
    }
    this.plex.library.tick()
    this.jellyfin.library.tick()
  }
  route(path) {
    // (service, the rest of the path, the real host it was meant for)
    if (path.startsWith('/at/')) {
      var [host, , rest] = partition(path.slice(4), '/')
      return [HOSTS[host.toLowerCase()] ?? 'stranger', '/' + rest, host.toLowerCase()]
    }
    let first
    ;[first, , rest] = partition(path.slice(1), '/')
    if (contains(this.services, first) || first === 'mock') {
      return [first, '/' + rest, '']
    }
    return ['', path, '']
  }
  async answer(name, request, refuse = false) {
    if (name === 'stranger') {
      return new Reply(502, `The mock server does not play ${request.host}.\n`)
    }
    const prepare = methodOf(this.services[name] ?? null, 'prepare')
    if (present(prepare)) {
      await prepare(request)
    }
    this.tick()
    if (['mock', ''].includes(name)) {
      return name === 'mock' || request.path === '/' ? control.answer(this, request) : null
    }
    return this.services[name].answer(request, refuse)
  }
  remember(entry) {
    if (entry.service !== 'mock') {
      this.count += 1
      Object.assign(entry, { n: this.count, at: roundTo(this.now(), 3) })
      this.asked.push(entry)
      if (this.asked.length > 5000) this.asked.shift()
    }
  }
  take_trouble(name, path = '') {
    const t = this.troubles[name] ?? null
    if (t && !contains(path, t.only)) {
      return null
    }
    if (t && t.after > 0) {
      t.after -= 1
      return null
    }
    if (t && t.times != null) {
      t.times -= 1
      if (t.times <= 0) {
        delete this.troubles[name]
      }
    }
    return t
  }
  trouble(name, how, seconds = 5.0, times = null, after = 0, only = '') {
    if ([null, '', 'fine'].includes(how)) {
      take(this.troubles, name)
    } else {
      this.troubles[name] = new Trouble(how, seconds, times, after, only)
    }
  }
  caught(name, text) {
    // A snare waits for one request of the server under test, and ends the server there.
    const s =
      this.snares.filter((s) => !present(s.sprung) && s.service === name && contains(text, s.contains))[0] ??
      null
    if (present(s)) {
      s.skip -= 1
      if (s.skip >= 0) {
        return null
      }
      s.sprung = true
    }
    return s
  }
  spring(snare) {
    try {
      process.kill(snare.pid, 'SIGKILL')
    } catch (e) {}
  }
  post(ident) {
    if ((this._by_id[ident] ?? null) == null) {
      Object.assign(this._by_id, Object.fromEntries(this.posts.map((p) => [p.id, p])))
    }
    return this._by_id[ident] ?? null
  }
  post_at(url) {
    // The post behind an indexer's download link, if it is one of ours.
    const u = parseUrl(url)
    const ident = Object.fromEntries(queryPairs(u.query)).id ?? null
    const site = trimChars(u.path, '/', 's').split('/')[0]
    return ['newznab', 'newznab2'].includes(site) ? this.services[site].find(ident) : null
  }
  hash(post) {
    return this.hashes(post)[0]
  }
  hashes(post) {
    if (post.title.kind === 'album') return []
    // Of its video as `posts/<id>` hands it over, and as it is on the disk of whoever downloaded it.
    const key = [post.id, post.trouble].join(',')
    if (!contains(this._hashes, key)) {
      const files = post.files()
      const [name, data] = files.filter(([n, d]) => n.endsWith('.mkv'))[0] ?? null
      this._hashes[key] = [video.moviehash(data), video.moviehash(data, post.sizes(files)[name] ?? 0)]
    }
    return this._hashes[key]
  }
  person(key) {
    return PEOPLE.filter((p) => [p.key, p.username, p.name].includes(key))[0] ?? null
  }
  has_picture(title) {
    return fs.existsSync(paths.join(PICTURES, title.key + '.jpg'))
  }
  picture(title) {
    if (!present(title) || !present(this.has_picture(title))) {
      return new Reply(404, 'no picture')
    }
    {
      const f = paths.join(PICTURES, title.key + '.jpg')
      {
        return new Reply(200, fs.readFileSync(f), 'image/jpeg', [
          ['Cache-Control', 'public, max-age=31536000'],
        ])
      }
    }
  }
  inside(path) {
    // The mock server only ever writes to, or scans, folders of its own.
    path = canonical(path)
    return path === this.home || path.startsWith(this.home + paths.sep) ? path : null
  }
  stop() {
    this.newsroom.stop()
  }
  tidy() {
    // Our friend ended and did not clean up. See `guard`.
    for (const [pid, ,] of this.guarded) {
      if (pid && control.is_ours(pid)) {
        this.spring({ pid })
      }
    }
    for (const [folder, keep] of new Map(this.guarded.map(([, f, k]) => [f, k]))) {
      if (folder && keep) {
        this.keep(folder, keep)
      }
      if (present(folder)) {
        removeTree(folder)
      }
    }
  }
  keep(folder, there) {
    // What tells why a test failed: what was said, what is in the database, and what the mock server was asked.
    fs.mkdirSync(there, { recursive: true })
    for (const name of [...fs.readdirSync(folder)].sort(compare)) {
      if (['.log', '.passed'].some((v) => name.endsWith(v))) {
        copy(paths.join(folder, name), there)
      }
    }
    for (const [home, , files] of walk(folder)) {
      for (const name of files) {
        if (name.startsWith('arrtery.db') && !name.endsWith('-shm')) {
          copy(paths.join(home, name), paths.join(there, paths.basename(home).replace('home', '') + name))
        }
      }
    }
    {
      const f = paths.join(there, 'requests.json')
      {
        fs.writeFileSync(f, JSON.stringify([...this.asked], null, 1))
      }
    }
  }
}
