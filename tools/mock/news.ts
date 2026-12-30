import {
  elapsed,
  present,
  countOf,
  removeItem,
  contains,
  compare,
  numeric,
  integer,
  partition,
} from './fixtures.ts'
import * as upload from './upload.ts'

// Two news servers, after RFC 3977 and, for signing in, RFC 4643.
//
//     news    "Harbour News": twenty connections, keeps everything
//     news2   "Lantern News": ten connections, and sold by the gigabyte. It has what the first one has, unless somebody says otherwise
//
// Each answers at two ports, one of them encrypted. What they hand out is made from the posts of this mock server while it is sent
// (upload.ts). Their line is as thin as somebody says: a post takes `seconds` of the mock server's time, whatever it claims to come
// to, and those who are fetched at the same time share it. An hour that passes at once is an hour in which it went on.
//
// Habits of real ones that a client has to live with:
//
// * It takes commands long before it has answered the last ones, and answers in order.
// * Too many connections are noticed only when somebody has signed in: 502, and it hangs up.
// * What is not there is a 430. So is what was taken down, and what has not arrived yet.
// * Whoever used up what they have paid for is told so with a 502, in the middle of everything.
// * It hangs up after a while without a question.
export const GROUP = 'alt.binaries.example'
export const IDLE = 60
export const CONF =
  '[req]\ndistinguished_name = name\nx509_extensions = more\nprompt = no\n[name]\nCN = the news servers of the mock server\n[more]\nbasicConstraints = critical, CA:TRUE\nsubjectAltName = DNS:localhost, IP:127.0.0.1\n'
export class Pace {
  declare mock
  declare seconds: number
  declare busy: any[]
  declare at
  declare real
  declare saved: number
  declare saved_at: number

  // The line of one server. Whoever is served has an equal part of it.
  constructor(mock) {
    ;[this.mock, this.seconds] = [mock, 20.0]
    ;[this.busy, this.at, this.real, this.saved, this.saved_at] = [[], mock.now(), elapsed(), 0.0, -9.0]
  }
  jumped(by) {
    // Somebody set the clock, and no time has passed.
    this.at += by
  }
  pass_time() {
    const [now, real] = [this.mock.now(), elapsed()]
    let passed
    ;[passed, this.at] = [Math.max(0.0, now - this.at), now]
    const pace = Math.max(1.0, this.mock.clock.pace)
    const leapt = passed - (real - this.real) * pace * 1.5 - 1 - pace / 2
    if (real - this.saved_at > 1) {
      this.saved = 0.0
    }
    let left
    ;[this.real, left, this.saved] = [real, passed + this.saved, 0.0]
    while (left > 0) {
      const busy = this.busy.filter((s) => s.left > 0)
      if (!present(busy)) {
        break
      }
      const step = Math.min(left, Math.min(...busy.map((s) => s.left)) * busy.length)
      for (const s of busy) {
        s.left = s.left * busy.length <= step ? 0.0 : s.left - step / busy.length
      }
      left -= step
    }
    if (leapt > 0) {
      this.saved_at = real
      left = Math.min(left, leapt)
    }
    if (real - this.saved_at < 1) {
      this.saved = left
    }
  }
  tick() {
    // Now and then, whether or not anybody is served: how fast the clock runs may be another thing a moment later.
    this.pass_time()
  }
  thinner(seconds) {
    // The line is another one from now on, also for whoever is in the middle of something.
    this.pass_time()
    if (this.seconds > 0) {
      for (const s of this.busy) {
        ;[s.left, s.whole] = [s.left, s.whole].map((x) => (x * seconds) / this.seconds)
      }
    }
    this.seconds = seconds
  }
  begin(share) {
    // `share`: how much of a post it is, 1 being all of it.
    this.pass_time()
    const s = new Share(share * this.seconds)
    this.busy.push(s)
    return s
  }
  look(s) {
    // How much of it may have been sent by now, from 0 to 1.
    this.pass_time()
    return s.left <= 0 || this.seconds <= 0 ? 1.0 : 1.0 - s.left / s.whole
  }
  end(s) {
    removeItem(this.busy, s)
  }
}
export class Share {
  declare whole
  declare left

  constructor(whole) {
    this.whole = this.left = whole
  }
}
export class News {
  declare mock
  declare key
  declare title
  declare limit
  declare allowance
  declare name: string
  declare password: string
  declare pace: Pace
  declare signed_in: Set<any>
  declare most: number
  declare ever: number
  declare sent: number
  declare articles: number
  declare cuts
  declare says: Record<string, any>
  declare port
  declare tls_port: number
  declare latest: number

  // One of them, and all that is known about whoever comes.
  constructor(mock, key, title, limit, allowance = null) {
    ;[this.mock, this.key, this.title, this.limit, this.allowance] = [mock, key, title, limit, allowance]
    ;[this.name, this.password] = ['reader', `mock-${key}-password`]
    this.pace = new Pace(mock)
    ;[this.signed_in, this.most, this.ever, this.sent, this.articles] = [new Set(), 0, 0, 0, 0]
    this.cuts = null
    this.says = {}
    this.port = this.tls_port = 0
    this.latest = 0.0
  }
  answer(r, refuse) {
    // By the address of the mock server itself there is nothing: it is no website.
    return null
  }
  set(change) {
    for (const [k, of] of [
      ['limit', integer],
      ['name', String],
      ['password', String],
    ] as const) {
      if (contains(change, k)) {
        this[k] = of(change[k])
      }
    }
    if (contains(change, 'seconds')) {
      this.pace.thinner(numeric(change.seconds))
    }
    if (contains(change, 'limit')) {
      this.most = this.signed_in.size
    }
    for (const word of ['body', 'stat']) {
      if (contains(change, word)) {
        this.says[word.toUpperCase()] = [null, 'none', ''].includes(change[word])
          ? null
          : String(change[word])
      }
    }
    for (const k of ['allowance', 'cuts']) {
      if (contains(change, k)) {
        this[k] = [null, 'none', ''].includes(change[k]) ? null : integer(change[k])
      }
    }
  }
  about() {
    return {
      title: this.title,
      address: '127.0.0.1',
      port: this.port,
      tls_port: this.tls_port,
      name: this.name,
      password: this.password,
      connections: this.limit,
      seconds: this.pace.seconds,
      allowance: this.allowance,
      cuts: this.cuts,
      open: this.signed_in.size,
      most_open: this.most,
      ever_open: this.ever,
      sent: this.sent,
      articles: this.articles,
    }
  }
  lacks(post, article, order) {
    // Whether this one does not have it. `order`: which of all its articles it is, from 0.
    const h = post.harm
    if (contains(h.lacks.all ?? [], String(article)) || contains(h.lacks[this.key] ?? [], String(article))) {
      return true
    }
    const up = post.upload()
    const many = up.articles.length
    if (post.trouble === 'dead' && order >= up.needed * 0.35) {
      return true
    }
    const now = (this.latest = Math.max(this.latest, this.mock.now()))
    if (post.posted > now) {
      return true
    }
    if (h.young && now < post.posted + ((h.young * (order + 1)) / many) * (this.key === 'news2' ? 2 : 1)) {
      return true
    }
    const which = (this.mock.given[post.id] ?? {}).which ?? []
    return h.gone_after != null && countOf(which) >= h.gone_after && !contains(which, article)
  }
}
export class Conversation {
  mock: any
  server: News
  line: net.Socket
  visit: number
  served = 0
  user = null
  let_in = false
  last = ''
  constructor(mock, server, line, visit) {
    Object.assign(this, { mock, server, line, visit })
  }
  say(line: string) {
    this.line.write(line + '\r\n')
  }
  bye(line: string) {
    this.line.end(line + '\r\n')
    throw new Gone()
  }
  async trouble(what: string) {
    const t = this.mock.take_trouble(this.server.key, what)
    if (!t) return ''
    if (t.how === 'slow') await delay(t.seconds * 1000)
    if (t.how === 'away') {
      this.line.destroy()
      throw new Gone()
    }
    if (t.how === 'hang') {
      while (this.mock.troubles[this.server.key] && !this.line.destroyed) await delay(100)
      throw new Gone()
    }
    if (t.how === 'error') this.bye('400 Service temporarily unavailable')
    return t.how
  }
  async talk() {
    const socket = this.line
    socket.setTimeout(IDLE * 1000, () => socket.destroy())
    socket.setNoDelay(true)
    await this.trouble('greeting')
    this.say('200 ' + this.server.title + ' ready, posting prohibited')
    let remaining = ''
    for await (const data of socket.iterator({ destroyOnReturn: false })) {
      const lines = (remaining + data.toString()).split('\r\n')
      remaining = lines.pop()!
      if (remaining.length > 65536) throw new Gone()
      for (const line of lines) {
        const [verb, , tail] = partition(line, ' '),
          word = verb.toUpperCase(),
          rest = tail.trim()
        const command = this['do_' + word.toLowerCase()],
          code = { STAT: 223, HEAD: 221, BODY: 222, ARTICLE: 220 }[word]
        const how = await this.trouble(line)
        if (!this.let_in && !['AUTHINFO', 'CAPABILITIES', 'MODE', 'QUIT', 'DATE', 'HELP'].includes(word)) {
          this.note(line, 480, Boolean(command || code))
          this.say('480 Sign in first')
          continue
        }
        if (!command && !code) {
          this.note(line, 500, false)
          this.say('500 What is ' + word.slice(0, 20) + '?')
          continue
        }
        if (how === 'refuse' && this.let_in) this.bye('481 Your account is closed')
        if (code) await this.article(word, rest, code)
        else command.call(this, rest, how)
      }
    }
  }
  async article(word, rest, code) {
    const { mock, server } = this
    const says = server.says[word],
      asked = word + ' ' + rest
    if (says) {
      this.note(asked, Number(says.slice(0, 3)))
      return this.say(says)
    }
    const m = upload.ID.exec(rest)
    if (!m || m[0] !== rest) {
      const byNumber = /^\d*$/.test(rest)
      this.note(asked, byNumber ? 412 : 430)
      return this.say(byNumber ? '412 Choose a group first' : '430 There is no such article')
    }
    const post = mock.post(m[1]),
      i = Number(m[2]),
      n = Number(m[3]),
      at = i + ',' + n
    const up = post?.upload(),
      order = up?.order[at],
      fresh = this.last !== word + m[1]
    this.last = word + m[1]
    if (order != null)
      mock.given[post.id] ??= {
        name: post.name,
        of: up.needed,
        articles: 0,
        again: 0,
        visits: {},
        which: new Set(),
      }
    const snare = mock.caught(server.key, asked)
    if (snare?.when === 'before') {
      mock.spring(snare)
      throw new Gone()
    }
    if (order == null || server.lacks(post, at, order)) {
      if (fresh) this.note(asked, 430)
      return this.say('430 There is no such article')
    }
    if (post.harm.refused && word !== 'STAT') {
      this.note(asked, Number(post.harm.refused.slice(0, 3)))
      return this.say(post.harm.refused)
    }
    if (fresh) this.note(asked, code)
    if (snare?.when === 'after') {
      mock.spring(snare)
      throw new Gone()
    }
    const first = code + ' 0 ' + rest
    if (word === 'STAT') return this.say(first)
    const head = `Path: news.example!not-for-mail\r\nFrom: nobody <nobody@example.com>\r\nNewsgroups: ${GROUP}\r\nSubject: ${up.subject(i, up.files[i - 1])}\r\nDate: ${new Date(post.posted * 1000).toUTCString().slice(5)}\r\nMessage-ID: ${rest}\r\n`
    if (word === 'HEAD') return this.say(first + '\r\n' + head + '.')
    const spoil =
      post.harm.spoilt[server.key]?.[at] ||
      post.harm.spoilt.all?.[at] ||
      (post.trouble === 'damaged' && order % 3 === 1 ? 'right' : '')
    const data = Buffer.concat([
      Buffer.from(first + '\r\n' + (word === 'ARTICLE' ? head + '\r\n' : '')),
      up.body(i, n, spoil),
    ])
    if (server.cuts != null && this.served >= server.cuts) {
      this.line.end(data.subarray(0, data.length / 2))
      throw new Gone()
    }
    await this.pour(data, (up.claims[at] / Math.max(1, post.bytes)) * (post.trouble === 'slow' ? 30 : 1))
    this.served++
    server.sent += data.length + 3
    server.articles++
    const given = mock.given[post.id]
    if (!up.files[i - 1].repair) {
      const repeat = given.which.has(at)
      given[repeat ? 'again' : 'articles']++
      given.visits[this.visit] = (given.visits[this.visit] ?? 0) + Number(repeat)
    }
    given.which.add(at)
    this.say('.')
    if (snare) mock.spring(snare)
    if (server.allowance != null && server.sent >= server.allowance) this.bye('502 Your block is used up')
  }
  async pour(data: Buffer, share: number) {
    const pace = this.server.pace
    if (pace.seconds <= 0) {
      this.line.write(data)
      return
    }
    const s = pace.begin(share)
    let at = 0,
      last = elapsed()
    try {
      while (!this.line.destroyed) {
        const part = pace.look(s)
        if (part >= 1) {
          this.line.write(data.subarray(at))
          return
        }
        let to = Math.max(at, Math.floor(data.length * part))
        if (to === at && elapsed() - last > 2 && at < data.length - 200) to++
        if (to > at) {
          this.line.write(data.subarray(at, to))
          at = to
          last = elapsed()
        }
        await delay(
          Math.min(
            50,
            Math.max(3, (s.left * Math.max(1, pace.busy.length) * 1000) / Math.max(1, this.mock.clock.pace)),
          ),
        )
      }
      throw new Gone()
    } finally {
      pace.end(s)
    }
  }

  note(line, status, known = true) {
    // For whoever looks at what was asked. Of a post only the first article in each conversation: there are thousands.
    this.mock.remember({
      service: this.server.key,
      tls: this.line instanceof tls.TLSSocket,
      host: '',
      method: line.split(' ')[0].toUpperCase(),
      path: line.toUpperCase().startsWith('AUTHINFO PASS') ? '' : partition(line, ' ')[2],
      query: {},
      headers: {},
      body: '',
      known,
      status,
    })
  }
  do_capabilities(rest, how) {
    this.note('CAPABILITIES', 101)
    for (const line of [
      ...[
        ...['101 What it can do', 'VERSION 2', 'READER', 'IMPLEMENTATION the mock server'],
        ...(present(this.let_in) ? [] : ['AUTHINFO USER']),
      ],
      ...['.'],
    ]) {
      this.say(line)
    }
  }
  do_mode(rest, how) {
    const known = rest.toUpperCase() === 'READER'
    this.note('MODE ' + rest, present(known) ? 200 : 501, known)
    this.say(present(known) ? '200 Reading it is' : '501 There is only MODE READER')
  }
  do_date(rest, how) {
    this.note('DATE', 111)
    this.say('111 ' + iso(this.mock.now(), '%Y%m%d%H%M%S'))
  }
  do_help(rest, how) {
    this.note('HELP', 100)
    this.say('100 RFC 3977 says it better\r\n.')
  }
  do_quit(rest, how) {
    this.note('QUIT', 205)
    this.bye('205 Goodbye')
  }
  do_authinfo(rest, how) {
    const s = this.server
    let [what, , value] = partition(rest, ' ')
    what = what.toUpperCase()
    if (present(this.let_in)) {
      this.note('AUTHINFO ' + what, 502)
      return this.say('502 You are in already')
    }
    if (what === 'USER' && value) {
      this.user = value
      this.note('AUTHINFO USER', 381)
      return this.say('381 And the password?')
    }
    if (what !== 'PASS' || this.user == null) {
      this.note('AUTHINFO ' + what, what === 'PASS' ? 482 : 501, what === 'PASS')
      return this.say(what === 'PASS' ? '482 The name comes first' : '501 USER or PASS')
    }
    if (how === 'refuse' || compare([this.user, value], [s.name, s.password]) !== 0) {
      this.note('AUTHINFO PASS', 481)
      this.user = null
      return this.say('481 That name and password do not go together')
    }
    const full = how === 'busy' || s.signed_in.size >= s.limit
    if (!present(full)) {
      s.signed_in.add(this)
      ;[s.most, s.ever] = [Math.max(s.most, s.signed_in.size), s.ever + 1]
    }
    if (present(full)) {
      this.note('AUTHINFO PASS', 502)
      this.bye(`502 Too many connections, ${s.limit} is the most you may have`)
    }
    if (s.allowance != null && s.sent >= s.allowance) {
      this.note('AUTHINFO PASS', 502)
      this.bye('502 Your block is used up')
    }
    this.let_in = true
    this.note('AUTHINFO PASS', 281)
    this.say('281 Welcome')
  }
  do_group(rest, how) {
    const there = rest === GROUP
    this.note('GROUP ' + rest, present(there) ? 211 : 411)
    this.say(present(there) ? `211 1000 1 1000 ${rest}` : '411 There is no such group')
  }
}
export const SERVERS = [
  ['news', 'Harbour News', 20],
  ['news2', 'Lantern News', 10],
]
export function make(mock) {
  return Object.fromEntries(SERVERS.map(([key, title, limit]) => [key, new News(mock, key, title, limit)]))
}

import * as net from 'node:net'
import * as tls from 'node:tls'
import * as fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { iso } from './clock.ts'
class Gone extends Error {}
export class Room {
  mock: any
  servers: News[]
  doors: net.Server[] = []
  conversations = new Set<Conversation>()
  visit = 0
  constructor(mock, servers) {
    this.mock = mock
    this.servers = servers
  }
  authority() {
    const file = this.mock.home + '/news.pem'
    if (!fs.existsSync(file)) {
      fs.writeFileSync(file + '.conf', CONF)
      execFileSync(
        'openssl',
        [
          'req',
          '-x509',
          '-newkey',
          'rsa:2048',
          '-nodes',
          '-keyout',
          file + '.key',
          '-out',
          file + '.new',
          '-days',
          '3650',
          '-config',
          file + '.conf',
        ],
        { stdio: 'ignore' },
      )
      fs.appendFileSync(file + '.new', fs.readFileSync(file + '.key'))
      fs.renameSync(file + '.new', file)
    }
    return file
  }
  async open() {
    const file = this.mock.home + '/news-ports'
    const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split(/\s+/).map(Number) : []
    const ports: number[] = []
    for (const server of this.servers)
      for (const secure of [false, true]) {
        const door = net.createServer((socket) => {
          socket.on('error', () => socket.destroy())
          let line: net.Socket = socket
          if (secure) {
            const pem = fs.readFileSync(this.authority())
            line = new tls.TLSSocket(socket, {
              isServer: true,
              secureContext: tls.createSecureContext({ key: pem, cert: pem }),
            })
            line.on('error', () => line.destroy())
          }
          if (!this.conversations.size) this.visit++
          const c = new Conversation(this.mock, server, line, this.visit)
          this.conversations.add(c)
          line.once('close', () => {
            server.signed_in.delete(c)
            this.conversations.delete(c)
          })
          c.talk()
            .catch((e) => {
              if (!(e instanceof Gone) && !e.code) console.error(e)
            })
            .finally(() => {
              if (!line.writableEnded) line.destroy()
            })
        })
        const listen = (port: number) =>
          new Promise<void>((done, fail) => {
            door.once('error', fail)
            door.listen(port, '127.0.0.1', () => {
              door.off('error', fail)
              done()
            })
          })
        try {
          await listen(before[ports.length] || 0)
        } catch (e) {
          if (e.code !== 'EADDRINUSE') throw e
          await listen(0)
        }
        const port = (door.address() as net.AddressInfo).port
        this.doors.push(door)
        ports.push(port)
        server[secure ? 'tls_port' : 'port'] = port
      }
    fs.writeFileSync(file, ports.join(' '))
  }
  hang_up(server?: News) {
    for (const c of this.conversations) if (!server || c.server === server) c.line.destroy()
  }
  stop() {
    for (const door of this.doors) door.close()
    this.hang_up()
  }
}
