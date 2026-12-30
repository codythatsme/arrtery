import * as fs from 'node:fs'
import { createHash } from 'node:crypto'
import { inflateSync } from 'node:zlib'
import { countOf, range, integer } from './fixtures.ts'

// Small but genuine Matroska files, and subtitles.
//
// A mock post says it is 4 GB. What it holds is about 200 KB: a valid file whose header gives the right running time,
// picture size and languages, padded with noise that is always the same for the same post. On disk it is as long as the
// post says and takes no more room than that, because the rest is a hole.
export const THREE = {
  en: 'eng',
  da: 'dan',
  fr: 'fre',
  ja: 'jpn',
  de: 'ger',
  sv: 'swe',
  no: 'nor',
  es: 'spa',
  nl: 'dut',
  pt: 'por',
  it: 'ita',
}
export const SIZE = 200000
export const FRAMES = {
  720: [
    1280,
    'AWQAMv/hABtnZAAyrHIEQFAFuwEQAAADABAAAAMDAPGDGEYBAAdo6EODksiw/fj4AA==',
    'eNpjYGDkTu1oZGCt/7d6ybPwzVtcO29wGDm8YGBghiHW2Q0MDM0gZhGIOAYkGHMbkBQMG6S/EADGKg91',
  ],
  1080: [
    1920,
    'AWQAM//hAB1nZAAzrHIEQHgCJ+XARAAAAwAEAAADAMA8YMYRgAEAB2joQ4OSyLD9+PgA',
    'eNpjYGCySu1oZGCt/7d6ybPwzVtcO29wGDm8YGBgRkLCyg0gmiUGzOP+AabcwGKMD1GVjqIRg1QWAgAFyhC+',
  ],
  2160: [
    3840,
    'AWQAPP/hABxnZAA8rHIEQDwAQ+wEQAAAAwBAAAAMA8IBBhGAAQAHaOhDg5LIsP34+AA=',
    'eNpjYODoS+1oZGCt/7d6ybPwzVtcO29wGDm8YGBgxoKYbh9A4SsqoHD5ElC4PA0oXO4p2A0dRaNoFI2iUTSKRtEIR/wfAbCuF2A=',
  ],
  480: [
    720,
    'AWQAKP/hABtnZAAorHIEQLQ9sBEAAAMAAQAAAwAwDxgxhGABAAdo6EODksiw/fj4AA==',
    'eNpjYGAoS+1oZGCt/7d6ybPwzVtcO29wGDm8YGBghiBGDQuGsw58CUwSDOkNcFGKUeFBAGTNDsI=',
  ],
}
export function matroska(seed, minutes, height, sound = ['en'], captions = [], title = '', size = SIZE) {
  // `height` is a key of FRAMES. `sound` and `captions` are two-letter languages.
  const [width, header, frame] = FRAMES[height]
  let tracks = _el(
    'AE',
    Buffer.concat([
      Buffer.concat([
        Buffer.concat([
          Buffer.concat([Buffer.concat([_u('D7', 1), _u('73C5', 1)]), _u('83', 1)]),
          _s('86', 'V_MPEG4/ISO/AVC'),
        ]),
        _el('63A2', Buffer.from(header, 'base64')),
      ]),
      _el('E0', Buffer.concat([_u('B0', width), _u('BA', height)])),
    ]),
  )
  let number = 1
  for (const lang of sound) {
    number += 1
    tracks = Buffer.concat([
      tracks,
      _el(
        'AE',
        Buffer.concat([
          Buffer.concat([
            Buffer.concat([
              Buffer.concat([Buffer.concat([_u('D7', number), _u('73C5', number)]), _u('83', 2)]),
              _s('22B59C', THREE[lang] ?? 'und'),
            ]),
            _s('86', 'A_AC3'),
          ]),
          _el('E1', Buffer.concat([_f('B5', 48000.0), _u('9F', 6)])),
        ]),
      ),
    ])
  }
  for (const lang of captions) {
    number += 1
    tracks = Buffer.concat([
      tracks,
      _el(
        'AE',
        Buffer.concat([
          Buffer.concat([
            Buffer.concat([Buffer.concat([_u('D7', number), _u('73C5', number)]), _u('83', 17)]),
            _s('22B59C', THREE[lang] ?? 'und'),
          ]),
          _s('86', 'S_TEXT/UTF8'),
        ]),
      ),
    ])
  }
  const info = Buffer.concat([
    Buffer.concat([
      Buffer.concat([
        Buffer.concat([_u('2AD7B1', 1000000), _f('4489', minutes * 60000.0)]),
        _s('7BA9', title),
      ]),
      _s('4D80', 'arrtery mock server'),
    ]),
    _s('5741', 'arrtery mock server'),
  ])
  const noise = createHash('shake256', { outputLength: size })
    .update(Buffer.from(String(seed)))
    .digest()
  const cluster = Buffer.concat([
    _u('E7', 0),
    _el(
      'A3',
      Buffer.concat([Buffer.from('\u0000\u0000', 'latin1'), inflateSync(Buffer.from(frame, 'base64'))]),
    ),
  ])
  const head = _el(
    '1A45DFA3',
    Buffer.concat([
      Buffer.concat([
        Buffer.concat([
          Buffer.concat([
            Buffer.concat([Buffer.concat([_u('4286', 1), _u('42F7', 1)]), _u('42F2', 4)]),
            _u('42F3', 8),
          ]),
          _s('4282', 'matroska'),
        ]),
        _u('4287', 4),
      ]),
      _u('4285', 2),
    ]),
  )
  const body = Buffer.concat([
    Buffer.concat([_el('1549A966', info), _el('1654AE6B', tracks)]),
    _el('1F43B675', cluster),
  ])
  const padding = Math.max(0, size - head.length - countOf(body) - 21)
  return Buffer.concat([head, _el('18538067', Buffer.concat([body, _el('EC', noise.slice(0, padding))]))])
}
export const LINES = {
  en: [
    'Did you lock the harbour?',
    'It was open when I got here.',
    'Then somebody has the other key.',
    'Nobody has the other key.',
    'Put the kettle on. This will take a while.',
  ],
  es: [
    '¿Cerraste el puerto?',
    'Estaba abierto cuando llegué.',
    'Entonces alguien tiene la otra llave.',
    'Nadie tiene la otra llave.',
    'Pon la tetera. Esto va para largo.',
  ],
  de: [
    'Hast du den Hafen abgeschlossen?',
    'Er war offen, als ich kam.',
    'Dann hat jemand den anderen Schlüssel.',
    'Niemand hat den anderen Schlüssel.',
    'Setz Wasser auf. Das dauert.',
  ],
  fr: [
    'Tu as fermé le port ?',
    'Il était ouvert quand je suis arrivé.',
    "Alors quelqu'un a l'autre clé.",
    "Personne n'a l'autre clé.",
    "Mets l'eau à chauffer. Ce sera long.",
  ],
  nl: [
    'Heb je de haven afgesloten?',
    'Hij was open toen ik kwam.',
    'Dan heeft iemand de andere sleutel.',
    'Niemand heeft de andere sleutel.',
    'Zet water op. Dit gaat even duren.',
  ],
}
export function srt(minutes, lang, deaf = false, most = null) {
  const stamp = (s) => {
    return `${String(Math.floor(integer(s) / 3600)).padStart(2, '0')}:${String(Math.floor(integer(s) / 60) % 60).padStart(2, '0')}:${String(integer(s) % 60).padStart(2, '0')},000`
  }
  const [lines, out] = [LINES[lang] ?? LINES.en, []]
  const count = most || Math.max(5, integer(minutes * 2))
  for (const i of range(count)) {
    const at = 20 + (i * (minutes * 60 - 60)) / count
    let text = lines[i % lines.length]
    if (deaf && i % 5 === 0) {
      text = '[door creaks]\n' + text
    }
    out.push(`${i + 1}\n${stamp(at)} --> ${stamp(at + 3)}\n${text}\n`)
  }
  return out.join('\n')
}

export function elementSize(n: number) {
  const b = Buffer.alloc(8)
  b.writeBigUInt64BE((1n << 56n) | BigInt(n))
  return b
}
function _el(id: string, data: Buffer) {
  return Buffer.concat([Buffer.from(id, 'hex'), elementSize(data.length), data])
}
function _u(id: string, n: number) {
  const b = Buffer.alloc(Math.max(1, Math.ceil(n.toString(2).length / 8)))
  b.writeUIntBE(n, 0, b.length)
  return _el(id, b)
}
function _s(id: string, s: string) {
  return _el(id, Buffer.from(s))
}
function _f(id: string, n: number) {
  const b = Buffer.alloc(8)
  b.writeDoubleBE(n)
  return _el(id, b)
}
// Write a single empty Matroska element and leave the rest as a sparse file.
export function grow(path: string, size: number) {
  const have = fs.statSync(path).size
  if (size <= have + 9) return
  fs.appendFileSync(path, Buffer.concat([Buffer.from([0xec]), elementSize(size - have - 9)]))
  fs.truncateSync(path, size)
}
export function moviehash(data: Buffer, size = 0) {
  const grown = size > data.length + 65545
  let total = BigInt(grown ? size : data.length)
  for (let i = 0; i < 65536; i += 8) {
    total += data.readBigUInt64LE(i)
    if (!grown) total += data.readBigUInt64LE(data.length - 65536 + i)
  }
  return BigInt.asUintN(64, total).toString(16).padStart(16, '0')
}
