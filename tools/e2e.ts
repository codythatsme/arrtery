// Schedule whole files, preferring the store with the most recent timing for each case.
import { globSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { isDeepStrictEqual, parseArgs } from 'node:util'

function divide(names: string[], skip: string[], paths: string[]) {
  const samples = new Map<string, { group: number; ms: number; age: number; modified: number }>()
  for (const [group, path] of paths.entries()) {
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
  let elapsed = 0,
    bytes = 0
  const files = names.map((name) => {
    const text = readFileSync(name, 'utf8')
    const cases = [...text.matchAll(/((?:@tag\("[^"]+"\)\s*)*)\btest "([^"\n]+)"/g)]
    const active = cases.filter(([, tags]) => !skip.some((t) => tags.includes(`@tag("${t}")`)))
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
  const share = files.reduce((sum, f) => sum + f.weight, 0) / paths.length
  const totals = paths.map(() => 0)
  const groups = paths.map((): string[] => [])
  for (const { name, weight, home } of files.sort((a, b) => b.weight - a.weight)) {
    const group = home != null && totals[home] + weight <= share ? home : totals.indexOf(Math.min(...totals))
    totals[group] += weight
    groups[group].push(name)
  }
  return groups
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    'skip-tag': { type: 'string', multiple: true, default: [] },
    plan: { type: 'boolean' },
    shard: { type: 'string' },
  },
})
const shards = ['e2e-0', 'e2e-1', 'e2e-2', 'e2e-3']
const planFile = 'out/shards.json'

if (values.plan || values.shard !== undefined) {
  // The installation tests use the next release in a separate job.
  const files = globSync(['tests/e2e/*_tests.blood', 'tests/support/*_tests.blood'])
    .filter((name) => name !== 'tests/e2e/updates_installed_tests.blood')
    .sort()
  let plan: Record<string, string[]>
  if (values.plan) {
    const groups = divide(
      files,
      ['release', 'week', 'freeze'],
      shards.map((name) => 'out/timings/' + name + '.json'),
    )
    plan = Object.fromEntries(shards.map((name, i) => [name, groups[i]]))
  } else {
    plan = JSON.parse(readFileSync(planFile, 'utf8'))
  }
  if (
    !isDeepStrictEqual(Object.keys(plan).sort(), shards) ||
    !Object.values(plan).every((group) => Array.isArray(group) && group.length > 0) ||
    !isDeepStrictEqual(Object.values(plan).flat().sort(), files)
  )
    throw Error('Every end-to-end file must appear in exactly one nonempty shard')
  if (values.plan) {
    writeFileSync(planFile, JSON.stringify(plan))
    console.log(JSON.stringify(['browser', 'updates', 'release', ...shards]))
  } else {
    if (!shards.includes(values.shard)) throw Error('Unknown end-to-end shard ' + values.shard)
    console.log(plan[values.shard].join('\n'))
  }
} else {
  if (!positionals.length) throw Error('Give the files to divide')
  const paths = ['.dev/blood-e2e', '.dev/blood-e2e-two'].map((dir) => dir + '/test-runs/timings.json')
  for (const [group, names] of divide(positionals, values['skip-tag'], paths).entries()) {
    for (const name of names) console.log(group, name)
  }
}
