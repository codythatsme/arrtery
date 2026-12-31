// Schedule whole files, preferring the store with the most recent timing for each case.
import { readFileSync, statSync } from 'node:fs'
import { parseArgs } from 'node:util'
const samples = new Map<string, { group: number; ms: number; age: number; modified: number }>()
for (const [group, dir] of ['.dev/blood-e2e', '.dev/blood-e2e-two'].entries()) {
  const path = dir + '/test-runs/timings.json'
  try {
    const history = JSON.parse(readFileSync(path, 'utf8')),
      modified = statSync(path).mtimeMs
    if (history.schema_version !== 1) continue
    for (const { id, ms, seen } of history.entries) {
      if (typeof id !== 'string' || !Number.isInteger(ms) || ms <= 0) continue
      const age = history.tick - seen,
        last = samples.get(id)
      if (!last || age < last.age || (age === last.age && modified >= last.modified))
        samples.set(id, { age, modified, ms, group })
    }
  } catch {} // No estimates yet.
}
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { 'skip-tag': { type: 'string', multiple: true, default: [] } },
})
let elapsed = 0,
  bytes = 0
const files = positionals.map((name) => {
  const text = readFileSync(name, 'utf8')
  const cases = [...text.matchAll(/((?:@tag\("[^"]+"\)\s*)*)\btest "([^"\n]+)"/g)]
  const active = cases.filter(([, tags]) => !values['skip-tag'].some((t) => tags.includes(`@tag("${t}")`)))
  const size = active.length || !cases.length ? Math.max(1, text.length) : 1
  const known = active
    .flatMap(([, , title]) => samples.get('tests.' + title) ?? [])
    .sort((a, b) => b.ms - a.ms)
  const weight = known.reduce((sum, t) => sum + t.ms, 0)
  if (weight) {
    elapsed += weight
    bytes += size
  }
  return { name, size, weight, home: known[0]?.group }
})
for (const f of files) f.weight ||= f.size * (bytes ? elapsed / bytes : 1)
const half = files.reduce((sum, f) => sum + f.weight, 0) / 2,
  totals = [0, 0]
for (const { name, weight, home } of files.sort((a, b) => b.weight - a.weight)) {
  const group = home != null && totals[home] + weight <= half ? home : totals[0] <= totals[1] ? 0 : 1
  totals[group] += weight
  console.log(group, name)
}
