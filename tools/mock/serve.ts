// One loopback HTTP listener for all the services. Keep the wire spelling of headers and query pairs for the tests.
import { createServer } from 'node:http'
import { isUtf8 } from 'node:buffer'
import { setTimeout as delay } from 'node:timers/promises'
import { escape } from './fixtures.ts'
type Pairs = [string, string][]
class Request {
  method: string
  path: string
  query: Pairs
  headers: Pairs
  body: Buffer
  host: string
  base: string
  raw_query: string
  fields?: [Pairs, Record<string, [string, Buffer]>]
  constructor(method, path, query, headers, body, host, base, raw) {
    Object.assign(this, { method, path, query, headers, body, host, base, raw_query: raw })
  }
  arg(name, fallback = null) {
    return (
      this.query.find(([k]) => k === name)?.[1] ?? this.form()[0].find(([k]) => k === name)?.[1] ?? fallback
    )
  }
  number(name, fallback = 0) {
    const value = this.arg(name, fallback)
    return /^[-+]?\d+$/.test(value) ? Number(value) : fallback
  }
  header(name, fallback = '') {
    return this.headers.find(([k]) => k.toLowerCase() === name.toLowerCase())?.[1] ?? fallback
  }
  json() {
    try {
      return JSON.parse(this.body.toString() || '{}')
    } catch {
      return null
    }
  }
  form() {
    if (this.fields) return this.fields
    const kind = this.header('Content-Type'),
      fields: Pairs = [],
      files = Object.create(null)
    if (kind.startsWith('application/x-www-form-urlencoded'))
      fields.push(...new URLSearchParams(this.body.toString()))
    const boundary = kind.match(/boundary="?([^";]+)/i)?.[1]
    if (kind.startsWith('multipart/form-data') && boundary) {
      for (const part of ('\r\n' + this.body.toString('latin1')).split('\r\n--' + boundary).slice(1)) {
        if (part.startsWith('--')) break
        const at = part.indexOf('\r\n\r\n')
        if (at < 0) continue
        const head = Buffer.from(part.slice(0, at), 'latin1').toString(),
          data = Buffer.from(part.slice(at + 4), 'latin1')
        const name = head.match(/\bname="([^"]*)"/i)?.[1] ?? '',
          file = head.match(/\bfilename="([^"]*)"/i)
        if (file) files[name] = [file[1], data]
        else fields.push([name, data.toString()])
      }
    }
    this.fields = [fields, files]
    return this.fields
  }
}
export class Reply {
  status: number
  kind: string
  headers: Pairs
  body: Buffer
  constructor(
    status = 200,
    body: string | Buffer = '',
    kind = 'text/plain; charset=utf-8',
    headers: Pairs = [],
  ) {
    this.status = status
    this.kind = kind
    this.headers = headers
    this.body = Buffer.from(body)
  }
}
export const as_json = (data, status = 200, headers: Pairs = []) =>
  new Reply(status, JSON.stringify(data), 'application/json; charset=utf-8', headers)
export const as_xml = (text, status = 200, headers: Pairs = [], kind = 'text/xml; charset=utf-8') =>
  new Reply(status, '<?xml version="1.0" encoding="UTF-8"?>\n' + text, kind, headers)
export function element(tag, data): string {
  let attrs = '',
    children = ''
  for (const [name, value] of Object.entries<any>(data)) {
    if (value == null) continue
    if (Array.isArray(value)) {
      for (const child of value)
        if (child && typeof child === 'object')
          children += element(
            name === 'Metadata' ? (['show', 'season'].includes(child.type) ? 'Directory' : 'Video') : name,
            child,
          )
    } else if (typeof value === 'object') children += element(name, value)
    else
      attrs +=
        ' ' +
        name +
        '="' +
        escape(String(typeof value === 'boolean' ? +value : value))
          .replaceAll('"', '&quot;')
          .replaceAll('\n', '&#10;') +
        '"'
  }
  return children ? `<${tag}${attrs}>${children}</${tag}>` : `<${tag}${attrs}/>`
}
export class Trouble {
  static HOWS = ['slow', 'error', 'refuse', 'away', 'busy', 'hang']
  how: string
  seconds: number
  times: number | null
  after: number
  only: string
  constructor(how, seconds = 5, times = null, after = 0, only = '') {
    Object.assign(this, { how, seconds, times, after, only })
  }
}
export async function start(mock, port: number) {
  const server = createServer(async (req, res) => {
    try {
      const chunks: Buffer[] = []
      for await (const chunk of req) chunks.push(chunk)
      const body = Buffer.concat(chunks),
        url = req.url!,
        method = req.method!
      const at = url.indexOf('?'),
        raw = at < 0 ? '' : url.slice(at + 1)
      const [name, path, host] = mock.route(decodeURIComponent(at < 0 ? url : url.slice(0, at)))
      const pairs = [...new URLSearchParams(raw)],
        headers: Pairs = []
      for (let i = 0; i < req.rawHeaders.length; i += 2)
        headers.push([req.rawHeaders[i], req.rawHeaders[i + 1]])
      const request = new Request(method, path, pairs, headers, body, host, mock.base, raw)
      const entry: Record<string, any> = {
        service: name,
        host,
        method,
        path,
        query: Object.fromEntries(pairs),
        headers: Object.fromEntries(headers),
        body: body.length <= 65536 && isUtf8(body) ? body.toString() : `<${body.length} bytes>`,
        known: true,
      }
      mock.remember(entry)
      if (mock.far[name]) await delay(mock.far[name] * 1000)
      const trouble = mock.take_trouble(name, path)
      let reply: Reply | undefined
      if (trouble) {
        entry.trouble = trouble.how
        switch (trouble.how) {
          case 'slow':
            await delay(trouble.seconds * 1000)
            break
          case 'error':
            reply = new Reply(
              500,
              '<html><body><h1>500 Internal Server Error</h1></body></html>',
              'text/html',
            )
            break
          case 'hang':
            while (mock.troubles[name] && !res.destroyed) await delay(100)
            entry.status = 0
            res.destroy()
            return
          case 'busy':
            reply = new Reply(429, 'Too Many Requests', undefined, [
              ['Retry-After', String(Math.trunc(trouble.seconds))],
            ])
            break
          case 'away':
            entry.status = 0
            req.socket.resetAndDestroy()
            return
        }
      }
      const snare = mock.caught(name, method + ' ' + url + '\n' + entry.body)
      if (snare?.when === 'before') {
        entry.status = 0
        mock.spring(snare)
        res.destroy()
        return
      }
      try {
        reply ??= await mock.answer(name, request, trouble?.how === 'refuse')
      } catch (e) {
        console.error(e)
        entry.broke = true
        reply = new Reply(500, 'the mock server itself broke:\n' + e.stack)
      }
      if (!reply) {
        entry.known = false
        reply = new Reply(404, `the mock server has no ${method} ${path} for ${name || 'anybody'}\n`)
      }
      entry.status = reply.status
      if (snare?.when === 'after') {
        mock.spring(snare)
        res.destroy()
        return
      }
      res.statusCode = reply.status
      res.setHeader('Content-Type', reply.kind)
      res.setHeader('Content-Length', reply.body.length)
      for (const [k, v] of reply.headers) res.appendHeader(k, v)
      res.end(reply.body, () => {
        if (snare) mock.spring(snare)
      })
    } catch (e) {
      console.error(e)
      res.destroy()
    }
  })
  await new Promise<void>((done, fail) => server.once('error', fail).listen(port, '127.0.0.1', done))
  const address = server.address()
  if (!address || typeof address === 'string') throw Error('expected a TCP listener')
  mock.base = 'http://127.0.0.1:' + address.port
  await mock.newsroom.open()
  return server
}
