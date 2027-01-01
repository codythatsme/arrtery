import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ImportPreview } from '../api/schema.ts'
import { loadImports, saveImports } from '../features/import-storage.ts'
import {
  titlesForReview,
  olderGaps,
  selectBlocks,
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

test('older gaps cover only active monitored titles in this folder, across all pages', () => {
  const titles = [
    ...Array.from({ length: 40 }, (_, i) => ({ ...example, id: i + 1, monitored: true, missing: 2 })),
    { ...example, id: 41, monitored: false, missing: 1 },
    { ...example, id: 42, monitored: true, missing: 1, root: '/other' },
    { ...example, id: 43, monitored: true, missing: 0 },
  ]
  const plan = revise(newPlan('sonarr', { ...preview, titles }), { paused: [5] })
  assert.deepEqual(plan.choice.missing, [])
  const gaps = olderGaps(plan)
  assert.equal(gaps.total, 78)
  assert.deepEqual(
    gaps.ids,
    titles
      .slice(0, 40)
      .map((t) => t.id)
      .filter((id) => id !== 5),
  )
  const all = revise(plan, { missing: gaps.ids })
  assert.equal(trackingCounts(all).missing, 78)
  assert.equal(trackingCounts(revise(all, { paused: [5, 6] })).missing, 76)
  assert.equal(olderGaps(revise(all, { tracking: false })).total, 0)
})

test('select all covers a large blocklist and clearing a filter leaves other blocks selected', () => {
  const rows = Array.from({ length: 5606 }, (_, i) => ({ index: i + 1 }))
  const all = selectBlocks([1], rows, true)
  assert.equal(all.length, rows.length)
  assert.deepEqual(selectBlocks(all, rows.slice(1, -1), false), [1, 5606])
  assert.deepEqual(selectBlocks(all, rows, false), [])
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

test('site limits survive setup reload without saving credentials and overrides', () => {
  const plan = newPlan('prowlarr', { ...preview, roots: [], titles: [] })
  const site = { index: 0, search_mode: 'requests' as const, hourly_limit: 6, daily_limit: 96 }
  const link = { ...site, address: 'private', key: 'private', folder: 'private' }
  let stored = ''
  const original = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: {
      setItem: (_: string, value: string) => (stored = value),
      getItem: () => stored,
    },
  })
  try {
    saveImports([revise(plan, { links: [link] })])
    assert.ok(!stored.includes('private'))
    assert.deepEqual(loadImports()?.[0]?.choice.links, [{ ...site, address: '', key: '', folder: '' }])
    for (const hourly_limit of [0, 1.5, 10001])
      assert.match(importProblem(revise(plan, { links: [{ ...link, hourly_limit }] })) ?? '', /whole number/)
  } finally {
    if (original) Object.defineProperty(globalThis, 'sessionStorage', original)
    else Reflect.deleteProperty(globalThis, 'sessionStorage')
  }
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
