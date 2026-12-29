import assert from 'node:assert/strict'
import { test } from 'node:test'
import { url, writes } from '../api/contract.ts'

test('removed videos require a review decision and a positive whole period', () => {
  const body = writes['PUT cleanup'].body
  const plan = { root: 'tv', path: '/media/tv', revision: 0, recycle: true, purge: true, days: 14 }
  assert.equal(body.safeParse(plan).success, false)
  assert.equal(body.safeParse({ ...plan, reviewed: true }).success, true)
  for (const days of [0, 1.5, 3651, null, '14']) {
    assert.equal(body.safeParse({ ...plan, reviewed: true, days }).success, false)
  }
  assert.equal(
    url('titles/:id', { id: 12, files: 'bin', revision: 0 }),
    '/api/titles/12?files=bin&revision=0',
  )
})
