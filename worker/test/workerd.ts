// Run the Worker in Cloudflare's own runtime. All its traffic ends at a local stand-in for TheTVDB.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { createRequire } from 'node:module'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import type { Readable } from 'node:stream'
import type { TestContext } from 'node:test'
import { compatibilityDate, script } from '../release.ts'

const { default: workerd } = createRequire(import.meta.url)('workerd') as { default: string }
export const KEY = 'invented-tvdb-key'
export const TOKEN = 'invented-session'

export interface Asked {
  url: string
  headers: IncomingMessage['headers']
  body: string
}
type Answer = (asked: Asked, response: ServerResponse) => unknown

// The rate limits are a Cloudflare service. This one asks the test which keys to refuse.
const limits = `import { WorkerEntrypoint } from 'cloudflare:workers'
const limiter = (name) => class extends WorkerEntrypoint {
  async limit({ key }) {
    const reply = await fetch('http://limits/' + name + '/' + encodeURIComponent(key))
    return { success: reply.status === 200 }
  }
}
export const PerClient = limiter('client')
export const PerLocation = limiter('location')
export default {}`

export function json(response: ServerResponse, body: unknown, status = 200, headers = {}) {
  response.writeHead(status, { 'Content-Type': 'application/json', ...headers }).end(JSON.stringify(body))
}

export async function start(t: TestContext, answer: Answer) {
  const asked: Asked[] = []
  const limited: string[] = []
  const refused = new Set<string>()
  const state = { login: (_: Asked, response: ServerResponse): unknown => json(response, { data: { token: TOKEN } }) }
  const tvdb = createServer(async (request, response) => {
    const url = request.url!
    if (request.headers.host === 'limits') {
      limited.push(decodeURIComponent(url))
      return response.writeHead(refused.has(url.split('/')[1]) ? 429 : 200).end()
    }
    let body = ''
    for await (const chunk of request) body += chunk
    const question = { url: `${request.method} ${request.headers.host}${url}`, headers: request.headers, body }
    asked.push(question)
    await (url === '/v4/login' ? state.login(question, response) : answer(question, response))
  })
  const folder = mkdtempSync(join(tmpdir(), 'arrtery-tvdb-'))
  t.after(() => {
    tvdb.closeAllConnections()
    tvdb.close()
    rmSync(folder, { recursive: true })
  })
  tvdb.listen(0, '127.0.0.1')
  await once(tvdb, 'listening')

  const binding = (name: string, entrypoint: string) =>
    `(name = "${name}", service = (name = "limits", entrypoint = "${entrypoint}"))`
  writeFileSync(join(folder, 'worker.js'), script)
  writeFileSync(join(folder, 'limits.js'), limits)
  writeFileSync(join(folder, 'config.capnp'), `using Workerd = import "/workerd/workerd.capnp";
const config :Workerd.Config = (
  services = [
    (name = "worker", worker = (
      modules = [(name = "main.js", esModule = embed "worker.js")],
      compatibilityDate = "${compatibilityDate}", globalOutbound = "tvdb",
      bindings = [
        (name = "TVDB_API_KEY", text = "${KEY}"), (name = "RELEASE", text = "test"),
        ${binding('PER_CLIENT', 'PerClient')}, ${binding('PER_LOCATION', 'PerLocation')}
      ]
    )),
    (name = "limits", worker = (
      modules = [(name = "main.js", esModule = embed "limits.js")],
      compatibilityDate = "${compatibilityDate}", globalOutbound = "tvdb"
    )),
    (name = "tvdb", external = (address = "127.0.0.1:${(tvdb.address() as AddressInfo).port}", http = ()))
  ],
  sockets = [(name = "http", address = "127.0.0.1:0", http = (), service = "worker")]
);`)
  const child = spawn(workerd, ['serve', join(folder, 'config.capnp'), '--control-fd=3'], {
    stdio: ['ignore', 'inherit', 'inherit', 'pipe'],
  })
  t.after(() => child.kill('SIGKILL'))
  const [line] = await Promise.race([
    once(createInterface({ input: child.stdio[3] as Readable }), 'line'),
    once(child, 'exit').then(() => { throw new Error('workerd did not start') }),
  ])
  const origin = 'http://127.0.0.1:' + JSON.parse(line).port
  const get = (path: string, init?: RequestInit) => fetch(origin + path, { redirect: 'manual', ...init })
  return { origin, get, asked, limited, refused, state }
}
