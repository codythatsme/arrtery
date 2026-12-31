// Run the server and its mock services together until interrupted.
import * as fs from 'node:fs'
import { join, resolve } from 'node:path'
import { spawn, type ChildProcess } from 'node:child_process'
import { connect } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import { once } from 'node:events'
const root = resolve(import.meta.dirname, '..'),
  dev = resolve(process.env.ARRTERY_DEV ?? join(root, '.dev')),
  logs = join(root, 'out/logs')
const bin = process.env.ARRTERY_BIN ?? join(root, 'out/arrtery')
const port = Number(process.env.ARRTERY_PORT || 4747),
  mockPort = Number(process.env.ARRTERY_MOCK_PORT || 4748)
function taken(port: number) {
  return new Promise<boolean>((done) => {
    const socket = connect(port, '127.0.0.1')
    socket
      .on('error', () => done(false))
      .once('connect', () => {
        socket.destroy()
        done(true)
      })
  })
}
function start(name: string, program: string, args: string[], env = process.env) {
  const log = fs.createWriteStream(join(logs, 'run-' + name + '.log'), { flags: 'a' })
  const child = spawn(program, args, { env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
  for (const stream of [child.stdout, child.stderr]) {
    stream.pipe(log, { end: false })
    if (name === 'server') stream.pipe(process.stdout, { end: false })
  }
  child.once('close', () => log.end())
  return child
}
function ended(child: ChildProcess) {
  return child.exitCode !== null || child.signalCode !== null
}
async function end(child?: ChildProcess) {
  if (!child || ended(child)) return
  const done = once(child, 'close')
  process.kill(-child.pid!, 'SIGTERM')
  const timer = setTimeout(() => {
    if (!ended(child)) process.kill(-child.pid!, 'SIGKILL')
  }, 10000)
  await done
  clearTimeout(timer)
}
for (const [n, key] of [
  [port, 'ARRTERY_PORT'],
  [mockPort, 'ARRTERY_MOCK_PORT'],
] as const) {
  if (await taken(n))
    throw Error(`port ${n} is taken, perhaps by another ./dev run. Stop that, or set ${key}.`)
}
if (process.argv.includes('--fresh')) {
  for (const folder of ['home', 'mock']) fs.rmSync(join(dev, folder), { recursive: true, force: true })
}
fs.mkdirSync(logs, { recursive: true })
fs.mkdirSync(join(dev, 'home'), { recursive: true })
let stopping = false
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    stopping = true
  })
const mock = start('mock', process.execPath, [
  join(root, 'tools/mock/main.ts'),
  '--port',
  String(mockPort),
  '--home',
  join(dev, 'mock'),
  '--lively',
  '--with',
  String(process.pid),
])
let server: ChildProcess | undefined
try {
  while (!(await taken(mockPort))) {
    if (ended(mock)) throw Error('the mock server did not start. See out/logs/run-mock.log')
    if (stopping) break
    await delay(50)
  }
  const base = 'http://127.0.0.1:' + mockPort
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    ARRTERY_HOME: join(dev, 'home'),
    ARRTERY_PORT: String(port),
    ARRTERY_MOCK: base,
    ARRTERY_CLOCK_FILE: join(dev, 'mock/clock'),
    ARRTERY_MEDIA: join(dev, 'mock/media'),
  }
  delete env.ARRTERY_ALLOW_REAL
  console.log('the mock server   ' + base + '/mock')
  if (fs.existsSync(bin) && !stopping) {
    console.log('arrtery     http://localhost:' + port)
    const { services: s } = await (
      await fetch(base + '/mock/', { signal: AbortSignal.timeout(10000) })
    ).json()
    console.log(`
Open that and set it up, as you would at home. Nothing in it is real. When it asks for
  the folders    choosing begins in ${env.ARRTERY_MEDIA}: tv, and films. They hold an old and untidy collection.
  Plex           sign in, and say yes on the page that opens
  a Newznab site ${s.newznab.address}   key ${s.newznab.key}
  a news server  ${s.news.address}   name ${s.news.name}   password ${s.news.password}
                 and under More choices: port ${s.news.port}, without encryption
  or SABnzbd     ${s.sabnzbd.address}   key ${s.sabnzbd.key}
  or torrents    a Torznab site ${s.torznab.address}   key ${s.torznab.key}
                 qBittorrent ${s.qbittorrent.address}   name ${s.qbittorrent.name}   password ${s.qbittorrent.password}
  OpenSubtitles  ${s.opensubtitles.name}   password ${s.opensubtitles.password}
More of this mock server: ./dev mock, and docs/mock-server.md. ./dev run --fresh begins again.
`)
  } else console.log('arrtery     is not built. Only the mock server is running.')
  console.log('Ctrl-C stops everything.')
  let began = 0,
    wait = 1
  while (!stopping) {
    if (ended(mock)) throw Error('the mock server ended by itself. See out/logs/run-mock.log')
    if (fs.existsSync(bin) && (!server || ended(server))) {
      if (server) {
        wait = Date.now() - began > 10000 ? 1 : Math.min(wait * 2, 30)
        console.log(
          `arrtery ended (${server.signalCode ?? server.exitCode}). Starting it again in ${wait} s.`,
        )
        for (let i = 0; i < wait * 10 && !stopping; i++) await delay(100)
        if (stopping) break
      }
      began = Date.now()
      server = start('server', bin, ['serve'], env)
    }
    await delay(200)
  }
} finally {
  await end(server)
  await end(mock)
  console.log('stopped')
}
