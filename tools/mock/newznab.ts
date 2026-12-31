import { createHash } from 'node:crypto'
import { present, contains, by, zip, integer, trimChars, escape, quoteattr } from './fixtures.ts'
import { postMusic } from './music.ts'
import { DAY, plain } from './catalogue.ts'
import { rfc822 } from './clock.ts'
import { Reply, as_xml } from './serve.ts'

// Two indexers, after the Newznab specification.
//
//     newznab    "Harbour Index": answers by id as well as by words, says who has it, lists nearly everything
//     newznab2   "Lantern Index": words only, dates in a local zone, some posts nobody else has. Where both list
//                a post it is the same post: same message ids, another guid.
//
// Every answer is 200 with XML, errors included. That is how the real ones behave.
export const KEYS = { newznab: 'mock-newznab-key', newznab2: 'mock-lantern-key' }
export const NAMES = { newznab: 'Harbour Index', newznab2: 'Lantern Index' }
export const CATEGORIES: [number, string, [number, string][]][] = [
  [
    2000,
    'Movies',
    [
      [2010, 'Foreign'],
      [2030, 'SD'],
      [2040, 'HD'],
      [2045, 'UHD'],
      [2050, 'BluRay'],
    ],
  ],
  [
    3000,
    'Audio',
    [
      [3010, 'MP3'],
      [3040, 'Lossless'],
    ],
  ],
  [
    5000,
    'TV',
    [
      [5020, 'Foreign'],
      [5030, 'SD'],
      [5040, 'HD'],
      [5045, 'UHD'],
      [5070, 'Anime'],
      [5080, 'Documentary'],
    ],
  ],
]
export class Indexer {
  declare mock
  declare site
  declare key
  declare name
  declare by_id
  declare most
  declare most_asks
  declare most_grabs
  declare asks
  declare grabs: number

  prefix = 'newznab'
  schema = 'http://www.newznab.com/DTD/2010/feeds/attributes/'
  constructor(mock, site) {
    ;[this.mock, this.site, this.key, this.name] = [mock, site, KEYS[site] ?? null, NAMES[site] ?? null]
    this.by_id = site === 'newznab'
    this.most = present(this.by_id) ? 100 : 50
    this.most_asks = this.most_grabs = null
    this.asks = this.grabs = 0
  }
  guid(post) {
    return createHash('sha1')
      .update(Buffer.from(this.site + post.id))
      .digest('hex')
      .slice(0, 32)
  }
  prepare(r) {
    // What it hands out takes a moment to make, and nobody else should wait for that.
    const post = r.arg('t') === 'get' ? this.find(r.arg('id')) : null
    if (present(post)) {
      post.upload()
    }
  }
  answer(r, refuse) {
    if (!['/api', ''].includes(trimChars(r.path, '/', 'r'))) {
      return null
    }
    const what = r.arg('t')
    if (!present(what)) {
      return error(200, 'Missing parameter (t)')
    }
    if (what === 'caps') {
      return this.caps(r)
    }
    if (refuse || r.arg('apikey') !== this.key) {
      return error(100, 'Incorrect user credentials')
    }
    if (what === 'music' && !this.by_id) return error(202, 'No such function (music)')
    if (['search', 'tvsearch', 'movie', 'music'].includes(what)) {
      if (this.most_asks != null && this.asks >= this.most_asks) {
        return error(500, 'Request limit reached')
      }
      this.asks += 1
      return this.search(r, what)
    }
    if (what === 'get') {
      if (!present(r.arg('id'))) {
        return error(200, 'Missing parameter (id)')
      }
      if (this.most_grabs != null && this.grabs >= this.most_grabs) {
        return error(501, 'Download limit reached')
      }
      this.grabs += 1
      const post = this.find(r.arg('id'))
      if (!present(post)) {
        return error(300, 'No such item')
      }
      return new Reply(200, post.nzb(), 'application/x-nzb', [
        [
          'Content-Disposition',
          `attachment; filename="${Buffer.from(post.name.replace(/[^\x00-\x7f]/g, '')).toString()}.nzb"`,
        ],
      ])
    }
    return error(202, `No such function (${what})`)
  }
  find(guid) {
    return this.mock.posts.filter((p) => contains(p.sites, this.site) && this.guid(p) === guid)[0] ?? null
  }
  caps(r) {
    const params = {
      search: 'q',
      'tv-search': 'q,season,ep' + (present(this.by_id) ? ',tvdbid,tvmazeid,imdbid,tmdbid' : ''),
      'movie-search': 'q' + (present(this.by_id) ? ',imdbid,tmdbid' : ''),
      'audio-search': this.by_id ? 'q,artist,album' : null,
    }
    const searching = Object.entries(params)
      .map(([k, v]) => `    <${k} available="${present(v) ? 'yes' : 'no'}" supportedParams="${v || ''}"/>\n`)
      .join('')
    const categories = CATEGORIES.map(
      ([i, n, subs]) =>
        `    <category id="${i}" name="${n}">\n${subs.map(([a, b]) => `      <subcat id="${a}" name="${b}"/>\n`).join('')}    </category>\n`,
    ).join('')
    return as_xml(
      `<caps>\n  <server version="1.2" title=${quoteattr(this.name)} url="${r.base}/"/>\n  <limits max="${this.most}" default="${this.most}"/>\n  <retention days="5800"/>\n  <registration available="no" open="no"/>\n  <searching>\n${searching}  </searching>\n  <categories>\n${categories}  </categories>\n</caps>\n`,
    )
  }
  posts() {
    return this.mock.posts.filter((p) => contains(p.sites, this.site))
  }
  search(r, what) {
    const [now, found] = [this.mock.now(), []]
    const words = plain(what === 'music' ? [r.arg('artist'), r.arg('album')].join(' ') : r.arg('q', '') || '')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
    const cats = (r.arg('cat') || '').split(',').filter((c) => /^\d+$/.test(c))
    if (what === 'music' && !cats.length) cats.push('3000')
    if (cats.includes('3000')) postMusic(this.mock)
    const [season, episode] = [r.arg('season'), r.arg('ep')]
    const ids = [
      ['tvdbid', 'tvdb_id'],
      ['tvmazeid', 'tvmaze_id'],
      ['imdbid', 'imdb_id'],
      ['tmdbid', 'tmdb_id'],
    ]
      .filter(([name, field]) => present(r.arg(name)))
      .map(([name, field]) => [field, r.arg(name)])
    if (!present(this.by_id) && present(ids) && !present(words)) {
      return error(201, 'Incorrect parameter')
    }
    const maxage = r.number('maxage', 0)
    for (const p of this.posts()) {
      if (p.posted > now || (maxage && p.posted < now - maxage * DAY)) {
        continue
      }
      if (p.title.kind === 'album' && !cats.includes('3000')) continue
      const film = p.title.kind === 'film'
      if ((what === 'movie' && !present(film)) || (what === 'tvsearch' && film)) {
        continue
      }
      if (
        present(cats) &&
        !cats
          .flatMap((c) =>
            this.categories(p).map(
              (k) =>
                c === String(k) ||
                (c.endsWith('000') && Math.floor(k / 1000) === Math.floor(integer(c) / 1000)),
            ),
          )
          .some(Boolean)
      ) {
        continue
      }
      if (
        present(ids) &&
        this.by_id &&
        !ids
          .map(
            ([field, value]) => trimChars(String(p.title[field]), 't0', 'l') === trimChars(value, 't0', 'l'),
          )
          .some(Boolean)
      ) {
        continue
      }
      if (
        present(words) &&
        !words
          .map((w) =>
            contains(
              plain(p.name.replaceAll('.', ' ').replaceAll('-', ' ')).trim().split(/\s+/).filter(Boolean),
              w,
            ),
          )
          .every(Boolean)
      ) {
        continue
      }
      if (season && !present(this.is_season(p, season, episode))) {
        continue
      }
      found.push(p)
    }
    found.sort(by((p) => -p.posted, false))
    const [start, limit] = [
      Math.max(0, r.number('offset', 0)),
      Math.min(this.most, r.number('limit', this.most) || this.most),
    ]
    const items = found
      .slice(start, start + limit)
      .map((p) => this.item(p, r))
      .join('')
    let limits = ''
    if (this.most_asks != null || this.most_grabs != null) {
      const names = present(this.by_id)
        ? ['apicurrent', 'apimax', 'grabcurrent', 'grabmax']
        : ['apiCurrent', 'apiMax', 'grabCurrent', 'grabMax']
      const numbers = [this.asks, this.most_asks, this.grabs, this.most_grabs]
      limits = `    <${this.prefix}:apilimits ${zip(names, numbers)
        .filter(([k, n]) => n != null)
        .map(([k, n]) => `${k}="${n}"`)
        .join(' ')}/>\n`
    }
    return as_xml(
      `<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:${this.prefix}="${this.schema}">\n  <channel>\n    <title>${this.name}</title>\n    <description>${this.name} API results</description>\n    <link>${r.base}/</link>\n${limits}    <${this.prefix}:response offset="${start}" total="${found.length}"/>\n${items}  </channel>\n</rss>\n`,
      undefined,
      undefined,
      'application/rss+xml; charset=utf-8',
    )
  }
  is_season(p, season, episode) {
    // `season` is 3 or S03, or a year for daily shows, with `ep` then being 12/24.
    season = trimChars(trimChars(season, 'Ss', 'l'), '0', 'l') || '0'
    if (season.length === 4 && (!present(episode) || contains(episode, '/'))) {
      return p.units
        .map(
          (u) =>
            u.day.startsWith(season) &&
            (!present(episode) || u.day.slice(5).replaceAll('-', '/') === episode),
        )
        .some(Boolean)
    }
    const code = p.name.toUpperCase()
    const s = `S${String(integer(season)).padStart(2, '0')}`
    if (!contains(code, s)) {
      return false
    }
    if (!present(episode)) {
      return true
    }
    return contains(code, `E${String(integer(trimChars(episode, 'Ee', 'l') || 0)).padStart(2, '0')}`)
  }
  categories(p) {
    if (p.title.kind === 'album') return [3000, 3040]
    const top = p.title.kind === 'film' ? 2000 : 5000
    const sub = p.height === 2160 ? 45 : p.height >= 720 ? 40 : 30
    if (p.title.kind === 'show' && p.title.anime) {
      return [top, 5070]
    }
    return [top, top + sub]
  }
  item(p, r) {
    const [guid, cats] = [this.guid(p), this.categories(p)]
    const link = `${r.base}/${this.site}/api?t=get&id=${guid}&apikey=${this.key}`
    const attrs = [
      ...cats.map((c) => ['category', c]),
      ...[
        ['size', p.bytes],
        ['guid', guid],
      ],
    ]
    if (present(this.by_id)) {
      attrs.push(
        ...[
          ['files', p.parts],
          ['poster', 'nobody@example.com (nobody)'],
          ['group', 'alt.binaries.example'],
          ['grabs', p.grabs],
          [
            'password',
            p.password && p.tells === 'site' && p.trouble !== 'locked'
              ? p.password
              : p.password || p.trouble === 'locked'
                ? 1
                : 0,
          ],
          ['usenetdate', rfc822(p.posted)],
        ],
      )
      if (p.title.kind === 'show') {
        attrs.push(
          ...[
            ['tvdbid', p.title.tvdb_id],
            ['tvmazeid', p.title.tvmaze_id],
          ],
        )
        if (p.units.length === 1 && p.units[0].episode) {
          attrs.push(
            ...[
              ['season', `S${String(p.units[0].season).padStart(2, '0')}`],
              ['episode', `E${String(p.units[0].episode).padStart(2, '0')}`],
            ],
          )
        }
      } else if (p.title.kind === 'film') {
        attrs.push(
          ...[
            ['imdb', p.title.imdb_id.slice(2)],
            ['year', p.title.year],
          ],
        )
      }
    }
    const date = present(this.by_id) ? rfc822(p.posted) : rfc822(p.posted + 7200, '+0200')
    const top = Object.fromEntries(CATEGORIES.map((c) => [c[0], c[1]]))[cats[0]]
    return `    <item>\n      <title>${escape(p.name)}</title>\n      <guid isPermaLink="${present(this.by_id) ? 'true' : 'false'}">${present(this.by_id) ? `${r.base}/${this.site}/details/${guid}` : guid}</guid>\n      <link>${escape(link)}</link>\n      <pubDate>${date}</pubDate>\n      <category>${top} &gt; ${p.height === 2160 ? 'UHD' : p.height >= 720 ? 'HD' : 'SD'}</category>\n      <enclosure url=${quoteattr(link)} length="${p.bytes}" type="application/x-nzb"/>\n${attrs.map(([k, v]) => `      <newznab:attr name="${k}" value="${escape(String(v))}"/>\n`).join('')}    </item>\n`
  }
}
export function error(code, said) {
  return as_xml(`<error code="${code}" description=${quoteattr(said)}/>\n`)
}
