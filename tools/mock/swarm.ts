import * as fs from 'node:fs'
import * as paths from 'node:path'
import { createHash } from 'node:crypto'
import {
  present,
  countOf,
  removeItem,
  contains,
  range,
  zip,
  enumerate,
  numeric,
  integer,
  roundTo,
  partition,
  trimChars,
  isDir,
  removeTree,
  walk,
} from './fixtures.ts'
import * as video from './video.ts'

// Torrents: what is in one, who has it, and what a program does that fetches and shares them.
//
// A .torrent is a genuine one, with the names and sizes of what is in the post and hashes that nobody can check: nothing here is
// ever really sent. Its info hash is right. Two trackers list the same post, and as in life they are two torrents:
//
//     tide    private. Its own torrent, with rules about sharing
//     quay    public. Magnet links and nothing else
//
// The two programs, in qbittorrent.ts and transmission.ts, share what is in `Client`: how files arrive, how long sharing
// takes, what a full disk does. What each calls it and how it is asked is their own.
export const MB = 1048576
export const SITES = ['tide', 'quay']
export const PASSKEY = '0a1b2c3d4e5f60718293a4b5c6d7e8f9' // check: invented
export class Torrent {
  declare post
  declare site
  declare single
  declare files
  declare data
  declare sizes
  declare size
  declare v1
  declare v2
  declare body
  declare magnet: string

  // One post at one tracker.
  constructor(mock, post, site) {
    ;[this.post, this.site] = [post, site]
    const sizes = post.sizes()
    let inside = post.files().map(([n, data]) => [n, data, Math.max(sizes[n] ?? 0, countOf(data))])
    if (post.trouble === 'locked') {
      inside = [[post.name + '.rar', Buffer.from('Rar!\u001a\u0007\u0000', 'latin1'), post.bytes]]
    }
    this.single = inside.length === 1
    this.files = inside.map(([n, ,]) => (present(this.single) ? '' : post.name + '/') + n)
    this.data = inside.map(([, d]) => d)
    this.sizes = inside.map(([, , s]) => s)
    this.size = this.sizes.reduce((total, item) => total + Number(item), 0)
    let piece = 4 * MB
    while (Math.floor(this.size / piece) > 4000) {
      piece *= 2
    }
    const noise = (what, n) =>
      createHash('shake256', { outputLength: n })
        .update(Buffer.from(what + post.id + site))
        .digest()
    const info: Record<string, any> = {
      name: present(this.single) ? this.files[0] : post.name,
      'piece length': piece,
      pieces: noise('pieces', 20 * (Math.floor(this.size / piece) + 1)),
    }
    if (site === 'tide') {
      info.private = 1
    }
    const both = post.group === 'LANTRN'
    if (present(this.single)) {
      info.length = this.size
    } else {
      info.files = []
      for (const [i, [n, , s]] of enumerate(inside)) {
        info.files.push({ length: s, path: n.split('/') })
        const gap = (piece - (s % piece)) % piece
        if (both && gap && i + 1 < inside.length) {
          info.files.push({ attr: 'p', length: gap, path: ['.pad', String(gap)] })
        }
      }
    }
    if (present(both)) {
      const tree = {}
      for (const [n, , s] of inside) {
        let folder = tree
        for (const part of n.split('/').slice(0, -1)) {
          folder = folder[part] ??= {}
        }
        folder[n.split('/').at(-1)] = { '': { length: s, 'pieces root': noise(n, 32) } }
      }
      Object.assign(info, { 'meta version': 2, 'file tree': tree })
    }
    const raw = bencode(info)
    ;[this.v1, this.v2] = [
      createHash('sha1').update(raw).digest('hex'),
      present(both) ? createHash('sha256').update(raw).digest('hex') : '',
    ]
    this.body = bencode({
      announce: `${mock.base}/torznab/announce/${site === 'tide' ? PASSKEY : 'open'}`,
      'created by': 'arrtery mock server',
      info,
    })
    this.magnet = `magnet:?xt=urn:btih:${this.v1}&dn=${post.name.replaceAll(' ', '+').replaceAll('&', '%26')}&tr=http%3A%2F%2Fquay.example%2Fannounce`
  }
  seeds() {
    // Who has all of it. What a site says of that may be a day old, so it says something else.
    return this.post.trouble === 'dead' ? 0 : this.post.seeds
  }
}
export class Swarm {
  declare mock
  declare made: Record<string, any>
  declare by_hash: Record<string, any>

  // Every torrent there is, by its hash. They are made when somebody looks.
  constructor(mock) {
    ;[this.mock, this.made, this.by_hash] = [mock, {}, {}]
  }
  of(post, site) {
    const key = [post.id, site, post.trouble, post.bytes].join(',')
    if (!contains(this.made, key)) {
      const t = (this.made[key] = new Torrent(this.mock, post, site))
      this.by_hash[t.v1] = t
    }
    return this.made[key]
  }
  find(v1) {
    return this.by_hash[v1.toLowerCase()] ?? null
  }
}
export class Share {
  declare unknown: Record<string, any>
  declare v1
  declare torrent
  declare folder
  declare added
  declare number: number
  declare name
  declare tags: any[]
  declare category: string
  declare stopped: boolean
  declare wanted: any[]
  declare have: any[]
  declare asked: number
  declare seconds: number
  declare uploaded: number
  declare downloaded: number
  declare done_at
  declare ratio_limit
  declare time_limit
  declare both: boolean
  declare trouble: string
  declare lost: boolean
  declare checking: number
  declare moving: number
  declare final

  // One torrent in a client. `torrent` is None while a magnet link has found nobody who knows what is in it.
  constructor(v1, torrent, folder, now) {
    ;[this.v1, this.torrent, this.folder, this.added, this.number] = [v1, torrent, folder, now, 0]
    this.name = present(torrent) ? torrent.post.name : v1
    ;[this.tags, this.category, this.stopped] = [[], '', false]
    ;[this.wanted, this.have] = [[], []]
    if (present(torrent)) {
      this.know(torrent)
    }
    this.asked = 0.0
    this.seconds = 0.0
    ;[this.uploaded, this.downloaded] = [0.0, 0.0]
    this.done_at = null
    this.ratio_limit = this.time_limit = null
    this.both = false
    this.trouble = ''
    this.lost = false
    this.checking = 0.0
    ;[this.moving, this.final] = [0.0, folder]
  }
  know(torrent) {
    ;[this.torrent, this.name] = [torrent, torrent.post.name]
    ;[this.wanted, this.have] = [
      Array.from({ length: Number(torrent.files.length) }, () => [true]).flat(),
      Array.from({ length: Number(torrent.files.length) }, () => [0.0]).flat(),
    ]
  }
  left() {
    return present(this.torrent)
      ? zip(this.torrent.sizes, this.have, this.wanted)
          .filter(([s, h, w]) => present(w))
          .map(([s, h, w]) => s - h)
          .reduce((total, item) => total + Number(item), 0)
      : 1
  }
  done() {
    return this.torrent != null && this.left() < 1
  }
  ratio() {
    const got = this.have.reduce((total, item) => total + Number(item), 0)
    return present(got) ? this.uploaded / got : 0.0
  }
  path(i) {
    return paths.join(this.folder, this.torrent.files[i])
  }
}
export class Client {
  declare mock
  declare name
  declare shares: any[]
  declare given: Record<string, any>
  declare seconds: number
  declare days: number
  declare full: boolean
  declare starting: boolean
  declare at
  declare folder
  declare folder_as
  declare changed: number

  // What both have in common. Everything moves by the mock server's clock.
  constructor(mock, name) {
    ;[this.mock, this.name] = [mock, name]
    this.shares = []
    this.given = {}
    this.seconds = 20.0
    this.days = 5.0
    this.full = false
    this.starting = false
    this.at = mock.now()
    this.folder = paths.join(mock.home, 'torrents', name)
    this.folder_as = null
    this.changed = 1
    fs.mkdirSync(this.folder, { recursive: true })
  }
  find(v1) {
    return this.shares.filter((s) => s.v1 === v1.toLowerCase())[0] ?? null
  }
  listed() {
    // What it says it has.
    return present(this.starting) ? this.shares.slice(1) : this.shares
  }
  tick() {
    const now = this.mock.now()
    let passed
    ;[passed, this.at] = [Math.max(0.0, now - this.at), now]
    if (passed <= 0) {
      return null
    }
    for (const s of [...this.shares]) {
      this.move(s, passed)
    }
    for (const s of [...this.shares]) {
      if (s.done() && !present(s.stopped) && this.is_over(s)) {
        this.over(s)
      }
    }
  }
  clock_set(by) {
    this.at += by
  }
  queued(s) {
    // Whether it has to wait for others. Neither does unless its owner says how many go at once.
    return false
  }
  move(s, left) {
    while (left > 0 && !present(s.stopped) && !present(s.trouble) && !present(s.lost)) {
      if (s.checking > 0) {
        var step = Math.min(left, s.checking)
        ;[s.checking, left] = [s.checking - step, left - step]
        continue
      }
      if (s.moving > 0) {
        step = Math.min(left, s.moving)
        ;[s.moving, left] = [s.moving - step, left - step]
        if (s.moving <= 0) {
          this.bring(s)
        }
        continue
      }
      if (s.torrent == null) {
        const known = this.mock.swarm.find(s.v1)
        if (!present(known) || !present(known.seeds())) {
          return null
        }
        step = Math.min(left, 2.0 - s.asked)
        ;[s.asked, left] = [s.asked + step, left - step]
        if (s.asked >= 2.0) {
          s.know(known)
          this.changed += 1
        }
        continue
      }
      if (present(s.done())) {
        if (s.done_at == null) {
          s.done_at = this.at - left
          this.changed += 1
          this.finished(s)
          continue
        }
        s.seconds += left
        s.uploaded += (s.have.reduce((total, item) => total + Number(item), 0) * left) / (this.days * 86400)
        return null
      }
      if (this.queued(s) || !present(s.torrent.seeds())) {
        return null
      }
      const i =
        enumerate(s.wanted)
          .filter(([i, w]) => w && s.torrent.sizes[i] - s.have[i] >= 1)
          .map(([i, w]) => i)[0] ?? null
      if (present(this.full)) {
        this.disk_full(s)
        return null
      }
      const speed = Math.max(
        1.0,
        s.torrent.size / (this.seconds * (s.torrent.post.trouble === 'slow' ? 30 : 1)),
      )
      const need = s.torrent.sizes[i] - s.have[i]
      if (!fs.existsSync(s.path(i))) {
        this.write(s, i, false)
      }
      step = Math.min(left, need / speed)
      s.have[i] += step * speed
      s.downloaded += step * speed
      left -= step
      if (s.torrent.sizes[i] - s.have[i] < 1) {
        s.have[i] = numeric(s.torrent.sizes[i])
        this.write(s, i, true)
        this.changed += 1
      }
    }
  }
  write(s, i, whole) {
    const at = s.path(i)
    fs.mkdirSync(paths.dirname(at), { recursive: true })
    {
      const f = at
      {
        fs.writeFileSync(f, present(whole) ? s.torrent.data[i] : Buffer.from('', 'latin1'))
        if (!present(whole)) {
          fs.truncateSync(f, s.torrent.sizes[i])
        }
      }
    }
    if (present(whole)) {
      video.grow(at, s.torrent.sizes[i])
    }
  }
  finished(s) {
    // All of it is here. One that was fetched somewhere else moves to where it belongs, and that takes a moment.
    if (s.folder !== s.final) {
      s.moving = 4.0
    }
  }
  bring(s) {
    for (const i of range(s.torrent.files.length)) {
      if (fs.existsSync(s.path(i))) {
        const to = paths.join(s.final, s.torrent.files[i])
        fs.mkdirSync(paths.dirname(to), { recursive: true })
        fs.renameSync(s.path(i), to)
      }
    }
    removeTree(s.folder)
    s.folder = s.final
    this.changed += 1
  }
  disk_full(s) {
    s.trouble = 'No space left on device'
  }
  limits(s) {
    // (ratio, seconds, whether both have to be reached). None: that is no limit.
    return [null, null, false]
  }
  is_over(s) {
    const [ratio, seconds, both] = this.limits(s)
    const [r, t] = [ratio != null && s.ratio() >= ratio, seconds != null && s.seconds >= seconds]
    return present(both) ? r && t : r || t
  }
  over(s) {
    s.stopped = true
    this.changed += 1
  }
  remove(s, files) {
    if (contains(this.shares, s)) {
      removeItem(this.shares, s)
    }
    this.changed += 1
    if (files && s.torrent) {
      for (const i of range(s.torrent.files.length)) {
        if (fs.existsSync(s.path(i))) {
          fs.unlinkSync(s.path(i))
        }
      }
      const top = paths.join(s.folder, s.torrent.files[0].split('/')[0])
      if (
        !present(s.torrent.single) &&
        isDir(top) &&
        !walk(top)
          .map(([, , f]) => f)
          .some(Boolean)
      ) {
        removeTree(top)
      }
    }
  }
  add(body, magnet, folder) {
    // (the share, whether it is new), or None for what is no torrent.
    if (present(magnet)) {
      var v1 =
        partition(magnet, '?')[2]
          .split('&')
          .filter((p) => p.toLowerCase().startsWith('xt=urn:btih:'))
          .map((p) => p.slice('xt=urn:btih:'.length).toLowerCase())[0] ?? ''
      if (v1.length !== 40) {
        return null
      }
      var known = null
    } else {
      try {
        var info = bdecode(body).info
        v1 = createHash('sha1').update(bencode(info)).digest('hex')
      } catch (e) {
        return null
      }
      known = this.mock.swarm.find(v1)
    }
    const name = present(known) ? known.post.name : v1
    this.given[name] = (this.given[name] ?? 0) + 1
    const old = this.find(v1)
    if (present(old)) {
      return [old, false]
    }
    const s = new Share(v1, known, folder, this.mock.now())
    s.unknown = known || magnet ? {} : info
    this.shares.splice(0, 0, s)
    this.changed += 1
    fs.mkdirSync(folder, { recursive: true })
    return [s, true]
  }
  theirs(path) {
    return this.folder_as && (path + '/').startsWith(this.folder + '/')
      ? trimChars(this.folder_as, '/', 'r') + path.slice(this.folder.length)
      : path
  }
  ours(path) {
    // Never outside of this mock server, whatever somebody asks for.
    if (this.folder_as && (path + '/').startsWith(trimChars(this.folder_as, '/', 'r') + '/')) {
      path = this.folder + path.slice(trimChars(this.folder_as, '/', 'r').length)
    }
    return this.mock.inside(path)
  }
  set(change) {
    for (const k of ['seconds', 'days']) {
      if (contains(change, k)) {
        this[k] = numeric(change[k])
      }
    }
    if (contains(change, 'full')) {
      this.full = ['1', 'true'].includes(String(change.full).toLowerCase())
    }
    if (contains(change, 'starting')) {
      this.starting = ['1', 'true'].includes(String(change.starting).toLowerCase())
    }
    if (contains(change, 'folder_as')) {
      this.folder_as = change.folder_as || null
    }
    if (['1', 'true'].includes(String(change.forget ?? '').toLowerCase())) {
      this.shares = []
    }
    for (const s of this.shares) {
      if ((change.lose ?? null) && contains(s.name.toLowerCase(), change.lose.toLowerCase())) {
        s.lost = true
        for (const i of range(s.torrent.files.length)) {
          if (fs.existsSync(s.path(i))) {
            fs.unlinkSync(s.path(i))
          }
        }
      }
      if ((change.stop ?? null) && contains(s.name.toLowerCase(), change.stop.toLowerCase())) {
        s.stopped = true
      }
      if ((change.check ?? null) && contains(s.name.toLowerCase(), change.check.toLowerCase())) {
        s.checking = 6.0
      }
    }
    this.changed += 1
  }
  about() {
    return {
      full: this.full,
      seconds: this.seconds,
      days: this.days,
      folder: this.folder,
      folder_as: this.folder_as,
      given: this.given,
      torrents: this.shares.map((s) => ({
        hash: s.v1,
        name: s.name,
        tags: s.tags,
        category: s.category,
        folder: s.folder,
        stopped: s.stopped,
        done: s.done(),
        ratio: roundTo(s.ratio(), 3),
        shared: integer(s.seconds),
        files: present(s.torrent)
          ? zip(s.torrent.files, s.torrent.sizes, s.have, s.wanted).map(([n, size, h, w]) => ({
              name: n,
              bytes: size,
              have: integer(h),
              wanted: w,
              whole: size - h < 1,
            }))
          : [],
      })),
    }
  }
}
function bencode(value): Buffer {
  if (typeof value === 'number') return Buffer.from('i' + value + 'e')
  if (typeof value === 'string') value = Buffer.from(value)
  if (Buffer.isBuffer(value)) return Buffer.concat([Buffer.from(value.length + ':'), value])
  if (Array.isArray(value)) return Buffer.concat([Buffer.from('l'), ...value.map(bencode), Buffer.from('e')])
  const keys = Object.keys(value).sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)))
  return Buffer.concat([
    Buffer.from('d'),
    ...keys.flatMap((k) => [bencode(k), bencode(value[k])]),
    Buffer.from('e'),
  ])
}
function bdecode(data: Buffer) {
  let at = 0
  function read() {
    const mark = data[at++]
    if (mark === 105) {
      const end = data.indexOf(101, at)
      if (end < 0) throw Error('missing end')
      const n = integer(data.subarray(at, end))
      at = end + 1
      return n
    }
    if (mark === 108 || mark === 100) {
      const result = mark === 108 ? [] : Object.create(null)
      while (data[at] !== 101) {
        if (mark === 108) result.push(read())
        else result[read().toString()] = read()
      }
      at++
      return result
    }
    const colon = data.indexOf(58, at - 1)
    if (colon < 0 || mark < 48 || mark > 57) throw Error('expected byte string')
    const size = integer(data.subarray(at - 1, colon))
    at = colon + 1 + size
    if (size < 0 || at > data.length) throw Error('truncated string')
    return data.subarray(colon + 1, at)
  }
  const out = read()
  if (at !== data.length || !out.info) throw Error('invalid torrent')
  return out
}
