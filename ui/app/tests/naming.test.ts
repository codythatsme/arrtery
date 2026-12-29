import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { FileNaming } from '../api/schema.ts'
import { defaults, filmPath, episodePath } from '../features/naming-examples.ts'

const fixture = (file: string) =>
  JSON.parse(readFileSync(new URL('../../../contract/' + file, import.meta.url), 'utf8'))

test('file naming resets to the API defaults and shows the paths used for filing', () => {
  const names = FileNaming.parse(fixture('naming.json'))
  assert.deepEqual(defaults, names)
  assert.equal(filmPath(names.films), 'Paper Lanterns (2024)/Paper Lanterns (2024) - 1080p.mkv')
  assert.equal(
    episodePath(names.series, 'episode'),
    'Harbour Lights (2021)/Season 01/Harbour Lights (2021) - S01E02 - Low Water.mkv',
  )
  assert.equal(
    episodePath(names.series, 'special'),
    'Harbour Lights (2021)/Season 00/Harbour Lights (2021) - S00E01 - First Light.mkv',
  )
  assert.equal(
    episodePath(names.series, 'double'),
    'Harbour Lights (2021)/Season 01/Harbour Lights (2021) - S01E02-E03 - Low Water + The Beacon.mkv',
  )
  assert.equal(
    FileNaming.safeParse({ ...names, films: { ...names.films, folder: '../other' } }).success,
    false,
  )
})
