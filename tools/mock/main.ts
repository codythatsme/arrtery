// node tools/mock/main.ts [--port 0] [--at 2026-12-24T18:00:00Z] [--stopped] [--lively]
import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { left_at, moment } from './clock.ts'
import { liven, PARTS } from './control.ts'
import { MockServer } from './services.ts'
import { start } from './serve.ts'
async function ask(args: string[]) {
  if (args[0] === '--help') {
    console.log(`./dev mock [PATH] [key=value | key:=JSON ...] [-X GET|POST|DELETE]
Run ./dev run first. With no path, list services and credentials.
Read a path with GET or pass values to POST. Override the method with -X.

  ./dev mock titles
  ./dev mock clock advance=6h
  ./dev mock trouble -X DELETE

Paths in tools/mock/control.ts
  ${Object.keys(PARTS).filter(Boolean).sort().join(' ')}`)
    return
  }
  const i = args.indexOf('-X'),
    forced = i < 0 ? null : args.splice(i, 2)[1]
  let path = (args.shift() || '').replace(/^\/+/, '')
  const values = Object.fromEntries(
    args.map((a) => {
      const at = a.indexOf('='),
        k = at < 0 ? a : a.slice(0, at),
        v = at < 0 ? '' : a.slice(at + 1)
      return k.endsWith(':') ? [k.slice(0, -1), JSON.parse(v)] : [k, v]
    }),
  )
  const base = process.env.ARRTERY_MOCK || 'http://127.0.0.1:' + (process.env.ARRTERY_MOCK_PORT || 4748)
  const method = forced || (args.length ? 'POST' : 'GET')
  if (method === 'GET' && args.length) path += '?' + new URLSearchParams(values)
  try {
    const response = await fetch(base + '/mock/' + path, {
      method,
      body: method === 'GET' ? undefined : JSON.stringify(values),
      signal: AbortSignal.timeout(20000),
    })
    const text = await response.text()
    if (response.ok) process.stdout.write(text)
    else {
      console.error(text)
      process.exitCode = 1
    }
  } catch (e) {
    console.error('no mock server at ' + base + ': ' + e.message)
    process.exitCode = 1
  }
}
function alive(pid: number) {
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    return e.code !== 'ESRCH'
  }
}
async function run() {
  const { values: a } = parseArgs({
    options: {
      port: { type: 'string', default: '4748' },
      home: { type: 'string' },
      at: { type: 'string' },
      'clock-file': { type: 'string' },
      with: { type: 'string' },
      stopped: { type: 'boolean' },
      lively: { type: 'boolean' },
    },
  })
  for (const file of fs.readdirSync(tmpdir())) {
    const m = /^arrtery-mock-(\d+)-/.exec(file)
    if (m && !alive(Number(m[1])))
      try {
        fs.rmSync(join(tmpdir(), file), { force: true, recursive: true })
      } catch {}
  }
  const home = a.home ? resolve(a.home) : fs.mkdtempSync(join(tmpdir(), 'arrtery-mock-' + process.pid + '-'))
  fs.mkdirSync(home, { recursive: true })
  const clock = a['clock-file'] || join(home, 'clock'),
    born = join(home, 'born')
  const resume = !a.at && fs.existsSync(born)
  const mock = new MockServer(
    home,
    a.at ? moment(a.at) : resume ? left_at(clock) : null,
    clock,
    a.stopped,
    resume ? Number(fs.readFileSync(born, 'utf8')) : null,
  )
  fs.writeFileSync(born, mock.birth.toFixed(3) + '\n')
  if (a.lively) liven(mock, join(home, 'media/films'), join(home, 'media/tv'))
  const server = await start(mock, Number(a.port))
  function stop(tidy = false) {
    mock.stop()
    server.close()
    if (tidy) mock.tidy()
    if (!a.home) fs.rmSync(home, { recursive: true, force: true })
    process.exit(0)
  }
  process.on('SIGINT', () => stop())
  process.on('SIGTERM', () => stop())
  setInterval(() => mock.tick(), 200)
  if (a.with)
    setInterval(() => {
      if (!alive(Number(a.with))) stop(true)
    }, 500)
  console.log('mock ' + mock.base + '/mock')
}
if (process.argv[2] === 'ask') await ask(process.argv.slice(3))
else await run()
