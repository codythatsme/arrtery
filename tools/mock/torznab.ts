import { createHash } from 'node:crypto'
import { present, contains, partition, trimChars, escape, quoteattr } from './fixtures.ts'
import { rfc822 } from './clock.ts'
import { Indexer, error } from './newznab.ts'
import { Reply } from './serve.ts'

// Torrent sites after the Torznab specification, behind one program as Prowlarr and Jackett are.
//
//     /torznab/1     "Tide Pool": private, asks for three days or as much as was taken, hands out .torrent files, knows ids
//     /torznab/2     "Open Quay": public, words only, and its links lead to a page that is a magnet link
//     /torznab/all   both in one list, with the name of each beside what it has, and magnet links in the list itself
//
// The specification: https://torznab.github.io/spec-1.3-draft/torznab/Specification-v1.3.html. A download goes through the program,
// and the link to it has the program's key in it.
export const KEY = 'mock-torznab-key'
export const NAMES = { tide: 'Tide Pool', quay: 'Open Quay' }
export const PATHS = { '1': ['tide'], '2': ['quay'], all: ['tide', 'quay'] }
export class Listed {
  declare post
  declare site

  // A post as one tracker has it. In every other way it is the post.
  constructor(post, site) {
    Object.assign(this, post)
    ;[this.post, this.site] = [post, site]
  }
}
export class Tracker extends Indexer {
  declare path
  declare sites
  declare key
  declare name
  declare by_id
  declare most: number

  prefix = 'torznab'
  schema = 'http://torznab.com/schemas/2015/feed'
  constructor(mock, path) {
    super(mock, path)
    ;[this.path, this.sites, this.key] = [path, PATHS[path], KEY]
    this.name = this.sites.map((s) => NAMES[s]).join(' and ')
    this.by_id = contains(this.sites, 'tide')
    this.most = 100
  }
  posts() {
    return this.mock.posts.flatMap((p) =>
      this.sites.filter((s) => contains(p.sites, s)).map((s) => new Listed(p, s)),
    )
  }
  guid(p) {
    return createHash('sha1')
      .update(Buffer.from('torznab' + p.site + p.id))
      .digest('hex')
      .slice(0, 20)
  }
  item(p, r) {
    const [t, cats] = [this.mock.swarm.of(p.post, p.site), this.categories(p)]
    const link = `${r.base}/torznab/${{ tide: 1, quay: 2 }[p.site]}/download?apikey=${KEY}&link=${this.guid(p)}&file=${escape(p.name.replaceAll(' ', '+'))}`
    const attrs = [
      ...cats.map((c) => ['category', c]),
      ...[
        ['size', t.size],
        ['grabs', p.grabs],
        ['seeders', p.seeds],
        ['peers', p.seeds + (p.grabs % 9)],
      ],
    ]
    if (p.site === 'tide') {
      attrs.push(
        ...[
          ['minimumratio', '1.0'],
          ['minimumseedtime', 259200],
          ['downloadvolumefactor', p.grabs % 4 === 0 ? 0 : 1],
          ['uploadvolumefactor', 1],
        ],
      )
      if (p.title.kind === 'show') {
        attrs.push(...[['tvdbid', p.title.tvdb_id]])
      } else if (p.title.kind === 'film') {
        attrs.push(
          ...[
            ['imdb', p.title.imdb_id.slice(2)],
            ['imdbid', p.title.imdb_id],
          ],
        )
      }
    } else {
      attrs.push(
        ...[
          ['downloadvolumefactor', 0],
          ['uploadvolumefactor', 1],
        ],
      )
    }
    let beside = ''
    if (this.path === 'all') {
      beside = `      <jackettindexer id="${p.site}">${NAMES[p.site]}</jackettindexer>\n`
      attrs.push(['infohash', t.v1])
      if (p.site === 'quay') {
        attrs.push(['magneturl', t.magnet])
      }
    }
    return `    <item>\n      <title>${escape(p.name)}</title>\n      <guid>https://${p.site}.example/t/${this.guid(p)}</guid>\n${beside}      <pubDate>${rfc822(p.posted)}</pubDate>\n      <size>${t.size}</size>\n      <link>${escape(link)}</link>\n      <enclosure url=${quoteattr(link)} length="${t.size}" type="application/x-bittorrent"/>\n${attrs.map(([k, v]) => `      <torznab:attr name="${k}" value=${quoteattr(String(v))}/>\n`).join('')}    </item>\n`
  }
}
export class Torznab {
  declare mock
  declare trackers

  constructor(mock) {
    this.mock = mock
    this.trackers = Object.fromEntries(Object.keys(PATHS).map((p) => [p, new Tracker(mock, p)]))
  }
  answer(r, refuse) {
    const [path, , rest] = partition(r.path.slice(1), '/')
    const tracker = this.trackers[path] ?? null
    if (!present(tracker)) {
      return ['', 'api'].includes(path)
        ? new Reply(200, '<!doctype html><html><head><title>Mock Prowlarr</title></head></html>', 'text/html')
        : null
    }
    if (trimChars(rest, '/', 'r') === 'download') {
      if (refuse || r.arg('apikey') !== KEY) {
        return new Reply(401, '')
      }
      if (tracker.most_grabs != null && tracker.grabs >= tracker.most_grabs) {
        return new Reply(429, '', undefined, [['Retry-After', '3600']])
      }
      tracker.grabs += 1
      const p = tracker.posts().filter((p) => tracker.guid(p) === r.arg('link'))[0] ?? null
      if (!present(p)) {
        return new Reply(404, '')
      }
      const t = this.mock.swarm.of(p.post, p.site)
      if (p.site === 'quay') {
        return new Reply(302, '', undefined, [['Location', t.magnet]])
      }
      return new Reply(200, t.body, 'application/x-bittorrent', [
        [
          'Content-Disposition',
          `attachment; filename="${Buffer.from(p.name.replace(/[^\x00-\x7f]/g, '')).toString()}.torrent"`,
        ],
      ])
    }
    if (!['api', ''].includes(trimChars(rest, '/', 'r'))) {
      return null
    }
    r.path = '/api'
    const out = tracker.answer(r, refuse)
    if (![null, 'caps'].includes(r.arg('t')) && (refuse || r.arg('apikey') !== KEY)) {
      out.status = 401
    }
    return r.arg('t') !== 'get' ? out : error(202, 'No such function (get)')
  }
}
