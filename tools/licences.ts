import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { resolve } from 'node:path'
import { BLOOD } from './pins.ts'
const read = (file: string) => readFileSync(resolve(import.meta.dirname, '..', file), 'utf8').trim()
const fine = new Set([
  'MIT',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'Zlib',
  'Unlicense',
  'Unicode-3.0',
  'OFL-1.1',
  'ISC',
  '0BSD',
  'CC0-1.0',
])
type Entry = { name: string; version: string; identifier: string; text: string }
export function bundled(entries: Entry[]) {
  if (!entries.length) throw Error('No browser packages in the bundle report')
  return entries.map(({ name, version, identifier, text }) => {
    const what = name + ' ' + version
    const terms = identifier?.match(/[A-Za-z0-9.+-]+/g)?.filter((t) => !['AND', 'OR', 'WITH'].includes(t))
    if (!terms?.length || terms.some((t) => !fine.has(t)))
      throw Error(`${what} is under ${identifier}. Review its terms before packaging.`)
    if (!text?.trim()) throw Error(what + ' brings no text of its licence')
    return { what, identifier, text: text.trim() }
  })
}
function packages() {
  return bundled(JSON.parse(read('ui/dist/client/.vite/licenses.json')))
}
export function gathered(rows: ReturnType<typeof bundled>) {
  const by = new Map<string, string[]>()
  for (const { what, identifier, text } of rows)
    by.set(text, [...(by.get(text) ?? []), `${what} (${identifier})`])
  return [...by]
}
export function text() {
  const sqlite = read('server/native/vendor/README.md').match(/\| Version \| ([\d.]+)/)![1]
  const blood = ['LICENSE', 'THIRD-PARTY-NOTICES.md', 'UNICODE-LICENSE.txt']
    .map((file) => read(`${homedir()}/.blood/toolchains/v${BLOOD}/${file}`))
    .join('\n\n')
  const parts = [
    ['arrtery', read('LICENSE')],
    [
      'SQLite ' + sqlite,
      'The author disclaims copyright to this source code. SQLite is in the public domain: https://www.sqlite.org/copyright.html',
    ],
    [
      'curl',
      'arrtery uses the libcurl of the system it runs on and brings none of its own. That is Copyright (c) Daniel Stenberg and many contributors, under\nthe curl licence: https://curl.se/docs/copyright.html',
    ],
    [`Blood ${BLOOD}, the language of the server`, blood],
    [
      'libarchive, after whose readers of RAR ours are written',
      read('server/shared/unpack/LICENSE.libarchive'),
    ],
    ["rarfile, after which one of RAR's keys is made", read('server/shared/unpack/LICENSE.rarfile')],
    ['AWS-LC', read('server/native/digest/vendor/LICENSE.aws-lc') + '\n\n' + read('server/native/digest/vendor/NOTICE.aws-lc')],
    ['Argon2', read('server/native/digest/vendor/LICENSE.argon2')],
    ['BLAKE2sp', read('server/native/digest/vendor/LICENSE.blake2')],
    ['MiniZip', read('server/native/digest/vendor/LICENSE.zlib')],
    ['Tailwind CSS', read('ui/node_modules/tailwindcss/LICENSE')],
    ['tw-animate-css', read('ui/node_modules/tw-animate-css/LICENSE')],
    ['shadcn/ui Accordion', read('ui/app/design/LICENSE.shadcn')],
    ['Inter, the typeface of the app', read('ui/node_modules/@fontsource-variable/inter/LICENSE')],
    ...gathered(packages()).map(([body, names]) => ['In the app: ' + names.join('\n            '), body]),
  ]
  const line = '='.repeat(100)
  return (
    'arrtery is free software under the MIT licence. These are the terms of everything that is in it.\n\n' +
    parts.map(([name, body]) => [line, name, line, '', body].join('\n')).join('\n\n') +
    '\n'
  )
}
if (import.meta.main) {
  if (process.argv.includes('--list'))
    for (const { what, identifier } of packages()) console.log(what.padEnd(40) + identifier)
  else process.stdout.write(text())
}
