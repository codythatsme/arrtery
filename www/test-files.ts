import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { unzipSync } from 'fflate'
import type { Manifest, Sample } from './benchmarks/measure.ts'

const kit = unzipSync(readFileSync('dist/benchmark-kit.zip'))
assert.deepEqual(Object.keys(kit).sort(), ['README.md', 'images.json', 'measure.ts', 'results.json'])
for (const [name, bytes] of Object.entries(kit)) {
  assert.ok(readFileSync('benchmarks/' + name).equals(bytes), name + ' differs in the benchmark kit')
}

type Measurements = Manifest & { samples: Record<string, Sample[]>[] }
const measurements: Measurements = JSON.parse(readFileSync('dist/benchmarks.json', 'utf8'))
const manifest: Manifest = JSON.parse(readFileSync('benchmarks/images.json', 'utf8'))
assert.deepEqual(measurements, JSON.parse(readFileSync('benchmarks/results.json', 'utf8')))
assert.equal(measurements.commit, manifest.commit)
for (const [name, { image_digest, ...image }] of Object.entries(measurements.images)) {
  assert.match(image_digest ?? '', /^[a-f0-9]{64}$/)
  assert.deepEqual(image, manifest.images[name])
}
export const { samples } = measurements
assert.equal(samples.length, 5)
for (const run of samples) {
  for (const name of Object.keys(manifest.images)) assert.equal(run[name].length, 13)
}

const domain = process.env.ARRTERY_WWW_DOMAIN
if (domain) {
  const sitemap = readFileSync('dist/sitemap.xml', 'utf8')
  assert.deepEqual(sitemap.match(/<loc>[^<]*<\/loc>/g), ['<loc>https://' + domain + '/</loc>'])
}
