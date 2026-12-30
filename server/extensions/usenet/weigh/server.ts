// One pre-encoded article, repeated to measure throughput. Usage: node server.ts MEGABYTES FILE.nzb [CERTIFICATE.pem]
import * as fs from 'node:fs'
import { createServer, type Socket, type AddressInfo } from 'node:net'
import { createServer as tlsServer } from 'node:tls'
import { execFileSync } from 'node:child_process'
import { crc32 } from 'node:zlib'
import { once } from 'node:events'
import { ARTICLE } from '../../../../tools/mock/upload.ts'
const [megabytes, path, pem] = process.argv.slice(2)
const raw = Buffer.alloc(ARTICLE)
for (let i = 0; i < ARTICLE; i++) raw[i] = i * 31 + (i >> 8) * 17
const crc = crc32(raw).toString(16).padStart(8, '0')
const encoded: number[] = []
let column = 0
for (const b of raw) {
  let c = (b + 42) & 255
  if ([0, 10, 13, 61].includes(c)) {
    encoded.push(61)
    column++
    c += 64
  } else if (!column && c === 46) encoded.push(46)
  encoded.push(c)
  column++
  if (column >= 128) {
    encoded.push(13, 10)
    column = 0
  }
}
if (column) encoded.push(13, 10)
const body = Buffer.from(encoded),
  parts = Math.max(1, Math.floor((+megabytes * 1000000) / ARTICLE))
const name = (i: number) => 'weighed.' + String(i).padStart(3, '0') + '.mkv'
let text = '<?xml version="1.0" encoding="UTF-8"?>\n<nzb xmlns="http://www.newzbin.com/DTD/2003/nzb">'
for (let i = 0; i * 100 < parts; i++) {
  const n = Math.min(100, parts - i * 100)
  text += `<file date="1700000000" subject="&quot;${name(i)}&quot; yEnc (1/${n})"><groups><group>a.b</group></groups><segments>`
  for (let k = 0; k < n; k++)
    text += `<segment bytes="${body.length}" number="${k + 1}">${i}.${k}.${n}@weighed.example</segment>`
  text += '</segments></file>'
}
fs.writeFileSync(path, text + '</nzb>')
async function serve(socket: Socket) {
  socket.write('200 as fast as it goes\r\n')
  let held = ''
  for await (const chunk of socket) {
    const lines = (held + chunk).split('\r\n')
    held = lines.pop()!
    for (const line of lines) {
      if (line.startsWith('AUTHINFO')) socket.write('281 welcome\r\n')
      if (line.startsWith('STAT')) socket.write('223 0 <x>\r\n')
      if (line === 'QUIT') return
      const match = line.match(/^BODY <(\d+)\.(\d+)\.(\d+)@/)
      if (!match) continue
      const [, i, k, n] = match.map(Number)
      socket.write(
        `222 0 <x>\r\n=ybegin part=${k + 1} total=${n} line=128 size=${n * ARTICLE} name=${name(i)}\r\n=ypart begin=${k * ARTICLE + 1} end=${(k + 1) * ARTICLE}\r\n`,
      )
      socket.write(body)
      if (!socket.write(`=yend size=${ARTICLE} part=${k + 1} pcrc32=${crc}\r\n.\r\n`))
        await once(socket, 'drain')
    }
  }
}
if (pem)
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-keyout',
      pem + '.key',
      '-out',
      pem,
      '-days',
      '2',
      '-subj',
      '/CN=localhost',
      '-addext',
      'subjectAltName=DNS:localhost,IP:127.0.0.1',
    ],
    { stdio: 'ignore' },
  )
const answer = (s: Socket) => serve(s).catch(() => s.destroy())
const server = pem
  ? tlsServer({ cert: fs.readFileSync(pem), key: fs.readFileSync(pem + '.key') }, answer)
  : createServer(answer)
server.listen(0, '127.0.0.1', () => console.log((server.address() as AddressInfo).port))
process.stdin.resume().on('end', () => process.exit(0))
