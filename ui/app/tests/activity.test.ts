import { test } from 'node:test'
import assert from 'node:assert/strict'
import { activityQuery, activityTarget, bounds, elapsed, filters } from '../features/activity-filter.ts'

test('activity links accept local references and leave search text out', () => {
  const target = activityTarget({
    q: 'private search',
    event: -1,
    title: 89,
    action: 'download.submit',
    job: 'download:7',
    trace: 'unexpected?key=private',
  })
  assert.deepEqual(target, {
    title: 89,
    action: 'download.submit',
    job: 'download:7',
    event: undefined,
    trace: undefined,
  })
  assert.equal(activityTarget({ trace: 'run:MhQ-f_1' }).trace, 'run:MhQ-f_1')
})

test('activity combines exact IDs with free text and local calendar boundaries', () => {
  const query = activityQuery(
    {
      ...filters,
      id: '42',
      title: '14',
      source: 'sonarr',
      action: 'download.failed',
      outcome: 'failure',
      job: 'sonarr:17',
      trace: 'run:1',
      q: '  turn & tide ',
      period: 'custom',
      from: '2026-10-04',
      to: '2026-10-04',
    },
    0,
  )
  assert.deepEqual(query, {
    limit: 40,
    id: 42,
    title: 14,
    source: 'sonarr',
    action: 'download.failed',
    outcome: 'failure',
    job: 'sonarr:17',
    trace: 'run:1',
    q: 'turn & tide',
    since: new Date(2026, 9, 4).getTime() / 1000,
    until: new Date(2026, 9, 5).getTime() / 1000,
  })
  assert.deepEqual(activityQuery({ ...filters, period: '3600' }, 4_600_999), { limit: 40, since: 1000 })
})
test('activity rejects malformed IDs, reversed dates and oversized searches', () => {
  for (const id of ['1e5', '1.5', '0', '-1', '9007199254740992'])
    assert.equal(typeof activityQuery({ ...filters, id }, 0), 'string')
  assert.equal(typeof activityQuery({ ...filters, q: 'é'.repeat(65) }, 0), 'string')
  assert.equal(typeof activityQuery({ ...filters, period: 'custom', from: 'bad' }, 0), 'string')
  assert.equal(
    typeof activityQuery({ ...filters, period: 'custom', from: '2026-12-04', to: '2026-12-03' }, 0),
    'string',
  )
})
test('call timing retains sub-millisecond calls and clamps bars to their parent', () => {
  assert.equal(elapsed(0), '<1 ms')
  assert.equal(elapsed(1200), '1.2 s')
  assert.deepEqual(bounds(0, 0, 0), { start: 0, end: 0 })
  assert.deepEqual(bounds(250, 900, 1000), { start: 25, end: 100 })
})
