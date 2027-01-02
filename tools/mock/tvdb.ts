import { present, contains, by, range, enumerate, translate } from './fixtures.ts'
import { FOLD } from './catalogue.ts'
import { as_json } from './serve.ts'

const countries = {
  US: 'usa',
  GB: 'gbr',
  DK: 'dnk',
  FR: 'fra',
  JP: 'jpn',
  DE: 'deu',
  SE: 'swe',
  IL: 'isr',
  CN: 'chn',
  NO: 'nor',
  ES: 'esp',
}
const languages = {
  en: 'eng',
  da: 'dan',
  fr: 'fra',
  ja: 'jpn',
  de: 'deu',
  sv: 'swe',
  no: 'nor',
  es: 'spa',
  he: 'heb',
  zh: 'zho',
}

export class Tvdb {
  declare mock

  constructor(mock) {
    this.mock = mock
  }
  answer(r, refuse) {
    if (r.host === 'artworks.thetvdb.com') {
      return this.mock.picture(this.mock.catalogue.title(r.path.split('/').at(-1).split('.')[0]))
    }
    if (present(refuse)) return as_json({}, 403)
    if (r.method !== 'GET' || r.header('Authorization')) return as_json({}, 400)
    const shows = this.mock.catalogue.known.filter((t) => t.kind === 'show')
    const remote = /^\/v4\/search\/remoteid\/((?:tt)?\d{1,10})$/.exec(r.path)
    if (remote) {
      const data = shows.filter((t) => this.ids(t).some((id) => id.id === remote[1])).map((t) => ({ series: { id: t.tvdb_id } }))
      return as_json({ status: 'success', data })
    }
    if (r.path === '/v4/search' && r.arg('type') === 'series') {
      const hits = this.search(r.arg('query')).map(([, t]) => t)
      const data = hits.slice(0, 20).map((t) => ({
        tvdb_id: String(t.tvdb_id),
        remote_ids: this.ids(t),
        name: t.title,
        country: countries[t.country],
        year: t.premiered?.slice(0, 4),
        overview: t.about,
        image_url: this.image(t),
      }))
      return as_json({ status: 'success', data })
    }
    const match = /^\/v4\/series\/(\d+)\/(extended|episodes\/official\/eng)$/.exec(r.path)
    if (!match) return null
    const t = shows.find((t) => String(t.tvdb_id) === match[1])
    if (!t) return as_json({}, 404)
    if (match[2] === 'extended') return as_json({ status: 'success', data: this.show(t) })
    const page = Number(r.arg('page'))
    const size = 100
    let special = 0
    const all = t.units.map((u) => ({
      id: u.ident,
      seriesId: t.tvdb_id,
      name: u.airs ? u.name : 'TBA',
      seasonNumber: u.special ? 0 : u.season,
      number: u.special ? ++special : u.episode,
      absoluteNumber: t.anime ? u.absolute : undefined,
      aired: u.day || undefined,
      runtime: u.minutes,
    }))
    const next = (page + 1) * size < all.length ? r.path + '?page=' + (page + 1) : null
    return as_json({
      status: 'success',
      data: { episodes: all.slice(page * size, (page + 1) * size) },
      links: { total_items: all.length, next },
    })
  }
  ids(t) {
    return [
      { id: String(t.tmdb_id), sourceName: 'TheMovieDB.com' },
      { id: t.imdb_id, sourceName: 'IMDB' },
    ].filter((x) => x.id)
  }
  image(t) {
    return this.mock.has_picture(t) ? `https://artworks.thetvdb.com/banners/posters/${t.key}.jpg` : null
  }
  show(t) {
    return {
      id: t.tvdb_id,
      remoteIds: this.ids(t),
      name: t.title,
      originalLanguage: languages[t.language],
      originalCountry: countries[t.country],
      firstAired: t.premiered,
      averageRuntime: t.minutes,
      genres: [...t.genres, ...(t.type === 'Animation' ? ['Animation'] : [])].map((name) => ({ name })),
      overview: t.about,
      status: { name: t.status === 'Ended' ? 'Ended' : 'Continuing' },
      translations: { nameTranslations: t.english ? [{ name: t.english }] : [] },
      aliases: [t.original, t.romaji, ...t.aliases.map(([, title]) => title)].filter(Boolean).map((name) => ({ name })),
      image: this.image(t),
    }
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
