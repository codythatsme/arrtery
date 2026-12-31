import * as fs from 'node:fs'
import * as paths from 'node:path'
import {
  present,
  orElse,
  clear,
  removeItem,
  contains,
  compare,
  by,
  range,
  counter,
  numeric,
  integer,
  roundTo,
  splitOnce,
  trimChars,
  formatFields,
  splitExt,
  isDir,
  fileSize,
  relative,
  walk,
  Random,
} from './fixtures.ts'
import { DAY, plain } from './catalogue.ts'
import * as video from './video.ts'
import { PEOPLE } from './catalogue.ts'

// What a media server has found on disk, and what is playing. Plex and Jellyfin each have one of these.
//
// It looks at real folders, and only when told to: a file nobody mentioned is not in the library.
export const VIDEO = ['.mkv', '.mp4', '.avi', '.m4v', '.webm']
export class Item {
  declare path
  declare unit
  declare number
  declare section
  declare added
  declare bytes

  // One file as the media server sees it. `unit` is None when it could not tell what it is.
  constructor(path, unit, number, section, added) {
    ;[this.path, this.unit, this.number, this.section, this.added] = [path, unit, number, section, added]
    this.bytes = fileSize(path)
  }
}
export class Section {
  declare id
  declare name
  declare kind
  declare folder
  declare theirs
  declare mark
  declare scanned: number

  // `theirs`: what the media server calls the folder. One on Windows writes `D:\Films`, and everything below it that way.
  constructor(ident, name, kind, folder, theirs) {
    ;[this.id, this.name, this.kind, this.folder, this.theirs] = [
      ident,
      name,
      kind,
      trimChars(folder, '/', 'r'),
      trimChars(theirs || folder, '/\\', 'r'),
    ]
    this.mark = contains(this.theirs, '\\') && !contains(this.theirs, '/') ? '\\' : '/'
    this.scanned = 0
  }
  seen(path) {
    // The path as the media server says it.
    return this.theirs + path.slice(this.folder.length).replaceAll('/', this.mark)
  }
  ours(path) {
    path = trimChars(path, '/\\', 'r')
    return path === this.theirs || path.startsWith(this.theirs + this.mark)
      ? this.folder + path.slice(this.theirs.length).replaceAll(this.mark, '/')
      : null
  }
}
export class Library {
  declare mock
  declare name
  declare sections: any[]
  declare items: Record<string, any>
  declare numbers: Record<string, any>
  declare count
  declare waiting: any[]
  declare delay: number
  declare playing: any[]
  declare past: any[]
  declare set_right: Record<string, any>
  declare calls: Record<string, any>
  declare playback

  constructor(mock, name) {
    ;[this.mock, this.name] = [mock, name]
    ;[this.sections, this.items] = [[], {}]
    this.numbers = {}
    this.count = counter(1001)
    this.waiting = []
    this.delay = 1.0
    ;[this.playing, this.past] = [[], []]
    this.set_right = {}
    this.calls = {}
    this.playback = counter(1)
  }
  number(what) {
    if (!contains(this.numbers, what)) {
      this.numbers[what] = this.count.next().value ?? null
    }
    return this.numbers[what]
  }
  called(title) {
    return (this.calls[title.key] ?? null) || title.english || title.title
  }
  renumber() {
    // What happens when somebody deletes a library and adds it again: every number is a new one.
    clear(this.numbers)
    for (const item of Object.values(this.items)) {
      item.number = this.number(item.path)
    }
  }
  set_section(kind, folder, theirs = null, name = null) {
    this.sections = this.sections.filter((s) => s.kind !== kind)
    this.items = Object.fromEntries(Object.entries(this.items).filter(([p, i]) => i.section.kind !== kind))
    const s = new Section(
      kind === 'film' ? 1 : 2,
      name || (kind === 'film' ? 'Films' : 'TV'),
      kind,
      folder,
      theirs,
    )
    this.sections.push(s)
    this.sections.sort(by((s) => s.id, false))
    this.look(s, s.folder)
  }
  told(section, folder = null) {
    this.waiting.push([this.mock.now() + this.delay, section, folder || section.folder])
  }
  tick() {
    const now = this.mock.now()
    const due = this.waiting.filter((w) => w[0] <= now)
    this.waiting = this.waiting.filter((w) => w[0] > now)
    for (const [, section, folder] of due) {
      this.look(section, folder)
    }
    for (const p of [...this.playing]) {
      if (p.at(now) >= p.length) {
        this.stop(p)
      }
    }
  }
  look(section, folder) {
    section.scanned = integer(this.mock.now())
    if (!isDir(section.folder)) {
      return null
    }
    const seen = new Set()
    for (const [at, , files] of walk(folder)) {
      for (const f of [...files].sort(compare)) {
        const path = paths.join(at, f)
        if (
          VIDEO.some((ext) => f.toLowerCase().endsWith(ext)) &&
          !f.startsWith('.') &&
          !contains(path.slice(section.folder.length).toLowerCase(), 'sample')
        ) {
          seen.add(path)
          if (!contains(this.items, path) || this.items[path].bytes !== fileSize(path)) {
            this.items[path] = new Item(
              path,
              this.recognise(section, path),
              this.number(path),
              section,
              integer(this.mock.now()),
            )
          }
        }
      }
    }
    for (const path of [...Object.keys(this.items)]) {
      if ((path === folder || path.startsWith(trimChars(folder, '/', 'r') + '/')) && !contains(seen, path)) {
        delete this.items[path]
      }
    }
  }
  recognise(section, path) {
    // By folder and file name, as media servers do: "Name (2021)/…", "Name (2021)/Season 01/… S01E02 …".
    const said =
      Object.entries(this.set_right)
        .filter(([p, t]) => path === p || path.startsWith(trimChars(p, '/', 'r') + '/'))
        .map(([p, t]) => t)[0] ?? null
    if (present(said)) {
      return 'units' in Object(said) ? this.unit_in(said, path) : said
    }
    let below = relative(path, section.folder)
    let top = contains(below, '/') ? below.split('/')[0] : splitExt(below)[0]
    while (
      contains(below, '/') &&
      !present(new RegExp('\\d{4}|[ .][Ss]\\d\\d|\\{|\\[', '').exec(top)) &&
      !this.mock.catalogue.titles.flatMap((t) => t.names().map((n) => plain(top) === plain(n))).some(Boolean)
    ) {
      below = splitOnce(below, '/', false)[1]
      top = contains(below, '/') ? below.split('/')[0] : splitExt(below)[0]
    }
    const year =
      new RegExp('[\\[(](\\d{4})[\\])]', '').exec(top) || new RegExp('[ .](\\d{4})(?:[ .]|$)', '').exec(top)
    let name = top
      .replace(new RegExp('^\\[\\w+\\] ', 'g'), '')
      .split(new RegExp('\\s*[\\[(]\\d{4}|\\s*\\[|\\s*\\{|[ .-]+(?:19|20)\\d\\d(?:[ .]|$)|[ .][Ss]\\d\\d'))[0]
      .replaceAll('.', ' ')
    name = plain(name.replace(new RegExp('^(.*), The$', 'g'), 'The $1'))
    let titles = this.mock.catalogue.known.filter(
      (t) =>
        t.kind === section.kind &&
        contains(
          t.names().map((v) => plain(v)),
          name,
        ),
    )
    if (present(year)) {
      titles = orElse(
        titles.filter((t) => Math.abs(t.year - integer(year[1])) <= 1),
        titles,
      )
    }
    if (!present(titles)) {
      return null
    }
    if (section.kind === 'film' && !present(year) && titles.length > 1) {
      return null
    }
    return this.unit_in(titles[0], path)
  }
  unit_in(title, path) {
    if (title.kind === 'film') {
      return title.units[0]
    }
    const file = paths.basename(path)
    let m =
      new RegExp('[Ss](\\d{1,4})[ .]?[Ee](\\d{1,4})', '').exec(file) ||
      new RegExp('\\b(\\d{1,2})x(\\d{1,3})\\b', '').exec(file)
    if (present(m)) {
      const code = [integer(m[1]), integer(m[2])]
      return (
        title.units.filter(
          (u) =>
            compare([u.season, u.episode], code) === 0 ||
            (code[0] === 0 && u.special && compare(u.tmdb, code) === 0),
        )[0] ?? null
      )
    }
    m = new RegExp('/(?:Season|Series) (\\d{1,2})/(\\d{1,3})\\b[^/]*$', '').exec(path)
    if (m && !present(new RegExp('\\d{4}[-. ]\\d\\d[-. ]\\d\\d', '').exec(file))) {
      return (
        title.units.filter((u) => compare([u.season, u.episode], [integer(m[1]), integer(m[2])]) === 0)[0] ??
        null
      )
    }
    m = new RegExp('(\\d{4})[-. ](\\d\\d)[-. ](\\d\\d)', '').exec(file)
    return title.units.filter((u) => m && u.day === m.slice(1).join('-'))[0] ?? null
  }
  item(unit) {
    return Object.values(this.items).filter((i) => i.unit === unit)[0] ?? null
  }
  play(who, unit, change) {
    const p = new Playback(this.playback.next().value ?? null, who, unit, this.mock.now())
    this.playing.push(p)
    this.change(p, change)
    return p
  }
  change(p, change) {
    const now = this.mock.now()
    if (contains(change, 'paused') && present(change.paused) !== p.paused) {
      p.start(now, p.at(now))
      p.paused = present(change.paused)
    }
    if (contains(change, 'at')) {
      p.start(now, numeric(change.at))
    }
    for (const k of [
      'player',
      'product',
      'address',
      'away',
      'delivery',
      'sound',
      'why',
      'kbps',
      'captions',
    ]) {
      if (contains(change, k)) {
        p[k] = change[k]
      }
    }
    if (present(change.finish ?? null)) {
      p.start(now, p.length)
      this.stop(p)
    }
  }
  stop(p) {
    // Only something watched nearly to the end is remembered, as Plex does by default.
    removeItem(this.playing, p)
    const now = this.mock.now()
    if (p.at(now) >= p.length * 0.9) {
      this.past.push(new Past(this.past.length + 1, p.who, p.unit, integer(now), p.player))
    }
  }
  remember(who, unit, at) {
    this.past.push(new Past(this.past.length + 1, who, unit, integer(at), 'Living Room'))
    this.past.sort(by((p) => p.at, false))
  }
}
export class Past {
  declare number
  declare who
  declare unit
  declare at
  declare player

  constructor(number, who, unit, at, player) {
    ;[this.number, this.who, this.unit, this.at, this.player] = [number, who, unit, at, player]
  }
}
export class Playback {
  declare number
  declare who
  declare unit
  declare began
  declare length
  declare since
  declare was

  paused = false
  away = false
  player = 'Living Room'
  product = 'TV App'
  address = '10.0.0.21' // check: invented
  delivery = 'direct'
  sound = 'direct'
  why = ''
  kbps = 0
  captions = ''
  constructor(number, who, unit, now) {
    ;[this.number, this.who, this.unit, this.began] = [number, who, unit, now]
    this.length = unit.minutes * 60.0
    this.start(now, 0.0)
  }
  start(now, at) {
    ;[this.since, this.was] = [now, Math.max(0.0, Math.min(at, this.length))]
  }
  at(now) {
    return present(this.paused) ? this.was : Math.min(this.length, Math.max(0.0, this.was + now - this.since))
  }
  about(now) {
    return {
      id: this.number,
      who: this.who.key,
      unit: this.unit.key,
      at: roundTo(this.at(now), 1),
      length: this.length,
      paused: this.paused,
      player: this.player,
      away: this.away,
      delivery: this.delivery,
    }
  }
}
export function shelve(mock, folder, titles, height = 1080) {
  // Put files for these titles in a folder, neatly named, as if somebody had collected them.
  const made = []
  for (const t of titles) {
    const name = (t.kind === 'show' && t.english ? t.english : t.title).replace(
      new RegExp('[\\\\/:*?"<>|]', 'g'),
      '',
    )
    const top = paths.join(folder, `${name} (${t.year})`)
    for (const u of t.units) {
      if (
        (u.airs && u.airs > mock.now()) ||
        (t.kind === 'show' && !present(u.airs)) ||
        (t.kind === 'film' && t.home > mock.now())
      ) {
        continue
      }
      if (t.kind === 'film') {
        var path = paths.join(top, `${name} (${t.year}) 1080p.mkv`)
      } else if (present(u.special)) {
        path = paths.join(
          top,
          'Specials',
          `${name} - S00E${String(u.tmdb[1]).padStart(2, '0')} - ${u.name.replaceAll(':', '')}.mkv`,
        )
      } else if (present(t.daily)) {
        path = paths.join(top, `Season ${u.season}`, `${name} - ${u.day} - ${u.name}.mkv`)
      } else {
        path = paths.join(
          top,
          `Season ${String(u.season).padStart(2, '0')}`,
          `${name} - S${String(u.season).padStart(2, '0')}E${String(u.episode).padStart(2, '0')} - ${u.name}.mkv`,
        )
      }
      fs.mkdirSync(paths.dirname(path), { recursive: true })
      {
        const f = path
        {
          fs.writeFileSync(
            f,
            video.matroska(
              'shelf' + u.key,
              u.minutes,
              height,
              [t.language],
              t.language !== 'en' ? ['en'] : [],
              u.name || t.title,
            ),
          )
        }
      }
      made.push(path)
    }
  }
  return made
}
export function lay(mock, folder, t, way, seasons = null) {
  // Files for all that has come out of one title, each named the way that is asked for.
  const made = []
  for (const u of t.units) {
    if (u.special || (u.airs && u.airs > mock.now()) || (seasons && !contains(seasons, u.season))) {
      continue
    }
    const path = paths.join(
      folder,
      formatFields(way, {
        t: t.title.replace(new RegExp('[\\\\/:*?"<>|]', 'g'), ''),
        y: t.year,
        s: u.season || 0,
        e: u.episode || 0,
        q: u.name,
        day: u.day,
      }),
    )
    fs.mkdirSync(paths.dirname(path), { recursive: true })
    {
      const f = path
      {
        fs.writeFileSync(
          f,
          video.matroska(
            'laid' + path.slice(folder.length),
            u.minutes,
            1080,
            undefined,
            undefined,
            undefined,
            60000,
          ),
        )
      }
    }
    made.push(path)
  }
  return made
}
export function history(mock, library, plays = 60) {
  // Some weeks of people having watched things, so that charts have something to show.
  const luck = new Random('history')
  const units = Object.values<any>(library.items)
    .filter((i) => present(i.unit))
    .map((i) => i.unit)
  for (const _ of range(present(units) ? plays : 0)) {
    const ago = luck.random() ** 1.4 * 60
    const day = new Date((mock.now() - ago * DAY) * 1000)
    day.setUTCHours(luck.choice([17, 18, 19, 20, 20, 21, 21, 22]), luck.randrange(60))
    if (day.getTime() / 1000 < mock.now()) {
      library.remember(luck.choices(PEOPLE, [5, 4, 2, 2, 1])[0], luck.choice(units), day.getTime() / 1000)
    }
  }
}
