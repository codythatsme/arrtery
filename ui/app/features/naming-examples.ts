import type { FileNaming } from '../api/schema.ts'

export const defaults: FileNaming = {
  films: { folder: 'year', year: true, resolution: true, separator: 'dash' },
  series: {
    folder: 'year',
    season: 'padded',
    specials: false,
    prefix: 'year',
    episode_title: true,
    resolution: false,
    separator: 'dash',
    multi: 'range',
  },
}

function folder(title: string, year: number, style: string) {
  if (style === 'title') return title
  const id = style === 'year' ? '' : ' {' + style + '-' + (style === 'imdb' ? 'tt900044' : '900044') + '}'
  return title + ' (' + year + ')' + id
}

function file(parts: string[], separator: FileNaming['films']['separator']) {
  const gap = { dash: ' - ', space: ' ', dot: '.' }[separator]
  const stem = parts.filter(Boolean).join(gap)
  return (separator === 'dot' ? stem.replaceAll(' ', '.') : stem) + '.mkv'
}

export function filmPath(f: FileNaming['films']) {
  const title = 'Paper Lanterns'
  return (
    folder(title, 2024, f.folder) +
    '/' +
    file([title + (f.year ? ' (2024)' : ''), f.resolution ? '1080p' : ''], f.separator)
  )
}

export function episodePath(s: FileNaming['series'], example: 'episode' | 'special' | 'double') {
  const title = 'Harbour Lights'
  const special = example === 'special'
  const double = example === 'double'
  const n = special ? '00' : '01'
  const season = {
    none: '',
    padded: 'Season ' + n,
    plain: 'Season ' + Number(n),
    short: 'S' + n,
    number: n,
  }[s.season]
  const parts = [
    s.prefix === 'none' ? '' : folder(title, 2021, s.prefix),
    special ? 'S00E01' : 'S01E02' + (double ? (s.multi === 'range' ? '-E03' : 'E03') : ''),
    s.episode_title ? (special ? 'First Light' : 'Low Water' + (double ? ' + The Beacon' : '')) : '',
    s.resolution ? '1080p' : '',
  ]
  return [
    folder(title, 2021, s.folder),
    special && s.specials && season ? 'Specials' : season,
    file(parts, s.separator),
  ]
    .filter(Boolean)
    .join('/')
}
