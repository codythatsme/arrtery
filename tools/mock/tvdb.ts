import { present, contains, by, range, enumerate, translate, localTime } from './fixtures.ts'
import { FOLD } from './catalogue.ts'
import { iso } from './clock.ts'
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

// Skyhook v2 returns summaries for searches and the complete aired order for one TVDB ID.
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
    const shows = this.mock.catalogue.known.filter((t) => t.kind === 'show')
    if (r.path.replace(/\/$/, '') === '/v2/tvdb/search' && r.arg('language') === 'eng') {
      const term = r.arg('term', '')
      const external = /^(imdb|tmdb):(.+)$/.exec(term)
      const hits = external
        ? shows.filter((t) => String(t[external[1] + '_id']) === external[2])
        : this.search(term).map(([, t]) => t)
      return as_json(hits.slice(0, 20).map((t) => this.show(t)))
    }
    const match = /^\/v2\/tvdb\/shows\/eng\/(\d+)\/official$/.exec(r.path)
    if (!match) return null
    const t = shows.find((t) => String(t.tvdb_id) === match[1])
    if (!t) return as_json({}, 404)
    let special = 0
    return as_json({
      ...this.show(t),
      episodes: t.units.map((u) => ({
        tvdbId: u.ident,
        tvdbShowId: t.tvdb_id,
        title: u.airs ? u.name : 'TBA',
        seasonNumber: u.special ? 0 : u.season,
        episodeNumber: u.special ? ++special : u.episode,
        absoluteEpisodeNumber: t.anime ? u.absolute : undefined,
        airDate: u.day || undefined,
        airDateUtc: u.airs && !t.web ? iso(u.airs) : undefined,
        runtime: u.minutes,
      })),
    })
  }
  show(t) {
    const first = t.units.find((u) => u.airs)
    const time = first && !t.web ? localTime(first.airs, t.zone).time.split(':').map(Number) : null
    return {
      tvdbId: t.tvdb_id,
      tmdbId: t.tmdb_id,
      imdbId: t.imdb_id,
      tvMazeId: t.tvmaze_id,
      title: t.title,
      originalTitle: t.original,
      originalLanguage: languages[t.language],
      originalCountry: countries[t.country],
      firstAired: t.premiered,
      timeOfDay: time && { hours: time[0], minutes: time[1] },
      runtime: t.minutes,
      genres: [...t.genres, ...(t.type === 'Animation' ? ['Animation'] : [])],
      overview: t.about,
      status: t.status === 'Ended' ? 'Ended' : 'Continuing',
      translations: t.english ? [{ title: t.english }] : [],
      alternativeTitles: [t.romaji, ...t.aliases.map(([, title]) => title)]
        .filter(Boolean)
        .map((title) => ({ title })),
      images: this.mock.has_picture(t)
        ? [
            {
              coverType: 'Poster',
              url: `https://artworks.thetvdb.com/banners/posters/${t.key}.jpg`,
            },
          ]
        : [],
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
