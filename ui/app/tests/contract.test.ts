import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { reads, writes, url } from '../api/contract.ts'
import { Changed, Now, Wrong } from '../api/schema.ts'
const folder = new URL('../../../contract/', import.meta.url)
const read = (file: string) => readFileSync(new URL(file, folder), 'utf8')
const examples: { ask: string; answer: string; status?: number; body?: unknown }[] = JSON.parse(
  read('index.json'),
)
test('contract examples round-trip through the client schemas', () => {
  const used = new Set<string>()
  for (const { ask, answer, status, body } of examples) {
    const raw = read(answer)
    used.add(answer)
    if (answer === 'events.txt') {
      for (const [, name, data] of raw.matchAll(/event: (\w+)\ndata: (.*)/g)) {
        const json = JSON.parse(data!)
        assert.deepEqual((name === 'changed' ? Changed : Now).parse(json), json)
      }
      continue
    }
    const [method, path] = ask.split('?')[0]!.replace('/api/', '').split(' ')
    const candidates = method === 'GET' ? Object.entries(reads) : Object.entries(writes)
    const found = candidates.find(([key]) =>
      new RegExp('^' + key.replace(/:\w+/g, '[^/]+') + '$').test(
        method === 'GET' ? path! : method + ' ' + path,
      ),
    )
    assert.ok(found, ask)
    const [, spec] = found
    if ('result' in spec) assert.deepEqual(spec.body.parse(body), body, ask)
    const response = status && status >= 400 ? Wrong : 'result' in spec ? spec.result : spec
    const data = JSON.parse(raw)
    assert.deepEqual(response.parse(data), data, answer)
    for (const [, poster] of raw.matchAll(/\/api\/posters\/(\d+)/g))
      assert.ok(existsSync(new URL('posters/' + poster + '.webp', folder)))
  }
  for (const file of readdirSync(folder))
    if (file.endsWith('.json') && file !== 'index.json') assert.ok(used.has(file), file)
})
test('escapes identifiers and query parameters separately', () => {
  assert.equal(
    url('find/:kind/:key', { kind: 'film', key: 'a:b/c', words: 'a+b & c', after: null }),
    '/api/find/film/a%3Ab%2Fc?words=a%2Bb+%26+c',
  )
  assert.throws(() => url('titles/:id', { id: '..' }))
})
