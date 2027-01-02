import { present, contains, compare, by, enumerate, integer, splitOnce, trimChars } from './fixtures.ts'
import { COUNTRIES, LANGUAGES, plain } from './catalogue.ts'
import { iso } from './clock.ts'
import { as_json } from './serve.ts'

// A mock TMDB, version 3 of its API (https://developer.themoviedb.org/reference).
//
// * Films have `title` and `release_date`; shows have `name` and `first_air_date`.
// * A missing date is "" for films and null for shows. A missing picture is null.
// * The key is ?api_key= or `Authorization: Bearer`.
// * It counts some shows differently from TheTVDB: Paper Comets is one season of 24, Orbital Janitors has its pilot among
//   the specials, The Winter Timetable has a season more, The Great Marrow Contest goes by the year, and Captain Umbrella
//   has two long seasons, and an episode group that counts from the very first.
// * It finds nothing by a name that is spelled with its accents apart, as an old disk does. (Seen on 26 December 2026.)
// * `append_to_response` takes twenty things at most, and more is an error.
// * Pictures are at https://image.tmdb.org/t/p/<size>/<file>. Every size gives the same picture here.
export const KEY = 'mock-tmdb-key'
export const GENRES = Object.fromEntries(
  enumerate(
    [
      'Action',
      'Adventure',
      'Animation',
      'Anime',
      'Children',
      'Comedy',
      'Crime',
      'Documentary',
      'Drama',
      'Family',
      'Fantasy',
      'History',
      'Mystery',
      'Nature',
      'Romance',
      'Science Fiction',
      'Science-Fiction',
      'Talk Show',
      'Thriller',
      'Western',
      'Music',
      'War',
      'Food',
    ],
    1,
  ).map(([i, n]) => [n, i]),
)
export class Tmdb {
  declare mock

  constructor(mock) {
    this.mock = mock
  }
  answer(r, refuse) {
    if (r.host === 'image.tmdb.org' || r.path.startsWith('/t/p/')) {
      const name = splitOnce(splitOnce(r.path, '/', true).at(-1), '.', true)[0]
      return this.mock.picture(this.mock.catalogue.title(name))
    }
    let bits = trimChars(r.path, '/', 's').split('/')
    if (bits[0] !== '3' || !['GET', 'HEAD'].includes(r.method)) {
      return null
    }
    if (refuse || (r.arg('api_key') !== KEY && r.header('Authorization') !== 'Bearer ' + KEY)) {
      return as_json(
        {
          status_code: 7,
          status_message: 'Invalid API key: You must be granted a valid key.',
          success: false,
        },
        401,
      )
    }
    let c
    ;[bits, c] = [bits.slice(1), this.mock.catalogue]
    if (compare(bits, ['authentication']) === 0) {
      return as_json({ success: true, status_code: 1, status_message: 'Success.' })
    }
    if (compare(bits, ['configuration']) === 0) {
      const sizes = ['w92', 'w154', 'w185', 'w342', 'w500', 'w780', 'original']
      return as_json({
        images: {
          base_url: 'http://image.tmdb.org/t/p/',
          secure_base_url: 'https://image.tmdb.org/t/p/',
          backdrop_sizes: ['w300', 'w780', 'w1280', 'original'],
          logo_sizes: ['w45', 'w500', 'original'],
          poster_sizes: sizes,
          profile_sizes: ['w45', 'w185', 'h632', 'original'],
          still_sizes: ['w92', 'w185', 'w300', 'original'],
        },
        change_keys: [],
      })
    }
    if (bits[0] === 'search' && bits.length === 2) {
      const kinds = { movie: ['film'], tv: ['show'], multi: ['film', 'show'] }[bits[1]] ?? null
      if (!present(kinds)) {
        return null
      }
      if (
        !present(plain(r.arg('query', ''))) ||
        !present(r.arg('query').normalize('NFC') === r.arg('query'))
      ) {
        return as_json({ page: 1, results: [], total_pages: 1, total_results: 0 })
      }
      let found = c
        .search(r.arg('query'))
        .filter(([, t]) => contains(kinds, t.kind))
        .map(([, t]) => t)
      const year = r.arg('year') || r.arg('primary_release_year') || r.arg('first_air_date_year')
      if (present(year)) {
        found = found.filter((t) => String(t.year) === year)
      }
      return as_json(
        this.page(
          r,
          found.map((t) => this.brief(t, bits[1] === 'multi')),
        ),
      )
    }
    if (
      ['trending', 'discover'].includes(bits[0]) ||
      [['popular'], ['now_playing'], ['on_the_air']].includes(bits.slice(1))
    ) {
      var kind = contains(bits, 'movie') ? 'film' : contains(bits, 'tv') ? 'show' : null
      return as_json(
        this.page(
          r,
          [...c.titles]
            .sort(by((t) => -t.popular, false))
            .filter((t) => [null, t.kind].includes(kind))
            .map((t) => this.brief(t, kind == null)),
        ),
      )
    }
    if (bits[0] === 'find' && bits.length === 2) {
      const [source, field] = [
        r.arg('external_source'),
        { imdb_id: 'imdb_id', tvdb_id: 'tvdb_id' }[r.arg('external_source')] ?? null,
      ]
      if (!present(source)) {
        return as_json(
          {
            success: false,
            status_code: 5,
            status_message: 'Invalid parameters: Your request parameters are incorrect.',
          },
          400,
        )
      }
      const hit = c.known.filter(
        (t) => field && String(t[field]) === bits[1] && (field === 'imdb_id' || t.kind === 'show'),
      )
      return as_json({
        movie_results: hit
          .filter((t) => t.kind === 'film')
          .map((t) => ({ ...this.brief(t), media_type: 'movie' })),
        person_results: [],
        tv_results: hit.filter((t) => t.kind === 'show').map((t) => ({ ...this.brief(t), media_type: 'tv' })),
        tv_episode_results: [],
        tv_season_results: [],
      })
    }
    if (compare(bits.slice(0, 2), ['tv', 'episode_group']) === 0 && bits.length === 3) {
      var t = c.shows.filter((t) => t.tmdb_style === 'arcs' && this.group(t) === bits[2])[0] ?? null
      if (!present(t)) {
        return as_json(
          {
            success: false,
            status_code: 34,
            status_message: 'The resource you requested could not be found.',
          },
          404,
        )
      }
      const turns = enumerate(t.units).map(([i, u]) => ({ ...this.episode(u), order: i }))
      return as_json({
        description: '',
        episode_count: turns.length,
        group_count: 1,
        groups: [{ id: 'part' + this.group(t), name: 'Season 1', order: 1, episodes: turns, locked: false }],
        id: this.group(t),
        name: 'Absolute',
        network: null,
        type: 2,
      })
    }
    if (['movie', 'tv'].includes(bits[0]) && bits.length >= 2) {
      kind = bits[0] === 'movie' ? 'film' : 'show'
      t = c.known.filter((t) => t.kind === kind && String(t.tmdb_id) === bits[1])[0] ?? null
      const out = t && (bits.length === 2 ? this.whole(t) : this.more(t, bits.slice(2)))
      if (!present(out)) {
        return as_json(
          {
            success: false,
            status_code: 34,
            status_message: 'The resource you requested could not be found.',
          },
          404,
        )
      }
      const extras = (r.arg('append_to_response') || '').split(',').filter((e) => present(e))
      if (extras.length > 20) {
        return as_json(
          {
            success: false,
            status_code: 27,
            status_message: 'Too many append to response objects: The maximum number of remote calls is 20.',
          },
          400,
        )
      }
      for (const extra of extras) {
        const part = this.more(t, extra.split('/'))
        if (present(part)) {
          out[extra] = Object.fromEntries(Object.entries(part).filter(([k, v]) => k !== 'id'))
        }
      }
      return as_json(out)
    }
    return null
  }
  page(r, found) {
    const page = Math.max(1, r.number('page', 1))
    return {
      page,
      results: found.slice((page - 1) * 20, page * 20),
      total_pages: Math.max(1, Math.floor((found.length + 19) / 20)),
      total_results: found.length,
    }
  }
  poster(t) {
    return present(this.mock.has_picture(t)) ? `/${t.key}.jpg` : null
  }
  brief(t, say = false) {
    const out: Record<string, any> = {
      adult: false,
      backdrop_path: null,
      genre_ids: t.genres.map((g) => GENRES[g]),
      id: t.tmdb_id,
      original_language: t.language,
      overview: t.about,
      popularity: t.popular,
      poster_path: this.poster(t),
      vote_average: t.rating,
      vote_count: t.votes,
    }
    if (t.kind === 'film') {
      Object.assign(out, {
        title: t.title,
        original_title: t.original,
        release_date: this.mock.day(t.cinema),
        video: false,
      })
    } else {
      Object.assign(out, {
        name: t.abroad || t.english || t.title,
        original_name: t.original,
        first_air_date: t.premiered,
        origin_country: [t.country],
      })
    }
    if (present(say)) {
      out.media_type = t.kind === 'film' ? 'movie' : 'tv'
    }
    return out
  }
  whole(t) {
    const out = this.brief(t)
    delete out.genre_ids
    Object.assign(out, {
      genres: t.genres.map((g) => ({ id: GENRES[g], name: g })),
      homepage: '',
      tagline: '',
      production_companies: [],
      production_countries: [{ iso_3166_1: t.country, name: COUNTRIES[t.country][0] }],
      spoken_languages: [
        { english_name: LANGUAGES[t.language], iso_639_1: t.language, name: LANGUAGES[t.language] },
      ],
      origin_country: [t.country],
    })
    if (t.kind === 'film') {
      Object.assign(out, {
        belongs_to_collection: null,
        budget: 0,
        imdb_id: t.imdb_id,
        revenue: 0,
        runtime: t.minutes,
        status: t.cinema <= this.mock.now() ? 'Released' : 'Post Production',
      })
      return out
    }
    const [now, aired] = [this.mock.now(), t.units.filter((u) => u.airs && !present(u.special))]
    const [last, coming] = [aired.filter((u) => u.airs <= now), aired.filter((u) => u.airs > now)]
    Object.assign(out, {
      created_by: [],
      episode_run_time: [t.minutes],
      in_production: t.status === 'Running',
      languages: [t.language],
      last_air_date: present(last) ? last.at(-1).day : null,
      last_episode_to_air: present(last) ? this.episode(last.at(-1)) : null,
      next_episode_to_air: present(coming) ? this.episode(coming[0]) : null,
      networks: [{ id: 1, logo_path: null, name: t.network || t.web, origin_country: t.country }],
      number_of_episodes: t.units
        .filter((u) => present(u.tmdb[0]))
        .map((u) => 1)
        .reduce((total, item) => total + Number(item), 0),
      status: t.status === 'Ended' ? 'Ended' : 'Returning Series',
      type: { Documentary: 'Documentary', 'Talk Show': 'Talk Show' }[t.type] ?? 'Scripted',
      seasons: [],
    })
    for (const s of [...new Set<number>(t.units.map((u) => u.tmdb[0]))].sort(compare)) {
      const units = t.units.filter((u) => u.tmdb[0] === s)
      out.seasons.push({
        air_date: units.filter((u) => present(u.day)).map((u) => u.day)[0] ?? null,
        episode_count: units.length,
        id: t.tmdb_id * 100 + s,
        name: present(s) ? `Season ${s}` : 'Specials',
        overview: '',
        poster_path: this.poster(t),
        season_number: s,
        vote_average: 0,
      })
    }
    out.number_of_seasons = out.seasons
      .filter((s) => present(s.season_number))
      .map((s) => 1)
      .reduce((total, item) => total + Number(item), 0)
    return out
  }
  episode(u) {
    return {
      air_date: u.day || null,
      episode_number: u.tmdb[1],
      episode_type: 'standard',
      id: u.ident,
      name: u.name,
      overview: '',
      production_code: '',
      runtime: present(u.day) ? u.minutes : null,
      season_number: u.tmdb[0],
      show_id: u.title.tmdb_id,
      still_path: null,
      vote_average: 0,
      vote_count: 0,
    }
  }
  group(t) {
    // The name of the one way of counting that somebody made for it.
    return `9f00${t.tmdb_id.toString(16).padStart(20, '0')}`
  }
  more(t, bits) {
    // The answers below /movie/<id> and /tv/<id>.
    const what = bits[0]
    if (what === 'alternative_titles') {
      const names = t.aliases.map((a) => ({ iso_3166_1: a[0], title: a[1], type: '' }))
      if (present(t.romaji)) {
        names.push({ iso_3166_1: t.country, title: t.romaji, type: 'romanization' })
      }
      return { id: t.tmdb_id, [t.kind === 'film' ? 'titles' : 'results']: names }
    }
    if (what === 'external_ids') {
      return {
        id: t.tmdb_id,
        imdb_id: t.imdb_id,
        wikidata_id: null,
        facebook_id: null,
        instagram_id: null,
        twitter_id: null,
        ...(t.kind === 'film'
          ? {}
          : { tvdb_id: t.tvdb_id, tvrage_id: null, freebase_id: null, freebase_mid: null }),
      }
    }
    if (what === 'images') {
      const path = this.poster(t)
      return {
        id: t.tmdb_id,
        backdrops: [],
        logos: [],
        posters: present(path)
          ? [
              {
                aspect_ratio: 0.667,
                height: 750,
                iso_639_1: 'en',
                file_path: path,
                vote_average: 5.3,
                vote_count: 3,
                width: 500,
              },
            ]
          : [],
      }
    }
    if (what === 'translations') {
      const own = [
        ...[['en', 'US', t.english || t.title]],
        ...(t.language !== 'en' ? [[t.language, t.country, t.original]] : []),
      ]
      return {
        id: t.tmdb_id,
        translations: own.map(([l, c, n]) => ({
          iso_3166_1: c,
          iso_639_1: l,
          name: LANGUAGES[l],
          english_name: LANGUAGES[l],
          data: { [t.kind === 'film' ? 'title' : 'name']: n, overview: t.about },
        })),
      }
    }
    if (what === 'release_dates' && t.kind === 'film') {
      const at = (moment, kind, note = '') => {
        return {
          certification: '',
          descriptors: [],
          iso_639_1: '',
          note,
          release_date: iso(Math.floor(moment / 86400) * 86400, '%Y-%m-%dT%H:%M:%S.000Z'),
          type: kind,
        }
      }
      const home = [
        at(t.cinema - 20 * 86400, 1, 'Harbour Film Festival'),
        at(t.cinema, 3),
        at(t.home, 4),
        at(t.home + 40 * 86400, 5),
      ]
      return {
        id: t.tmdb_id,
        results: [
          ...[{ iso_3166_1: t.country, release_dates: home }],
          ...(t.country !== 'US'
            ? [{ iso_3166_1: 'US', release_dates: [at(t.home + 10 * 86400, 4)] }]
            : [{ iso_3166_1: 'GB', release_dates: [at(t.cinema + 7 * 86400, 3)] }]),
        ],
      }
    }
    if (what === 'episode_groups' && t.kind === 'show') {
      const one =
        t.tmdb_style === 'arcs'
          ? [
              {
                description: '',
                episode_count: t.units.length,
                group_count: 1,
                id: this.group(t),
                name: 'Absolute',
                network: null,
                type: 2,
              },
            ]
          : []
      return { id: t.tmdb_id, results: one }
    }
    if (what === 'season' && t.kind === 'show' && [2, 4].includes(bits.length) && /^\d+$/.test(bits[1])) {
      const units = t.units.filter((u) => u.tmdb[0] === integer(bits[1]))
      if (bits.length === 4) {
        return (
          units
            .filter((u) => bits[2] === 'episode' && String(u.tmdb[1]) === bits[3])
            .map((u) => this.episode(u))[0] ?? null
        )
      }
      return (
        units && {
          _id: `mock${t.tmdb_id * 100 + integer(bits[1])}`,
          air_date: units[0].day || null,
          episodes: units.map((u) => ({ ...this.episode(u), crew: [], guest_stars: [] })),
          name: `Season ${bits[1]}`,
          overview: '',
          id: t.tmdb_id * 100 + integer(bits[1]),
          poster_path: this.poster(t),
          season_number: integer(bits[1]),
          vote_average: 0,
        }
      )
    }
    if (what === 'credits') {
      return {
        id: t.tmdb_id,
        cast: enumerate(t.cast).map(([i, n]) => ({
          id: 1000 + i,
          name: n,
          original_name: n,
          character: '',
          order: i,
          profile_path: null,
        })),
        crew: [],
      }
    }
    return null
  }
}
