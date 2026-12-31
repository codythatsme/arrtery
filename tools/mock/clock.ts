import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { nowSeconds, elapsed } from './fixtures.ts'

// Development builds read this same file. A leading '=' freezes the clock, a signed offset moves it.
export class Clock {
  shift: number
  still: number | null
  path?: string
  jumped = 0
  pace = 1
  timer?: NodeJS.Timeout
  constructor(at: number | null, path?: string, stopped = false) {
    this.shift = at == null ? 0 : at - nowSeconds()
    this.still = stopped ? (at ?? nowSeconds()) : null
    this.path = path
    this.publish()
  }
  now() {
    return this.still ?? nowSeconds() + this.shift
  }
  set(at: number) {
    if (this.still != null) this.still = at
    else this.shift = at - nowSeconds()
    this.publish()
  }
  advance(seconds: number) {
    if (this.still != null) this.still += seconds
    else this.shift += seconds
    this.publish()
  }
  jump(seconds: number) {
    this.jumped += seconds
    this.advance(seconds)
  }
  hurry(pace: number) {
    this.pace = Math.max(1, Number(pace))
    clearInterval(this.timer)
    let then = elapsed()
    if (this.pace > 1)
      this.timer = setInterval(() => {
        const now = elapsed()
        if (this.still == null) this.advance((now - then) * (this.pace - 1))
        then = now
      }, 50)
  }
  stop() {
    this.still = this.now()
    this.publish()
  }
  run() {
    if (this.still != null) {
      this.shift = this.still - nowSeconds()
      this.still = null
      this.publish()
    }
  }
  line() {
    return (
      (this.still != null
        ? '=' + this.still.toFixed(3)
        : (this.shift >= 0 ? '+' : '') + this.shift.toFixed(3)) +
      (this.jumped ? ' ' + this.jumped.toFixed(3) : '') +
      '\n'
    )
  }
  publish() {
    if (this.path) {
      writeFileSync(this.path + '.new', this.line())
      renameSync(this.path + '.new', this.path)
    }
  }
}
export function left_at(file: string) {
  try {
    const line = readFileSync(file, 'utf8').split(/\s+/)[0]
    const at = line.startsWith('=') ? Number(line.slice(1)) : nowSeconds() + Number(line)
    if (Number.isFinite(at)) return at
  } catch {}
  return null
}
export function moment(text) {
  if (text !== '' && Number.isFinite(Number(text))) return Number(text)
  const date = Date.parse(/T/.test(text) && !/(Z|[+-]\d\d:\d\d)$/.test(text) ? text + 'Z' : text)
  if (!Number.isFinite(date)) throw Error('invalid moment ' + text)
  return date / 1000
}
export function iso(at: number, fmt = '%Y-%m-%dT%H:%M:%SZ') {
  const s = new Date(at * 1000).toISOString()
  const parts = {
    Y: s.slice(0, 4),
    m: s.slice(5, 7),
    d: s.slice(8, 10),
    H: s.slice(11, 13),
    M: s.slice(14, 16),
    S: s.slice(17, 19),
  }
  return fmt.replace(/%([YmdHMS])/g, (_, k) => parts[k])
}
export function rfc822(at: number, zone = '+0000') {
  return new Date(at * 1000).toUTCString().replace('GMT', zone)
}
