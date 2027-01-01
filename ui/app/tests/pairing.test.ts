import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clientBase, pairingPayload } from '../features/pairing.ts'
import { pairing } from '../api/contract.ts'

test('the QR carries the shared Murmur example as plain JSON and no other fields', () => {
  const example =
    '{"type":"arrtery.connect","url":"https://music.example.test:8443/arrtery","code":"0101010101010101010101010101010101010101010101010101010101010101"}'
  const { url, code } = JSON.parse(example)
  const response = pairing['POST clients/code'].result.parse({ code, ticket: 'private', expires_in_s: 120 })
  assert.equal(pairingPayload(url, response.code), example)
  for (const invalid of ['A'.repeat(64), '0'.repeat(63), 'arrtery-1-example'])
    assert.throws(() => pairing['POST clients/code'].result.parse({ ...response, code: invalid }))
})

test('the configured address or browser preserves the proxy prefix and port', () => {
  const base = 'https://music.example.test:8443/arrtery'
  assert.equal(clientBase(base + '/?query#fragment', 'http://localhost:4747/settings/keys'), base)
  assert.equal(clientBase(null, base + '/settings/keys/?query#fragment'), base)
  for (const url of [
    'http://nas.local:4747',
    'http://192.168.0.1:4747', // check: invented
    'http://[fd00::1]:4747',
    'https://music.example.test',
  ])
    assert.equal(clientBase(null, url + '/settings/keys'), url)
})

test('loopback, credentials and remote HTTP do not go to the phone', () => {
  for (const url of [
    'http://localhost:4747',
    'https://nas.localhost.',
    'https://127.1',
    'http://[::1]',
    'http://0.0.0.0',
    'http://[::]',
    'http://music.example.test',
    'http://192.168.example.test',
    'https://name:secret@music.example.test',
    'file:///music',
    'bad',
  ])
    assert.equal(clientBase(url, 'http://localhost:4747/settings/keys'), null)
})
