import { test } from 'node:test'
import assert from 'node:assert/strict'
import { count, day, duration } from '../format.ts'

test('a catalogue date stays on the same calendar day', () => {
  assert.equal(day('2026-01-01'), new Date(2026, 0, 1).toLocaleDateString(undefined, { dateStyle: 'medium' }))
  assert.equal(day(null), '')
  assert.equal(day('unknown'), 'unknown')
})
test('counts and durations include units, even under a minute', () => {
  assert.equal(count(0, 'episode'), '0 episodes')
  assert.equal(count(1, 'episode'), '1 episode')
  assert.equal(count(2, 'episode'), '2 episodes')
  assert.equal(duration(0), '0m')
  assert.equal(duration(0.5), '<1m')
  assert.equal(duration(60), '1h')
  assert.equal(duration(113), '1h 53m')
})
