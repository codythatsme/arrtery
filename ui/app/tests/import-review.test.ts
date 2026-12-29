import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ImportPreview } from '../api/schema.ts'
import { titlesForReview, heldCount, qualityGroups, setGroup } from '../features/import-review.ts'

const data = new URL('../../../contract/import.json', import.meta.url)
const example = ImportPreview.parse(JSON.parse(readFileSync(data, 'utf8'))).titles[0]!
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
