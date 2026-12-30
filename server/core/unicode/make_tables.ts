// Regenerate the fixed-width lookup tables for nfc.blood. UnicodeData records the
// immediate decomposition, while String.normalize supplies composition exclusions.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
const version = '17.0.0'
if (process.versions.unicode !== version.slice(0, -2)) throw Error('Use a Node build with Unicode ' + version)
const data = execFileSync(
  'curl',
  ['-fsSL', '--retry', '2', `https://www.unicode.org/Public/${version}/ucd/UnicodeData.txt`],
  { maxBuffer: 4000000 },
)
const checksum = '2e1efc1dcb59c575eedf5ccae60f95229f706ee6d031835247d843c11d96470c'
if (createHash('sha256').update(data).digest('hex') !== checksum) throw Error('UnicodeData checksum mismatch')
type Table = [number, number, number][]
const apart: Table = [],
  together: Table = [],
  order: Table = []
for (const line of data.toString().trim().split('\n')) {
  const [code, , , mark, , decomposition] = line.split(';'),
    c = parseInt(code, 16),
    k = Number(mark)
  if (k) {
    const last = order.at(-1)
    if (last && last[1] === c - 1 && last[2] === k) last[1] = c
    else order.push([c, c, k])
  }
  if (!decomposition || decomposition.startsWith('<') || (c >= 0xac00 && c < 0xac00 + 11172)) continue
  const [a, b = 0] = decomposition.split(' ').map((x) => parseInt(x, 16))
  apart.push([c, a, b])
  if (b && String.fromCodePoint(a, b).normalize('NFC') === String.fromCodePoint(c)) together.push([a, b, c])
}
together.sort(([a, b], [c, d]) => a - c || b - d)
function entries(rows: Table) {
  return rows
    .flat()
    .map((x) => x.toString(16).padStart(5, '0'))
    .join('')
}
function digest(form: string) {
  let hash = 0xcbf29ce484222325n
  for (let c = 0; c <= 0x10ffff; c++) {
    if (c >= 0xd800 && c <= 0xdfff) continue
    for (const b of Buffer.from(String.fromCodePoint(c).normalize(form) + '\n'))
      hash = BigInt.asUintN(64, (hash ^ BigInt(b)) * 0x100000001b3n)
  }
  return hash.toString(16).padStart(16, '0')
}
const file = join(import.meta.dirname, '../nfc_tables.blood')
writeFileSync(
  file,
  `/// Made by unicode/make_tables.ts from Unicode ${version}. Do not edit.
/// Copyright (c) 1991-2026 Unicode, Inc. Used under the Unicode License V3: see unicode/LICENSE.txt.
namespace core

/// ${apart.length} characters that come apart: itself, first part, second part (0 when there is none). Five digits each.
priv const NFD_APART: str = "${entries(apart)}"
/// ${together.length} pairs that go together: first, second, result.
priv const NFC_TOGETHER: str = "${entries(together)}"
/// ${order.length} runs of marks and their combining class: from, to, class.
priv const MARK_ORDER: str = "${entries(order)}"

/// What the tests must come to when they put every character there is in each form.
priv const NFC_DIGEST: u64 = 0x${digest('NFC')}
priv const NFD_DIGEST: u64 = 0x${digest('NFD')}
`,
)
console.log(
  `${file}: Unicode ${version}, ${apart.length} apart, ${together.length} together, ${order.length} runs`,
)
