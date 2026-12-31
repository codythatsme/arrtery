// Helpers shared by the service fixtures and the browser's example server.
import * as fs from 'node:fs'
import * as paths from 'node:path'
import { createHash } from 'node:crypto'
export const nowSeconds = () => Date.now() / 1000
export const elapsed = () => performance.now() / 1000
export const isRecord = (v: any) =>
  v != null && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype
export function present(v: any) {
  if (Array.isArray(v) || Buffer.isBuffer(v)) return v.length > 0
  if (v instanceof Set) return v.size > 0
  return isRecord(v) ? Object.keys(v).length > 0 : Boolean(v)
}
export function orElse(...values: any[]) {
  return values.find(present) ?? values.at(-1)
}
export function countOf(value: any) {
  return value instanceof Set ? value.size : isRecord(value) ? Object.keys(value).length : value.length
}
export function take(obj, key) {
  const value = obj[key]
  delete obj[key]
  return value ?? null
}
export function clear(items) {
  if (Array.isArray(items)) items.length = 0
  else if (items instanceof Set) items.clear()
  else for (const k of Object.keys(items)) delete items[k]
}
export function removeItem(list, item) {
  const i = list.indexOf(item)
  if (i >= 0) list.splice(i, 1)
}
export function methodOf(service, key) {
  return service?.[key]?.bind(service)
}
export function contains(collection, value) {
  if (collection instanceof Set) return collection.has(value)
  if (Array.isArray(collection))
    return Array.isArray(value)
      ? collection.some((v) => Array.isArray(v) && compare(v, value) === 0)
      : collection.includes(value)
  if (typeof collection === 'string' || Buffer.isBuffer(collection)) return collection.includes(value)
  return collection != null && Object.hasOwn(collection, value)
}
export function compare(a, b): number {
  if (Array.isArray(a) && Array.isArray(b)) {
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
      const order = compare(a[i], b[i])
      if (order) return order
    }
    return a.length - b.length
  }
  return a === b ? 0 : a < b ? -1 : 1
}
export function by(key, descending = false) {
  return (a, b) => compare(key(a), key(b)) * (descending ? -1 : 1)
}
export function range(start: number, end?: number, step = 1) {
  if (end == null) {
    end = start
    start = 0
  }
  return Array.from({ length: Math.ceil((end - start) / step) }, (_, i) => start + i * step)
}
export function* counter(n: number) {
  while (true) yield n++
}
export function zip(...lists: any[]) {
  return range(Math.min(...lists.map((a) => a.length))).map((i) => lists.map((a) => a[i]))
}
export function enumerate(list, start = 0) {
  return Array.from(list, (v, i) => [i + start, v]) as [number, any][]
}
export function numeric(value) {
  if (value == null || value === '' || !Number.isFinite(Number(value))) throw Error('expected a number')
  return Number(value)
}
export function integer(value) {
  return Math.trunc(numeric(value))
}
export function roundTo(value: number, places = 0) {
  return Number(value.toFixed(places))
}
export function partition(value: string, sep: string) {
  const at = value.indexOf(sep)
  return at < 0 ? [value, '', ''] : [value.slice(0, at), sep, value.slice(at + sep.length)]
}
export function splitOnce(value: string, sep: string, last = false) {
  const at = last ? value.lastIndexOf(sep) : value.indexOf(sep)
  return at < 0 ? [value] : [value.slice(0, at), value.slice(at + sep.length)]
}
export function trimChars(value: string, chars: string, side: string) {
  let a = 0,
    b = value.length
  if (side !== 'r') while (a < b && chars.includes(value[a])) a++
  if (side !== 'l') while (b > a && chars.includes(value[b - 1])) b--
  return value.slice(a, b)
}
export function translate(text: string, table) {
  return [...text].map((c) => (Object.hasOwn(table, c) ? table[c] : c)).join('')
}
export function formatFields(pattern: string, values) {
  return pattern.replace(/\{(\w+)(?::0?(\d+)d)?\}/g, (_, key, width) =>
    String(values[key]).padStart(Number(width) || 0, '0'),
  )
}
export function escape(s: string) {
  return s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}
export function quoteattr(s: string) {
  return '"' + escape(s).replaceAll('"', '&quot;') + '"'
}
export function queryString(values) {
  return new URLSearchParams(values).toString()
}
export function queryPairs(text) {
  return [...new URLSearchParams(text)]
}
export function parseUrl(value) {
  const url = new URL(value, 'http://localhost')
  return {
    path: url.pathname,
    query: url.search.slice(1),
    netloc: url.host,
    scheme: url.protocol.slice(0, -1),
  }
}
export function base32(bytes: Buffer) {
  let out = '',
    n = 0,
    bits = 0
  for (const byte of bytes) {
    n = (n << 8) | byte
    bits += 8
    while (bits >= 5) {
      bits -= 5
      out += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[(n >>> bits) & 31]
    }
  }
  if (bits) out += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[(n << (5 - bits)) & 31]
  return out.padEnd(Math.ceil(out.length / 8) * 8, '=')
}
export function splitExt(path) {
  const suffix = paths.extname(path)
  return [path.slice(0, path.length - suffix.length), suffix]
}
export const isDir = (p: string) => fs.statSync(p, { throwIfNoEntry: false })?.isDirectory() ?? false
export const isFile = (p: string) => fs.statSync(p, { throwIfNoEntry: false })?.isFile() ?? false
export const fileSize = (p: string) => fs.statSync(p).size
export const relative = (to, from) => paths.relative(from, to)
export function copy(from, to) {
  fs.copyFileSync(from, isDir(to) ? paths.join(to, paths.basename(from)) : to)
}
export function removeTree(path) {
  if (path) fs.rmSync(path, { force: true, recursive: true })
}
export function canonical(path: string) {
  let dir = paths.resolve(path)
  while (!fs.existsSync(dir)) dir = paths.dirname(dir)
  return paths.join(fs.realpathSync(dir), paths.relative(dir, paths.resolve(path)))
}
export function walk(dir: string): [string, string[], string[]][] {
  if (!isDir(dir)) return []
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  const dirs = entries.filter((f) => f.isDirectory()).map((f) => f.name)
  return [
    [dir, dirs, entries.filter((f) => f.isFile()).map((f) => f.name)],
    ...dirs.flatMap((d) => walk(paths.join(dir, d))),
  ]
}
export function addDays(day: string, days: number) {
  return new Date(Date.parse(day) + days * 86400000).toISOString().slice(0, 10)
}
export function weekday(day: string) {
  return (new Date(day).getUTCDay() + 6) % 7
}
const zones = new Map<string, Intl.DateTimeFormat>()
export function localTime(at: number, timeZone: string) {
  if (!zones.has(timeZone))
    zones.set(
      timeZone,
      new Intl.DateTimeFormat('sv-SE', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
      }),
    )
  const [day, time] = zones
    .get(timeZone)!
    .format(at * 1000)
    .split(' ')
  return {
    year: Number(day.slice(0, 4)),
    day,
    time: time.slice(0, 5),
    timestamp: Date.parse(day + 'T' + time + 'Z') / 1000,
  }
}
export function airtime(day: string, h: number, m: number, zone: string) {
  const target = Date.parse(day) / 1000 + h * 3600 + m * 60
  let at = target
  for (let i = 0; i < 2; i++) at += target - localTime(at, zone).timestamp
  return at
}
// Fraction of matching characters, counting the longest common run and the matching pieces on either side.
export function similarity(a: string, b: string) {
  function matches(x: string, y: string): number {
    let best = 0,
      p = 0,
      q = 0
    for (let i = 0; i < x.length; i++)
      for (let j = 0; j < y.length; j++) {
        let n = 0
        while (i + n < x.length && x[i + n] === y[j + n]) n++
        if (n > best) {
          best = n
          p = i
          q = j
        }
      }
    return best
      ? best + matches(x.slice(0, p), y.slice(0, q)) + matches(x.slice(p + best), y.slice(q + best))
      : 0
  }
  return (2 * matches(a, b)) / (a.length + b.length)
}

// Every title, post and drawing gets its own reproducible random stream.
export class Random {
  state: number
  constructor(seed) {
    this.state = createHash('sha256').update(String(seed)).digest().readUInt32LE()
  }
  random() {
    let x = this.state
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    this.state = x >>> 0
    return this.state / 4294967296
  }
  gauss(mean = 0, deviation = 1) {
    return (
      mean + deviation * Math.sqrt(-2 * Math.log(1 - this.random())) * Math.cos(2 * Math.PI * this.random())
    )
  }
  uniform(a, b) {
    return a + (b - a) * this.random()
  }
  randrange(a, b?) {
    return Math.floor(b == null ? this.random() * a : this.uniform(a, b))
  }
  randint(a, b) {
    return this.randrange(a, b + 1)
  }
  choice(a) {
    return a[this.randrange(a.length)]
  }
  choices(a, weights) {
    let n = this.random() * weights.reduce((x, y) => x + y, 0)
    return [a[weights.findIndex((w) => (n -= w) < 0)]]
  }
  shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = this.randrange(i + 1)
      ;[a[i], a[j]] = [a[j], a[i]]
    }
    return a
  }
  sample(a, n) {
    return this.shuffle([...a]).slice(0, n)
  }
}
