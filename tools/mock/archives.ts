// Archive fixtures for the unpacker and the news servers. Stored RAR volumes can refer to
// sparse films without ever allocating the full download.
import { createHash, createHmac, createCipheriv, pbkdf2Sync } from 'node:crypto'
import { crc32, deflateRawSync } from 'node:zlib'
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const cat = (...data: Buffer[]) => Buffer.concat(data)
const bytes = (...n: number[]) => Buffer.from(n)
const empty = Buffer.alloc(0)
const u16 = (n: number) => bytes(n, n >> 8)
const u32 = (n: number) => bytes(n, n >>> 8, n >>> 16, n >>> 24)
const high = (n: number) => Math.floor(n / 2 ** 32)
const u64 = (n: number) => cat(u32(n), u32(high(n)))
const hash = (data: Buffer | string) => createHash('sha256').update(data).digest()
const salt = (seed: unknown, n: number) => hash(JSON.stringify(seed)).subarray(0, n)
const pad = (b: Buffer) => cat(b, Buffer.alloc(-b.length & 15))

function times(matrix: number[], word: number) {
  let result = 0
  for (let i = 0; word; i++, word >>>= 1) if (word & 1) result ^= matrix[i]
  return result >>> 0
}
const matrices: number[][] = []
function zeros(power: number): number[] {
  if (!matrices[power]) {
    let matrix = power ? zeros(power - 1) : [0xedb88320, ...Array.from({ length: 31 }, (_, i) => 1 << i)]
    for (let i = 0; i < (power ? 1 : 3); i++) matrix = matrix.map((x) => times(matrix, x))
    matrices[power] = matrix
  }
  return matrices[power]
}
export function crc_of_noughts(n: number, before = 0) {
  let x = ~before
  for (let bit = 0; n; bit++, n = Math.floor(n / 2)) if (n % 2) x = times(zeros(bit), x)
  return ~x >>> 0
}
export class Film {
  head: Buffer
  size: number
  constructor(head: Buffer, size = head.length) {
    this.head = head
    this.size = Math.max(size, head.length)
  }
  read(at = 0, n = this.size) {
    const out = Buffer.alloc(Math.max(0, Math.min(n, this.size - at)))
    this.head.subarray(at, at + n).copy(out)
    return out
  }
  crc(at: number, n: number) {
    const head = this.head.subarray(at, at + n)
    return crc_of_noughts(n - head.length, crc32(head))
  }
}
export class Roll {
  parts: [Film, number, number][] = []
  length = 0
  constructor(...parts: Buffer[]) {
    for (const p of parts) this.add(p)
  }
  add(data: Film | Buffer, at = 0, n?: number) {
    const part = data instanceof Film ? data : new Film(data)
    const size = n ?? part.size - at
    this.parts.push([part, at, size])
    this.length += size
  }
  read(at = 0, n = this.length) {
    const out: Buffer[] = []
    let start = 0
    for (const [part, from, size] of this.parts) {
      const a = Math.max(at, start),
        b = Math.min(at + n, start + size)
      if (a < b) out.push(part.read(from + a - start, b - a))
      start += size
    }
    return Buffer.concat(out)
  }
}
type Files = [string, Buffer | Film][]
type Volumes = [string, Roll][]
const filmOf = (d: Buffer | Film) => (d instanceof Film ? d : new Film(d))
export function lock(key: Buffer, data: Buffer, iv: Buffer | null = null) {
  const cipher = createCipheriv(`aes-${key.length * 8}-${iv ? 'cbc' : 'ecb'}`, key, iv)
  cipher.setAutoPadding(false)
  return cat(cipher.update(data), cipher.final())
}
function variable(n: number) {
  const out: number[] = []
  while (n > 127) {
    out.push((n & 127) | 128)
    n = Math.floor(n / 128)
  }
  return bytes(...out, n)
}
function key5(password: string, salt: Buffer) {
  const derive = (more: number) => pbkdf2Sync(password, salt, 32768 + more, 32, 'sha256')
  const check = derive(32),
    short = Buffer.alloc(8)
  for (let i = 0; i < 32; i++) short[i % 8] ^= check[i]
  return { key: derive(0), tag: derive(16), check: cat(short, hash(short).subarray(0, 4)) }
}
function hiddenCRC(tag: Buffer, crc: number) {
  const digest = createHmac('sha256', tag).update(u32(crc)).digest()
  let out = 0
  for (let i = 0; i < 32; i += 4) out ^= digest.readUInt32LE(i)
  return out
}
function head5(kind: number, flags: number, body: Buffer, extra = empty, packed?: number) {
  const fields = cat(
    variable(kind),
    variable(flags | (extra.length ? 1 : 0) | (packed != null ? 2 : 0)),
    extra.length ? variable(extra.length) : empty,
    packed != null ? variable(packed) : empty,
    body,
    extra,
  )
  const content = cat(variable(fields.length), fields)
  return cat(u32(crc32(content)), content)
}
function key4(password: string, salt: Buffer) {
  const seed = cat(Buffer.from(password, 'utf16le'), salt),
    h = createHash('sha1'),
    iv = Buffer.alloc(16),
    count = Buffer.alloc(3)
  let done = 0
  for (let i = 0; i < 0x40000; i++) {
    h.update(seed)
    // RAR 4 reuses the input buffer after processing each aligned SHA-1 block.
    for (let at = 64 - (done & 63); at + 64 <= seed.length; at += 64) {
      const w = Array.from({ length: 16 }, (_, k) => seed.readUInt32BE(at + 4 * k))
      for (let t = 16; t < 80; t++) {
        const x = w[(t - 3) & 15] ^ w[(t - 8) & 15] ^ w[(t - 14) & 15] ^ w[t & 15]
        w[t & 15] = (x << 1) | (x >>> 31)
      }
      w.forEach((word, k) => seed.writeUInt32LE(word >>> 0, at + 4 * k))
    }
    count.writeUIntLE(i, 0, 3)
    h.update(count)
    done += seed.length + 3
    if (i % 0x4000 === 0) iv[i / 0x4000] = h.copy().digest()[19]
  }
  return { key: h.digest().subarray(0, 16).swap32(), iv }
}
function head4(kind: number, flags: number, body: Buffer) {
  const content = cat(bytes(kind), u16(flags), u16(7 + body.length), body)
  return cat(u16(crc32(content)), content)
}
function name4(name: string) {
  if (/^[\x00-\x7f]*$/.test(name)) return Buffer.from(name)
  const wide = Buffer.from(name, 'utf16le'),
    parts = [Buffer.from(name.replace(/[^\x00-\x7f]/gu, '?')), bytes(0, 0)]
  for (let i = 0; i < wide.length; i += 8) {
    const slice = wide.subarray(i, i + 8)
    parts.push(bytes(0xaa & (0xff << (8 - slice.length))), slice)
  }
  return Buffer.concat(parts)
}
export function names(name: string, count: number, old = false) {
  return Array.from({ length: count }, (_, i) => {
    if (count === 1 || (old && !i)) return name + '.rar'
    if (old)
      return (
        name +
        '.' +
        String.fromCharCode(114 + Math.floor((i - 1) / 100)) +
        String((i - 1) % 100).padStart(2, '0')
      )
    return name + '.part' + String(i + 1).padStart(Math.max(2, String(count).length), '0') + '.rar'
  })
}
type RarOptions = { names?: boolean; old?: boolean; method?: number; hidden?: boolean }
export const rar4 = (files: Files, name = 'post', volume = 0, password = '', options: RarOptions = {}) =>
  rar(4, files, name, volume, password, options)
export const rar5 = (files: Files, name = 'post', volume = 0, password = '', options: RarOptions = {}) =>
  rar(5, files, name, volume, password, options)
function rar(
  version: number,
  files: Files,
  name: string,
  volume: number,
  password: string,
  { names: sealed = false, old = false, method = 48, hidden = true }: RarOptions,
): Volumes {
  const out: Roll[] = []
  const five = version === 5
  const nameSalt = salt('names', five ? 16 : 8)
  const keyForNames = sealed && !five ? key4(password, nameSalt) : null
  const keyForHeaders = sealed && five ? key5(password, nameSalt) : null
  function shut(header: Buffer, number: number) {
    if (keyForNames) return cat(nameSalt, lock(keyForNames.key, pad(header), keyForNames.iv))
    if (!keyForHeaders) return header
    const iv = salt([out.length, number, header], 16)
    return cat(iv, lock(keyForHeaders.key, pad(header), iv))
  }
  function front(index: number) {
    if (!five) {
      const flags =
        (volume ? 1 : 0) | (volume && !old ? 16 : 0) | (volume && !index ? 256 : 0) | (sealed ? 128 : 0)
      return cat(Buffer.from('Rar!\x1a\x07\0'), head4(0x73, flags, Buffer.alloc(6)))
    }
    const main = head5(
      1,
      0,
      cat(variable(volume ? (index ? 3 : 1) : 0), volume && index ? variable(index) : empty),
    )
    const key = keyForHeaders ? head5(4, 0, cat(bytes(0, 1, 15), nameSalt, keyForHeaders.check)) : empty
    return cat(Buffer.from('Rar!\x1a\x07\x01\0'), key, shut(main, 0))
  }
  let now = new Roll(front(0)),
    number = 1
  function close(last: boolean) {
    now.add(
      shut(
        five ? head5(5, 0, bytes(last ? 0 : 1)) : head4(0x7b, last ? 0x4008 : 0x4009, u16(out.length)),
        99,
      ),
    )
    out.push(now)
    if (!last) {
      now = new Roll(front(out.length))
      number = 1
    }
  }
  for (const [file, data] of files) {
    const film = filmOf(data),
      raw = five ? Buffer.from(file) : name4(file)
    const seed = salt(file, five ? 16 : 8),
      iv = salt([file, 1], 16)
    const v5 = password && five ? key5(password, seed) : null
    const v4 = password && !five ? key4(password, seed) : null
    const stream = password ? new Film(lock(v5?.key ?? v4!.key, pad(film.read()), v4?.iv ?? iv)) : film
    function header(packed: number, crc: number, before: boolean, after: boolean) {
      if (five) {
        let extra = empty
        if (v5) {
          const tweak = hidden && !after
          const record = cat(bytes(1, 0, tweak ? 3 : 1, 15), seed, iv, v5.check)
          extra = cat(variable(record.length), record)
          if (tweak) crc = hiddenCRC(v5.tag, crc)
        }
        const body = cat(
          bytes(4),
          variable(film.size),
          variable(0o100644),
          u32(crc),
          bytes(0, 1),
          variable(raw.length),
          raw,
        )
        return head5(2, (before ? 8 : 0) | (after ? 16 : 0), body, extra, packed)
      }
      const large = high(film.size) || high(packed)
      const flags =
        0x80c0 |
        (before ? 1 : 0) |
        (after ? 2 : 0) |
        (password ? 0x404 : 0) |
        (large ? 256 : 0) |
        (raw.includes(0) ? 512 : 0)
      return head4(
        0x74,
        flags,
        cat(
          u32(packed),
          u32(film.size),
          bytes(3),
          u32(crc),
          u32(0x58210000),
          bytes(29, method),
          u16(raw.length),
          u32(0o100644),
          large ? cat(u32(high(packed)), u32(high(film.size))) : empty,
          raw,
          password ? seed : empty,
        ),
      )
    }
    let at = 0
    while (true) {
      let n = stream.size - at
      if (volume) {
        const reserve = five
          ? header(volume, 0, true, true).length + 32 + (sealed ? 64 : 0)
          : shut(header(high(film.size) ? 2 ** 33 : 0, 0, true, true), 0).length + 40
        const room = volume - now.length - reserve
        if (n && room < 16 && now.length > (five ? front(1).length + 64 : 120)) {
          close(false)
          continue
        }
        n = Math.min(n, Math.max(16, Math.floor(room / 16) * 16))
      }
      const after = at + n < stream.size
      now.add(shut(header(n, after ? stream.crc(at, n) : film.crc(0, film.size), at > 0, after), number++))
      now.add(stream, at, n)
      at += n
      if (!after) break
      close(false)
    }
  }
  close(true)
  return names(name, out.length, old).map((n, i) => [n, out[i]])
}

export function pieces(name: string, data: Film | Buffer, size: number) {
  const film = filmOf(data),
    out: Volumes = []
  for (let at = 0; at < film.size; at += size) {
    const roll = new Roll()
    roll.add(film, at, Math.min(size, film.size - at))
    out.push([name + '.' + String(out.length + 1).padStart(3, '0'), roll])
  }
  return out
}
function split(name: string, data: Buffer, volume: number): Volumes {
  return volume ? pieces(name, data, volume) : [[name, new Roll(data)]]
}

// ZIP fixtures, including the original PKWARE and WinZip password formats.
function oldLock(password: string, data: Buffer) {
  let a = 0x12345678,
    b = 0x23456789,
    c = 0x34567890
  function update(x: number) {
    a = ~crc32(bytes(x), ~a >>> 0)
    b = Math.imul(b + (a & 255), 134775813) + 1
    c = ~crc32(bytes(b >>> 24), ~c >>> 0)
  }
  for (const x of Buffer.from(password)) update(x)
  return Buffer.from(
    data.map((x) => {
      const t = (c | 2) & 65535
      update(x)
      return x ^ ((t * (t ^ 1)) >>> 8)
    }),
  )
}
export function zipped(
  files: Files,
  name = 'post',
  password = '',
  { how = 'deflate', strength = 3, volume = 0, modes = {} as Record<string, number> } = {},
) {
  const body: Buffer[] = [],
    directory: Buffer[] = []
  let offset = 0
  for (const [file, d] of files) {
    const data = filmOf(d).read(),
      raw = Buffer.from(file)
    let crc = crc32(data),
      method = how === 'deflate' && data.length ? 8 : 0
    let packed: Buffer = method ? deflateRawSync(data, { level: 9 }) : data
    let flags = 0x800,
      extra: Buffer = empty
    if (password && data.length) {
      flags |= 1
      if (strength) {
        const size = 8 + strength * 8,
          s = salt(file, size / 2)
        const keys = pbkdf2Sync(password, s, 1000, size * 2 + 2, 'sha1')
        const counter = Buffer.alloc(Math.ceil(packed.length / 16) * 16)
        for (let i = 0; i < counter.length; i += 16) counter.writeUInt32LE(i / 16 + 1, i)
        const stream = lock(keys.subarray(0, size), counter)
        const ciphertext = Buffer.from(packed.map((x, i) => x ^ stream[i]))
        const mac = createHmac('sha1', keys.subarray(size, 2 * size))
          .update(ciphertext)
          .digest()
        packed = cat(s, keys.subarray(-2), ciphertext, mac.subarray(0, 10))
        extra = cat(u16(0x9901), u16(7), u16(2), u16(0x4541), bytes(strength), u16(method))
        method = 99
        crc = 0
      } else packed = oldLock(password, cat(salt(file, 11), bytes(crc >>> 24), packed))
    }
    const about = cat(
      u16(flags),
      u16(method),
      u16(0),
      u16(0x5821),
      u32(crc),
      u32(packed.length),
      u32(data.length),
      u16(raw.length),
      u16(extra.length),
    )
    directory.push(
      cat(
        u32(0x02014b50),
        u16(0x31e),
        u16(method === 99 ? 51 : 20),
        about,
        Buffer.alloc(6),
        u32((modes[file] ?? 0o100644) << 16),
        u32(offset),
        raw,
        extra,
      ),
    )
    const local = cat(u32(0x04034b50), u16(method === 99 ? 51 : 20), about, raw, extra)
    body.push(local, packed)
    offset += local.length + packed.length
  }
  const listed = Buffer.concat(directory)
  return split(
    name + '.zip',
    cat(
      ...body,
      listed,
      u32(0x06054b50),
      u32(0),
      u16(files.length),
      u16(files.length),
      u32(listed.length),
      u32(offset),
      u16(0),
    ),
    volume,
  )
}

// 7z uses a variable-length integer with the high bits of its first byte counting further bytes.
function number7(x: number) {
  for (let i = 0; i < 8; i++)
    if (x < 2 ** (7 * i + 7))
      return cat(bytes((0xff00 >> i) | Math.floor(x / 2 ** (8 * i))), u64(x).subarray(0, i))
  return cat(bytes(255), u64(x))
}
const field = (tag: number, data: Buffer) => cat(bytes(tag), number7(data.length), data)
function bits(flags: boolean[]) {
  const out = Buffer.alloc(Math.ceil(flags.length / 8))
  flags.forEach((x, i) => {
    if (x) out[i >> 3] |= 128 >> (i % 8)
  })
  return out
}
function key7(password: string) {
  const word = Buffer.from(password, 'utf16le'),
    hash = createHash('sha256'),
    stride = word.length + 8
  const batch = Buffer.alloc(stride * 1024)
  for (let i = 0; i < batch.length; i += stride) word.copy(batch, i)
  for (let i = 0; i < 2 ** 19; i += 1024) {
    for (let j = 0; j < 1024; j++) batch.writeUInt32LE(i + j, j * stride + word.length)
    hash.update(batch)
  }
  return hash.digest()
}
function pack7(data: Buffer, how: string, window: number): [Buffer, Buffer, Buffer] {
  if (how === 'copy') return [data, bytes(0), empty]
  const second = how === 'lzma2'
  const packed = execFileSync(
    'xz',
    ['--stdout', '--format=raw', `--${second ? 'lzma2' : 'lzma1'}=dict=${window},lc=3,lp=0,pb=2`],
    { input: data, maxBuffer: data.length + 1024 * 1024 },
  )
  if (!second) return [packed, bytes(3, 1, 1), cat(bytes(93), u32(window))]
  let p = 0
  while ((2 | (p & 1)) * 2 ** ((p >> 1) + 11) < window) p++
  return [packed, bytes(0x21), bytes(p)]
}
export function seven(
  files: Files,
  name = 'post',
  password = '',
  {
    names = false,
    how = 'lzma2',
    volume = 0,
    window = 1 << 20,
    attributes = null as Record<string, number> | null,
  } = {},
) {
  const key = password ? key7(password) : null
  let body: Buffer = empty
  function streams(parts: Buffer[], method: string, header = false) {
    const data = Buffer.concat(parts)
    let [packed, id, about] = pack7(data, method, window)
    const coders: [Buffer, Buffer, number][] = [[id, about, data.length]]
    if (key) {
      const iv = salt(header ? 'names' : 'data', 16)
      coders.push([bytes(6, 241, 7, 1), cat(bytes(83, 15), iv), packed.length])
      packed = lock(key, pad(packed), iv)
    }
    const offset = body.length
    body = cat(body, packed)
    return cat(
      bytes(6),
      number7(offset),
      bytes(1, 9),
      number7(packed.length),
      bytes(0, 7, 11, 1, 0, coders.length),
      ...coders.map(([m, a]) =>
        a.length ? cat(bytes(m.length | 32), m, number7(a.length), a) : cat(bytes(m.length), m),
      ),
      key ? bytes(0, 1) : empty,
      bytes(12),
      ...coders.map(([, , n]) => number7(n)),
      header
        ? empty
        : cat(
            bytes(0, 8, 13),
            number7(parts.length),
            parts.length > 1 ? cat(bytes(9), ...parts.slice(0, -1).map((b) => number7(b.length))) : empty,
          ),
      bytes(10, 1),
      ...parts.map((b) => u32(crc32(b))),
      bytes(0, 0),
    )
  }
  const full = files.filter(([, d]) => filmOf(d).size),
    blank = files.filter(([, d]) => !filmOf(d).size)
  const ordered = [...full, ...blank].map(([n]) => n)
  let head = cat(
    bytes(1),
    full.length
      ? cat(
          bytes(4),
          streams(
            full.map(([, d]) => filmOf(d).read()),
            how,
          ),
        )
      : empty,
    bytes(5),
    number7(files.length),
    blank.length
      ? cat(
          field(14, bits(ordered.map((_, i) => i >= full.length))),
          field(15, bits(blank.map(([n]) => !n.endsWith('/')))),
        )
      : empty,
    field(17, cat(bytes(0), ...ordered.map((n) => Buffer.from(n.replace(/\/+$/, '') + '\0', 'utf16le')))),
    attributes ? field(21, cat(bytes(1, 0), ...ordered.map((n) => u32(attributes[n] ?? 32)))) : empty,
    bytes(0, 0),
  )
  if (names) head = cat(bytes(23), streams([head], 'lzma', true))
  const start = cat(u64(body.length), u64(head.length), u32(crc32(head)))
  return split(
    name + '.7z',
    cat(Buffer.from('377abcaf271c0004', 'hex'), u32(crc32(start)), start, body, head),
    volume,
  )
}

function samples(folder: string) {
  const many = (n: number, fn: (i: number) => Buffer) =>
    Buffer.concat(Array.from({ length: n }, (_, i) => fn(i)))
  const text = many(8000, (i) =>
    Buffer.from(`The ${(i * i) % 9973} lanterns of the harbour were counted twice. `),
  )
  const film = cat(
    bytes(26, 69, 223, 163),
    many(9000, (i) => hash(String(i))),
  )
  const long = many(60, (i) =>
    cat(
      text.subarray((i * 977) % 300000).subarray(0, 30000),
      film.subarray((i * 311) % 200000).subarray(0, 3000),
    ),
  )
  type Sample = [string, Buffer][]
  const files: Sample = [
    ['Paper Lanterns/film.mkv', film],
    ['Paper Lanterns/film.srt', text],
    ['empty.nfo', empty],
    ['räksmörgås.txt', text.subarray(0, 777)],
  ]
  const big: Sample = [...files, ['long.txt', long]],
    one: Sample = [['film.mkv', film]]
  const volume = 70000,
    word = 'lantern',
    password = 'a password with thirty letters',
    told = {}
  function put(kind: string, parts: Volumes, password = '', inside = files) {
    mkdirSync(join(folder, kind), { recursive: true })
    for (const [n, r] of parts) writeFileSync(join(folder, kind, n), r.read())
    told[kind] = {
      files: parts.map(([n]) => n),
      password,
      inside: inside.map(([name, d]) => ({ name, bytes: d.length, crc: crc32(d) })),
    }
  }
  for (const rar of [rar4, rar5]) {
    const prefix = rar === rar4 ? 'rar4' : 'rar5'
    put(prefix, rar(files))
    put(prefix + '-volumes', rar(files, 'post', volume))
    put(prefix + '-old-names', rar(files, 'post', volume, '', { old: true }))
    put(prefix + '-locked', rar(files, 'post', volume, word), word)
    put(prefix + '-locked-names', rar(files, 'post', volume, password, { names: true }), password)
  }
  put('rar5-plain-sums', rar5(files, 'post', volume, word, { hidden: false }), word)
  put('rar4-locked-film', rar4(one, 'post', volume, word), word, one)
  put('7z-copy', seven(files, 'post', '', { how: 'copy', volume }))
  put('7z-lzma', seven(big, 'post', '', { how: 'lzma' }), '', big)
  put('7z-lzma2', seven(big, 'post', '', { volume }), '', big)
  put('7z-locked', seven(files, 'post', word, { how: 'copy' }), word)
  put('7z-locked-names', seven(big, 'post', password, { names: true }), password, big)
  put('zip-store', zipped(files, 'post', '', { how: 'store' }))
  put('zip-deflate', zipped(big, 'post', '', { volume }), '', big)
  put('zip-aes', zipped(files, 'post', word), word)
  put('zip-aes-128', zipped(files, 'post', word, { strength: 1, how: 'store' }), word)
  put('zip-old-lock', zipped(files, 'post', word, { strength: 0 }), word)
  put('pieces', pieces('film.mkv', film, volume), '', one)
  const readme: Sample = [['readme.txt', Buffer.from('Hello.')]]
  const inner: Sample = rar5(files, 'inner', volume).map(([n, r]) => [n, r.read()])
  put('inside', zipped([...inner, ...readme], 'post', '', { how: 'store' }), '', [...files, ...readme])
  writeFileSync(join(folder, 'told.json'), JSON.stringify(told))
}
if (import.meta.main) samples(process.argv[2])
