import {
  present,
  contains,
  compare,
  by,
  range,
  enumerate,
  integer,
  roundTo,
  splitOnce,
  trimChars,
  translate,
  weekday,
  localTime,
} from './fixtures.ts'
import { COUNTRIES, FOLD, LANGUAGES } from './catalogue.ts'
import { iso } from './clock.ts'
import { as_json } from './serve.ts'

// A mock TVmaze (https://www.tvmaze.com/api). No key.
//
// * /lookup/shows answers with a 301 to the show, or 404 with the word null.
// * Specials are left out of the episode list unless ?specials=1, and their `number` is null.
// * An episode without a date has airdate "" and airstamp null. On web channels airtime is "" and airstamp is noon.
// * Daily shows use the year as the season.
// * `airdate` and `airtime` are local to the network. `airstamp` is the moment.
// * A search wants every word of the question in one name of a show, and forgives a typo or two in each. So "Lamp Street US" finds
//   nothing where "Lamp Street" does. A hyphen that stands alone means "without", and what has one in it finds nothing at all. Dots
//   inside a word do not matter: "K.T. Moss" and "KT Moss" are found, and "K T Moss" is not. (Asked by hand on 26 December 2026.)
export class Tvmaze {
  declare mock

  constructor(mock) {
    this.mock = mock
  }
  answer(r, refuse) {
    if (r.host === 'static.tvmaze.com' || r.path.startsWith('/uploads/')) {
      return this.mock.picture(
        this.mock.catalogue.title(splitOnce(splitOnce(r.path, '/', true).at(-1), '.', true)[0]),
      )
    }
    if (present(refuse)) {
      return as_json({ name: 'Forbidden', message: '', code: 0, status: 403 }, 403)
    }
    const [bits, shows] = [
      trimChars(r.path, '/', 's').split('/'),
      this.mock.catalogue.known.filter((t) => t.kind === 'show'),
    ]
    const nothing = as_json({ name: 'Not Found', message: '', code: 0, status: 404 }, 404)
    if (compare(bits, ['search', 'shows']) === 0) {
      return as_json(
        this.search(r.arg('q', ''))
          .map(([s, t]) => ({ score: roundTo(s, 7), show: this.show(t) }))
          .slice(0, 10),
      )
    }
    if (compare(bits, ['singlesearch', 'shows']) === 0) {
      var hit = this.search(r.arg('q', ''))
      return present(hit) ? this.embed(r, hit[0][1]) : nothing
    }
    if (compare(bits, ['lookup', 'shows']) === 0) {
      const field = ['thetvdb', 'imdb', 'tvrage'].filter((f) => present(r.arg(f)))[0] ?? null
      hit = shows.filter(
        (t) => field && String({ thetvdb: t.tvdb_id, imdb: t.imdb_id }[field] ?? null) === r.arg(field),
      )
      return present(hit)
        ? as_json(null, 301, [
            [
              'Location',
              `${r.base}${present(r.host) ? '/at/api.tvmaze.com' : '/tvmaze'}/shows/${hit[0].tvmaze_id}`,
            ],
          ])
        : as_json(null, 404)
    }
    if (compare(bits, ['schedule']) === 0 || compare(bits, ['schedule', 'web']) === 0) {
      const day = r.arg('date') || this.mock.day(this.mock.now())
      return as_json(
        shows
          .filter(
            (t) => present(t.web) === (bits.length === 2) && (t.web || t.country === r.arg('country', 'US')),
          )
          .flatMap((t) =>
            t.units
              .filter((u) => u.day === day)
              .map((u) =>
                compare(bits, ['schedule']) === 0
                  ? { ...this.episode(u), show: this.show(u.title) }
                  : { ...this.episode(u), _embedded: { show: this.show(u.title) } },
              ),
          ),
      )
    }
    if (bits[0] === 'episodes' && bits.length === 2) {
      return (
        shows.flatMap((t) =>
          t.units.filter((u) => String(u.ident) === bits[1]).map((u) => as_json(this.episode(u))),
        )[0] ?? nothing
      )
    }
    if (bits[0] === 'seasons' && bits.length === 3 && bits[2] === 'episodes') {
      return (
        shows.flatMap((t) =>
          t
            .season_numbers()
            .filter((s) => String(this.season_id(t, s)) === bits[1])
            .map((s) => as_json(t.units.filter((u) => u.season === s).map((u) => this.episode(u)))),
        )[0] ?? nothing
      )
    }
    if (bits[0] === 'updates') {
      return as_json(Object.fromEntries(shows.map((t) => [String(t.tvmaze_id), integer(this.mock.birth)])))
    }
    if (bits[0] !== 'shows' || bits.length < 2) {
      return null
    }
    const t = shows.filter((t) => String(t.tvmaze_id) === bits[1])[0] ?? null
    if (!present(t)) {
      return nothing
    }
    const what = bits.length > 2 ? bits[2] : null
    if (what == null) {
      return this.embed(r, t)
    }
    if (what === 'episodes') {
      return as_json(
        t.units.filter((u) => !present(u.special) || r.arg('specials')).map((u) => this.episode(u)),
      )
    }
    if (what === 'seasons') {
      return as_json(t.season_numbers().map((s) => this.season(t, s)))
    }
    if (what === 'akas') {
      return as_json(this.akas(t))
    }
    if (what === 'episodebynumber') {
      return (
        t.units
          .filter((u) => String(u.season) === r.arg('season') && String(u.episode) === r.arg('number'))
          .map((u) => as_json(this.episode(u)))[0] ?? nothing
      )
    }
    if (what === 'episodesbydate') {
      hit = t.units.filter((u) => u.day === r.arg('date')).map((u) => this.episode(u))
      return present(hit) ? as_json(hit) : nothing
    }
    if (what === 'images') {
      return as_json(
        present(this.mock.has_picture(t))
          ? [
              {
                id: t.number,
                type: 'poster',
                main: true,
                resolutions: Object.fromEntries(
                  Object.entries(this.image(t)).map(([k, v]) => [k, { url: v, width: 500, height: 750 }]),
                ),
              },
            ]
          : [],
      )
    }
    if (what === 'cast') {
      return as_json(this.cast(t))
    }
    return null
  }
  search(asked) {
    // [(how good, show)], the best first.
    const words = asked
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .flatMap((part) => (part === '-' ? [part] : cut(part)))
    if (!present(words) || contains(words, '-')) {
      return []
    }
    const found = []
    for (const t of this.mock.catalogue.known) {
      if (t.kind !== 'show') {
        continue
      }
      let best = 0
      for (const name of t.names()) {
        var own = name
          .trim()
          .split(/\s+/)
          .filter(Boolean)
          .flatMap((part) => cut(part))
        if (
          enumerate(words)
            .map(([i, w]) => own.map((o) => near(w, o, i === words.length - 1)).some(Boolean))
            .every(Boolean)
        ) {
          best = Math.max(
            best,
            words === own
              ? 1.0
              : (words.map((w) => contains(own, w)).every(Boolean) ? 0.9 : 0.7) -
                  0.02 * Math.abs(own.length - words.length),
          )
        }
      }
      if (present(best)) {
        found.push([best, t])
      }
    }
    return [...found].sort(by((x) => [-x[0], -x[1].popular], false))
  }
  cast(t) {
    return enumerate(t.cast, 1).map(([i, n]) => ({
      person: { id: i, name: n },
      character: { id: i, name: '' },
      self: false,
      voice: false,
    }))
  }
  beside(t) {
    // The last episode that was shown and the first that will be. None where there is none.
    const [now, aired] = [this.mock.now(), t.units.filter((u) => u.airs && !present(u.special))]
    return [
      [...aired].reverse().filter((u) => u.airs <= now)[0] ?? null,
      aired.filter((u) => u.airs > now)[0] ?? null,
    ]
  }
  embed(r, t) {
    const out: Record<string, any> = this.show(t)
    const parts = {
      episodes: () => t.units.filter((u) => !present(u.special)).map((u) => this.episode(u)),
      seasons: () => t.season_numbers().map((s) => this.season(t, s)),
      akas: () => this.akas(t),
      episodeswithspecials: () => t.units.map((u) => this.episode(u)),
      cast: () => this.cast(t),
    }
    const [last, coming] = this.beside(t)
    for (const [name, u] of [
      ['previousepisode', last],
      ['nextepisode', coming],
    ]) {
      parts[name] = () => (present(u) ? this.episode(u) : null)
    }
    const wanted = r.query.filter(([k, v]) => ['embed', 'embed[]'].includes(k)).map(([k, v]) => v)
    if (wanted.map((w) => !contains(parts, w)).some(Boolean)) {
      return null
    }
    const found = Object.fromEntries(wanted.map((w) => [w, parts[w]()]))
    if (
      Object.values(found)
        .map((v) => v != null)
        .some(Boolean)
    ) {
      out._embedded = Object.fromEntries(Object.entries(found).filter(([w, v]) => v != null))
    }
    return as_json(out)
  }
  image(t) {
    return {
      medium: `https://static.tvmaze.com/uploads/images/medium_portrait/${t.number}/${t.key}.jpg`,
      original: `https://static.tvmaze.com/uploads/images/original_untouched/${t.number}/${t.key}.jpg`,
    }
  }
  country(code) {
    return { name: COUNTRIES[code][0], code, timezone: COUNTRIES[code][1] }
  }
  akas(t) {
    const names = [
      ...[t.english, t.romaji].filter((n) => present(n)).map((n) => [n, t.country]),
      ...t.aliases.map((a) => [a[1], a[0]]),
    ]
    return [
      ...Array.from({ length: Number(t.original !== t.title) }, () => [
        { name: t.original, country: null },
      ]).flat(),
      ...names.map(([n, c]) => ({ name: n, country: this.country(c) })),
    ]
  }
  show(t) {
    const aired = t.units.filter((u) => u.airs && !present(u.special))
    const [last, coming] = this.beside(t)
    const link = (u) => ({ href: `https://api.tvmaze.com/episodes/${u.ident}`, name: u.name })
    const links: Record<string, any> = { self: { href: `https://api.tvmaze.com/shows/${t.tvmaze_id}` } }
    if (present(last)) {
      links.previousepisode = link(last)
    }
    if (present(coming)) {
      links.nextepisode = link(coming)
    }
    const days = [...new Set(aired.slice(-5).map((u) => this.weekday(u.day)))].sort(
      by(
        (v) =>
          'Monday Tuesday Wednesday Thursday Friday Saturday Sunday'
            .trim()
            .split(/\s+/)
            .filter(Boolean)
            .indexOf(v),
        false,
      ),
    )
    return {
      id: t.tvmaze_id,
      url: `https://www.tvmaze.com/shows/${t.tvmaze_id}/${t.key}`,
      name: t.title,
      type: t.type,
      language: LANGUAGES[t.language],
      genres: t.genres.filter((g) => g !== 'Talk Show'),
      status: t.status,
      runtime: t.minutes,
      averageRuntime: t.minutes,
      premiered: t.premiered,
      ended: t.ended,
      officialSite: null,
      schedule: { time: present(t.web) ? '' : this.local(t, aired.at(-1))[1], days },
      rating: { average: t.rating },
      weight: integer(t.popular),
      network: present(t.web)
        ? null
        : { id: 1, name: t.network, country: this.country(t.country), officialSite: null },
      webChannel: present(t.web) ? { id: 9, name: t.web, country: null, officialSite: null } : null,
      dvdCountry: null,
      externals: { tvrage: null, thetvdb: t.tvdb_id, imdb: t.imdb_id },
      image: present(this.mock.has_picture(t)) ? this.image(t) : null,
      summary: `<p>${t.about}</p>`,
      updated: integer(this.mock.birth),
      _links: links,
    }
  }
  weekday(day) {
    return 'Monday Tuesday Wednesday Thursday Friday Saturday Sunday'.trim().split(/\s+/).filter(Boolean)[
      weekday(day)
    ]
  }
  local(t, u) {
    const d = localTime(u.airs, t.zone)
    return [d.day, d.time]
  }
  episode(u) {
    const t = u.title
    let [day, hour, stamp] = ['', '', null]
    if (u.airs && t.web) {
      ;[day, stamp] = [u.day, u.day + 'T12:00:00+00:00']
    } else if (present(u.airs)) {
      ;[day, hour] = this.local(t, u)
      stamp = iso(u.airs, '%Y-%m-%dT%H:%M:%S+00:00')
    }
    return {
      id: u.ident,
      url: `https://www.tvmaze.com/episodes/${u.ident}`,
      name: present(u.airs) ? u.name : 'TBA',
      season: u.season,
      number: u.episode,
      type: present(u.special) ? 'significant_special' : 'regular',
      airdate: day,
      airtime: hour,
      airstamp: stamp,
      runtime: u.minutes,
      rating: { average: null },
      image: null,
      summary: null,
      _links: {
        self: { href: `https://api.tvmaze.com/episodes/${u.ident}` },
        show: { href: `https://api.tvmaze.com/shows/${t.tvmaze_id}`, name: t.title },
      },
    }
  }
  season_id(t, s) {
    return t.tvmaze_id * 10000 + s
  }
  season(t, s) {
    const units = t.units.filter((u) => u.season === s && u.day)
    return {
      id: this.season_id(t, s),
      url: `https://www.tvmaze.com/seasons/${this.season_id(t, s)}`,
      number: s,
      name: '',
      episodeOrder:
        t.units
          .map((u) => u.season === s && !present(u.special))
          .reduce((total, item) => total + Number(item), 0) || null,
      premiereDate: present(units) ? units[0].day : null,
      endDate: present(units) ? units.at(-1).day : null,
      network: null,
      webChannel: null,
      image: null,
      summary: '',
      _links: { self: { href: `https://api.tvmaze.com/seasons/${this.season_id(t, s)}` } },
    }
  }
}
export function cut(part) {
  // The words in a piece without spaces: "S.H.O.E." is one, and "Slow-Moving:" is two.
  part = translate(part.toLowerCase(), FOLD).replaceAll('&', '')
  if (present(new RegExp('^(?:' + '\\w(\\.\\w)+\\.?' + ')$', '').exec(part))) {
    return [part.replaceAll('.', '')]
  }
  return part.split(new RegExp('[^\\w]+')).filter((w) => w && w !== 'and')
}
export function near(asked, own, last) {
  // A typo or two in a longer word, and the last one may still be being typed.
  if (asked === own || (last && asked.length > 2 && own.startsWith(asked))) {
    return true
  }
  return (
    asked.length > 3 &&
    Math.abs(asked.length - own.length) <= 2 &&
    apart(asked, own) <= (asked.length < 6 ? 1 : 2)
  )
}
export function apart(a, b) {
  const row = [...range(b.length + 1)]
  for (const [i, x] of enumerate(a, 1)) {
    var before
    ;[before, row[0]] = [row[0], i]
    for (const [j, y] of enumerate(b, 1)) {
      ;[before, row[j]] = [row[j], Math.min(row[j] + 1, row[j - 1] + 1, before + (x !== y))]
    }
  }
  return row.at(-1)
}
