import { createHash } from 'node:crypto'
import {
  present,
  orElse,
  contains,
  compare,
  by,
  enumerate,
  integer,
  trimChars,
  queryString,
} from './fixtures.ts'
import { iso } from './clock.ts'
import * as video from './video.ts'
import { Reply, as_json } from './serve.ts'
import { plain } from './catalogue.ts'

// A mock OpenSubtitles.com REST API (https://opensubtitles.stoplight.io/docs/opensubtitles-api).
//
// * Every request needs `Api-Key` and a `User-Agent`.
// * A search whose parameters are not in alphabetical order, in small letters, without leading zeros and without
//   what is the default anyway is answered with a redirect to the tidy address. Send it tidy, or follow it.
// * Machine translations are left out unless asked for; those by "AI" are there unless asked not to be.
// * `moviehash_match` is only there when a hash was sent. Matches come first.
// * Downloading counts when the link is made, not when the file is fetched. Over the quota it is 406.
// * Downloading needs a login. Some keys let people download a few without one; its own pages disagree about it, so
//   here that is a switch: `./dev mock limits service=opensubtitles anonymous=1`.
// * A login gives a token, good for 24 hours, and the host to use from then on: another one for who pays, which is a
//   switch here (`vip=1`).
// * On /download almost everything is a 406: a used up quota, a wrong file_id, and a token that is no good any more.
// * What people upload is often no good. `/mock/subtitles` makes any of them so: see SPOILT.
export const [KEY, USER, PASSWORD] = ['mock-opensubtitles-key', 'rowanhale', 'mock-password']
export const TOKEN = 'fakes.opensubtitles.token'
export const DEFAULTS = {
  ai_translated: 'include',
  machine_translated: 'exclude',
  hearing_impaired: 'include',
  foreign_parts_only: 'include',
  trusted_sources: 'include',
  moviehash_match: 'include',
  type: 'all',
  page: '1',
}
export const QUOTA = 20
export const UNNAMED = 5
export const SPEAKS = ['en', 'es', 'de', 'fr', 'nl']
export const SPOILT = {
  missing: 'nobody has uploaded them yet',
  gone: 'they are listed, and cannot be fetched',
  tongue: 'they are in another language than they say',
  short: 'they stop after a third',
  long: 'they are for something that runs longer',
  halves: 'two halves in one file',
  empty: 'nothing but advertisements',
  page: 'a page of the site in their place',
  old: 'in a code page of Windows, with its line ends',
  adverts: 'advertisements between the lines',
}
export class OpenSubtitles {
  declare mock
  declare left
  declare used: number
  declare renews
  declare links: Record<string, any>
  declare tokens: Record<string, any>
  declare vip: boolean
  declare anonymous: boolean
  declare unnamed: number
  declare spoilt: Record<string, any>

  constructor(mock) {
    this.mock = mock
    ;[this.left, this.used, this.renews] = [QUOTA, 0, mock.now() + 86400]
    this.links = {}
    ;[this.tokens, this.vip] = [{}, false]
    ;[this.anonymous, this.unnamed] = [false, 0]
    this.spoilt = {}
  }
  async prepare(r) {
    // Whoever sends a print looks through those of all videos, and the first time they have to be made.
    if (trimChars(r.path, '/', 'r').endsWith('/subtitles') && r.arg('moviehash')) {
      let slice = performance.now()
      for (const p of [...this.mock.posts]) {
        if (performance.now() - slice > 10) {
          await new Promise((done) => setImmediate(done))
          slice = performance.now()
        }
        this.mock.hashes(p)
      }
    }
  }
  answer(r, refuse) {
    let path = trimChars(r.path, '/', 'r')
    if (path.startsWith('/download/')) {
      const link = this.links[path.split('/')[2]] ?? null
      if (!present(link) || link[1] < this.mock.now() - 3 * 3600) {
        return new Reply(410, 'The download link has expired')
      }
      return new Reply(200, link[0], 'application/octet-stream')
    }
    if (!path.startsWith('/api/v1/')) {
      return null
    }
    path = path.slice('/api/v1'.length)
    if (!present(r.header('User-Agent'))) {
      return as_json({ errors: ['User-Agent header is wrong'], status: 403 }, 403)
    }
    if (refuse || r.header('Api-Key') !== KEY) {
      return as_json({ message: 'You cannot consume this service' }, 403)
    }
    if (this.mock.now() > this.renews) {
      ;[this.left, this.used, this.renews, this.unnamed] = [QUOTA, 0, this.mock.now() + 86400, 0]
    }
    const about = {
      allowed_translations: 1,
      allowed_downloads: QUOTA,
      level: 'Sub leecher',
      user_id: 66,
      ext_installed: false,
      vip: false,
    }
    if (path === '/login' && r.method === 'POST') {
      const ask = orElse(r.json(), {})
      if ((ask.username ?? null) !== USER || (ask.password ?? null) !== PASSWORD) {
        return as_json({ message: 'Error, invalid username/password', status: 401 }, 401)
      }
      const token = `${TOKEN}.${Object.keys(this.tokens).length + 1}`
      this.tokens[token] = this.mock.now()
      return as_json({
        user: { ...about, vip: this.vip },
        base_url: present(this.vip) ? 'vip-api.opensubtitles.com' : 'api.opensubtitles.com',
        token,
        status: 200,
      })
    }
    const shown = r.header('Authorization')
    const signed_in = shown.startsWith('Bearer ')
      ? (this.tokens[shown.slice('Bearer '.length)] ?? 0) > this.mock.now() - 86400
      : false
    if (path === '/logout') {
      return as_json({ message: 'token successfully destroyed', status: 200 })
    }
    if (path === '/infos/user') {
      return present(signed_in)
        ? as_json({ data: { ...about, downloads_count: this.used, remaining_downloads: this.left } })
        : as_json({ message: 'invalid token' }, 401)
    }
    if (path === '/infos/languages') {
      return as_json({
        data: [
          ['en', 'English'],
          ['es', 'Spanish'],
          ['de', 'German'],
          ['fr', 'French'],
          ['nl', 'Dutch'],
        ].map(([c, n]) => ({ language_code: c, language_name: n })),
      })
    }
    if (path === '/infos/formats') {
      return as_json({ data: { output_formats: ['srt', 'sub', 'mpl', 'webvtt', 'dfxp', 'txt'] } })
    }
    if (path === '/subtitles') {
      const tidy = [
        ...r.query
          .filter(([k, v]) => v.toLowerCase() !== (DEFAULTS[k.toLowerCase()] ?? null))
          .map(([k, v]) => [k.toLowerCase(), this.tidy(k.toLowerCase(), v)]),
      ].sort(compare)
      if (compare(tidy, r.query) !== 0 || contains(r.raw_query, '%20')) {
        return new Reply(301, '', undefined, [
          [
            'Location',
            `${r.base}${present(r.host) ? '/at/' + r.host : '/opensubtitles'}/api/v1/subtitles?${queryString(tidy)}`,
          ],
        ])
      }
      return this.search(r)
    }
    if (path === '/download' && r.method === 'POST') {
      return this.download(r, signed_in)
    }
    return null
  }
  tidy(k, v) {
    if (['imdb_id', 'parent_imdb_id', 'tmdb_id', 'parent_tmdb_id'].includes(k)) {
      v = trimChars(trimChars(v.toLowerCase(), 't', 'l'), '0', 'l')
    }
    if (k === 'languages') {
      v = [...v.split(',')].sort(compare).join(',')
    }
    return v.toLowerCase()
  }
  subtitles(unit, hidden = false) {
    // Everything there is for one unit: [(id, language, post or None, traits)]. Always the same, but for those that are `missing`.
    const posts = this.mock.posts.filter(
      (p) => contains(p.units, unit) && p.units.length <= 2 && p.posted <= this.mock.now(),
    )
    const out = []
    for (const [n, lang] of enumerate(SPEAKS)) {
      if (lang === unit.title.language || (lang === 'nl' && unit.title.kind === 'show')) {
        continue
      }
      for (const [m, p] of enumerate(lang === 'en' ? posts.slice(0, 3) : posts.slice(0, 1))) {
        out.push([this.number(unit, n, m), lang, p, {}])
      }
    }
    if (present(posts)) {
      out.push([this.number(unit, 8, 0), 'en', posts[0], { hearing_impaired: true }])
      out.push([this.number(unit, 8, 1), 'en', null, { ai_translated: true }])
      out.push([this.number(unit, 8, 3), 'en', null, { machine_translated: true }])
      if (unit.title.language === 'en') {
        out.push([this.number(unit, 8, 2), 'en', posts.at(-1), { foreign_parts_only: true }])
        out.push(...enumerate(posts.slice(0, 1)).map(([m, p]) => [this.number(unit, 9, m), 'en', p, {}]))
      }
    }
    return out.filter((s) => hidden || (this.spoilt[s[0]] ?? null) !== 'missing')
  }
  everything(title = null, unit = null, language = null) {
    // For the control endpoints: also those that nobody can find just now.
    return this.mock.catalogue.titles.flatMap((t) =>
      t.units
        .filter((u) => [null, t.key].includes(title) && [null, u.key].includes(unit))
        .flatMap((u) =>
          this.subtitles(u, true)
            .filter((s) => [null, s[1]].includes(language))
            .map((s) => [u, s]),
        ),
    )
  }
  words(unit, s) {
    // What is in the file, as bytes.
    let [number, lang, , traits] = s
    const [how, minutes] = [this.spoilt[number] ?? null, unit.minutes]
    if (how === 'page') {
      return Buffer.from('<!DOCTYPE html><title>Too many requests</title> 1 --> 2', 'latin1')
    }
    if (how === 'tongue') {
      lang = lang !== 'es' ? 'es' : 'de'
    }
    if (present(traits.foreign_parts_only ?? null)) {
      return Buffer.from(video.srt(minutes, lang, undefined, 3))
    }
    let text = video.srt(
      how === 'long' ? minutes * 2 : how === 'short' ? Math.max(1, Math.floor(minutes / 3)) : minutes,
      lang,
      present(traits.hearing_impaired ?? null),
    )
    if (how === 'halves') {
      const half = video.srt(Math.max(2, Math.floor(minutes / 2)), lang)
      text = half + '\n' + half
    }
    if (how === 'empty') {
      text =
        '1\n00:00:05,000 --> 00:00:09,000\nAdvertise your product or brand here\ncontact www.example-subs.org today\n'
    }
    if (how === 'adverts') {
      text =
        '0\n00:00:01,000 --> 00:00:09,000\nWatch any video online with Example-SUBS\nFree Browser extension: www.example-subs.org\n\n' +
        text
    }
    text += `\n9999\n${'00:00:00,500 --> 00:00:00,900'}\nSupport us and become VIP member\nto remove all ads from www.OpenSubtitles.com\n`
    return how === 'old' ? Buffer.from(text.replaceAll('\n', '\r\n')) : Buffer.from(text)
  }
  number(unit, n, m) {
    return unit.ident * 100 + n * 10 + m
  }
  search(r) {
    let [a, found] = [r.arg.bind(r), []]
    const languages = (a('languages') || '').split(',').filter((x) => x && x !== 'all')
    for (const t of this.mock.catalogue.titles) {
      for (const u of t.units) {
        if (t.kind === 'film') {
          if (a('parent_imdb_id') || a('parent_tmdb_id') || a('season_number')) {
            continue
          }
          var ours = a('imdb_id') === t.imdb_id.slice(2) || a('tmdb_id') === String(t.tmdb_id)
        } else {
          ours =
            (a('parent_imdb_id') === t.imdb_id.slice(2) || a('parent_tmdb_id') === String(t.tmdb_id)) &&
            String(u.tmdb[0]) === a('season_number', String(u.tmdb[0])) &&
            String(u.tmdb[1]) === a('episode_number', String(u.tmdb[1]))
          ours = ours || a('tmdb_id') === String(u.ident)
        }
        if (
          !present(ours) &&
          a('query') &&
          !['imdb_id', 'tmdb_id', 'parent_imdb_id', 'parent_tmdb_id'].map((k) => a(k)).some(Boolean)
        ) {
          var words = plain(a('query').replaceAll('.', ' ')).trim().split(/\s+/).filter(Boolean)
          ours =
            t
              .names()
              .map((n) =>
                plain(n)
                  .trim()
                  .split(/\s+/)
                  .filter(Boolean)
                  .map((w) => contains(words, w))
                  .every(Boolean),
              )
              .some(Boolean) &&
            (t.kind === 'film' ||
              contains(words, `s${String(u.tmdb[0]).padStart(2, '0')}e${String(u.tmdb[1]).padStart(2, '0')}`))
        }
        if (ours || a('moviehash')) {
          found.push(
            ...(ours || this.hashes(u, a('moviehash'))
              ? this.subtitles(u)
                  .filter((s) => !present(languages) || contains(languages, s[1]))
                  .map((s) => [u, s, ours])
              : []),
          )
        }
      }
    }
    for (const flag of ['hearing_impaired', 'foreign_parts_only', 'ai_translated', 'machine_translated']) {
      const how = a(flag) || DEFAULTS[flag]
      if (how === 'only') {
        found = found.filter((f) => present(f[1][3][flag] ?? null))
      } else if (how === 'exclude') {
        found = found.filter((f) => !present(f[1][3][flag] ?? null))
      }
    }
    const rows = found.map(([u, s]) => this.row(u, s, a('moviehash')))
    if (present(a('moviehash'))) {
      rows.sort(by((x) => !present(x.attributes.moviehash_match), false))
    }
    const page = Math.max(1, r.number('page', 1))
    return as_json({
      total_pages: Math.floor((rows.length + 49) / 50),
      total_count: rows.length,
      per_page: 50,
      page,
      data: rows.slice((page - 1) * 50, page * 50),
    })
  }
  hashes(unit, wanted) {
    return this.mock.posts
      .filter((p) => compare(p.units, [unit]) === 0 && p.posted <= this.mock.now())
      .map((p) => contains(this.mock.hashes(p), wanted))
      .some(Boolean)
  }
  row(u, s, wanted) {
    const [number, lang, post, traits] = s
    const t = u.title
    const release = present(post) ? post.name : `${t.title} machine translation`
    const about = {
      feature_id: u.ident,
      feature_type: t.kind === 'film' ? 'Movie' : 'Episode',
      year: t.year,
      title: t.kind === 'film' ? t.title : u.name,
      imdb_id: t.kind === 'film' ? integer(t.imdb_id.slice(2)) : null,
      tmdb_id: t.kind === 'film' ? t.tmdb_id : u.ident,
      movie_name:
        t.kind === 'film'
          ? `${t.year} - ${t.title}`
          : `${t.title} - S${String(u.tmdb[0]).padStart(2, '0')}E${String(u.tmdb[1]).padStart(2, '0')}  ${u.name}`,
    }
    if (t.kind === 'show') {
      Object.assign(about, {
        season_number: u.tmdb[0],
        episode_number: u.tmdb[1],
        parent_imdb_id: integer(t.imdb_id.slice(2)),
        parent_title: t.title,
        parent_tmdb_id: t.tmdb_id,
        parent_feature_id: t.number,
      })
    }
    const attributes: Record<string, any> = {
      subtitle_id: String(number),
      language: lang,
      download_count: number % 977,
      new_download_count: number % 41,
      hearing_impaired: false,
      hd: true,
      fps: 23.976,
      votes: 0,
      ratings: 0.0,
      from_trusted: !present(traits),
      foreign_parts_only: false,
      upload_date: iso(present(post) ? post.posted + 7200 : this.mock.birth - 86400),
      ai_translated: false,
      nb_cd: 1,
      slug: String(number),
      machine_translated: false,
      release,
      comments: '',
      legacy_subtitle_id: null,
      uploader: { uploader_id: 7, name: 'harbourmaster', rank: 'Trusted member' },
      feature_details: about,
      url: `https://www.opensubtitles.com/en/subtitles/${number}`,
      related_links: [],
      files: [{ file_id: number, cd_number: 1, file_name: release + '.srt' }],
    }
    Object.assign(attributes, traits)
    if (present(wanted)) {
      attributes.moviehash_match = present(
        post && post.units.length === 1 && contains(this.mock.hashes(post), wanted),
      )
    }
    return { id: String(number), type: 'subtitle', attributes }
  }
  download(r, signed_in) {
    if (r.header('Authorization') && !present(signed_in)) {
      return as_json({ message: 'invalid token' }, 406)
    }
    if (!present(signed_in) && !present(this.anonymous)) {
      return as_json({ message: 'invalid token', status: 401 }, 401)
    }
    const ask = orElse(r.json(), {})
    const number = String(ask.file_id ?? '')
    const found =
      this.mock.catalogue.titles.flatMap((t) =>
        t.units
          .filter((u) => number.startsWith(String(u.ident)))
          .flatMap((u) =>
            this.subtitles(u)
              .filter((s) => String(s[0]) === number)
              .map((s) => [u, s]),
          ),
      )[0] ?? null
    if (!present(found)) {
      return as_json({ message: 'Invalid file_id', status: 406 }, 406)
    }
    const wait = integer(this.renews - this.mock.now())
    const words = `${String(Math.floor(wait / 3600)).padStart(2, '0')} hours and ${String(Math.floor(wait / 60) % 60).padStart(2, '0')} minutes`
    const when = { reset_time: words, reset_time_utc: iso(this.renews, '%Y-%m-%dT%H:%M:%S.000Z') }
    let [most, used, left] = present(signed_in)
      ? [QUOTA, this.used, this.left]
      : [UNNAMED, this.unnamed, UNNAMED - this.unnamed]
    if (left <= 0) {
      return as_json(
        {
          ...{
            requests: used + 1,
            remaining: -1,
            message: `You have downloaded your allowed ${most} subtitles for 24h.Your quota will be renewed in ${words} (${iso(this.renews, '%Y-%m-%d %H:%M:%S')} UTC) `,
          },
          ...when,
        },
        406,
      )
    }
    ;[used, left] = [used + 1, left - 1]
    if (present(signed_in)) {
      ;[this.left, this.used] = [left, used]
    } else {
      this.unnamed = used
    }
    const [unit, [, lang, post, _traits]] = found
    const text = this.words(unit, found[1])
    const token = createHash('sha1')
      .update(Buffer.from(`${number} ${used} ${signed_in}`))
      .digest('hex')
    const name = (present(post) ? post.name : unit.title.key) + '.' + lang + '.srt'
    this.links[token] = [
      text,
      this.mock.now() - ((this.spoilt[integer(number)] ?? null) === 'gone' ? 4 * 3600 : 0),
    ]
    return as_json({
      ...{
        link: `https://www.opensubtitles.com/download/${token}/subfile/${encodeURIComponent(name)}`,
        file_name: name,
        requests: used,
        remaining: left,
        message: `Your quota will be renewed in ${words} (${iso(this.renews, '%Y-%m-%d %H:%M:%S')} UTC) `,
      },
      ...when,
    })
  }
}
