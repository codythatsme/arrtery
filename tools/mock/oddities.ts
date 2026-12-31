import * as fs from 'node:fs'
import * as paths from 'node:path'
import { crc32 } from 'node:zlib'
import { compare, range, enumerate } from './fixtures.ts'
import * as archives from './archives.ts'
import * as par2 from './par2.ts'

// Posts that are put together in a way nobody thinks of first: names with folders in them, sets for repairs that describe
// something else as well, archives that do not open beside a film. They are written into a folder for the tests of arrtery's own
// engine (server/extensions/usenet/oddities_tests.blood), which fetches them from news servers of its own.
//
//     node tools/mock/oddities.ts FOLDER
//
// leaves a folder for each, and `told.json` with what is in it, which articles are gone, and what should come of it.
export const FILM = 'a.film.mkv'
export const ROOM = { 'more than there is room for': 1000500000 }
export const NOTHING_SAYS = 'failed FaultKind.Missing: Incomplete, no repair files'
export function oddities() {
  // {what: (files as posted, "file.article" of what is gone, what it comes to, {name: bytes} that is handed over)}
  const [a, b, text] = [film(1), film(2), Buffer.from('1\n00:00:01,000 --> 00:00:02,000\nHello.\n', 'latin1')]
  const [volumes, long, cyrillic] = [
    rar([[FILM, a]]),
    'Paper.Lanterns.' + 'x'.repeat(170),
    'Бумажные.фонари.' + 'ж'.repeat(90),
  ]
  const folders = [
    ['Season 1/' + FILM, a],
    ['Subs/a.film.en.srt', text],
  ]
  const deep =
    Array.from({ length: Number(7) }, () => ['d'.repeat(199)])
      .flat()
      .join('/') +
    '/' +
    FILM
  const done = (...files) => ['done', Object.fromEntries(files)]
  const much = film(3, 36000)
  const all_wrong = set_of([[FILM, much]], undefined, 'much', 4)
  const main = all_wrong[0][1]
  all_wrong.push([
    'much.vol0+9100.par2',
    Buffer.concat([
      main,
      Buffer.concat(
        range(9100).map((i) =>
          par2.packet(
            main.slice(32, 48),
            Buffer.from('RecvSlic', 'latin1'),
            Buffer.concat([par2.uint32(i), Buffer.from('none')]),
          ),
        ),
      ),
    ]),
  ])
  const words = Buffer.alloc(text.length * 200, text)
  const season = [
    ['s01e01.mkv', a],
    ['s01e02.mkv', b],
    ['s01e03.mkv', much],
  ]
  const ones = set_of([['s01e01.mkv', a]], 9, 's01e01')
  const each = [
    ...[
      ...[...[...[season[0], ones[0], season[1]], ...set_of([season[1]], 9, 's01e02')], ...ones.slice(1)],
      ...[season[2]],
    ],
    ...set_of([season[2]], 9, 's01e03'),
  ]
  const [first, second] = [rar([['e1.mkv', a]], 's01e01'), rar([['e2.mkv', b]], 's01e02')]
  const packed = [
    ...[...[...second, ...set_of(second, 9, 's01e02')], ...first],
    ...set_of(first, 9, 's01e01'),
  ]
  const twice = (n, m) => [
    ...[...[[FILM, a]], ...set_of([[FILM, a]], n)],
    ...set_of(
      [
        [FILM, a],
        ['a.film.nfo', text],
      ],
      m,
      'y',
    ),
  ]
  const out = {
    folders: [
      [
        ...[
          [FILM, a],
          ['a.film.en.srt', text],
        ],
        ...set_of(folders),
      ],
      [],
      ...done(...folders),
    ],
    'folders, and a piece is gone': [
      [
        ...[
          [FILM, a],
          ['a.film.en.srt', text],
        ],
        ...set_of(folders, 3),
      ],
      ['0.4'],
      ...done(...folders),
    ],
    'two episodes, one of them in a folder': [
      [
        ...[
          ['s01e01.mkv', a],
          ['s01e02.mkv', b],
        ],
        ...set_of([
          ['s01e01.mkv', a],
          ['Extra/s01e02.mkv', b],
        ]),
      ],
      [],
      ...done(['s01e01.mkv', a], ['Extra/s01e02.mkv', b]),
    ],
    'archives in a folder': [
      [...volumes, ...set_of(volumes.map(([n, d]) => ['Disc 1/' + n, d]))],
      [],
      ...done([FILM, a]),
    ],
    'a sample nobody posted': [
      [...volumes, ...set_of([...volumes, ...[['x-sample.mkv', b]]], 1)],
      [],
      ...done([FILM, a]),
    ],
    'a sample that is gone': [
      [...[...[['x-sample.mkv', b]], ...volumes], ...set_of([...volumes, ...[['x-sample.mkv', b]]], 1)],
      range(14).map((i) => `0.${i}`),
      ...done([FILM, a]),
    ],
    'a second film nobody posted': [
      [
        ...[[FILM, a]],
        ...set_of(
          [
            [FILM, a],
            ['bonus.mkv', b],
          ],
          1,
        ),
      ],
      [],
      ...done([FILM, a]),
    ],
    'names that only the set knows, and too few to repair': [
      [
        ...[['0c81f3e2d190bc', a]],
        ...set_of(
          [
            [FILM, a],
            ['bonus.mkv', b],
          ],
          1,
        ),
      ],
      [],
      ...done([FILM, a]),
    ],
    'a set of something else': [
      [...[...volumes, ...set_of(volumes, 1)], ...set_of([['other.mkv', b]], 1, 'other')],
      [],
      ...done([FILM, a]),
    ],
    'a set of something else, and a piece is gone': [
      [...[...volumes, ...set_of(volumes, 3)], ...set_of([['other.mkv', b]], 1, 'other')],
      ['1.1'],
      ...done([FILM, a]),
    ],
    'a volume nobody posted': [
      [...[...volumes.slice(0, 2), ...volumes.slice(3)], ...set_of(volumes, 1)],
      [],
      'failed FaultKind.Missing: Incomplete when posted · A volume is missing (x.part03.rar)',
      {},
    ],
    'a film that was broken when it was posted': [
      [
        ...[
          [
            FILM,
            Buffer.concat([
              Buffer.concat([
                a.slice(0, 9000),
                Buffer.alloc(Buffer.from('?', 'latin1').length * 9000, Buffer.from('?', 'latin1')),
              ]),
              a.slice(18000),
            ]),
          ],
        ],
        ...set_of([[FILM, a]], 1),
      ],
      [],
      'failed FaultKind.Damaged: Damaged when posted, 4 repair blocks short',
      {},
    ],
    'a set of the film inside': [[...volumes, ...set_of([[FILM, a]], 1)], [], ...done([FILM, a])],
    'a set of the film inside, and enough of it': [
      [...volumes, ...set_of([[FILM, a]], 9, 'x', 2000, { cut: [[0, 9]] }).slice(1)],
      [],
      ...done([FILM, a]),
    ],
    'more than there is room for': [
      archives
        .zipped([[FILM, Buffer.concat([a.slice(0, 200), Buffer.alloc(3000000)])]], 'x')
        .map(([n, r]) => [n, r.read()]),
      [],
      'waiting Cause.Storage: 1 GB more needed to unpack',
      {},
    ],
    'volumes with long names': [volumes.map(([n, d]) => [long + n.slice(1), d]), [], ...done([FILM, a])],
    'volumes with long Cyrillic names': [
      volumes.map(([n, d]) => [cyrillic + n.slice(1), d]),
      [],
      ...done([FILM, a]),
    ],
    'six hundred folders': [
      [...[[FILM, a]], ...set_of([['d/'.repeat(600) + FILM, a]])],
      [],
      ...done(['d/'.repeat(7) + FILM, a]),
    ],
    'a film where another has its folder': [
      [
        ...[
          ['x.mkv', a],
          ['b.mkv', b],
        ],
        ...set_of([
          ['x.mkv', a],
          ['x.mkv/b.mkv', b],
        ]),
      ],
      [],
      'done',
      null,
    ],
    'a path as long as no disk takes': [
      rar([[deep, a]]),
      [],
      ...done(['d'.repeat(199) + '/' + 'd'.repeat(199) + '/' + FILM, a]),
    ],
    'more to repair than there is memory for': [
      [...[[FILM, Buffer.alloc(much.length)]], ...all_wrong],
      [],
      'failed FaultKind.Damaged: 9001 blocks missing, too many to repair',
      {},
    ],
    'subtitles behind a lock': [
      [...volumes, ...rar([['a.film.srt', text]], 'x.subs', 0, { password: 'lantern' })],
      [],
      ...done([FILM, a]),
    ],
    'subtitles behind a lock, and the film as it is': [
      [...[[FILM, a]], ...rar([['a.film.srt', text]], 'x.subs', 0, { password: 'lantern' })],
      [],
      ...done([FILM, a]),
    ],
    'a film behind a lock': [
      rar([[FILM, a]], 'x', 9000, { password: 'lantern' }),
      [],
      'failed FaultKind.Locked: A password is required to unpack this download.',
      {},
    ],
    'an episode with a hole, and the index of its set is gone': [each, ['2.4', '3.0'], ...done(...season)],
    'archives of an episode with a hole, and the index of its set is gone': [
      packed,
      ['1.1', `${second.length}.0`],
      ...done(['e1.mkv', a], ['e2.mkv', b]),
    ],
    'an episode with a hole, and only the others have a set': [
      [...[...[['s01e01.mkv', a]], ...set_of([['s01e01.mkv', a]], 9, 's01e01')], ...[['s01e02.mkv', b]]],
      [`${ones.length + 1}.4`],
      NOTHING_SAYS,
      {},
    ],
    'a film with a hole beside archives that have a set': [
      [...[...volumes, ...set_of(volumes, 9)], ...[['b.film.mkv', b]]],
      [`${volumes.length + set_of(volumes, 9).length}.4`],
      NOTHING_SAYS,
      {},
    ],
    'a film with a hole, and a set about its subtitles': [
      [
        ...[
          [FILM, a],
          ['a.film.srt', words],
        ],
        ...set_of([['a.film.srt', words]], 9, 'a.film.srt'),
      ],
      ['0.4'],
      NOTHING_SAYS,
      {},
    ],
    'subtitles with a hole beside a film that is whole': [
      [
        ...[
          [FILM, a],
          ['a.film.srt', words],
        ],
        ...set_of([[FILM, a]], 9),
      ],
      ['1.1'],
      ...done([FILM, a]),
    ],
    'a film with a hole, too little to repair it, and enough for its subtitles': [
      [
        ...[
          ...[
            [FILM, a],
            ['a.film.srt', words],
          ],
          ...set_of([[FILM, a]], 1),
        ],
        ...set_of([['a.film.srt', words]], 9, 'a.film.srt'),
      ],
      ['0.4'],
      'failed FaultKind.Missing: Incomplete, 1 repair blocks short',
      {},
    ],
    'a set of the film inside, enough of it, and a hole in an archive': [
      [...volumes, ...set_of([[FILM, a]], 9, 'x', 2000, { cut: [[0, 9]] })],
      ['1.1'],
      NOTHING_SAYS,
      {},
    ],
    'a volume that is gone, and only its set knows its name': [
      [
        ...enumerate(volumes).map(([i, [, d]]) => [`0c81f3e2d190bc.part${i + 1}.rar`, d]),
        ...set_of(volumes, 9),
      ],
      range(4).map((i) => `2.${i}`),
      ...done([FILM, a]),
    ],
    'a set with too little, and one with enough': [twice(1, 9), ['0.1', '0.7'], ...done([FILM, a])],
    'a set with enough, and one with too little': [twice(9, 1), ['0.1', '0.7'], ...done([FILM, a])],
    'a film that is whole, and the only file that describes it is not': [
      [...[[FILM, a]], ...set_of([[FILM, a]])],
      ['1.0'],
      ...done([FILM, a]),
    ],
    'programs beside a film': [
      [
        [FILM, a],
        ['codec.exe', Buffer.concat([Buffer.from('MZ', 'latin1'), Buffer.alloc(500)])],
        ['play me.lnk', Buffer.alloc(80)],
      ],
      [],
      ...done([FILM, a]),
    ],
    'a program and no film': [
      [['a.film.exe', Buffer.concat([Buffer.from('MZ', 'latin1'), Buffer.alloc(500)])]],
      [],
      'failed FaultKind.Unfit: Program, no video',
      {},
    ],
  }
  return out
}
export function main(folder) {
  const told = []
  for (const [i, [what, [files, gone, said, there]]] of enumerate(Object.entries(oddities()))) {
    fs.mkdirSync(paths.join(folder, String(i)), { recursive: true })
    for (const [k, [, data]] of enumerate(files)) {
      {
        const f = paths.join(folder, String(i), String(k))
        {
          fs.writeFileSync(f, data)
        }
      }
    }
    told.push({
      what,
      files: files.map(([n]) => n),
      gone,
      said,
      room: ROOM[what] ?? 0,
      there:
        there == null
          ? null
          : [...Object.entries<Buffer>(there).map(([n, d]) => `${n} ${d.length} ${crc32(d)}`)].sort(compare),
    })
  }
  {
    const f = paths.join(folder, 'told.json')
    {
      fs.writeFileSync(f, JSON.stringify(told, null, 0))
    }
  }
}

main(process.argv[2])
import { createHash } from 'node:crypto'
function film(seed, n = 40000) {
  return Buffer.concat([
    Buffer.from('1a45dfa3', 'hex'),
    ...range(Math.floor(n / 32)).map((i) =>
      createHash('sha256')
        .update(seed + ' ' + i)
        .digest(),
    ),
  ])
}
function rar(files, base = 'x', volume = 9000, { password = '' } = {}) {
  return archives.rar5(files, base, volume, password).map(([name, r]) => [name, r.read()])
}
function set_of(files, recovery = 0, base = 'x', block = 2000, more = {}) {
  return Object.entries(par2.create(files, { base, block, recovery, ...more }))
}
