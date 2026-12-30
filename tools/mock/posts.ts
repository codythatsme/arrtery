import { createHash } from 'node:crypto'
import {
  present,
  countOf,
  compare,
  range,
  enumerate,
  integer,
  trimChars,
  translate,
  Random,
} from './fixtures.ts'
import * as upload from './upload.ts'
import * as video from './video.ts'
import { DAY } from './catalogue.ts'

// What has been posted: release names, sizes, ages, and what is really inside each one.
//
// Groups are invented and have habits, because real ones do:
//     HARBR   tidy web copies, names every episode
//     LANTRN  discs, bigger and later
//     KITE    fast; for shows with two countings it uses the other one, without the episode's name
//     CRUMB   small x265 copies
//     MOSSY   file names inside are scrambled
//     [Tansu] anime, counted from the first episode ever, with a checksum in the name
export const GB = 1000000000
export const RATE = {
  '2160,BluRay': 26,
  '2160,WEB-DL': 9.5,
  '1080,BluRay': 8.5,
  '1080,WEB-DL': 3.1,
  '1080,WEBRip': 1.3,
  '720,WEB-DL': 1.4,
  '720,HDTV': 1.2,
  '720,WEBRip': 0.6,
  '480,HDTV': 0.5,
  '480,CAM': 0.7,
}
export const TONGUE = {
  da: 'DANISH',
  fr: 'FRENCH',
  ja: 'JAPANESE',
  de: 'GERMAN',
  sv: 'SWEDISH',
  no: 'NORWEGIAN',
  es: 'SPANISH',
}
export const TROUBLES = ['dead', 'damaged', 'locked', 'slow', 'fake']
export class Post {
  declare name
  declare title
  declare units
  declare height
  declare source
  declare group
  declare posted
  declare password
  declare pack
  declare sites
  declare id
  declare bytes
  declare grabs
  declare parts
  declare seeds
  declare trouble
  declare tells: string
  declare box: string
  declare whole: boolean
  declare harm: Harm
  declare _files

  constructor(
    name,
    title,
    units,
    height,
    source,
    group,
    posted,
    {
      bytes = null,
      seed = '',
      files = null,
      password = '',
      pack = null,
      sites = ['newznab', 'newznab2', 'tide', 'quay'],
    } = {},
  ) {
    ;[this.name, this.title, this.units, this.height, this.source, this.group] = [
      name,
      title,
      units,
      height,
      source,
      group,
    ]
    ;[this.posted, this.password, this.pack, this.sites] = [posted, password, pack, sites]
    this.id = createHash('sha1')
      .update(Buffer.from([name, title.key, seed].join('|')))
      .digest('hex')
      .slice(0, 20)
    const luck = new Random(this.id)
    const minutes =
      units.map((u) => u.minutes).reduce((total, item) => total + Number(item), 0) || title.minutes
    this.bytes =
      bytes || integer(((RATE[[height, source].join(',')] * GB * minutes) / 60) * luck.uniform(0.88, 1.12))
    this.grabs = luck.randint(3, 900)
    this.parts = luck.randint(30, 90)
    this.seeds = new Random('seeds' + this.id).randint(4, 300)
    this.trouble = null
    this.tells = 'nzb'
    this.box = ''
    this.whole = false
    this.harm = new Harm()
    this._files = files
  }
  files() {
    // [(name, bytes)]: what is left when it has been unpacked.
    if (this._files != null) {
      return this._files.map(([n, b]) => [n, Buffer.isBuffer(b) ? b : Buffer.from(b)])
    }
    if (this.trouble === 'fake') {
      return [
        [
          this.name + '.mkv',
          video.matroska(this.id, 1.5, this.height, undefined, undefined, 'visit example.com'),
        ],
        ['READ ME FIRST.txt', Buffer.from('To watch this film, open the player.\n', 'latin1')],
      ]
    }
    const out = []
    const sound = [this.title.language]
    if (this.title.language !== 'en' && this.height === 2160) {
      sound.push('en')
    }
    const captions = ['LANTRN', '[Tansu]'].includes(this.group) ? ['en'] : []
    const groups =
      this.title.kind === 'show' && this.title.pairs
        ? range(0, this.units.length, 2).map((i) => this.units.slice(i, i + 2))
        : this.units.map((u) => [u])
    for (const [i, units] of enumerate(groups)) {
      let name = groups.length === 1 ? this.name : this.each(units)
      if (this.group === 'MOSSY') {
        name = createHash('md5')
          .update(Buffer.from(this.id + String(i)))
          .digest('hex')
      }
      out.push([
        name + '.mkv',
        video.matroska(
          this.id + String(i),
          units.map((u) => u.minutes).reduce((total, item) => total + Number(item), 0),
          this.height,
          sound,
          captions,
          name,
        ),
      ])
    }
    if (['HARBR', 'LANTRN'].includes(this.group)) {
      out.push([
        this.name.toLowerCase() + '.nfo',
        Buffer.from(`${this.name}\n\nposted by nobody, for nobody\n`),
      ])
    }
    if (this.group === 'LANTRN' && this.title.kind === 'film') {
      out.push([
        `Sample/sample-${this.name.toLowerCase()}.mkv`,
        video.matroska(this.id + 'sample', 1, this.height, sound, [], 'sample', 60000),
      ])
    }
    return out
  }
  sizes(files = null) {
    // How long each video is on disk: together they are what the post says. A clip that only claims to be the film stays
    //         as short as it is, and so does a sample. `files`: for whoever has made them already.
    const videos = (files || this.files())
      .filter(([n, data]) => n.endsWith('.mkv') && !n.startsWith('Sample/'))
      .map(([n, data]) => n)
    return this.trouble === 'fake' || this._files != null
      ? {}
      : Object.fromEntries(videos.map((n) => [n, Math.floor(this.bytes / videos.length)]))
  }
  each(units) {
    // The name of one file inside a season pack.
    if (this.pack == null) {
      return this.name
    }
    return this.pack(units)
  }
  upload() {
    // What lies on the news servers.
    return upload.UPLOADS.of(this)
  }
  nzb() {
    return this.upload().nzb()
  }
  about(now) {
    return {
      id: this.id,
      name: this.name,
      title: this.title.key,
      units: this.units.map((u) => u.key),
      resolution: this.height,
      source: this.source,
      group: this.group,
      bytes: this.bytes,
      posted: integer(this.posted),
      out: this.posted <= now,
      trouble: this.trouble,
      password: this.password,
      tells: this.tells,
      seeds: this.seeds,
      sites: [...this.sites],
      whole: this.whole,
      harm: this.harm.about(),
    }
  }
}
export class Harm {
  declare lacks: Record<string, any>
  declare spoilt: Record<string, any>
  declare gone_after
  declare young: number
  declare refused

  // What is wrong with single articles, for whoever fetches them one by one. An article is (file, part), counted from 1.
  constructor() {
    this.lacks = {}
    this.spoilt = {}
    this.gone_after = null
    this.young = 0
    this.refused = null
  }
  about() {
    return {
      lacks: Object.fromEntries(Object.entries(this.lacks).map(([k, v]) => [k, countOf(v)])),
      spoilt: Object.fromEntries(Object.entries(this.spoilt).map(([k, v]) => [k, countOf(v)])),
      gone_after: this.gone_after,
      young: this.young,
      refused: this.refused,
    }
  }
}
export const SCENE = {
  ø: 'oe',
  ö: 'o',
  å: 'aa',
  ä: 'ae',
  ü: 'ue',
  é: 'e',
  è: 'e',
  ñ: 'n',
  æ: 'ae',
  ß: 'ss',
  Ø: 'Oe',
  Ö: 'O',
  Å: 'Aa',
  Ä: 'Ae',
  Ü: 'Ue',
  "'": null,
  '’': null,
  ',': null,
  ':': null,
  '!': null,
  '?': null,
}
export function dotted(text) {
  text = translate(text.replaceAll('&', 'and'), SCENE)
  return trimChars(
    text.replace(new RegExp('[\\s_/]+', 'g'), '.').replace(new RegExp('\\.+', 'g'), '.'),
    '.',
    's',
  )
}
export function make(catalogue) {
  const out = []
  for (const f of catalogue.films) {
    out.push(..._film(f))
  }
  for (const s of catalogue.shows) {
    out.push(...(s.daily ? _daily(s) : _show(s)))
  }
  return out
}
export function _film(f) {
  const [u, tongue] = [f.units, TONGUE[f.language] ?? '']
  let base = dotted(f.title) + `.${f.year}`
  let own = dotted(f.romaji || f.original) + `.${f.year}`
  const word = present(tongue) ? '.' + tongue : ''
  if (f.key === 'o') {
    base = own = 'O.2014'
  }
  const P = (name, h, src, grp, after, k = {}) =>
    new Post(name, f, u, h, src, grp, f.home + after * DAY, { ...k })
  const out = [
    P(base + word + '.1080p.WEB-DL.DDP5.1.H.264-HARBR', 1080, 'WEB-DL', 'HARBR', 0.1),
    P(base + word + '.720p.WEB-DL.DDP5.1.H.264-KITE', 720, 'WEB-DL', 'KITE', 0.05),
    P(own + word + '.1080p.WEBRip.x265.AAC5.1-CRUMB', 1080, 'WEBRip', 'CRUMB', 1.5),
    P(base + word + '.1080p.BluRay.DTS.x264-LANTRN', 1080, 'BluRay', 'LANTRN', 40),
  ]
  if (f.year >= 2016) {
    out.push(P(base + word + '.2160p.WEB-DL.DV.HDR.DDP5.1.Atmos.H.265-HARBR', 2160, 'WEB-DL', 'HARBR', 0.3))
  }
  if (f.year >= 2019) {
    out.push(
      P(base + word + '.2160p.UHD.BluRay.TrueHD.7.1.HEVC-LANTRN', 2160, 'BluRay', 'LANTRN', 42, {
        sites: ['newznab2', 'tide', 'quay'],
      }),
    )
  }
  // The subtitle scenarios need the original WEB-DL and its repair, with no competing WEB uploads.
  if (f.key === 'copperwing') {
    out.push(P(base + word + '.REPACK.1080p.WEB-DL.DDP5.1.H.264-HARBR', 1080, 'WEB-DL', 'HARBR', 2))
    return out
  }
  const luck = new Random(f.key + 'posts')
  if (luck.random() < 0.4) {
    out.push(P(base + word + '.REPACK.1080p.WEB-DL.DDP5.1.H.264-HARBR', 1080, 'WEB-DL', 'HARBR', 2))
  }
  if (luck.random() < 0.5) {
    out.push(
      P(base + word + '.1080p.WEB-DL.DDP5.1.H.264-HARBR', 1080, 'WEB-DL', 'HARBR', 9, {
        seed: 'again',
        sites: ['newznab2', 'tide', 'quay'],
      }),
    )
  }
  if (luck.random() < 0.4) {
    out.push(P(base + word + '.1080p.WEB.H264-MOSSY', 1080, 'WEB-DL', 'MOSSY', 0.6))
  }
  if (f.cinema < f.home && 'about' in Object(f) && ['tomorrows-bread'].includes(f.key)) {
    out.push(new Post(base + '.CAM.x264-CRUMB', f, u, 480, 'CAM', 'CRUMB', f.cinema + 2 * DAY))
  }
  return out
}
export function _show(s) {
  const [out, tongue] = [[], TONGUE[s.language] ?? '']
  const word = tongue && !present(s.anime) ? '.' + tongue : ''
  const name = dotted(s.title) + (present(s.scene_year) ? `.${s.scene_year}` : '')
  const loose = dotted(s.english || s.title)
  const seasons: Record<number, any[]> = {}
  for (const u of s.units) {
    if (u.episode && u.airs) {
      ;(seasons[u.season] ??= []).push(u)
    }
  }
  if (present(s.anime)) {
    return _anime(s)
  }
  for (const [key, all_units] of Object.entries(seasons)) {
    const season = Number(key)
    const step = present(s.pairs) ? 2 : 1
    for (const i of range(0, all_units.length, step)) {
      var units = all_units.slice(i, i + step)
      if (units.map((u) => u.airs == null).some(Boolean)) {
        continue
      }
      const up = Math.max(...units.map((u) => u.airs)) + s.minutes * 60
      const code = _code(units, (u) => [u.season, u.episode])
      const other = _code(units, (u) => u.tmdb)
      const called = units[0].name === 'Pilot' ? '' : '.' + dotted(units[0].name)
      const main = present(s.tmdb_style) ? other : code
      out.push(
        ...[
          new Post(
            `${name}.${main}${called}${word}.1080p.WEB-DL.DDP5.1.H.264-HARBR`,
            s,
            units,
            1080,
            'WEB-DL',
            'HARBR',
            up + 1200,
          ),
          new Post(`${loose}.${main}${word}.720p.HDTV.x264-KITE`, s, units, 720, 'HDTV', 'KITE', up + 420),
          new Post(
            `${name}.${code}${word}.1080p.WEBRip.x265-CRUMB`,
            s,
            units,
            1080,
            'WEBRip',
            'CRUMB',
            up + 9000,
          ),
        ],
      )
      if (s.web || s.key === 'tidewater-office') {
        out.push(
          new Post(
            `${name}.${main}${called}${word}.2160p.WEB-DL.DDP5.1.HDR.H.265-HARBR`,
            s,
            units,
            2160,
            'WEB-DL',
            'HARBR',
            up + 1500,
          ),
        )
      }
    }
    const cut = ['halves', 'by-year'].includes(s.tmdb_style)
    for (const [height, src, grp, tail, after] of [
      [1080, 'WEB-DL', 'HARBR', '1080p.WEB-DL.DDP5.1.H.264-HARBR', 0],
      [720, 'HDTV', 'KITE', '720p.HDTV.x264-KITE', 1],
      [1080, 'BluRay', 'LANTRN', '1080p.BluRay.x264-LANTRN', 60],
    ] as const) {
      const theirs = s.tmdb_style && !(cut && grp === 'LANTRN')
      const each = (units) =>
        `${name}.${_code(units, present(theirs) ? (u) => u.tmdb : (u) => [u.season, u.episode])}${word}.${tail}`
      for (const number of cut && theirs
        ? [...new Set(all_units.map((u) => u.tmdb[0]))].sort(compare)
        : [season]) {
        units = cut && theirs ? all_units.filter((u) => u.tmdb[0] === number) : all_units
        if (
          units.length > 1 &&
          s.units
            .filter((u) => u.season === season)
            .map((u) => u.airs)
            .every(Boolean)
        ) {
          out.push(
            new Post(
              `${name}.S${String(number).padStart(2, '0')}${word}.${tail}`,
              s,
              units,
              height,
              src,
              grp,
              Math.max(...units.map((u) => u.airs)) + DAY + after * DAY,
              { pack: each },
            ),
          )
        }
      }
    }
  }
  return out
}
export function _code(units, count) {
  const [s] = count(units[0])
  return (
    `S${String(s).padStart(2, '0')}` + units.map((u) => `E${String(count(u)[1]).padStart(2, '0')}`).join('')
  )
}
export function _daily(s) {
  const [out, name] = [[], dotted(s.title)]
  for (const u of s.units) {
    const up = u.airs + s.minutes * 60
    const day = u.day.replaceAll('-', '.')
    out.push(
      ...[
        new Post(
          `${name}.${day}.${dotted(u.name.split(',')[0])}.1080p.WEB.H264-KITE`,
          s,
          [u],
          1080,
          'WEB-DL',
          'KITE',
          up + 1800,
        ),
        new Post(`${name}.${day}.720p.HDTV.x264-CRUMB`, s, [u], 720, 'HDTV', 'CRUMB', up + 900),
      ],
    )
  }
  return out
}
export function _anime(s) {
  const out = []
  for (const u of s.units) {
    const up = u.airs + s.minutes * 60
    const crc = createHash('md5').update(Buffer.from(u.key)).digest('hex').slice(0, 8).toUpperCase()
    out.push(
      ...[
        new Post(
          `[Tansu] ${s.romaji} - ${String(u.absolute).padStart(2, '0')} (1080p) [${crc}]`,
          s,
          [u],
          1080,
          'WEBRip',
          '[Tansu]',
          up + 5400,
        ),
        new Post(
          `${dotted(s.title)}.${_code([u], (episode) => (s.tmdb_style === 'arcs' ? episode.tmdb : [episode.season, episode.episode]))}.1080p.WEB-DL.AAC2.0.H.264-HARBR`,
          s,
          [u],
          1080,
          'WEB-DL',
          'HARBR',
          up + 2400,
        ),
        new Post(
          `[Tansu] ${s.romaji} - ${String(u.absolute).padStart(2, '0')} (720p) [${[...crc].reverse().join('')}]`,
          s,
          [u],
          720,
          'WEBRip',
          '[Tansu]',
          up + 5000,
        ),
      ],
    )
  }
  for (const season of [...new Set(s.units.map((u) => u.season))].sort(compare)) {
    const units = s.units.filter((u) => u.season === season)
    const each = (units) => `[Tansu] ${s.romaji} - ${String(units[0].absolute).padStart(2, '0')} (BD 1080p)`
    out.push(
      new Post(
        `[Tansu] ${s.romaji} S${season} (${String(units[0].absolute).padStart(2, '0')}-${String(units.at(-1).absolute).padStart(2, '0')}) (BD 1080p) [Batch]`,
        s,
        units,
        1080,
        'BluRay',
        '[Tansu]',
        units.at(-1).airs + 90 * DAY,
        { pack: each },
      ),
    )
  }
  return out
}
