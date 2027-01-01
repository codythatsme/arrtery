import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Offers } from '../api/schema.ts'
import { releaseAge, releaseResults } from '../features/release-results.ts'

const { offers } = Offers.parse(
  JSON.parse(readFileSync(new URL('../../../contract/offers.json', import.meta.url), 'utf8')),
)

test('release searches include parsed quality, codec, protocol, indexer and rejection reasons', () => {
  assert.deepEqual(releaseResults(offers, 'remux h.265 LARGE', 'rank'), [offers[3]])
  assert.deepEqual(releaseResults(offers, 'lantern torrent eac3', 'rank'), [offers[1]])
  assert.deepEqual(releaseResults(offers, 'example 720p', 'rank'), [offers[2]])
})

test('changing the order preserves recommendation order and puts unknown values last', () => {
  const unknown = { ...offers[0]!, bytes: 0, posted: null, seeders: null }
  const items = [unknown, offers[1]!, offers[5]!]
  assert.deepEqual(releaseResults(items, '', 'seeders'), [offers[1], offers[5], unknown])
  assert.deepEqual(releaseResults(items, '', 'new'), [offers[1], offers[5], unknown])
  assert.deepEqual(releaseResults(items, '', 'small'), [offers[5], offers[1], unknown])
  assert.deepEqual(releaseResults(items, '', 'large'), [offers[1], offers[5], unknown])
  assert.deepEqual(releaseResults(items, '', 'rank'), [unknown, offers[1], offers[5]])
})

test('release ages use whole minutes, hours or days and distinguish unknown dates', () => {
  const now = 1_000_000
  assert.equal(releaseAge(null, now), '—')
  assert.equal(releaseAge(now + 2, now), '<1m')
  assert.equal(releaseAge(now - 180, now), '3m')
  assert.equal(releaseAge(now - 3600, now), '1h')
  assert.equal(releaseAge(now - 86400, now), '1d')
})
