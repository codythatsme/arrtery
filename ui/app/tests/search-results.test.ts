import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { groupResults } from '../features/search-results.ts'
import { Finds, Titles } from '../api/schema.ts'

const sample = (name: string) =>
  JSON.parse(readFileSync(new URL('../../../contract/' + name + '.json', import.meta.url), 'utf8'))
const { titles } = Titles.parse(sample('titles'))
const { found } = Finds.parse(sample('find'))

test('search shows each library title once, including matches outside the local preview', () => {
  const local = titles[0]!
  const more = titles[6]!
  const match = { ...found[0]!, id: more.id }
  const { library, catalogue } = groupResults(titles.slice(0, 6), [
    { ...found[0]!, id: local.id },
    match,
    match,
  ])
  assert.deepEqual(library, [...titles.slice(0, 6), match])
  assert.deepEqual(catalogue, [])
})

test('overlapping pages keep one library row with the latest status', () => {
  const card = titles[0]!
  const updated = { ...card, status: 'here' as const }
  const { library } = groupResults([card, titles[1]!, updated], [])
  assert.deepEqual(library, [updated, titles[1]])
})

test('identical title and year do not merge releases with different catalogue IDs', () => {
  const existing = titles[0]!
  const film = { ...found[0]!, title: existing.title, kind: existing.kind, year: existing.year }
  const second = { ...film, ids: [{ key: 'tvmaze', value: '2' }] }
  const { library, catalogue } = groupResults([existing], [film, second])
  assert.deepEqual(library, [existing])
  assert.deepEqual(catalogue, [film, second])
})
