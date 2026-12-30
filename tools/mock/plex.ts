import * as paths from 'node:path'
import {
  present,
  contains,
  compare,
  by,
  integer,
  roundTo,
  partition,
  trimChars,
  splitExt,
  isFile,
} from './fixtures.ts'
import { Library } from './library.ts'
import { Reply, as_json, as_xml, element } from './serve.ts'
import { PEOPLE } from './catalogue.ts'
import { Item, Section } from './library.ts'

// A mock Plex Media Server, after https://developer.plex.tv/pms/.
//
// Worth knowing, because the real one does the same:
//
// * XML unless asked for JSON with `Accept: application/json`. In JSON an empty list is not there at all.
// * `ratingKey` is a string, `size` a number, and ratingKeys change when a library is made again.
// * /status/sessions gives no outside ids. Ask /library/metadata/<ratingKey> for `Guid`.
// * A scan of one folder is GET or POST /library/sections/<id>/refresh?path=…, answers at once with nothing, and
//   is ignored without a word when the path is not under that section.
// * The history says who only by account number, and knows a play only once it was nearly finished.
// * A list can be asked for by what is in it (`title=moon`, `show.title=moon&season.index=1`) and in an order
//   (`sort=updatedAt:desc`): "Media Queries" on that page. Of those this one knows only what arrtery asks.
// * Where the credits begin is only said to who adds `includeMarkers=1`, which their page does not mention.
// * A list says what others call its things only to who adds `includeGuids=1`, which their page does not mention either. Those of an
//   episode are its own and not its show's.
export const TOKEN = 'mock-plex-token'
export const MACHINE = 'mock-plex-machine'
export const VERSION = '1.43.1.10611-1e34174b1'
export class Plex {
  declare mock
  declare library: Library
  declare name: string

  constructor(mock) {
    this.mock = mock
    this.library = new Library(mock, 'plex')
    this.name = 'Attic'
  }
  account(who) {
    // The owner is always account 1 on their own server.
    return present(who.owner ?? null) ? 1 : this.mock.plextv.ident(who)
  }
  answer(r, refuse) {
    const path = trimChars(r.path, '/', 'r') || '/'
    const json = contains(r.header('Accept'), 'json')
    const give = (container, status = 200) => {
      if (present(json)) {
        return as_json({ MediaContainer: container }, status)
      }
      return as_xml(element('MediaContainer', container), status, undefined, 'text/xml;charset=utf-8')
    }
    if (path === '/identity') {
      return give({ size: 0, claimed: true, machineIdentifier: MACHINE, version: VERSION })
    }
    const token = r.header('X-Plex-Token') || r.arg('X-Plex-Token')
    const who = this.mock.plextv.whose(token)
    if (refuse || !present(who)) {
      return new Reply(
        401,
        '<html><head><title>Unauthorized</title></head><body><h1>401 Unauthorized</h1></body></html>',
        'text/html',
      )
    }
    const [lib, now] = [this.library, this.mock.now()]
    const bits = trimChars(path, '/', 's').split('/')
    if (path === '/') {
      return give({
        size: 0,
        friendlyName: this.name,
        machineIdentifier: MACHINE,
        myPlex: true,
        myPlexSigninState: 'ok',
        myPlexSubscription: true,
        platform: 'Linux',
        platformVersion: '6.8',
        version: VERSION,
        updatedAt: integer(now),
        multiuser: true,
        transcoderActiveVideoSessions: lib.playing
          .map((p) => p.delivery === 'convert')
          .reduce((total, item) => total + Number(item), 0),
      })
    }
    if (path === '/accounts') {
      const people = PEOPLE.map((p) => ({
        id: this.account(p),
        key: `/accounts/${this.account(p)}`,
        name: p.username,
        defaultAudioLanguage: 'en',
        autoSelectAudio: true,
      }))
      return give({ size: people.length, identifier: 'com.plexapp.system.accounts', Account: people })
    }
    if (!present(who.owner ?? null) && ['/status', '/:/prefs'].some((v) => path.startsWith(v))) {
      return new Reply(
        403,
        '<html><head><title>Forbidden</title></head><body><h1>403 Forbidden</h1></body></html>',
        'text/html',
      )
    }
    if (path === '/status/sessions') {
      return give(
        some(
          'Metadata',
          lib.playing.map((p) => this.session(p, now)),
        ),
      )
    }
    if (path === '/status/sessions/history/all') {
      return give(this.history(r))
    }
    if (['/library/sections', '/library/sections/all'].includes(path)) {
      return give(
        some(
          'Directory',
          lib.sections.map((s) => this.section(s)),
          { allowSync: false, title1: 'Plex Library' },
        ),
      )
    }
    if (path === '/:/prefs') {
      return give({
        size: 2,
        Setting: [
          { id: 'FriendlyName', type: 'text', default: '', value: this.name },
          { id: 'FSEventLibraryPartialScanEnabled', type: 'bool', default: false, value: false },
        ],
      })
    }
    if (compare(bits.slice(0, 2), ['library', 'sections']) === 0 && bits.length >= 4) {
      const section = lib.sections.filter((s) => String(s.id) === bits[2])[0] ?? null
      if (!present(section)) {
        return new Reply(
          404,
          '<html><head><title>Not Found</title></head><body><h1>404 Not Found</h1></body></html>',
          'text/html',
        )
      }
      if (bits[3] === 'refresh') {
        if (['GET', 'POST'].includes(r.method)) {
          const where = r.arg('path')
          const ours = present(where) ? section.ours(where) : section.folder
          if (ours && !isFile(ours)) {
            lib.told(section, ours)
          }
          return new Reply(200, '', 'text/html')
        }
      }
      if (['all', 'allLeaves'].includes(bits[3])) {
        const leaves = bits[3] === 'allLeaves' || r.arg('type') === '4'
        return give(
          this.paged(r, this.chosen(r, this.listing(section, leaves, r.arg('includeGuids') === '1')), {
            librarySectionID: section.id,
            librarySectionTitle: section.name,
            allowSync: false,
            viewGroup: section.kind === 'film' ? 'movie' : present(leaves) ? 'episode' : 'show',
          }),
        )
      }
    }
    if (compare(bits.slice(0, 2), ['library', 'metadata']) === 0 && [3, 4].includes(bits.length)) {
      const found = bits[2].split(',').flatMap((n) => this.metadata(n, bits.slice(3) || null))
      if (!present(found) && bits.length === 3) {
        return new Reply(
          404,
          '<html><head><title>Not Found</title></head><body><h1>404 Not Found</h1></body></html>',
          'text/html',
        )
      }
      if (bits.length === 4 && !['children', 'allLeaves'].includes(bits[3])) {
        return bits[3] === 'thumb' ? this.mock.picture(this.title_of(bits[2])) : null
      }
      if (r.arg('includeMarkers') === '1') {
        for (const m of found) {
          if (['movie', 'episode'].includes(m.type) && (m.duration ?? null)) {
            const begin = credits_at(m.duration)
            m.Marker = [
              {
                id: integer(m.ratingKey),
                type: 'credits',
                final: true,
                startTimeOffset: begin,
                endTimeOffset: m.duration,
              },
            ]
          }
        }
      }
      return give(some('Metadata', found, { allowSync: false, identifier: 'com.plexapp.plugins.library' }))
    }
    if (
      compare(bits.slice(0, 2), ['library', 'metadata']) === 0 &&
      compare(bits.slice(3, 4), ['thumb']) === 0
    ) {
      return this.mock.picture(this.title_of(bits[2]))
    }
    return null
  }
  paged(r, found, more = {}) {
    const start = integer(r.header('X-Plex-Container-Start') || r.arg('X-Plex-Container-Start') || 0)
    const size = r.header('X-Plex-Container-Size') || r.arg('X-Plex-Container-Size')
    const shown = present(size) ? found.slice(start, start + integer(size)) : found.slice(start)
    const out = some('Metadata', shown, { ...more })
    if (present(size)) {
      Object.assign(out, { totalSize: found.length, offset: start })
    }
    return out
  }
  chosen(r, found) {
    // A little of their query language: text is "contains", numbers are "is", and several of them all have to fit.
    const ways = {
      title: (m) => m.title,
      'show.title': (m) => m.grandparentTitle ?? '',
      index: (m) => m.index ?? null,
      'episode.index': (m) => m.index ?? null,
      'season.index': (m) => m.parentIndex ?? null,
    }
    for (const [k, v] of r.query) {
      if (contains(ways, k)) {
        found = found.filter((m) =>
          present(
            k.endsWith('title')
              ? contains(ways[k](m).toLowerCase(), v.toLowerCase())
              : String(ways[k](m)) === v,
          ),
        )
      }
    }
    const [field, , how] = partition(r.arg('sort') || '', ':')
    if (['addedAt', 'updatedAt', 'titleSort'].includes(field)) {
      found = [...found].sort(by((m) => (field === 'titleSort' ? m.title : m[field]), how === 'desc'))
    }
    return found
  }
  section(s) {
    return {
      allowSync: false,
      art: `/:/resources/${s.kind === 'film' ? 'movie' : 'show'}-fanart.jpg`,
      composite: `/library/sections/${s.id}/composite/${s.scanned}`,
      filters: true,
      refreshing: this.library.waiting.map((w) => w[1] === s).some(Boolean),
      thumb: `/:/resources/${s.kind === 'film' ? 'movie' : 'show'}.png`,
      key: String(s.id),
      type: s.kind === 'film' ? 'movie' : 'show',
      title: s.name,
      agent: s.kind === 'film' ? 'tv.plex.agents.movie' : 'tv.plex.agents.series',
      scanner: s.kind === 'film' ? 'Plex Movie' : 'Plex TV Series',
      language: 'en-US',
      uuid: `mock-section-${s.id}`,
      updatedAt: s.scanned,
      createdAt: 1700000000,
      scannedAt: s.scanned,
      content: true,
      directory: true,
      contentChangedAt: s.scanned,
      hidden: 0,
      Location: [{ id: s.id, path: s.theirs }],
    }
  }
  listing(section, leaves, full = false) {
    const items = Object.values(this.library.items).filter((i) => i.section === section)
    if (section.kind === 'film' || leaves) {
      return items.map((i) => this.leaf(i, full))
    }
    const titles = Object.fromEntries(
      items.filter((i) => present(i.unit)).map((i) => [i.unit.title.key, i.unit.title]),
    )
    return Object.values(titles).map((t) => this.show(t, full))
  }
  metadata(number, below) {
    const lib = this.library
    for (const i of Object.values(lib.items)) {
      if (String(i.number) === number) {
        return !present(below) ? [this.leaf(i, true)] : []
      }
    }
    for (const t of this.mock.catalogue.known) {
      const mine = Object.values(lib.items).filter((i) => t.kind === 'show' && i.unit && i.unit.title === t)
      if (!present(mine)) {
        continue
      }
      if (String(lib.numbers[['show', t.key].join(',')] ?? null) === number) {
        if (compare(below, ['children']) === 0) {
          return [...new Set(mine.map((i) => (present(i.unit.special) ? i.unit.tmdb[0] : i.unit.season)))]
            .sort(compare)
            .map((s) => this.season(t, s))
        }
        return present(below) ? mine.map((i) => this.leaf(i)) : [this.show(t, true)]
      }
      for (const s of new Set(mine.map((i) => i.unit.season))) {
        if (String(lib.numbers[['season', t.key, s].join(',')] ?? null) === number) {
          return present(below)
            ? mine.filter((i) => i.unit.season === s).map((i) => this.leaf(i))
            : [this.season(t, s)]
        }
      }
    }
    return []
  }
  title_of(number) {
    const lib = this.library
    for (const i of Object.values(lib.items)) {
      if (String(i.number) === number) {
        return present(i.unit) ? i.unit.title : null
      }
    }
    return (
      this.mock.catalogue.known.filter(
        (t) => String(lib.numbers[['show', t.key].join(',')] ?? null) === number,
      )[0] ?? null
    )
  }
  show(t, full = false) {
    const n = this.library.number(['show', t.key])
    const out: Record<string, any> = {
      ratingKey: String(n),
      key: `/library/metadata/${n}/children`,
      guid: 'plex://show/' + this.mock.plextv.key(t),
      type: 'show',
      title: this.library.called(t),
      summary: t.about,
      year: t.year,
      index: 1,
      thumb: `/library/metadata/${n}/thumb/1`,
      duration: t.minutes * 60000,
      originallyAvailableAt: t.premiered,
      leafCount: Object.values(this.library.items)
        .filter((i) => i.unit && i.unit.title === t)
        .map((i) => 1)
        .reduce((total, item) => total + Number(item), 0),
      childCount: t.season_numbers().length,
      addedAt: 1700000000,
      updatedAt: 1700000000,
    }
    if (present(full)) {
      out.Guid = guids(t)
    }
    return out
  }
  season(t, s) {
    const [n, up] = [this.library.number(['season', t.key, s]), this.library.number(['show', t.key])]
    return {
      ratingKey: String(n),
      key: `/library/metadata/${n}/children`,
      parentRatingKey: String(up),
      guid: `plex://season/${this.mock.plextv.key(t)}-${s}`,
      type: 'season',
      title: present(s) ? `Season ${s}` : 'Specials',
      parentTitle: this.library.called(t),
      index: s,
      leafCount: Object.values(this.library.items)
        .filter((i) => i.unit && i.unit.title === t && i.unit.season === s)
        .map((i) => 1)
        .reduce((total, item) => total + Number(item), 0),
    }
  }
  leaf(i, full = false, media = true) {
    const [u, n] = [i.unit, i.number]
    const out: Record<string, any> = { ratingKey: String(n), key: `/library/metadata/${n}` }
    if (u == null) {
      Object.assign(out, {
        guid: `local://${n}`,
        type: i.section.kind === 'film' ? 'movie' : 'episode',
        title: splitExt(paths.basename(i.path))[0],
      })
    } else {
      const t = u.title
      if (t.kind === 'film') {
        Object.assign(out, {
          guid: 'plex://movie/' + this.mock.plextv.key(t),
          type: 'movie',
          title: (this.library.calls[t.key] ?? null) || t.title,
          year: t.year,
          originallyAvailableAt: this.mock.day(t.cinema),
          contentRating: 'PG-13',
          rating: t.rating,
        })
        if (t.original !== t.title) {
          out.originalTitle = t.original
        }
      } else {
        const [show, season] = [
          this.library.number(['show', t.key]),
          this.library.number(['season', t.key, u.season]),
        ]
        Object.assign(out, {
          guid: `plex://episode/${this.mock.plextv.key(t)}-${u.ident}`,
          type: 'episode',
          title: u.name,
          grandparentRatingKey: String(show),
          parentRatingKey: String(season),
          grandparentGuid: 'plex://show/' + this.mock.plextv.key(t),
          parentGuid: `plex://season/${this.mock.plextv.key(t)}-${u.season}`,
          grandparentTitle: this.library.called(t),
          parentTitle: present(u.special) ? 'Specials' : `Season ${u.season}`,
          index: present(u.special) ? u.tmdb[1] : u.episode,
          parentIndex: present(u.special) ? 0 : u.season,
          originallyAvailableAt: u.day,
          grandparentThumb: `/library/metadata/${show}/thumb/1`,
        })
      }
      Object.assign(out, {
        summary: t.about,
        duration: u.minutes * 60000,
        thumb: `/library/metadata/${n}/thumb/1`,
      })
    }
    Object.assign(out, {
      addedAt: i.added,
      updatedAt: i.added,
      librarySectionID: String(i.section.id),
      librarySectionKey: `/library/sections/${i.section.id}`,
      librarySectionTitle: i.section.name,
    })
    if (present(media)) {
      const minutes = present(u) ? u.minutes : 0
      out.Media = [
        {
          id: n,
          duration: minutes * 60000,
          bitrate: 6200,
          width: 1920,
          height: 1080,
          aspectRatio: 1.78,
          audioChannels: 6,
          audioCodec: 'ac3',
          videoCodec: 'h264',
          videoResolution: '1080',
          container: 'mkv',
          videoFrameRate: '24p',
          Part: [
            {
              id: n,
              key: `/library/parts/${n}/1/file.mkv`,
              duration: minutes * 60000,
              file: i.section.seen(i.path),
              size: i.bytes,
              container: 'mkv',
            },
          ],
        },
      ]
    }
    if (full && u) {
      out.Guid =
        u.title.kind === 'film'
          ? guids(u.title)
          : [{ id: `tmdb://${u.ident}` }, { id: `tvdb://${8000000 + (u.ident % 1000000)}` }]
    }
    return out
  }
  session(p, now) {
    let item = this.library.item(p.unit)
    if (item == null) {
      item = Object.create(Item.prototype)
      const section = new Section(
        p.unit.title.kind === 'film' ? 1 : 2,
        p.unit.title.kind === 'film' ? 'Films' : 'TV',
        p.unit.title.kind,
        '/media',
        '/media',
      )
      ;[item.path, item.unit, item.number, item.section, item.added, item.bytes] = [
        `/media/${p.unit.key}.mkv`,
        p.unit,
        this.library.number(p.unit.key),
        section,
        1700000000,
        4000000000,
      ]
    }
    const out = this.leaf(item)
    const [converted, remuxed] = [p.delivery === 'convert', p.delivery === 'remux']
    const part = out.Media[0].Part[0]
    part.decision = converted || remuxed ? 'transcode' : 'directplay'
    const stream = (n, kind, extra, how) => ({
      ...{
        id: String(n),
        streamType: kind,
        index: kind - 1,
        selected: true,
        location: !(converted || remuxed) ? 'direct' : 'segments-av',
      },
      decision: how,
      ...extra,
    })
    const sound = p.sound !== 'direct' ? p.sound : 'direct'
    part.Stream = [
      stream(
        1,
        1,
        { codec: 'h264', displayTitle: '1080p (H.264)', width: 1920, height: 1080 },
        present(converted) ? 'transcode' : 'copy',
      ),
      stream(
        2,
        2,
        {
          codec: 'ac3',
          channels: 6,
          displayTitle: 'English (AC3 5.1)',
          language: 'English',
          languageCode: 'eng',
        },
        sound === 'convert' ? 'transcode' : 'copy',
      ),
    ]
    if (present(p.captions)) {
      part.Stream.push(
        stream(
          3,
          3,
          {
            codec: 'srt',
            displayTitle: 'Subtitles',
            language: p.captions,
            languageTag: p.captions,
            languageCode: LONG[p.captions] ?? p.captions,
          },
          present(converted) ? 'burn' : 'copy',
        ),
      )
    }
    const kbps = p.kbps || (present(converted) ? 4000 : 6200)
    Object.assign(out, {
      sessionKey: String(p.number),
      viewOffset: integer(p.at(now) * 1000),
      User: {
        id: String(this.account(p.who)),
        thumb: `https://plex.tv/users/${p.who.key}/avatar?c=1`,
        title: p.who.username,
      },
      Player: {
        address: p.address,
        machineIdentifier: `mock-player-${p.player.toLowerCase().replaceAll(' ', '-')}`,
        model: '',
        platform: 'tvOS',
        platformVersion: '26.1',
        product: p.product,
        profile: '',
        remotePublicAddress: present(p.away) ? '198.51.100.20' : '192.0.2.1',
        state: present(p.paused) ? 'paused' : 'playing',
        title: p.player,
        vendor: '',
        version: '9.1',
        local: !present(p.away),
        relayed: false,
        secure: true,
        userID: this.account(p.who),
      },
      Session: { id: `mock-session-${p.number}`, bandwidth: kbps, location: present(p.away) ? 'wan' : 'lan' },
    })
    if (converted || remuxed || sound === 'convert') {
      out.TranscodeSession = {
        key: `/transcode/sessions/mock-${p.number}`,
        throttled: false,
        complete: false,
        progress: roundTo((100 * p.at(now)) / p.length, 1),
        size: -22,
        speed: 1.8,
        error: false,
        duration: integer(p.length * 1000),
        context: 'streaming',
        sourceVideoCodec: 'h264',
        sourceAudioCodec: 'ac3',
        videoDecision: present(converted) ? 'transcode' : 'copy',
        audioDecision: sound === 'convert' ? 'transcode' : 'copy',
        protocol: 'hls',
        container: 'mpegts',
        videoCodec: 'h264',
        audioCodec: 'aac',
        audioChannels: 2,
        transcodeHwRequested: true,
      }
    }
    return out
  }
  history(r) {
    let past = [...this.library.past]
    for (const [k, v] of r.query) {
      if (['viewedAt>', 'viewedAt>='].includes(k) && /^\d+$/.test(v)) {
        past = past.filter((p) => p.at >= integer(v))
      }
    }
    if (present(r.arg('accountID'))) {
      past = past.filter((p) => String(this.account(p.who)) === r.arg('accountID'))
    }
    past.sort(by((p) => p.at, r.arg('sort', 'viewedAt:asc').endsWith('desc')))
    const out = []
    for (const p of past) {
      const [item, t] = [this.library.item(p.unit), p.unit.title]
      const entry: Record<string, any> = {
        historyKey: `/status/sessions/history/${p.number}`,
        title: p.unit.name || t.title,
        type: t.kind === 'film' ? 'movie' : 'episode',
        viewedAt: p.at,
        accountID: this.account(p.who),
        deviceID: 1,
        originallyAvailableAt: p.unit.day || this.mock.day(t.cinema),
      }
      if (present(item)) {
        Object.assign(entry, {
          key: `/library/metadata/${item.number}`,
          ratingKey: String(item.number),
          librarySectionID: String(item.section.id),
        })
      }
      if (t.kind === 'show') {
        Object.assign(entry, {
          grandparentTitle: this.library.called(t),
          index: p.unit.episode || p.unit.tmdb[1],
          parentIndex: present(p.unit.special) ? 0 : p.unit.season,
        })
        if (present(item)) {
          entry.grandparentKey = `/library/metadata/${this.library.number(['show', t.key])}`
        }
      }
      out.push(entry)
    }
    return this.paged(r, out)
  }
}
export const LONG = { en: 'eng', es: 'spa', de: 'ger', fr: 'fre', nl: 'dut', ja: 'jpn' }
export function credits_at(length) {
  // Both media servers say that the credits are the last twentieth.
  return Math.floor((length * 19) / 20)
}
export function some(name, found, more = {}) {
  const out = { size: found.length, ...more }
  if (present(found)) {
    out[name] = found
  }
  return out
}
export function guids(t) {
  return [{ id: 'imdb://' + t.imdb_id }, { id: `tmdb://${t.tmdb_id}` }, { id: `tvdb://${t.tvdb_id}` }]
}
