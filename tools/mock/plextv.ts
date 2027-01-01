import { createHash } from 'node:crypto'
import {
  present,
  orElse,
  countOf,
  contains,
  compare,
  integer,
  splitOnce,
  trimChars,
  escape,
  base32,
} from './fixtures.ts'
import { PEOPLE } from './catalogue.ts'
import { iso, rfc822 } from './clock.ts'
import { MACHINE, TOKEN, guids, some } from './plex.ts'
import { Reply, as_json, as_xml, element } from './serve.ts'
import { moment } from './clock.ts'

// The plex.tv side: signing in with a pin, accounts, friends, and watchlists three ways.
//
// plex.tv                 /api/v2/pins, /user, /resources, /friends, /ping; /api/users (XML); /users/account.json
// app.plex.tv             the page where a person says yes. It has a button here.
// discover.provider…      a watchlist by token. The list has no outside ids: each title has to be asked for.
// community.plex.tv       GraphQL: friends, and one friend's watchlist
// rss.plex.tv             two feeds, "mine" and "friends". The friends' feed does not say which friend.
//
// Shapes from https://forums.plex.tv/t/authenticating-with-plex/609370 and the projects that use these
// addresses; most of it is not documented by Plex. A container size of 50 or more is refused, as people report.
export const FEEDS = { 'mock-feed-mine': 'mine', 'mock-feed-friends': 'friends' }
export const MOST = 49
export class PlexTv {
  declare mock
  declare pins: Record<string, any>
  declare tokens: Record<string, any>
  declare watchlist: any[]
  declare nameless: Set<any>
  declare pin_count: number

  constructor(mock) {
    this.mock = mock
    ;[this.pins, this.tokens] = [{}, { [TOKEN]: PEOPLE[0] }]
    this.watchlist = []
    this.nameless = new Set()
    this.pin_count = 700000000
  }
  ident(who) {
    return 40000001 + PEOPLE.indexOf(who)
  }
  uuid(who) {
    return createHash('md5')
      .update(Buffer.from('plex' + who.key))
      .digest('hex')
      .slice(0, 16)
  }
  key(title) {
    return createHash('md5')
      .update(Buffer.from('plex' + title.key))
      .digest('hex')
      .slice(0, 24)
  }
  whose(token) {
    return this.tokens[token] ?? null
  }
  token(who) {
    const token = present(who.owner ?? null) ? TOKEN : 'mock-plex-token-' + who.key
    this.tokens[token] = who
    return token
  }
  sign_in(who, code = null) {
    // The person says yes on Plex's page. Without a code: to every pin still waiting.
    const hit = Object.values(this.pins).filter((p) => p.authToken == null && [null, p.code].includes(code))
    for (const p of hit) {
      p.authToken = this.token(who)
    }
    return countOf(hit)
  }
  add_to_watchlist(who, title) {
    this.remove_from_watchlist(who, title)
    this.watchlist.push([who, title, this.mock.now()])
  }
  remove_from_watchlist(who, title) {
    this.watchlist = this.watchlist.filter((w) => !(w[0] === who && w[1] === title))
  }
  answer(r, refuse) {
    const host = r.host || 'plex.tv'
    if (host === 'app.plex.tv') {
      return new Reply(
        200,
        PAGE.replaceAll(
          'PEOPLE',
          PEOPLE.map((p) => `<button data-who="${p.key}">${p.name}</button>`).join(''),
        ),
        'text/html; charset=utf-8',
      )
    }
    if (host === 'rss.plex.tv') {
      return this.feed(r, refuse)
    }
    const token = r.header('X-Plex-Token') || r.arg('X-Plex-Token')
    const who = present(refuse) ? null : this.whose(token)
    const path = trimChars(r.path, '/', 'r')
    if (['discover.provider.plex.tv', 'metadata.provider.plex.tv'].includes(host)) {
      return this.discover(r, path, who)
    }
    if (host === 'community.plex.tv') {
      return this.community(r, who)
    }
    if (path === '/api/v2/pins' && r.method === 'POST') {
      const client = r.header('X-Plex-Client-Identifier') || r.arg('X-Plex-Client-Identifier')
      if (!present(client)) {
        return as_json(
          { errors: [{ code: 1000, message: 'X-Plex-Client-Identifier is missing', status: 400 }] },
          400,
        )
      }
      this.pin_count += 1
      var [now, strong] = [this.mock.now(), ['true', '1'].includes(r.arg('strong'))]
      const seed = createHash('sha256')
        .update(Buffer.from(String(this.pin_count)))
        .digest()
      const code = Buffer.from(base32(seed))
        .toString()
        .toLowerCase()
        .slice(0, present(strong) ? 25 : 4)
      var pin = {
        id: this.pin_count,
        code,
        product: r.header('X-Plex-Product') || r.arg('X-Plex-Product') || '',
        trusted: false,
        qr: 'https://plex.tv/api/v2/pins/qr/' + code,
        clientIdentifier: client,
        location: { code: 'ZZ', country: 'Nowhere', city: 'Harbour', in_privacy_restricted_country: false },
        expiresIn: 1800,
        createdAt: iso(now),
        expiresAt: iso(now + 1800),
        authToken: null,
        newRegistration: null,
      }
      this.pins[this.pin_count] = pin
      return as_json(pin, 201)
    }
    if (path.startsWith('/api/v2/pins/')) {
      pin = /^\d+$/.test(path.split('/').at(-1)) ? (this.pins[integer(path.split('/').at(-1))] ?? null) : null
      now = this.mock.now()
      if (!present(pin) || moment(pin.expiresAt) < now) {
        return as_json({ errors: [{ code: 1020, message: 'Code not found or expired', status: 404 }] }, 404)
      }
      return as_json({ ...pin, expiresIn: integer(moment(pin.expiresAt) - now) })
    }
    if (!present(who)) {
      if (path.startsWith('/api/v2')) {
        return as_json(
          { errors: [{ code: 1001, message: 'User could not be authenticated', status: 401 }] },
          401,
        )
      }
      return new Reply(
        401,
        '<?xml version="1.0" encoding="UTF-8"?>\n<errors><error>Invalid authentication token.</error></errors>',
        'application/xml',
      )
    }
    if (path === '/api/v2/ping') {
      return as_json({ pong: true })
    }
    if (path === '/api/v2/user') {
      return as_json({
        ...this.person(who),
        authToken: token,
        hasPassword: true,
        subscription: {
          active: present(who.owner ?? null),
          status: present(who.owner ?? null) ? 'Active' : 'Inactive',
          plan: null,
        },
      })
    }
    if (path === '/users/account.json') {
      return as_json({ user: { ...this.person(who), authToken: token } })
    }
    if (['/api/v2/friends', '/api/v2/home/users'].includes(path)) {
      const friends = PEOPLE.filter((p) => p !== who).map((p) => this.person(p))
      return as_json(contains(path, 'friends') ? friends : { id: 1, users: friends })
    }
    if (path === '/api/users') {
      const users = PEOPLE.filter((p) => !present(p.owner ?? null)).map((p) => ({
        id: this.ident(p),
        title: p.username,
        username: p.username,
        email: this.person(p).email,
        thumb: this.person(p).thumb,
        Server: [
          {
            id: 1,
            serverId: 1,
            machineIdentifier: MACHINE,
            name: this.mock.plex.name,
            numLibraries: 2,
            owned: true,
          },
        ],
      }))
      return as_xml(
        element('MediaContainer', {
          friendlyName: 'myPlex',
          identifier: 'com.plexapp.plugins.myplex',
          machineIdentifier: MACHINE,
          totalSize: users.length,
          size: users.length,
          User: users,
        }),
        undefined,
        undefined,
        'application/xml',
      )
    }
    if (path === '/api/v2/resources') {
      const server = {
        name: this.mock.plex.name,
        product: 'Plex Media Server',
        productVersion: '1.43.1',
        platform: 'Linux',
        device: 'PC',
        clientIdentifier: MACHINE,
        createdAt: iso(1700000000),
        lastSeenAt: iso(this.mock.now()),
        provides: 'server',
        ownerId: present(who.owner ?? null) ? null : this.ident(PEOPLE[0]),
        owned: present(who.owner ?? null),
        accessToken: this.token(who),
        publicAddress: '198.51.100.10',
        httpsRequired: false,
        relay: true,
        presence: true,
        connections: [
          {
            protocol: 'http',
            address: '192.0.2.10',
            port: 32400,
            uri: 'http://192.0.2.10:32400',
            local: true,
            relay: false,
            IPv6: false,
          },
          {
            protocol: 'http',
            address: '127.0.0.1',
            port: integer(splitOnce(r.base, ':', true)[1]),
            uri: r.base + '/plex',
            local: true,
            relay: false,
            IPv6: false,
          },
        ],
      }
      const player = {
        name: 'Living Room',
        product: 'TV App',
        clientIdentifier: 'mock-player-living-room',
        provides: 'client,player',
        owned: true,
        accessToken: null,
        connections: [],
      }
      return as_json([server, player])
    }
    return null
  }
  person(who) {
    return {
      id: this.ident(who),
      uuid: this.uuid(who),
      username: who.username,
      title: who.username,
      friendlyName: who.name,
      email: who.key + '@example.com',
      thumb: `https://plex.tv/users/${this.uuid(who)}/avatar?c=1`,
      home: false,
      restricted: false,
    }
  }
  list_of(who) {
    // Newest first.
    return [...this.watchlist]
      .reverse()
      .filter(([w, t]) => w === who)
      .map(([w, t]) => t)
  }
  card(t, full = false) {
    const kind = t.kind === 'film' ? 'movie' : 'show'
    const out: Record<string, any> = {
      guid: `plex://${kind}/${this.key(t)}`,
      ratingKey: this.key(t),
      key: `/library/metadata/${this.key(t)}${kind === 'movie' ? '' : '/children'}`,
      type: kind,
      title: kind === 'show' ? t.english || t.title : t.title,
      slug: t.key,
      year: t.year,
      originallyAvailableAt: kind === 'movie' ? this.mock.day(t.cinema) : t.premiered,
      duration: t.minutes * 60000,
      publicPagesURL: `https://watch.plex.tv/${kind}/${t.key}`,
      userState: false,
      addedAt: 1600000000,
      Image: [{ alt: t.title, type: 'coverPoster', url: `https://image.tmdb.org/t/p/original/${t.key}.jpg` }],
    }
    if (present(full)) {
      Object.assign(out, { summary: t.about, Guid: guids(t), source: 'provider://tv.plex.provider.metadata' })
      if (contains(this.nameless, t)) {
        delete out.Guid
      }
    }
    return out
  }
  discover(r, path, who) {
    if (!present(who)) {
      return as_json({ error: 'Unauthorized', message: 'Unauthorized', statusCode: 401 }, 401)
    }
    const bits = trimChars(path, '/', 's').split('/')
    if (compare(bits.slice(0, 3), ['library', 'sections', 'watchlist']) === 0) {
      const start = integer(r.header('X-Plex-Container-Start') || r.arg('X-Plex-Container-Start') || 0)
      const size = integer(r.header('X-Plex-Container-Size') || r.arg('X-Plex-Container-Size') || 20)
      if (size > MOST) {
        return as_json(
          {
            error: 'Bad Request',
            message: 'Invalid value provided for x-plex-container-size!',
            statusCode: 400,
          },
          400,
        )
      }
      const titles = this.list_of(who)
      const shown = titles.slice(start, start + size).map((t) => this.card(t))
      return as_json({
        MediaContainer: some('Metadata', shown, {
          librarySectionID: 'watchlist',
          librarySectionTitle: 'Watchlist',
          offset: start,
          totalSize: titles.length,
          identifier: 'tv.plex.provider.discover',
        }),
      })
    }
    const title =
      this.mock.catalogue.titles.filter(
        (t) => this.key(t) === (bits.length > 2 ? bits[2] : r.arg('ratingKey')),
      )[0] ?? null
    if (compare(bits.slice(0, 2), ['library', 'metadata']) === 0 && bits.length > 2) {
      if (!present(title)) {
        return as_json({ error: 'Not Found', statusCode: 404 }, 404)
      }
      if (compare(bits.slice(3), ['userState']) === 0) {
        const when =
          this.watchlist.filter(([w, t, at]) => w === who && t === title).map(([w, t, at]) => at)[0] ?? null
        return as_json({
          MediaContainer: {
            size: 1,
            UserState: {
              ...{ ratingKey: this.key(title), type: 'movie', viewCount: 0 },
              ...(present(when) ? { watchlistedAt: integer(when) } : {}),
            },
          },
        })
      }
      return as_json({
        MediaContainer: {
          offset: 0,
          totalSize: 1,
          identifier: 'tv.plex.provider.discover',
          size: 1,
          Metadata: [this.card(title, true)],
        },
      })
    }
    if (bits[0] === 'actions' && r.method === 'PUT' && title) {
      ;(bits[1] === 'addToWatchlist' ? this.add_to_watchlist : this.remove_from_watchlist)(who, title)
      return as_json({ MediaContainer: { size: 0 } })
    }
    return null
  }
  community(r, who) {
    const ask = orElse(r.json(), {})
    if (!present(who)) {
      return as_json(
        { errors: [{ message: 'Not authorized', extensions: { code: 'UNAUTHENTICATED' } }] },
        401,
      )
    }
    const [query, given] = [ask.query ?? '', orElse(ask.variables ?? null, {})]
    if (contains(query, 'allFriendsV2')) {
      return as_json({
        data: {
          allFriendsV2: PEOPLE.filter((p) => p !== who).map((p) => ({
            user: { id: this.uuid(p), username: p.username, displayName: p.name },
          })),
        },
      })
    }
    if (contains(query.toLowerCase(), 'watchlist')) {
      const ident = (given.uuid ?? null) || (given.id ?? null) || (orElse(given.user ?? null, {}).id ?? null)
      const friend = PEOPLE.filter((p) => this.uuid(p) === ident)[0] ?? null
      if (!present(friend)) {
        return as_json({ errors: [{ message: 'User not found' }], data: { user: null } })
      }
      const [titles, start] = [
        this.list_of(friend),
        present(given.after ?? null) ? integer(Buffer.from(given.after, 'base64').toString()) : 0,
      ]
      const first = Math.min(integer((given.first ?? null) || 20), 100)
      const nodes = titles
        .slice(start, start + first)
        .map((t) => ({
          id: this.key(t),
          title: this.card(t).title,
          type: t.kind === 'film' ? 'MOVIE' : 'SHOW',
          publicPagesURL: this.card(t).publicPagesURL,
        }))
      const more = start + first < titles.length
      return as_json({
        data: {
          user: {
            watchlist: {
              nodes,
              pageInfo: {
                hasNextPage: more,
                endCursor: present(more)
                  ? Buffer.from(Buffer.from(String(start + first)).toString('base64')).toString()
                  : null,
              },
            },
          },
        },
      })
    }
    return as_json(
      { errors: [{ message: 'The mock server only knows allFriendsV2 and user.watchlist' }] },
      400,
    )
  }
  feed(r, refuse) {
    const which = FEEDS[trimChars(r.path, '/', 's')] ?? null
    if (refuse || !present(which)) {
      return new Reply(404, 'Not Found')
    }
    const entries = [...this.watchlist]
      .reverse()
      .filter((w) => present(w[0].owner ?? null) === (which === 'mine'))
      .slice(0, 50)
    const name = which === 'mine' ? 'My Watchlist' : "Friends' Watchlist"
    const ids = (t) =>
      guids(t)
        .filter((g) => !(g.id.startsWith('tmdb') && t.original !== t.title))
        .map((g) => g.id)
    const label = (t) => `${this.card(t).title} (${t.year})`
    if (r.arg('format') === 'json') {
      return as_json({
        title: name,
        links: { self: `https://rss.plex.tv${r.path}?format=json` },
        description: name,
        category: name,
        items: entries.map(([, t, at]) => ({
          title: label(t),
          pubDate: rfc822(at),
          link: this.card(t).publicPagesURL,
          guids: ids(t),
          description: t.about,
          category: t.kind === 'film' ? 'movie' : 'show',
          credits: t.cast.map((n) => ({ credit: n, role: 'actor' })),
          thumbnail: { url: this.card(t).Image[0].url },
          keywords: t.genres.map((g) => g.toLowerCase()),
        })),
      })
    }
    const items = entries
      .map(
        ([, t, at]) =>
          `<item><title>${escape(label(t))}</title><pubDate>${rfc822(at)}</pubDate><link>${this.card(t).publicPagesURL}</link><description>${escape(t.about)}</description><category>${t.kind === 'film' ? 'movie' : 'show'}</category>${t.cast.map((n) => `<media:credit role="actor">${n}</media:credit>`).join('')}<guid isPermaLink="false">${t.kind === 'film' ? ids(t)[0] : ids(t).at(-1)}</guid></item>`,
      )
      .join('')
    return as_xml(
      `<rss xmlns:media="http://search.yahoo.com/mrss/" xmlns:atom="http://www.w3.org/2005/Atom" version="2.0"><channel><title>${escape(name)}</title><link>https://watch.plex.tv/watchlist</link><description>${escape(name)}</description>${items}</channel></rss>`,
      undefined,
      undefined,
      'application/rss+xml; charset=utf-8',
    )
  }
}
export const PAGE =
  "<!doctype html><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width\"><link rel=\"icon\" href=\"data:,\"><title>Mock Plex sign-in</title>\n<style>body{font:17px system-ui;background:#1f2326;color:#eee;display:grid;place-content:center;min-height:90vh;text-align:center;gap:12px}\nbutton{font:inherit;padding:12px 24px;border:0;border-radius:8px;background:#e5a00d;display:block;margin:8px auto;width:240px}</style>\n<h1>Mock Plex</h1><p id=\"said\">Who are you?</p><div>PEOPLE</div>\n<script>\nconst at = new URLSearchParams(location.hash.replace(/^#\\??/, ''));\nfor (const b of document.querySelectorAll('button')) b.onclick = async () => {\n  await fetch('/mock/signin', {method: 'POST', body: JSON.stringify({service: 'plex', who: b.dataset.who, code: at.get('code')})});\n  if (at.get('forwardUrl')) location = at.get('forwardUrl'); else document.getElementById('said').textContent = 'Done. You can close this page.';\n};\n</script>"
