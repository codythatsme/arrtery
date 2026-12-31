import { parseArgs } from 'node:util'
import { spawn } from 'node:child_process'
import * as fs from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { once } from 'node:events'
const { values: a, positionals: targets } = parseArgs({
  allowPositionals: true,
  options: {
    ui: { type: 'boolean' },
    blood: { type: 'boolean' },
    db: { type: 'string' },
    k: { type: 'string', short: 'k' },
    tag: { type: 'string', multiple: true, default: [] },
    'skip-tag': { type: 'string', multiple: true, default: [] },
  },
})
let timeout = 1800
if (a.tag.includes('week')) {
  const days = Number(process.env.ARRTERY_DAYS ?? 7),
    pace = Number(process.env.ARRTERY_PACE ?? 330)
  if (!Number.isFinite(days + pace) || days < 0.25 || pace < 1)
    throw Error('Use at least a quarter of a day and a pace of at least 1.')
  timeout += Math.ceil(((days + 1) * 86400) / pace)
}
const args = a.ui
  ? [
      '--test',
      '--test-reporter=tap',
      ...(a.k ? ['--test-name-pattern=' + a.k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')] : []),
      ...fs.globSync('app/tests/*.test.ts').sort(),
    ]
  : [
      '--json',
      ...(a.db ? ['--db', a.db] : []),
      'test',
      ...targets,
      '--timeout=' + timeout,
      '--slowest',
      '3',
      ...a.tag.flatMap((t) => ['--tag', t]),
      ...a['skip-tag'].flatMap((t) => ['--skip-tag', t]),
      ...(a.k ? ['-k', a.k] : []),
    ]
const child = spawn(a.ui ? 'node' : 'blood', args, {
  stdio: ['ignore', 'pipe', 'inherit'],
})
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => child.kill(sig))
const output: Buffer[] = []
child.stdout.on('data', (chunk) => output.push(chunk))
const [code] = await once(child, 'close')
const said = Buffer.concat(output).toString()
let ran: number, skipped: number
const slow: string[] = []
if (a.ui) {
  const count = (pattern: RegExp) => Array.from(said.matchAll(pattern)).reduce((n, m) => n + Number(m[1]), 0)
  ran = count(/^# pass (\d+)/gm)
  skipped = count(/^# (?:skipped|todo) (\d+)/gm)
  if (a.k && !ran && !code) {
    console.log('skip tests: no UI test is called ' + a.k)
    process.exit(0)
  }
  process.stdout.write(said)
} else {
  let report
  try {
    report = JSON.parse(said)
  } catch {
    process.stderr.write(said)
    throw Error('Blood did not return a test report.')
  }
  if (code !== report.exit_code || !Number.isInteger(report.passed) || !Number.isInteger(report.skipped))
    throw Error('Blood returned an incomplete or inconsistent test report.')
  const { refusals, choices } = report
  if (code === 2 && report.picked === 0 && refusals.length === 1 && refusals[0].why === 'no matching tests') {
    console.log(
      a.k
        ? `skip tests: no Blood test in ${targets.join(' ')} is called ${a.k}`
        : 'there are no tests in ' + targets.join(' '),
    )
    process.exit(a.k ? 0 : 1)
  }
  ran = report.passed
  skipped = report.skipped
  for (const { name, why } of refusals) console.log(`refused ${name}: ${why}`)
  for (const { name, observation } of choices) {
    if (!observation || observation.stop === 'Complete') continue
    const { stop, detail, stdout, stderr, rerun } = observation
    console.log(`${stop} ${name}`)
    for (const text of [detail, stdout, stderr]) if (text) console.log(text.trimEnd())
    if (rerun) console.log('  rerun: ' + rerun)
    const pid = detail.match(/^kept in out\/e2e\/(\d+)$/m)?.[1]
    if (pid) await keepEvidence(name.replace(/^tests\./, ''), pid)
  }
  for (const { name, elapsed_ms } of report.slowest)
    if (elapsed_ms > 20000) slow.push(name + ' ' + Math.round(elapsed_ms / 1000) + 's')
}

// The mock keeps evidence under the test's PID once it notices the exit.
async function keepEvidence(name: string, pid: string) {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 100)
  if (!slug) return
  const there = 'out/e2e/' + slug + (process.env.ARRTERY_USENET === 'own' ? '-own' : ''),
    here = 'out/e2e/' + pid
  for (let i = 0; i < 100 && !fs.existsSync(here + '/requests.json'); i++) await delay(100)
  if (!fs.existsSync(here)) return
  fs.rmSync(there, { recursive: true, force: true })
  fs.renameSync(here, there)
  console.log(`\n${name}: kept in ${there}`)
  for (const log of fs.globSync('server*.log', { cwd: there }).sort())
    console.log(
      log +
        ', the last of it:\n' +
        fs
          .readFileSync(there + '/' + log, 'utf8')
          .trimEnd()
          .split('\n')
          .slice(-15)
          .join('\n'),
    )
}
const strict = process.env.ARRTERY_STRICT === '1'
if (strict && skipped) console.log(skipped + ' were skipped, and ./dev verify wants everything.')
console.log(
  `= ${ran} tests` +
    (skipped ? ', ' + skipped + ' SKIPPED' : '') +
    (slow.length ? '  (the longest: ' + slow.join(', ') + ')' : ''),
)
process.exitCode = (code ?? 1) || (strict && skipped ? 1 : 0)
