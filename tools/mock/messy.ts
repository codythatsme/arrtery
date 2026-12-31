import * as fs from 'node:fs'
import * as paths from 'node:path'
import { present, contains, formatFields } from './fixtures.ts'
import * as video from './video.ts'

// A library as people really have one: twenty years, several programs, two computers and a brother-in-rule.
//
// About 60 films and 12 shows, all of them invented. `lay` makes it and says of every video what it is, so that a test can
// compare. Nothing in here is a trick: every way of naming things below is one that people use.
export const NEAT = '{t} ({y})/{t} ({y}) 1080p.mkv'
export const FILMS = [
  [
    NEAT,
    'lighthouse-accountant whale-post-office two-moons slow-thunder unlikely-orchard up-down-strange weight-of-postcards ferry-sleeps small-regrets night-bus-vermilion seven-umbrellas',
  ],
  [
    '{d}.{y}.1080p.BluRay.x264-LANTRN/{d}.{y}.1080p.BluRay.x264-LANTRN.mkv',
    'nine-quiet-engines gravelmouth quarter-past-never',
  ],
  [
    '{d}.{y}.1080p.WEB-DL.DDP5.1.H.264-HARBR/{d}.{y}.1080p.WEB-DL.DDP5.1.H.264-HARBR.mkv',
    'polite-invasion small-hours copperwing',
  ],
  ['{d}.{y}.720p.WEB-DL.x264-KITE/9f27ab61c4d8.mkv', 'slowest-getaway'],
  ['{d}.{y}.720p.BluRay.x264-CRUMB.mkv', 'arlo-penn cartwheel-season fold-a-map'],
  ['{t} ({y}).mp4', 'who-moved-the-horizon moonlight-plumbing dr-ampersand'],
  ['{t} [{y}] [1080p].mkv', 'parallel-parking'],
  ['Old/{t} - {y}.avi', 'dust-never-lands thirteen-chairs lantern-smugglers'],
  ['Old/{t} ({y})/CD1/film.avi', 'pemberly-sky'],
  ['Old/{t} ({y})/CD2/film.avi', 'pemberly-sky'],
  [
    '{t} ({y}) {{tmdb-{i}}}/{t} ({y}) {{tmdb-{i}}} [Bluray-1080p].mkv',
    'cartographers-apology harbour-nine-2025 underwater-piano',
  ],
  ['{t} ({y}) [tmdbid-{i}]/{t} ({y}) - 2160p.mkv', 'good-evening-machine'],
  ['Kids/{t} ({y})/{t}.mkv', 'reluctant-volcano cinnamon-detective'],
  ['4K/{t} ({y})/{d}.{y}.2160p.UHD.BluRay.HEVC-LANTRN.mkv', 'week-without-thursdays 1987-kilometres'],
  ['Documentaries/{t} ({y}).mkv', 'what-the-kelp-knew antarctica-continued'],
  [
    'Foreign/{o} ({y})/{o}.mkv',
    'ice-factory last-chimney-sweep red-ferryman madame-vire paper-lighthouse brennau',
  ],
  [
    'Second Best Detective Collection/{t} ({y})/{t} ({y}).mkv',
    'second-best-detective second-best-detective-2',
  ],
  ['{x} ({y})/{x} ({y}) 1080p.mkv', 'cloud-inspector marmalade-offensive tram-5'],
  ['{t} ({b})/{t} ({b}).mkv', 'eleven-percent-rain'],
  ['{t} ({y})/{t} ({y}) 1080p.mkv', '2041-long-weekend salt-winter-king button-museum'],
  ['{d}.{y}.1080p.WEB.H264-MOSSY/{d}.{y}.1080p.WEB.H264-MOSSY.mkv', 'slow-thunder-2'],
  ['{t} ({y})/{t} ({y}) 480p travel.mp4', 'small-regrets'],
]
export const UNCLEAR = [
  ['Harbour Nine/Harbour Nine.mkv', 'harbour-nine-2017'],
  ['Holiday 2019/beach day.mp4', null],
  ['Holiday 2019/the boat.mp4', null],
  ['Holiday 2019/uncle falls in.mp4', null],
  ['untitled folder/final_v3_really.mp4', null],
]
export const SHOWS: [string, string, ((s: number, e: number) => boolean)?][] = [
  ['kettle-and-co', '{n} (2009)/Season {s:02d}/{n} - S{s:02d}E{e:02d} - {q}.mkv', null],
  [
    'sable-junction',
    'Sable Junction/Season {s}/Sable.Junction.S{s:02d}E{e:02d}.1080p.WEB-DL.DDP5.1.H.264-HARBR.mkv',
    (s, e) => s < 3,
  ],
  [
    'sable-junction',
    'Sable.Junction.S03.720p.HDTV.x264-KITE/Sable.Junction.S03E{e:02d}.720p.HDTV.x264-KITE.mkv',
    (s, e) => s === 3,
  ],
  ['eleven-doors-down', 'Eleven Doors Down/{e} - {q}.mkv', null],
  ['paper-comets', 'Anime/[Tansu] Paper Comets/[Tansu] Paper Comets - {a:02d} [1080p].mkv', null],
  ['glass-parish-2021', 'The Glass Parish (2021)/S{s:02d}/The Glass Parish {s}x{e:02d}.mkv', null],
  ['glass-parish-2008', 'The Glass Parish UK/Series {s}/The.Glass.Parish.2008.S{s:02d}E{e:02d}.mkv', null],
  [
    'tidewater-office',
    'The Tidewater Office/The.Tidewater.Office.S{s:02d}E{e:02d}.1080p.WEB-DL.H.264-HARBR/The.Tidewater.Office.S{s:02d}E{e:02d}.1080p.WEB-DL.H.264-HARBR.mkv',
    (s, e) => s !== 2 || e < 7,
  ],
  ['beekeepers-route-9', 'Beekeepers of Route 9/Season 1/Episode {e}.mkv', null],
  ['casa-del-reloj', 'The Clock House [tvdbid-{v}]/Season {s}/The Clock House S{s:02d}E{e:02d}.mkv', null],
  ['late-with-odalys', 'Late with Odalys Finch/Late.with.Odalys.Finch.{day}.720p.HDTV.x264-CRUMB.mkv', null],
  [
    'halvorsens-hage',
    'Halvorsens hage (2023)/Halvorsens.hage.S{s:02d}E{e:02d}.NORWEGIAN.1080p.WEB.H264-KITE.mkv',
    null,
  ],
  ['orbital-janitors', 'Orbital Janitors/Season 1/Orbital Janitors - S01E{e:02d} - {q}.mkv', null],
]
export const LEFT_OVER = [['Kettle & Co. (2009)/Season 02/the one with the tea cosy.mkv', null]]
export const CRUMBS = {
  'Nine.Quiet.Engines.2019.1080p.BluRay.x264-LANTRN/Sample/sample-nine.quiet.engines.mkv': 900,
  'Nine.Quiet.Engines.2019.1080p.BluRay.x264-LANTRN/lantrn-nqe.nfo': 200,
  'The Lighthouse Accountant (2021)/Extras/How the lamp was lit.mkv': 9000,
  'The Lighthouse Accountant (2021)/The Lighthouse Accountant (2021) 1080p.en.srt': 800,
  'The Lighthouse Accountant (2021)/The Lighthouse Accountant (2021) 1080p.nl.srt': 800,
  'Slow Thunder (2013)/Slow Thunder (2013)-trailer.mp4': 9000,
  'The Whale Post Office (2020)/poster.jpg': 900,
  'The Whale Post Office (2020)/The Whale Post Office (2020) 1080p.en.srt': 800,
  'Thumbs.db': 50,
  'Kids/.DS_Store': 50,
  'Old/list of films.txt': 400,
}
export function words(t) {
  // The names of one film, as somebody would spell them for a disk.
  const clean = (n) => [...n].filter((ch) => !contains('\\/:*?"<>|', ch)).join('')
  const name = clean(t.title)
  const dots = name
    .replaceAll('&', 'and')
    .replaceAll("'", '')
    .replaceAll(',', '')
    .replaceAll('.', '')
    .replaceAll(' ', '.')
  const last = name.startsWith('The ') ? `${name.slice(4)}, The` : name
  return {
    t: name,
    y: t.year,
    b: t.year - 1,
    d: dots,
    x: last,
    i: t.tmdb_id,
    o: clean(t.original).normalize('NFD'),
  }
}
export function lay(mock, films, tv) {
  // Makes all of it. Answers {path: what it is}, None for what nobody but its owner can say.
  const [c, made] = [mock.catalogue, {}]
  const put = (folder, path, unit, minutes = 95, height = 1080, size = 60000) => {
    path = paths.join(folder, path)
    fs.mkdirSync(paths.dirname(path), { recursive: true })
    {
      const f = path
      {
        fs.writeFileSync(
          f,
          video.matroska(
            'messy' + path.slice(folder.length),
            minutes,
            height,
            undefined,
            undefined,
            undefined,
            size,
          ),
        )
      }
    }
    made[path] = unit && unit.key
  }
  for (const [how, keys] of FILMS) {
    for (const t of keys
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((v) => c.title(v))) {
      const path = formatFields(how, { ...words(t) })
      put(
        films,
        path,
        t.units[0],
        t.minutes / (contains(how, 'CD') ? 2 : 1),
        contains(path, '2160p')
          ? 2160
          : contains(path, '720p')
            ? 720
            : contains(path, '480p') || path.endsWith('.avi')
              ? 480
              : 1080,
      )
    }
  }
  for (const [path, key] of UNCLEAR) {
    put(films, path, key && c.unit(key))
  }
  for (const [key, how, which] of SHOWS) {
    const t = c.title(key)
    const name = [...t.title].filter((ch) => !contains('\\/:*?"<>|', ch)).join('')
    for (const u of t.units) {
      if (
        u.special ||
        !present(u.airs) ||
        u.airs > mock.now() ||
        (which && !present(which(u.season, u.episode)))
      ) {
        continue
      }
      put(
        tv,
        formatFields(how, {
          n: name,
          s: u.season,
          e: u.episode,
          a: u.absolute || 0,
          q: u.name,
          day: u.day.replaceAll('-', '.'),
          v: t.tvdb_id,
        }),
        u,
        u.minutes,
        contains(how, '720p') ? 720 : 1080,
      )
    }
  }
  for (const [path] of LEFT_OVER) {
    put(tv, path, null)
  }
  for (const [path, size] of Object.entries(CRUMBS)) {
    fs.mkdirSync(paths.dirname(paths.join(films, path)), { recursive: true })
    {
      const f = paths.join(films, path)
      {
        fs.writeFileSync(
          f,
          Buffer.alloc(Buffer.from('.', 'latin1').length * size, Buffer.from('.', 'latin1')),
        )
      }
    }
  }
  return made
}
