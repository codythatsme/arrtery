// Loopback HTTP and TLS fixtures for the native client. Several deliberately end mid-response.
import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { createHash, createPublicKey } from 'node:crypto'
import * as http from 'node:http'
import * as https from 'node:https'
import * as net from 'node:net'
import { once } from 'node:events'
import { gzipSync } from 'node:zlib'
import { setTimeout as delay } from 'node:timers/promises'
const folder = fs.mkdtempSync(join(tmpdir(), 'arrtery-site-'))
const read = (name: string) => fs.readFileSync(join(folder, name))
const write = (name: string, text: string) => fs.writeFileSync(join(folder, name), text)
function certificates() {
  write(
    'desk.cnf',
    `
[ca]
default_ca = desk
[desk]
database = ${folder}/index
serial = ${folder}/serial
new_certs_dir = ${folder}
certificate = ${folder}/ca.pem
private_key = ${folder}/ca.key
default_md = sha256
policy = any
unique_subject = no
[any]
commonName = supplied
[here]
subjectAltName = DNS:localhost, IP:127.0.0.1
extendedKeyUsage = serverAuth
[elsewhere]
subjectAltName = DNS:elsewhere.example
extendedKeyUsage = serverAuth
[req]
distinguished_name = name
[name]
[authority]
basicConstraints = critical, CA:TRUE
keyUsage = critical, keyCertSign, cRLSign
subjectKeyIdentifier = hash
`,
  )
  write('index', '')
  write('serial', '1000\n')
  function openssl(...args: string[]) {
    execFileSync('openssl', args, { cwd: folder, stdio: 'ignore' })
  }
  for (const ca of ['ca', 'stranger'])
    openssl(
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-keyout',
      ca + '.key',
      '-out',
      ca + '.pem',
      '-days',
      '2',
      '-subj',
      '/CN=' + ca,
      '-config',
      'desk.cnf',
      '-extensions',
      'authority',
    )
  openssl(
    'req',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-keyout',
    'site.key',
    '-out',
    'site.csr',
    '-subj',
    '/CN=site',
    '-config',
    'desk.cnf',
  )
  const day = (n: number) =>
    new Date(Date.now() + n * 86400000).toISOString().slice(0, 19).replace(/\D/g, '') + 'Z'
  for (const name of ['good', 'old', 'elsewhere', 'stranger']) {
    openssl(
      'ca',
      '-config',
      'desk.cnf',
      '-batch',
      '-notext',
      '-in',
      'site.csr',
      '-out',
      name + '-site.pem',
      '-startdate',
      day(name === 'old' ? -9 : -1),
      '-enddate',
      day(name === 'old' ? -2 : 2),
      '-extensions',
      name === 'elsewhere' ? name : 'here',
      ...(name === 'stranger' ? ['-cert', 'stranger.pem', '-keyfile', 'stranger.key'] : []),
    )
  }
}
const heard: string[] = [],
  offered: string[] = []
function page() {
  let visits = 0
  async function answer(req: http.IncomingMessage, res: http.ServerResponse) {
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(chunk)
    const path = req.url!,
      url = new URL(path, 'http://localhost'),
      ask = Object.fromEntries(url.searchParams)
    heard.push(path)
    function reply(status: number, data: string | Buffer = '', headers: Record<string, string> = {}) {
      if (status !== 204 && status !== 304) headers['Content-Length'] = String(Buffer.byteLength(data))
      res.writeHead(status, headers).end(data)
    }
    switch (url.pathname.replace(/^\/|\/$/g, '')) {
      case 'echo': {
        const headers = []
        for (let i = 0; i < req.rawHeaders.length; i += 2)
          headers.push({ key: req.rawHeaders[i].toLowerCase(), value: req.rawHeaders[i + 1] })
        return reply(
          200,
          JSON.stringify({
            method: req.method,
            path,
            body: Buffer.concat(chunks).toString('latin1'),
            headers,
            visits,
          }),
          { 'Content-Type': 'application/json', 'X-Empty': '' },
        )
      }
      case 'offered':
        return reply(200, offered.sort().join(' '))
      case 'heard':
        return reply(200, heard.join(' '))
      case 'status':
        return reply(+ask.is, 'as you wish')
      case 'to':
        return reply(Number(ask.status || 302), 'over there', { Location: ask.url })
      case 'hops': {
        const left = +ask.left,
          seconds = ask.seconds || '0'
        await delay(+seconds * 1000)
        return left
          ? reply(302, '', { Location: `/hops?left=${left - 1}&seconds=${seconds}` })
          : reply(200, 'arrived')
      }
      case 'slow':
        await delay(+ask.seconds * 1000)
        return reply(200, 'at last')
      case 'drip':
        while (!res.destroyed) {
          res.write('.')
          await delay(50)
        }
        return
      case 'huge': {
        res.setHeader('Connection', 'close')
        const block = Buffer.alloc(1048576, 'x')
        for (let i = 0; i < +ask.mb && !res.destroyed; i++) if (!res.write(block)) await once(res, 'drain')
        res.end()
        return
      }
      case 'packed':
        return reply(200, gzipSync(Buffer.alloc(+ask.bytes, 'z')), {
          'Content-Encoding': 'gzip',
          'X-Kept': 'yes',
        })
      case 'half':
        res.writeHead(200, { 'Content-Length': '1000', Connection: 'close' }).end('only this')
        return
      case 'nothing':
        res.destroy()
        return
      case 'heads':
        for (let i = 0; i < 90; i++) res.setHeader('X-' + i, 'y'.repeat(6000))
        res.end()
        return
      default:
        return reply(404)
    }
  }
  return {
    answer: (req: http.IncomingMessage, res: http.ServerResponse) =>
      answer(req, res).catch(() => res.destroy()),
    visit: () => visits++,
  }
}
// Record the supported_versions extension of the client's hello, ignoring GREASE values.
function versions(hello: Buffer) {
  if (hello.length < 39) return
  let at = 39 + hello[38]
  if (at + 2 > hello.length) return
  at += 2 + hello.readUInt16BE(at)
  at += 3 + hello[at]
  offered.splice(0, offered.length, hello.toString('hex', 4, 6))
  while (at + 4 <= hello.length) {
    const kind = hello.readUInt16BE(at),
      size = hello.readUInt16BE(at + 2)
    if (kind === 43) {
      offered.length = 0
      for (let i = at + 5; i + 1 < Math.min(hello.length, at + 4 + size); i += 2)
        if ((hello[i] & 15) !== 10) offered.push(hello.toString('hex', i, i + 2))
    }
    at += 4 + size
  }
}
const ports: Record<string, number> = { good: 0, old: 0, elsewhere: 0, stranger: 0 }
let remaining = 0
function connected() {
  if (remaining > 0 && --remaining === 0) process.stdout.write('!')
}
async function open(name: string, site: net.Server) {
  if (name === 'plain' || name === 'mute') site.on('connection', connected)
  site.listen(0, '127.0.0.1')
  await once(site, 'listening')
  ports[name] = (site.address() as net.AddressInfo).port
}
process.on('exit', () => fs.rmSync(folder, { force: true, recursive: true }))
for (const name of ['plain', 'other']) {
  const p = page()
  await open(name, http.createServer({ requireHostHeader: false }, p.answer).on('connection', p.visit))
}
let trust = '',
  fingerprint = ''
if (!process.argv.includes('--plain')) {
  certificates()
  const key = read('site.key')
  trust = join(folder, 'ca.pem')
  fingerprint =
    'sha256//' +
    createHash('sha256')
      .update(createPublicKey(key).export({ type: 'spki', format: 'der' }))
      .digest('base64')
  for (const name of ['good', 'old', 'elsewhere', 'stranger']) {
    const p = page()
    await open(
      name,
      https
        .createServer({ requireHostHeader: false, cert: read(name + '-site.pem'), key }, p.answer)
        .on('secureConnection', p.visit),
    )
  }
}
await open(
  'gibberish',
  net.createServer((s) =>
    s.on('error', () => {}).once('data', () => s.end('220 mail.example ready, and no website at all\r\n')),
  ),
)
await open(
  'eavesdrop',
  net.createServer((s) =>
    s
      .on('error', () => {})
      .once('data', (d) => {
        versions(Buffer.from(d).subarray(5))
        s.end()
      }),
  ),
)
await open(
  'mute',
  net.createServer((s) => s.on('error', () => {})),
)
// Keep a client port reserved without a listener for refused-connection tests.
const shut = net.connect(ports.mute, '127.0.0.1')
await once(shut, 'connect')
ports.shut = shut.localPort!
// Start counting after the reserved connection. Only the two load tests ask for a signal.
remaining = Number(process.argv.find((arg) => arg.startsWith('--connections='))?.split('=')[1] ?? 0)
console.log(JSON.stringify({ ...ports, trust, print: fingerprint }))
process.stdin.resume().on('end', () => process.exit(0))
