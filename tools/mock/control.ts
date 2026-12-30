import * as fs from 'node:fs'
import * as paths from 'node:path'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import {
  isRecord,
  present,
  orElse,
  countOf,
  take,
  clear,
  contains,
  compare,
  range,
  enumerate,
  numeric,
  integer,
  partition,
  trimChars,
  isDir,
  Random,
} from './fixtures.ts'
import * as boxes from './boxes.ts'
import * as library from './library.ts'
import * as messy from './messy.ts'
import * as newznab from './newznab.ts'
import * as opensubtitles from './opensubtitles.ts'
import * as plextv from './plextv.ts'
import * as qbittorrent from './qbittorrent.ts'
import * as torznab from './torznab.ts'
import * as transmission from './transmission.ts'
import * as upload from './upload.ts'
import { PEOPLE } from './catalogue.ts'
import { iso, moment } from './clock.ts'
import { KEY as JELLYFIN_KEY, PASSWORD as JELLYFIN_PASSWORD } from './jellyfin.ts'
import { TOKEN } from './plex.ts'
import { SPOILT } from './opensubtitles.ts'
import { TROUBLES, Harm, Post } from './posts.ts'
import { KEY as SAB_KEY } from './sabnzbd.ts'
import { Reply, Trouble } from './serve.ts'
import { KEY as TMDB_KEY } from './tmdb.ts'

// The strings behind the mock server: everything under /mock/. Described in docs/mock-server.md.
export class Wrong extends Error {}
export function answer(mock, r) {
  // GET looks, POST changes, DELETE removes. What went wrong is said in words, with a 400.
  const path = trimChars(r.path, '/', 's')
  const ask = Object.fromEntries(r.query)
  if (present(r.body)) {
    const given = r.json()
    if (!isRecord(given)) {
      return tell({ error: 'the body must be a JSON object' }, 400)
    }
    Object.assign(ask, given)
  }
  const [name, , rest] = partition(path, '/')
  const handler = PARTS[name] ?? null
  if (!present(handler)) {
    return tell(
      {
        error: `no such thing: /mock/${path}`,
        'there is': [
          ...Object.keys(PARTS)
            .filter((p) => present(p))
            .map((p) => '/mock/' + p),
        ].sort(compare),
      },
      404,
    )
  }
  try {
    return tell(handler(mock, r.method, rest, ask))
  } catch (e) {
    return tell({ error: e.message }, 400)
  }
}
export function tell(data, status = 200) {
  return new Reply(status, JSON.stringify(data, null, 2) + '\n', 'application/json; charset=utf-8')
}
export function yes(v) {
  return typeof v === 'boolean' ? v : ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase())
}
export function need(value, said) {
  if (value == null) {
    throw new Wrong(said)
  }
  return value
}
export function who(mock, ask) {
  return need(
    mock.person(ask.who ?? 'rowan'),
    `nobody is called ${ask.who ?? null}. There are ${PEOPLE.map((p) => p.key).join(', ')}`,
  )
}
export function title(mock, key) {
  return need(mock.catalogue.title(key), `no title ${JSON.stringify(key)}. See /mock/titles`)
}
export function unit(mock, ask) {
  // A film's key, or a show's with an episode: "tidewater-office/s03e04".
  const key = (ask.unit ?? null) || (ask.title ?? null)
  return need(
    mock.catalogue.unit(key),
    `no unit ${JSON.stringify(key)}. A film's key, or like tidewater-office/s03e04`,
  )
}
export function overview(mock, method, rest, ask) {
  const b = mock.base
  return {
    now: iso(mock.now()),
    home: mock.home,
    people: PEOPLE.map((p) => p.key),
    services: {
      newznab: { address: b + '/newznab', key: newznab.KEYS.newznab },
      newznab2: { address: b + '/newznab2', key: newznab.KEYS.newznab2 },
      ...Object.fromEntries(
        Object.entries<any>(mock.news).map(([k, s]) => [
          k,
          Object.fromEntries(
            ['address', 'port', 'tls_port', 'name', 'password', 'connections'].map((x) => [x, s.about()[x]]),
          ),
        ]),
      ),
      sabnzbd: { address: b + '/sabnzbd', key: SAB_KEY },
      torznab: { address: b + '/torznab/1', key: torznab.KEY },
      torznab2: { address: b + '/torznab/2', key: torznab.KEY },
      qbittorrent: {
        address: b + '/qbittorrent',
        name: qbittorrent.USER,
        password: qbittorrent.PASSWORD,
        key: qbittorrent.KEY,
      },
      transmission: {
        address: b + '/transmission',
        name: transmission.USER,
        password: transmission.PASSWORD,
      },
      plex: { address: b + '/plex', token: TOKEN },
      jellyfin: {
        address: b + '/jellyfin',
        key: JELLYFIN_KEY,
        name: 'rowanhale',
        password: JELLYFIN_PASSWORD,
      },
      tmdb: { address: b + '/at/api.themoviedb.org', key: TMDB_KEY },
      tvmaze: { address: b + '/at/api.tvmaze.com' },
      opensubtitles: {
        address: b + '/at/api.opensubtitles.com',
        key: opensubtitles.KEY,
        name: opensubtitles.USER,
        password: opensubtitles.PASSWORD,
      },
      plextv: {
        address: b + '/at/plex.tv',
        feeds: Object.keys(plextv.FEEDS).map((f) => b + '/at/rss.plex.tv/' + f),
      },
      hook: { address: b + '/hook/anything' },
    },
    troubles: Object.fromEntries(Object.entries<any>(mock.troubles).map(([k, t]) => [k, t.how])),
    control: [
      ...Object.keys(PARTS)
        .filter((p) => present(p))
        .map((p) => '/mock/' + p),
    ].sort(compare),
  }
}
export function clock(mock, method, rest, ask) {
  // set, advance (seconds, or 90m, 6h, 2d), pace (so many times as fast as real time), stop, run, and jump: somebody sets the clock, and no time passes by it
  if (method === 'POST') {
    mock.tick()
    if (contains(ask, 'set')) {
      mock.clock.set(moment(ask.set))
    }
    if (contains(ask, 'advance')) {
      mock.clock.advance(seconds(ask.advance))
    }
    if (contains(ask, 'jump')) {
      mock.clock.jump(seconds(ask.jump))
      for (const s of [...[mock.sabnzbd], ...[...Object.values(mock.sharers)]]) {
        s.clock_set(seconds(ask.jump))
      }
      for (const s of Object.values<any>(mock.news)) {
        s.pace.jumped(seconds(ask.jump))
      }
    }
    if (yes(ask.stop ?? false)) {
      mock.clock.stop()
    }
    if (yes(ask.run ?? false)) {
      mock.clock.run()
    }
    if (contains(ask, 'pace')) {
      mock.clock.hurry(ask.pace)
    }
    mock.tick()
  }
  const now = mock.now()
  return {
    now,
    iso: iso(now),
    born: iso(mock.birth),
    stopped: mock.clock.still != null,
    pace: mock.clock.pace,
    line: mock.clock.line().trim(),
  }
}
export function seconds(v) {
  if (typeof v === 'string' && v && contains('smhd', v.at(-1))) {
    return numeric(v.slice(0, -1)) * { s: 1, m: 60, h: 3600, d: 86400 }[v.at(-1)]
  }
  return numeric(v)
}
export function titles(mock, method, rest, ask) {
  if (present(rest)) {
    const t = title(mock, rest)
    return {
      ...about_title(t),
      about: t.about,
      names: t.names(),
      cast: t.cast,
      units: t.units.map((u) => ({
        key: u.key,
        name: u.name,
        day: u.day || null,
        airs: u.airs && iso(u.airs),
        absolute: u.absolute,
        tmdb: u.season != null ? [...u.tmdb] : null,
      })),
    }
  }
  return mock.catalogue.titles.map((t) => about_title(t))
}
export function about_title(t) {
  return {
    key: t.key,
    kind: t.kind,
    title: t.title,
    year: t.year,
    tmdb: t.tmdb_id,
    tvdb: t.tvdb_id,
    tvmaze: t.kind === 'show' ? t.tvmaze_id : null,
    imdb: t.imdb_id,
    units: t.units.length,
  }
}
export function posts(mock, method, rest, ask) {
  // Find posts by title, unit, look, group or words; POST the same with `trouble`, `password`, `tells`, `bytes` or `sites` to change them all.
  if (rest === 'new' && method === 'POST') {
    const t = title(mock, (ask.title ?? '').split('/')[0])
    const units = orElse(
      (ask.units ?? []).map((k) => need(mock.catalogue.unit(k), 'no unit ' + k)),
      [...t.units.slice(0, 1)],
    )
    const files = !contains(ask, 'files') ? null : ask.files.map((f) => [f.name, f.text ?? ''])
    const p = new Post(
      ask.name,
      t,
      units,
      integer(ask.resolution ?? 1080),
      ask.source ?? 'WEB-DL',
      ask.group ?? 'HARBR',
      moment(ask.posted ?? mock.now()),
      {
        bytes: ask.bytes ?? null,
        seed: ask.seed ?? '',
        password: ask.password ?? '',
        files,
        sites: [...(ask.sites ?? ['newznab', 'newznab2', 'tide', 'quay'])],
      },
    )
    p.seeds = integer(ask.seeds ?? p.seeds)
    p.whole = yes(ask.whole ?? false)
    packed(p, ask)
    if (present(mock.post(p.id))) {
      throw new Wrong('there is that very post already. Give another `seed`')
    }
    p.trouble = wanted_trouble(ask)
    mock.posts.push(p)
    return p.about(mock.now())
  }
  const found = which_posts(mock, method, rest, ask)
  if (method === 'POST') {
    for (const p of found) {
      packed(p, ask)
      if (contains(ask, 'trouble')) {
        p.trouble = wanted_trouble(ask)
      }
      if (contains(ask, 'password')) {
        p.password = ask.password
      }
      if (contains(ask, 'bytes')) {
        p.bytes = integer(ask.bytes)
      }
      if (contains(ask, 'seeds')) {
        p.seeds = integer(ask.seeds)
      }
      if (contains(ask, 'sites')) {
        p.sites =
          typeof ask.sites === 'string' || ask.sites == null
            ? [...(ask.sites || '').split(',').filter((s) => present(s))]
            : [...ask.sites]
      }
    }
  }
  if (rest && yes(ask.video ?? false)) {
    const video =
      found[0]
        .files()
        .filter(([name, data]) => name.endsWith('.mkv'))
        .map(([name, data]) => data)[0] ?? null
    return [
      {
        ...found[0].about(mock.now()),
        moviehash: mock.hash(found[0]),
        video: Buffer.from(video.toString('base64')).toString(),
      },
    ]
  }
  if (rest && yes(ask.nzb ?? false)) {
    const inside = Object.fromEntries(
      upload.Upload.inside(found[0]).map(([name, data]) => [
        name,
        createHash('md5')
          .update('read' in Object(data) ? data.read(0, countOf(data)) : data)
          .digest('hex'),
      ]),
    )
    return [{ ...found[0].about(mock.now()), nzb: found[0].nzb().toString(), inside }]
  }
  return found.map((p) => p.about(mock.now()))
}
export function which_posts(mock, method, rest, ask) {
  const found = mock.posts.filter(
    (p) =>
      (!present(rest) || p.id === rest) &&
      (!present(ask.title ?? null) || p.title.key === ask.title) &&
      (!present(ask.unit ?? null) || p.units.map((u) => u.key).includes(ask.unit)) &&
      (!present(ask.resolution ?? null) || p.height === integer(ask.resolution)) &&
      (!present(ask.group ?? null) || p.group === ask.group) &&
      (ask.words ?? '')
        .toLowerCase()
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map((w) => contains(p.name.toLowerCase(), w))
        .every(Boolean),
  )
  if (rest && !present(found)) {
    throw new Wrong('no post ' + rest)
  }
  if (
    method === 'POST' &&
    !present(rest) &&
    !['title', 'unit', 'resolution', 'group', 'words', 'all'].map((k) => ask[k] ?? null).some(Boolean)
  ) {
    throw new Wrong('which posts? Give an id, title, unit, look, group or words, or all=1')
  }
  return found
}
export function packed(p, ask) {
  // How it is wrapped up, and who says the word that opens it.
  if (!['nzb', 'site'].includes(ask.tells ?? 'nzb')) {
    throw new Wrong('the nzb tells the password, or the site does')
  }
  if (!contains([...['', 'plain'], ...[...Object.keys(boxes.BOXES)]], ask.box ?? '')) {
    throw new Wrong(`a post can be plain or in one of these: ${Object.keys(boxes.BOXES).join(', ')}`)
  }
  ;[p.tells, p.box] = [ask.tells ?? p.tells, ask.box ?? p.box]
}
export function articles(mock, method, rest, ask) {
  // What is wrong with single articles of some posts, found as in `posts`. `lacks`: so many of them are missing, or "30%", here and there or, with `row=1`, one after the other.
  //     `spoil`: so many have wrong bytes in them, and with `crc=wrong` a checksum that says so. `gone_after`: when so many were fetched the rest is taken down. `young`: so long until all have arrived. `refused`: what a server says to whoever asks for one (`refused=502 temporarily unavailable`, or none), though it has them. `fine=1`: nothing.
  //     The first two are so at one `server`, or at both
  const found = which_posts(mock, method, rest, ask)
  if (method === 'POST') {
    const [server, crc] = [ask.server ?? 'all', ask.crc ?? 'right']
    if (
      !contains([...['all'], ...[...Object.keys(mock.news)]], server) ||
      !['right', 'wrong'].includes(crc)
    ) {
      throw new Wrong(
        `the server is all, ${Object.keys(mock.news).join(' or ')}, and the checksum right or wrong`,
      )
    }
    for (const p of found) {
      var [up, luck] = [p.upload(), new Random(p.id)]
      var some = up.articles.filter((a) => yes(ask.repair ?? false) || !present(up.files[a[0] - 1].repair))
      const many = (v) =>
        Math.min(
          countOf(some),
          String(v).endsWith('%')
            ? -Math.floor((-countOf(some) * integer(v.slice(0, -1))) / 100)
            : integer(v),
        )
      const chosen = (n) => {
        if (!yes(ask.row ?? false)) {
          return luck.sample(some, n)
        }
        const at = luck.randrange(countOf(some) - n + 1)
        return some.slice(at, at + n)
      }
      if (yes(ask.fine ?? false)) {
        p.harm = new Harm()
      }
      if (contains(ask, 'lacks')) {
        p.harm.lacks[server] = new Set(chosen(many(ask.lacks)).map(String))
      }
      if (contains(ask, 'spoil')) {
        p.harm.spoilt[server] = Object.fromEntries(chosen(many(ask.spoil)).map((a) => [a, crc]))
      }
      if (contains(ask, 'gone_after')) {
        p.harm.gone_after = [null, 'none'].includes(ask.gone_after) ? null : many(ask.gone_after)
      }
      if (contains(ask, 'young')) {
        p.harm.young = seconds(ask.young)
      }
      if (contains(ask, 'refused')) {
        if (
          ![null, 'none'].includes(ask.refused) &&
          !present(new RegExp('^' + '[45]\\d\\d ', '').exec(String(ask.refused)))
        ) {
          throw new Wrong('a news server says no with three digits and a few words')
        }
        p.harm.refused = [null, 'none'].includes(ask.refused) ? null : String(ask.refused)
      }
    }
  }
  return found
    .filter(
      (p) =>
        rest ||
        method === 'POST' ||
        contains(mock.given, p.id) ||
        Object.values(p.harm.about()).some(Boolean),
    )
    .map((p) => ({ id: p.id, name: p.name, harm: p.harm.about(), given: fetched(mock.given[p.id] ?? null) }))
}
export function fetched(g) {
  // `anew`: how often four fifths of it were fetched once more without a pause. Whoever is killed loses a few articles each time,
  //     and that adds up; who begins from nothing loses all of them at once.
  return orElse(
    g && {
      of: g.of,
      articles: g.articles,
      again: g.again,
      anew: Object.values<number>(g.visits)
        .map((n) => n * 5 >= g.of * 4)
        .reduce((total, item) => total + Number(item), 0),
    },
    {},
  )
}
export function newsroom(mock, method, rest, ask) {
  // The news servers: `server` (news, news2, or both), `seconds` (how long a post takes, whatever its size; 0: as fast as it goes), `limit` (connections), `allowance` (bytes that are left), `cuts` (each connection breaks after so many articles),
  //     `body` and `stat` (what it answers to those, whatever is asked for), `name`, `password`, `hang_up=1`
  if (method === 'POST') {
    const some = (present(ask.server ?? null) ? [ask.server] : Object.keys(mock.news)).map(
      (k) => mock.news[k],
    )
    for (const s of some) {
      if (contains(ask, 'allowance')) {
        s.sent = s.articles = 0
      }
      s.set(ask)
      if (yes(ask.hang_up ?? false)) {
        mock.newsroom.hang_up(s)
      }
    }
  }
  const out = Object.fromEntries(Object.entries<any>(mock.news).map(([k, s]) => [k, s.about()]))
  if (yes(ask.paper ?? false)) {
    out.paper = mock.newsroom.authority()
  }
  out.given = Object.fromEntries(Object.values<any>(mock.given).map((g) => [g.name, fetched(g)]))
  return out
}
export function wanted_trouble(ask) {
  let how = (ask.trouble ?? null) || null
  if (['fine', 'none'].includes(how)) {
    how = null
  }
  if (!contains([...[null], ...TROUBLES], how)) {
    throw new Wrong(`a post can be ${TROUBLES.join(', ')} or fine`)
  }
  return how
}
export function sab(mock, method, rest, ask) {
  if (method === 'POST') {
    for (const k of ['paused', 'full']) {
      if (contains(ask, k)) {
        ask[k] = yes(ask[k])
      }
    }
    mock.sabnzbd.set(ask)
    mock.tick()
  }
  return mock.sabnzbd.about()
}
export function sharer(name) {
  const look = (mock, method, rest, ask) => {
    if (method === 'POST' && rest === 'add') {
      const [t, client] = [
        mock.swarm.of(need(mock.post(ask.post ?? null), `no post ${ask.post ?? null}`), ask.site ?? 'tide'),
        mock.sharers[name],
      ]
      client.add(t.body, '', paths.join(client.folder, ask.folder ?? ''))
    } else if (method === 'POST') {
      mock.sharers[name].set(ask)
      mock.tick()
    }
    return mock.sharers[name].about()
  }
  return look
}
export function trouble(mock, method, rest, ask) {
  const name = rest || (ask.service ?? null)
  if (method === 'POST') {
    if (!contains([...[...Object.keys(mock.services)], ...['all']], name)) {
      throw new Wrong(
        `no service ${JSON.stringify(name)}. There are ${Object.keys(mock.services).join(', ')}`,
      )
    }
    const how = ask.how ?? 'fine'
    if (!contains([...Trouble.HOWS, ...['fine']], how)) {
      throw new Wrong(`a service can be ${Trouble.HOWS.join(', ')} or fine`)
    }
    for (const n of name === 'all' ? Object.keys(mock.services) : [name]) {
      mock.trouble(
        n,
        how,
        numeric(ask.seconds ?? 5),
        contains(ask, 'times') ? integer(ask.times) : null,
        integer(ask.after ?? 0),
        ask.only ?? '',
      )
    }
  }
  if (method === 'DELETE') {
    clear(mock.troubles)
  }
  return Object.fromEntries(
    Object.entries<any>(mock.troubles).map(([k, t]) => [
      k,
      { how: t.how, seconds: t.seconds, times: t.times, after: t.after, only: t.only },
    ]),
  )
}
export function limits(mock, method, rest, ask) {
  // What may still be asked today, counted from now on.
  if (method === 'POST' && (ask.service ?? null) === 'opensubtitles') {
    if (contains(ask, 'downloads')) {
      mock.opensubtitles.left = integer(ask.downloads)
    }
    if (contains(ask, 'anonymous')) {
      mock.opensubtitles.anonymous = yes(ask.anonymous)
    }
    if (contains(ask, 'vip')) {
      mock.opensubtitles.vip = yes(ask.vip)
    }
  } else if (method === 'POST') {
    const name = ask.service ?? 'newznab'
    const site = name === 'torznab' ? mock.services.torznab.trackers['1'] : mock.services[name]
    for (const [k, most, used] of [
      ['searches', 'most_asks', 'asks'],
      ['grabs', 'most_grabs', 'grabs'],
    ]) {
      if (contains(ask, k)) {
        site[most] = [null, 'none'].includes(ask[k]) ? null : integer(ask[k])
        site[used] = 0
      }
    }
  }
  const left = (most, used) => (most == null ? null : most - used)
  return {
    ...Object.fromEntries(
      ['newznab', 'newznab2'].map((s) => [
        s,
        {
          searches: left(mock.services[s].most_asks, mock.services[s].asks),
          grabs: left(mock.services[s].most_grabs, mock.services[s].grabs),
        },
      ]),
    ),
    opensubtitles: {
      downloads: mock.opensubtitles.left,
      anonymous: mock.opensubtitles.anonymous,
      vip: mock.opensubtitles.vip,
    },
  }
}
export function subtitles(mock, method, rest, ask) {
  // What OpenSubtitles has, by `title`, `unit`, `language` or id. POST the same with `trouble` to spoil them, or `fine`.
  const site = mock.opensubtitles
  const found = site
    .everything(ask.title ?? null, ask.unit ?? null, ask.language ?? null)
    .filter(([u, s]) => !present(rest) || String(s[0]) === rest)
  if (rest && !present(found)) {
    throw new Wrong('no subtitles ' + rest)
  }
  if (method === 'POST') {
    const how = (ask.trouble ?? null) || 'fine'
    if (!contains([...[...Object.keys(SPOILT)], ...['fine']], how)) {
      throw new Wrong(`subtitles can be ${Object.keys(SPOILT).join(', ')} or fine`)
    }
    if (!present(rest) && !['title', 'unit', 'language', 'all'].map((k) => ask[k] ?? null).some(Boolean)) {
      throw new Wrong('which subtitles? Give an id, title, unit or language, or all=1')
    }
    for (const [, s] of found) {
      take(site.spoilt, s[0])
      if (how !== 'fine') {
        site.spoilt[s[0]] = how
      }
    }
  }
  return found
    .filter(([u, s]) => !['ai_translated', 'machine_translated'].map((k) => s[3][k] ?? null).some(Boolean))
    .map(([u, s]) => ({
      id: s[0],
      unit: u.key,
      language: s[1],
      name: present(s[2]) ? s[2].name : '',
      for_deaf: present(s[3].hearing_impaired ?? null),
      foreign_only: present(s[3].foreign_parts_only ?? null),
      trouble: site.spoilt[s[0]] ?? null,
    }))
}
export function watching(mock, method, rest, ask) {
  // POST starts somebody watching, POST /<id> changes it, DELETE /<id> stops it.
  for (const k of ['paused', 'away', 'finish']) {
    if (contains(ask, k)) {
      ask[k] = yes(ask[k])
    }
  }
  const libraries = { plex: mock.plex.library, jellyfin: mock.jellyfin.library }
  if (present(rest)) {
    const [server, , number] = partition(rest, '-')
    var lib = need(libraries[server] ?? null, 'ids look like plex-3')
    var p = need(lib.playing.filter((p) => String(p.number) === number)[0] ?? null, 'nobody is watching that')
    if (method === 'DELETE') {
      lib.stop(p)
    } else {
      lib.change(p, ask)
    }
  } else if (method === 'POST') {
    lib = need(libraries[ask.server ?? 'plex'] ?? null, 'the server is plex or jellyfin')
    p = lib.play(who(mock, ask), unit(mock, ask), ask)
    return { ...p.about(mock.now()), id: `${lib.name}-${p.number}` }
  } else if (method === 'DELETE') {
    for (const lib of Object.values(libraries)) {
      for (const p of [...lib.playing]) {
        lib.stop(p)
      }
    }
  }
  return Object.entries(libraries).flatMap(([n, lib]) =>
    lib.playing.map((p) => ({ ...p.about(mock.now()), id: `${n}-${p.number}` })),
  )
}
export function watched(mock, method, rest, ask) {
  // What the media servers remember. POST adds one from the past, or `times` of them, `every` so long. The unit "all" is each that is on the shelf.
  const lib = (ask.server ?? null) === 'jellyfin' ? mock.jellyfin.library : mock.plex.library
  if (method === 'POST') {
    const units =
      (ask.unit ?? null) === 'all'
        ? Object.values<any>(lib.items)
            .filter((i) => present(i.unit))
            .map((i) => i.unit)
        : [unit(mock, ask)]
    for (const [i, u] of enumerate(Array.from({ length: integer(ask.times ?? 1) }, () => units).flat())) {
      lib.remember(who(mock, ask), u, moment(ask.at ?? mock.now()) + i * seconds(ask.every ?? '1h'))
    }
  }
  return lib.past.map((p) => ({ who: p.who.key, unit: p.unit.key, at: iso(p.at) }))
}
export function watchlist(mock, method, rest, ask) {
  if (method === 'POST') {
    const wanted = title(mock, ask.title ?? null)
    mock.plextv.add_to_watchlist(who(mock, ask), wanted)
    if (contains(ask, 'nameless')) {
      mock.plextv.nameless[yes(ask.nameless) ? 'add' : 'delete'](wanted)
    }
  }
  if (method === 'DELETE') {
    mock.plextv.remove_from_watchlist(who(mock, ask), title(mock, ask.title ?? null))
  }
  return mock.plextv.watchlist.map(([w, t, at]) => ({ who: w.key, title: t.key, at: iso(at) }))
}
export function signin(mock, method, rest, ask) {
  if ((ask.service ?? 'plex') === 'plex') {
    return { let_in: mock.plextv.sign_in(who(mock, ask), ask.code ?? null) }
  }
  const waiting = Object.values(mock.jellyfin.quick).filter(
    (q) => q[1] == null && [null, q[0].Code].includes(ask.code ?? null),
  )
  for (const q of waiting) {
    ;[q[0].Authenticated, q[1]] = [true, who(mock, ask)]
  }
  return { let_in: waiting.length }
}
export function libraries(mock, method, rest, ask) {
  // Tell the media servers where films and shows are: {films: folder, tv: folder, films_as?, tv_as?, server?, takes?, calls?}. `takes`, {folder or file: title or unit}, is what their owner said there that something is, and `calls`, {title: name}, what they call a title.
  let chosen = [mock.plex.library, mock.jellyfin.library]
  if (present(ask.server ?? null)) {
    chosen = [mock.services[ask.server].library]
  }
  if (method === 'POST') {
    if (contains(ask, 'old_keys')) {
      mock.jellyfin.old_keys = yes(ask.old_keys)
    }
    for (const lib of chosen) {
      for (const [kind, key] of [
        ['film', 'films'],
        ['show', 'tv'],
      ]) {
        if (contains(ask, key)) {
          lib.set_section(
            kind,
            need(mock.inside(ask[key]), `${ask[key]} is not inside ${mock.home}`),
            ask[key + '_as'] ?? null,
          )
        }
      }
      if (yes(ask.scan ?? false)) {
        for (const s of lib.sections) {
          lib.look(s, s.folder)
        }
      }
      if (yes(ask.renumber ?? false)) {
        lib.renumber()
      }
      for (const [key, name] of Object.entries(orElse(ask.calls ?? null, {}))) {
        lib.calls[title(mock, key).key] = name
      }
      for (let [path, key] of Object.entries(orElse(ask.takes ?? null, {}))) {
        path = need(mock.inside(path), `${path} is not inside ${mock.home}`)
        lib.set_right[path] = contains(key, '/')
          ? need(mock.catalogue.units[String(key)] ?? null, `there is no unit ${key}`)
          : title(mock, key)
        for (const i of Object.values<any>(lib.items)) {
          if (i.path === path || i.path.startsWith(trimChars(path, '/', 'r') + '/')) {
            i.unit = lib.recognise(i.section, i.path)
          }
        }
      }
    }
  }
  return Object.fromEntries(
    chosen.map((lib) => [
      lib.name,
      {
        sections: lib.sections.map((s) => ({ name: s.name, folder: s.folder, as: s.theirs })),
        files: Object.values<any>(lib.items).map((i) => ({
          path: i.path,
          unit: present(i.unit) ? i.unit.key : null,
          number: i.number,
        })),
      },
    ]),
  )
}
export function shelve(mock, method, rest, ask) {
  // Put a ready-made collection in a folder: {folder, titles: [key, …] or "all"}. Only the kind that fits: films or shows.
  if (method !== 'POST') {
    throw new Wrong('POST {folder, titles}')
  }
  const folder = need(mock.inside(ask.folder), `${ask.folder ?? null} is not inside ${mock.home}`)
  const wanted = ask.titles ?? []
  const chosen =
    wanted === 'all'
      ? mock.catalogue.titles.filter((t) => t.kind === (ask.kind ?? 'film'))
      : (Array.isArray(wanted) ? wanted : wanted.split(',')).map((k) => title(mock, k))
  fs.mkdirSync(folder, { recursive: true })
  return { made: library.shelve(mock, folder, chosen) }
}
export function files(mock, method, rest, ask) {
  // Files for one title, named as you say: {folder, title, as}. {t} is its name, {y} its year, {s} and {e} season and episode, {q} what the episode is called, {day} its date. `seasons`: only these.
  if (method !== 'POST') {
    throw new Wrong('POST {folder, title, as}')
  }
  const [folder, t] = [
    need(mock.inside(ask.folder), `${ask.folder ?? null} is not inside ${mock.home}`),
    title(mock, ask.title ?? null),
  ]
  return { made: library.lay(mock, folder, t, ask.as, ask.seasons ?? null) }
}
export function mess(mock, method, rest, ask) {
  // A library as people really have one, in {films, tv}: 60 films and 12 shows, named in every way there is. Answers what each video is.
  if (method !== 'POST') {
    throw new Wrong('POST {films, tv}')
  }
  const folder = (k: string) => need(mock.inside(ask[k]), `${ask[k] ?? null} is not inside ${mock.home}`)
  return { made: messy.lay(mock, folder('films'), folder('tv')) }
}
export function requests(mock, method, rest, ask) {
  // What was asked of every service, oldest first. ?service=, ?since=<n>, ?path=, ?unknown=1. DELETE forgets it all.
  if (method === 'DELETE') {
    clear(mock.asked)
  }
  return mock.asked.filter(
    (e) =>
      [null, e.service].includes(ask.service ?? null) &&
      e.n > integer(ask.since ?? 0) &&
      contains(e.path, ask.path ?? '') &&
      (!yes(ask.unknown ?? false) || !present(e.known) || e.service === 'stranger'),
  )
}
export function is_ours(pid) {
  // A number typed wrong must not end somebody else's program. One that has just begun may still be on its way to being arrtery.
  for (const again of range(pid > 1 ? 10 : 0)) {
    if (present(again)) {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50)
    }
    const command = spawnSync('ps', ['-p', String(pid), '-o', 'command='], { encoding: 'utf8' }).stdout
    if (/(^|\/)arrtery(?:-next|-release)?(?:\s|$)/.test(command.trim())) {
      return true
    }
  }
  return false
}
export function guard(mock, method, rest, ask) {
  // If the test ends without clearing up, the mock server ends its servers and removes its folder before it goes itself. What tells why is put into `keep`.
  if (method === 'POST') {
    const [pid, folder, keep] = [integer(ask.pid ?? 0), ask.folder ?? '', ask.keep ?? '']
    if (pid && !present(is_ours(pid))) {
      throw new Wrong(`process ${pid} is not arrtery`)
    }
    if (folder && !paths.basename(folder).startsWith('arrtery-')) {
      throw new Wrong('the folder must be a temporary arrtery-… one')
    }
    mock.guarded.push([pid, folder, keep])
  }
  return mock.guarded.map(([p, f]) => ({ pid: p, folder: f }))
}
export function snare(mock, method, rest, ask) {
  // Kill the server when it asks for something: {pid, service, contains?, when: before|after|sent, skip?}
  if (method === 'POST') {
    const [pid, when] = [integer(ask.pid), ask.when ?? 'before']
    if (!contains(mock.services, ask.service ?? null) || !['before', 'after', 'sent'].includes(when)) {
      throw new Wrong('a snare needs a service, and `when` is before, after or sent')
    }
    if (!present(is_ours(pid))) {
      throw new Wrong(`process ${pid} is not arrtery`)
    }
    mock.snares.push({
      pid,
      service: ask.service,
      contains: ask.contains ?? '',
      when,
      skip: integer(ask.skip ?? 0),
      sprung: false,
    })
  }
  if (method === 'DELETE') {
    clear(mock.snares)
  }
  return mock.snares
}
export function releases(mock, method, rest, ask) {
  // version=0.2.0: arrtery has a new version from now on. kind=draft or prerelease: one that is not for everybody. files=FOLDER: what can be downloaded of it. DELETE: there is none
  const all = mock.services.github.releases
  if (method === 'POST') {
    all.push({
      version: need(ask.version ?? null, 'say version=0.2.0'),
      at: mock.now(),
      kind: ask.kind ?? '',
      files: ask.files ?? '',
    })
  }
  if (method === 'DELETE') {
    all.length = 0
  }
  return all
}
export const PARTS = {
  '': overview,
  clock,
  titles,
  posts,
  articles,
  news: newsroom,
  sab,
  qbittorrent: sharer('qbittorrent'),
  transmission: sharer('transmission'),
  trouble,
  limits,
  subtitles,
  watching,
  watched,
  watchlist,
  signin,
  library: libraries,
  shelve,
  files,
  mess,
  requests,
  snare,
  guard,
  releases,
}
export function liven(mock, films, tv) {
  // A scene worth looking at: a collection as people have one, people watching, a watchlist, and a few posts gone bad.
  const c = mock.catalogue
  if (!isDir(films) && !isDir(tv)) {
    messy.lay(mock, films, tv)
  }
  Object.assign(mock.far, { tmdb: 0.2, tvmaze: 0.2 })
  for (const lib of [mock.plex.library, mock.jellyfin.library]) {
    lib.set_section('film', films)
    lib.set_section('show', tv)
  }
  library.history(mock, mock.plex.library)
  mock.plex.library.play(mock.person('imke'), c.unit('sable-junction/s03e06'), {
    at: 1260,
    player: 'Kitchen',
    product: 'TV App',
  })
  mock.plex.library.play(mock.person('teodor'), c.unit('two-moons'), {
    at: 4000,
    player: 'Phone',
    product: 'Phone App',
    away: true,
    delivery: 'convert',
    sound: 'convert',
    kbps: 3000,
    why: 'The connection is too slow for the original',
  })
  mock.jellyfin.library.play(mock.person('sunniva'), c.unit('paper-comets/s02e03'), {
    at: 300,
    player: 'Bedroom',
    product: 'Jellyfin Web',
    paused: true,
  })
  for (const [name, key] of [
    ['imke', 'marrow-and-tin'],
    ['sunniva', 'moth-department'],
    ['mirele', 'grandmother-moon'],
    ['rowan', 'tidewater-office'],
    ['teodor', 'tomorrows-bread'],
  ]) {
    mock.plextv.add_to_watchlist(mock.person(name), c.title(key))
  }
  for (const [i, p] of enumerate(mock.posts)) {
    if (i % 17 === 3) {
      p.trouble = present(i % 2) ? 'dead' : 'damaged'
    }
  }
}
