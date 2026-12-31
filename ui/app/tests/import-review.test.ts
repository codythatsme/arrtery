import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ImportPreview } from '../api/schema.ts'
import {
  titlesForReview,
  heldCount,
  qualityGroups,
  setGroup,
  newPlan,
  requiredFolder,
  revise,
  importProblem,
  hasTracking,
  needsQualityReview,
  trackingCounts,
} from '../features/import-review.ts'

const data = new URL('../../../contract/import.json', import.meta.url)
const preview = ImportPreview.parse(JSON.parse(readFileSync(data, 'utf8')))
const example = preview.titles[0]!
test('a Lidarr selection keeps artist follows separate from explicitly approved missing albums', () => {
  const artist = {
    ...example,
    root: '/audio',
    monitored: true,
    future: true,
    missing: 4,
    present: 2,
    warnings: [],
  }
  const library = {
    ...preview,
    roots: ['/audio'],
    titles: [artist, { ...artist, id: 732, future: false }, { ...artist, id: 99, monitored: false }],
    links: [],
  }
  const initial = newPlan('lidarr', library)
  assert.equal(requiredFolder(initial), 'music')
  assert.equal(initial.choice.quality, false)
  assert.equal(importProblem(revise(initial, { local: '' })), undefined)
  assert.deepEqual(trackingCounts(initial), { following: 1, missing: 0 })
  const ask = revise(initial, { missing: [732], stop_future: [artist.id] })
  assert.deepEqual(trackingCounts(ask), { following: 0, missing: 4 })
  const off = revise(ask, { tracking: false })
  assert.deepEqual(trackingCounts(off), { following: 0, missing: 0 })
  assert.deepEqual(off.choice.missing, [])
})

test('reviewing one profile leaves other holds and folders alone', () => {
  const titles = [
    example,
    { ...example, id: 4 },
    { ...example, id: 5, profile_id: 9 },
    { ...example, id: 6, warnings: [] },
  ]
  const groups = [...qualityGroups(titles).values()]
  assert.equal(groups.length, 2)
  const choice = { root: example.root, quality: true, relaxed: setGroup([], groups[0]!, true) }
  assert.deepEqual(choice.relaxed, [example.id, 4])
  assert.equal(heldCount(titles, choice), 1)
  assert.equal(heldCount(titles, { ...choice, root: '/elsewhere' }), 0)
  assert.equal(heldCount(titles, { ...choice, quality: false }), 0)
  assert.deepEqual(setGroup(choice.relaxed, groups[0]!, false), [])
})
test('a long preview shows partial titles first and filters before paging', () => {
  const complete = Array.from({ length: 80 }, (_, i) => ({
    ...example,
    id: 100 + i,
    name: 'Collection ' + i,
    missing: 0,
  }))
  const titles = [...complete, example]
  assert.equal(titlesForReview(titles, '', false)[0]?.name, example.name)
  assert.deepEqual(titlesForReview(titles, '', true), [example])
  assert.equal(titlesForReview(titles, ' COLLECTION 74 ', false)[0]?.id, 174)
  assert.equal(titles[0]?.id, 100)
})

test('a mapped library keeps its local path and drops choices tied to the old root', () => {
  const mapped = newPlan('sonarr', preview, '/local/tv')
  assert.equal(requiredFolder(mapped), 'tv')
  assert.equal(requiredFolder(newPlan('radarr', preview)), 'films')
  const custom = revise(mapped, {
    missing: [example.id],
    stop_future: [example.id],
    relaxed: [example.id],
    blocks: [1],
    retention_days: 14,
  })
  const other = revise(custom, { root: '/other' })
  assert.equal(other.choice.local, '/local/tv')
  for (const key of ['missing', 'paused', 'relaxed', 'stop_future', 'blocks'] as const)
    assert.deepEqual(other.choice[key], [])
  assert.equal(other.choice.retention_days, undefined)
  const standard = newPlan('sonarr', preview)
  assert.equal(revise(standard, { root: '/other' }).choice.local, '/other')
  const skipped = revise(standard, { root: '' })
  assert.equal(requiredFolder(skipped), undefined)
  assert.ok(importProblem(skipped))
  assert.equal(importProblem(revise(skipped, { naming: true })), undefined)
})

test('upcoming releases are separate from old gaps, and a paused title requests neither', () => {
  const initial = newPlan('sonarr', preview)
  assert.ok(hasTracking(initial))
  assert.deepEqual(trackingCounts(initial), { following: 1, missing: 0 })
  const gaps = revise(initial, { missing: [example.id], upcoming: false })
  assert.deepEqual(trackingCounts(gaps), { following: 0, missing: example.missing })
  const paused = revise(gaps, { paused: [example.id] })
  assert.deepEqual(paused.choice.missing, [])
  assert.deepEqual(trackingCounts(paused), { following: 0, missing: 0 })
  const off = revise(gaps, { tracking: false })
  assert.equal(hasTracking(off), false)
  assert.deepEqual(off.choice.missing, [])
  assert.equal(hasTracking(revise(initial, { root: '' })), false)
})

test('changing an exception requires confirmation of the remaining quality holds', () => {
  const initial = newPlan('sonarr', preview)
  assert.ok(needsQualityReview(initial))
  const ack = { ...initial, reviewed: true }
  assert.equal(needsQualityReview(revise(ack, { upcoming: false })), false)
  const allowed = revise(ack, { relaxed: [example.id] })
  assert.equal(needsQualityReview(allowed), false)
  assert.ok(needsQualityReview(revise(allowed, { relaxed: [] })))
  assert.equal(needsQualityReview(revise(initial, { quality: false })), false)
})

test('masked credentials and overrides need a new credential before import', () => {
  const plan = newPlan('prowlarr', { ...preview, roots: [], titles: [] })
  const link = { index: 0, address: '', key: '', folder: '' }
  assert.equal(requiredFolder(plan), undefined)
  assert.ok(importProblem(plan))
  assert.equal(importProblem(revise(plan, { links: [link] })), undefined)
  assert.ok(importProblem(revise(plan, { links: [{ ...link, address: 'http://other.example' }] })))
  const masked = {
    ...plan,
    preview: { ...plan.preview, links: preview.links.map((l) => ({ ...l, needs_key: true })) },
  }
  assert.ok(importProblem(revise(masked, { links: [link] })))
  assert.equal(importProblem(revise(masked, { links: [{ ...link, key: 'fixture' }] })), undefined)
})
