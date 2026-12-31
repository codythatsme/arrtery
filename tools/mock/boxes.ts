import { present } from './fixtures.ts'
import * as archives from './archives.ts'
import * as par2 from './par2.ts'

// What people put their files into before they post them, and what they post beside it to mend it.
//
// `BOXES` has a maker for each kind: (files, base, password, volume) -> [(name of a file, bytes)]. `files` is [(name, bytes)],
// `base` what all of it is called, and `volume` how large one file may be. How archives look inside is in archives.ts, and what
// is there for repairs in par2.ts.
export function _all(rolls) {
  return rolls.map(([name, roll]) => [name, Buffer.isBuffer(roll) ? roll : roll.read(0, roll.length)])
}
export const BOXES = {
  rar: (files, base, password, volume) => _all(archives.rar5(files, base, volume, password)),
  'rar-shut': (files, base, password, volume) =>
    _all(archives.rar5(files, base, volume, password, { names: present(password) })),
  rar4: (files, base, password, volume) => _all(archives.rar4(files, base, volume, password, { old: true })),
  '7z': (files, base, password, volume) =>
    _all(archives.seven(files, base, password, { how: 'copy', volume })),
  '7z-packed': (files, base, password, volume) =>
    _all(archives.seven(files, base, password, { names: present(password), how: 'lzma', volume })),
  zip: (files, base, password, volume) => _all(archives.zipped(files, base, password)),
}
export function repair(files, base, recovery = 9) {
  // Enough to mend a sixth of it, in pieces of which a reader takes no more than it needs.
  const block = par2.size_of_block(
    files.map(([, d]) => d.length).reduce((total, item) => total + Number(item), 0),
    60,
  )
  return [...Object.entries(par2.create(files, { base, block, recovery }))]
}
