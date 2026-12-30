// Run with Node and rootless Podman. Only the final JSON goes to stdout.
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { cpus, machine, release, totalmem, type } from 'node:os'
import { setTimeout as wait } from 'node:timers/promises'

type Image = { ref: string, version: string, port: number, image_digest?: string }
export type Manifest = { commit: string, images: Record<string, Image> }
export type Sample = [anonymousBytes: number, cpuMicroseconds: number]
const manifest: Manifest = JSON.parse(readFileSync(new URL('./images.json', import.meta.url), 'utf8'))

function podman(...args: string[]) {
  return execFileSync('podman', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim()
}

function pidOf(id: string) {
  const pid = podman('container', 'inspect', '--format', '{{.State.Pid}}', id)
  if (!/^[1-9]\d*$/.test(pid)) throw new Error('Container is not running')
  return pid
}

function check(pid: string, port: number) {
  const status = podman('unshare', 'nsenter', '--net', '-t', pid, 'curl', '-fsSL',
    '--max-time', '10', '--max-redirs', '4', '--noproxy', '*', '-H', 'Accept: text/html',
    '-o', '/dev/null', '-w', '%{http_code}', 'http://127.0.0.1:' + port + '/')
  if (status !== '200') throw new Error('Setup page returned ' + status)
}

function counter(path: string, key: string) {
  const line = readFileSync(path, 'utf8').split('\n').find(line => line.startsWith(key + ' '))
  const value = Number(line?.split(' ')[1])
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('Invalid ' + key + ' in ' + path)
  return value
}

const stop = new AbortController()
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => stop.abort())
const pause = (ms: number) => wait(ms, undefined, { signal: stop.signal })

async function measure() {
  const ids: string[] = []
  const groups = new Set<string>()
  const samples: Record<string, Sample[]> = {}
  try {
    const containers = Object.entries(manifest.images).map(([name, image]) => {
      const id = podman('run', '--detach', '--network', 'none', '--no-healthcheck', '--pull', 'never', image.ref)
      ids.push(id)
      const pid = pidOf(id)
      const path = readFileSync('/proc/' + pid + '/cgroup', 'utf8').match(/^0::(\/.+)$/m)?.[1]
      if (!path || groups.has(path)) throw new Error('Expected a separate cgroup v2 for ' + name)
      groups.add(path)
      samples[name] = []
      return { name, id, pid, port: image.port, group: '/sys/fs/cgroup' + path }
    })

    // Visit each UI once after startup, then let all the containers settle.
    await pause(75_000)
    for (const { pid, port } of containers) check(pid, port)
    await pause(60_000)
    const start = performance.now()
    for (let step = 0; step <= 12; step++) {
      const due = start + step * 5000
      await pause(Math.max(0, due - performance.now()))
      if (performance.now() - due > 1000) throw new Error('Sampling delay exceeded one second')
      for (const { name, group } of containers) {
        samples[name].push([counter(group + '/memory.stat', 'anon'), counter(group + '/cpu.stat', 'usage_usec')])
      }
    }
    for (const { name, id, pid, port } of containers) {
      if (pidOf(id) !== pid) throw new Error(name + ' restarted')
      check(pid, port)
    }
    return samples
  } finally {
    if (ids.length) podman('rm', '-f', '-t', '8', '-v', ...ids)
  }
}

if (process.platform !== 'linux' || process.getuid?.() === 0) throw new Error('Run as a regular user on Linux')
const info = {
  date: new Date().toISOString(), system: type(), kernel: release(), architecture: machine(),
  cpu: cpus()[0].model, ram_kib: totalmem() / 1024, podman: podman('--version'),
}
for (const [name, image] of Object.entries(manifest.images)) {
  if (name !== 'arrtery' && spawnSync('podman', ['image', 'exists', image.ref]).status !== 0) {
    podman('pull', image.ref)
  }
  image.image_digest = podman('image', 'inspect', '--format', '{{.Id}}', image.ref)
}
const samples = []
for (let round = 1; round <= 5; round++) {
  console.error('Round ' + round + ' of 5')
  samples.push(await measure())
}
console.log(JSON.stringify({ ...info, ...manifest, samples }, null, 2))
