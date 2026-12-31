import { createHash } from 'node:crypto'
import { crc32 } from 'node:zlib'
import { Random, present, range, enumerate, integer, splitOnce } from './fixtures.ts'
import * as boxes from './boxes.ts'
import * as video from './video.ts'

// A post as it lies on a news server: files, each cut into articles, and the list of them that an indexer hands out.
//
// What is inside is about 200 KB for each video, whatever the post says it comes to: the list and the indexers say the large
// number, and the articles are as small as what is in them. A development build of arrtery takes such a video for the real one,
// because it says who made it. A post that is `whole` is really as large as it says: its noise is made while it is sent, a piece
// at a time.
//
// People have habits here as well: some post RAR 5 in volumes, some RAR 4 with its old names, some 7z cut in pieces, and some
// the video as it is. MOSSY hides every name: neither the list nor an article says what anything is called.
export const ARTICLE = 716800
export const PIECES = 24

export const ID = new RegExp('<([0-9a-f]{20})\\.(\\d+)\\.(\\d+)@mock\\.example>', '')
export const HABITS = { LANTRN: 'rar4', MOSSY: 'rar-shut', CRUMB: '7z', '[Tansu]': 'plain' }
export class Noise {
  declare block
  declare size

  // Bytes that nobody can make smaller, as many as somebody wants, and never all of them at once.
  BLOCK = 1 << 20
  constructor(seed, size) {
    ;[this.block, this.size] = [
      createHash('shake256', { outputLength: this.BLOCK })
        .update(Buffer.from(String(seed)))
        .digest(),
      size,
    ]
  }
  get length() {
    return this.size
  }
  read(a, b) {
    const out = []
    while (a < Math.min(b, this.size)) {
      const [n, at] = [Math.floor(a / this.BLOCK), a % this.BLOCK]
      const turn = (at + n * 7919) % this.BLOCK
      let some = Math.min(b, this.size) - a
      some = Math.min(some, this.BLOCK - at, this.BLOCK - turn)
      out.push(this.block.slice(turn, turn + some))
      a += some
    }
    return Buffer.concat(out)
  }
}
export class Rope {
  declare pieces
  declare size

  // Pieces one after the other, read as if they were one.
  constructor(pieces) {
    this.pieces = pieces.filter((p) => present(p.length))
    this.size = this.pieces.map((p) => p.length).reduce((total, item) => total + Number(item), 0)
  }
  get length() {
    return this.size
  }
  read(a, b) {
    let [out, at] = [[], 0]
    for (const p of this.pieces) {
      if (a < at + p.length && b > at) {
        const [x, y] = [Math.max(0, a - at), Math.min(p.length, b - at)]
        out.push('read' in Object(p) ? p.read(x, y) : p.slice(x, y))
      }
      at += p.length
    }
    return Buffer.concat(out)
  }
  crc() {
    let crc = 0
    for (const a of range(0, this.size, 4 << 20)) {
      crc = crc32(this.read(a, a + (4 << 20)), crc)
    }
    return crc
  }
}
export class File {
  declare name
  declare data
  declare grain
  declare repair
  declare parts

  // One file of a post, as the articles call it.
  constructor(name, data, grain, repair = false) {
    ;[this.name, this.data, this.grain, this.repair] = [
      name,
      data instanceof Rope ? data : new Rope([data]),
      grain,
      repair,
    ]
    this.parts = Math.max(1, -Math.floor(-this.data.length / grain))
  }
  span(part) {
    return [(part - 1) * this.grain, Math.min(part * this.grain, this.data.length)]
  }
}
export class Upload {
  declare post
  declare claims: Record<string, any>
  declare files: any[]
  declare articles
  declare order
  declare needed
  declare hidden
  declare size

  constructor(post) {
    ;[this.post, this.claims] = [post, {}]
    const [hidden, content] = [post.group === 'MOSSY', Upload.inside(post)]
    const total = content.map(([, d]) => d.length).reduce((total, item) => total + Number(item), 0)
    const password = post.password || (post.trouble === 'locked' ? 'nobody knows' : '')
    let kind = post.box || (post.whole && !present(password) ? 'plain' : (HABITS[post.group] ?? 'rar'))
    if (kind === 'plain' && password) {
      kind = 'rar'
    }
    const base = present(hidden)
      ? createHash('md5')
          .update(Buffer.from(post.id + 'hidden'))
          .digest('hex')
      : post.name
    if (kind === 'plain') {
      var files = content.map(([n, d]) => [splitOnce(n, '/', true).at(-1), d])
    } else {
      files = boxes.BOXES[kind](
        content.map(([n, d]) => [n, d instanceof Rope ? d.read(0, d.length) : d]),
        base,
        password,
        Math.max(5000, Math.floor(total / 11)),
      )
    }
    let mend = kind === 'plain' ? [] : boxes.repair(files, base, present(post.whole) ? 3 : 9)
    if (present(hidden)) {
      ;[files, mend] = [files, mend].map((some) =>
        some.map(([n, d]) => [
          createHash('md5')
            .update(Buffer.from(base + n))
            .digest('hex'),
          d,
        ]),
      )
    }
    const grain = present(post.whole)
      ? ARTICLE
      : Math.max(
          2000,
          -Math.floor(
            -files.map(([, d]) => d.length).reduce((total, item) => total + Number(item), 0) / PIECES,
          ),
        )
    this.files = [
      ...files.map(([n, d]) => new File(n, d, grain)),
      ...mend.map(([n, d]) => new File(n, d, grain, true)),
    ]
    this.articles = enumerate(this.files, 1).flatMap(([i, f]) => range(1, f.parts + 1).map((n) => [i, n]))
    this.order = Object.fromEntries(enumerate(this.articles).map(([i, a]) => [a, i]))
    this.needed = this.files
      .filter((f) => !present(f.repair))
      .map((f) => f.parts)
      .reduce((total, item) => total + Number(item), 0)
    this.hidden = hidden
    this.share(
      post.bytes,
      this.articles.filter((a) => hidden || !present(this.files[a[0] - 1].repair)),
    )
  }
  static inside(post) {
    if (!present(post.whole)) {
      return post.files()
    }
    const [name, head] = post.files().filter(([n, d]) => n.endsWith('.mkv'))[0] ?? null
    const rest = Math.max(0, post.bytes - head.length - 9)
    return [
      [
        name,
        new Rope([
          head,
          Buffer.concat([Buffer.from('ì', 'latin1'), video.elementSize(rest)]),
          new Noise(post.id, rest),
        ]),
      ],
    ]
  }
  share(bytes, counted) {
    // What the list says each article comes to: together what the post says.
    const size = (a) => {
      const [x, y] = this.files[a[0] - 1].span(a[1])
      return y - x
    }
    const all = Math.max(
      1,
      counted.map((a) => size(a)).reduce((total, item) => total + Number(item), 0),
    )
    this.claims = Object.fromEntries(this.articles.map((a) => [a, Math.floor((size(a) * bytes) / all)]))
    this.claims[counted.at(-1)] +=
      bytes - counted.map((a) => this.claims[a]).reduce((total, item) => total + Number(item), 0)
    this.size = this.articles.map((a) => size(a)).reduce((total, item) => total + Number(item), 0)
  }
  subject(i, f) {
    const [count, end] = [this.files.length, `yEnc (1/${f.parts})`]
    if (this.post.group === 'KITE') {
      return `"${f.name}" ${end} ${f.data.length}`
    }
    if (present(this.hidden)) {
      return `${f.name.slice(0, 16)} [${i}/${count}] - ${end}`
    }
    return `[${String(i).padStart(2, '0')}/${String(count).padStart(2, '0')}] - "${f.name}" ${end}`
  }
  nzb() {
    // The message ids are what makes two posts the same post, whoever lists them.
    const esc = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')
    const p = this.post
    let meta = `  <meta type="title">${esc(p.name)}</meta>\n`
    if (p.password && p.trouble !== 'locked' && p.tells === 'nzb') {
      meta += `  <meta type="password">${esc(p.password)}</meta>\n`
    }
    const out = []
    for (const [i, f] of enumerate(this.files, 1)) {
      const segments = range(1, f.parts + 1)
        .map(
          (n) =>
            `      <segment bytes="${this.claims[[i, n].join(',')]}" number="${n}">${p.id}.${String(i).padStart(2, '0')}.${n}@mock.example</segment>\n`,
        )
        .join('')
      out.push(
        `  <file poster="nobody &lt;nobody@example.com&gt;" date="${integer(p.posted)}" subject="${esc(this.subject(i, f))}">\n    <groups>\n      <group>alt.binaries.example</group>\n    </groups>\n    <segments>\n${segments}    </segments>\n  </file>\n`,
      )
    }
    return Buffer.from(
      `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE nzb PUBLIC "-//newzBin//DTD NZB 1.1//EN" "http://www.newzbin.com/DTD/nzb/nzb-1.1.dtd">\n<nzb xmlns="http://www.newzbin.com/DTD/2003/nzb">\n <head>\n${meta} </head>\n${out.join('')}</nzb>\n`,
    )
  }
  // Encode one article. A damaged article can also have a valid CRC for the damaged bytes.
  body(i: number, n: number, spoil = '') {
    const file = this.files[i - 1],
      [a, b] = file.span(n),
      data = file.data.read(a, b)
    let crc = crc32(data)
    if (spoil) {
      const at = new Random(i + '.' + n).randrange(Math.max(1, data.length - 40))
      for (let j = at; j < Math.min(data.length, at + 40); j++) data[j] ^= 90
      if (spoil === 'right') crc = crc32(data)
    }
    const head = `=ybegin part=${n} total=${file.parts} line=128 size=${file.data.length} name=${file.name}\r\n=ypart begin=${a + 1} end=${b}\r\n`
    const encoded = Buffer.allocUnsafe(data.length * 3)
    let p = 0,
      column = 0
    for (const byte of data) {
      if (column >= 128) {
        encoded[p++] = 13
        encoded[p++] = 10
        column = 0
      }
      let v = (byte + 42) & 255
      if (!column && v === 46) encoded[p++] = 46
      if (v === 61 || v === 0 || v === 10 || v === 13) {
        encoded[p++] = 61
        column++
        v += 64
      }
      encoded[p++] = v
      column++
    }
    const tail = `\r\n=yend size=${b - a} part=${n} pcrc32=${crc.toString(16).padStart(8, '0')}\r\n`
    return Buffer.concat([Buffer.from(head), encoded.subarray(0, p), Buffer.from(tail)])
  }
}
class Uploads {
  kept = new Map<string, Upload>()
  of(post) {
    const key = JSON.stringify([
      post.id,
      post.trouble,
      post.password,
      post.tells,
      post.bytes,
      post.whole,
      post.box,
    ])
    const value = this.kept.get(key) ?? new Upload(post)
    this.kept.delete(key)
    this.kept.set(key, value)
    if (this.kept.size > 24) this.kept.delete(this.kept.keys().next().value!)
    return value
  }
}
export const UPLOADS = new Uploads()
