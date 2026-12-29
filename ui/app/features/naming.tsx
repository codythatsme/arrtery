import { useState } from 'react'
import { useRead, useWrite } from '../api/client'
import type { FileNaming } from '../api/schema'
import { Button, Data, Form, Grid, Muted, PathExample, Row, Select, Stack, TabSet, Toggle } from '../design'
import { defaults, episodePath, filmPath } from './naming-examples'

const separators = [
  ['dash', 'Dashes'],
  ['space', 'Spaces'],
  ['dot', 'Dots'],
] as const
const folders = [
  ['year', 'Title (year)'],
  ['title', 'Title'],
  ['imdb', 'Title (year) {IMDb ID}'],
] as const

function FolderHint({ format }: { format: string }) {
  if (format === 'year') return null
  return (
    <Muted>
      {format === 'title' ? 'Matching folders get a number such as (2).' : 'Missing IDs are left out.'}
    </Muted>
  )
}

export function Examples({ films, series }: Partial<FileNaming>) {
  return (
    <Stack gap="sm">
      {films && <PathExample label="Film example" path={filmPath(films)} />}
      {series && (
        <>
          <PathExample label="Episode example" path={episodePath(series, 'episode')} />
          <PathExample label="Two episodes" path={episodePath(series, 'double')} />
          <PathExample label="Special" path={episodePath(series, 'special')} />
        </>
      )}
    </Stack>
  )
}

function Fields({ initial }: { initial: FileNaming }) {
  const [draft, set] = useState(initial)
  const save = useWrite('PUT naming')
  const { films: f, series: s } = draft
  function update(value: Partial<FileNaming>) {
    if (save.isPending) return
    save.reset()
    set({ ...draft, ...value })
  }
  const film = (v: Partial<typeof f>) => update({ films: { ...f, ...v } })
  const series = (v: Partial<typeof s>) => update({ series: { ...s, ...v } })
  return (
    <Form
      action="Save file names"
      submit={() => save.mutate(draft)}
      pending={save.isPending}
      saved={save.isSuccess}
      error={save.error}
    >
      <Muted>
        New downloads use these names. Existing files stay in place, and new episodes join their season.
      </Muted>
      <TabSet
        items={[
          [
            'Films',
            <Stack>
              <Grid>
                <Select
                  label="Film folder"
                  value={f.folder}
                  options={[...folders, ['tmdb', 'Title (year) {TMDB ID}']]}
                  onValue={(folder) => film({ folder })}
                />
                <Select
                  label="File separator"
                  value={f.separator}
                  options={separators}
                  onValue={(separator) => film({ separator })}
                />
              </Grid>
              <FolderHint format={f.folder} />
              <Toggle
                label="Include year in file names"
                checked={f.year}
                onChange={(year) => film({ year })}
              />
              <Toggle
                label="Include resolution"
                checked={f.resolution}
                onChange={(resolution) => film({ resolution })}
              />
              <Examples films={f} />
              <Row>
                <Button onClick={() => update({ films: defaults.films })}>Reset film names</Button>
              </Row>
            </Stack>,
          ],
          [
            'TV shows',
            <Stack>
              <Grid>
                <Select
                  label="Series folder"
                  value={s.folder}
                  options={[...folders, ['tvdb', 'Title (year) {TVDB ID}']]}
                  onValue={(folder) => series({ folder })}
                />
                <Select
                  label="Season folder"
                  value={s.season}
                  options={[
                    ['padded', 'Season 01'],
                    ['plain', 'Season 1'],
                    ['short', 'S01'],
                    ['number', '01'],
                    ['none', 'No season folders'],
                  ]}
                  onValue={(season) => series({ season })}
                />
              </Grid>
              <FolderHint format={s.folder} />
              {s.season !== 'none' && (
                <Toggle
                  label="Use a Specials folder for season 0"
                  checked={s.specials}
                  onChange={(specials) => series({ specials })}
                />
              )}
              <Grid>
                <Select
                  label="Start episode names with"
                  value={s.prefix}
                  options={[
                    ['year', 'Title (year) and number'],
                    ['title', 'Title and number'],
                    ['none', 'Episode number'],
                  ]}
                  onValue={(prefix) => series({ prefix })}
                />
                <Select
                  label="File separator"
                  value={s.separator}
                  options={separators}
                  onValue={(separator) => series({ separator })}
                />
                <Select
                  label="Multiple episodes"
                  value={s.multi}
                  options={[
                    ['range', 'S01E02-E03'],
                    ['repeat', 'S01E02E03'],
                  ]}
                  onValue={(multi) => series({ multi })}
                />
              </Grid>
              <Toggle
                label="Include episode titles"
                checked={s.episode_title}
                onChange={(episode_title) => series({ episode_title })}
              />
              <Toggle
                label="Include resolution"
                checked={s.resolution}
                onChange={(resolution) => series({ resolution })}
              />
              <Examples series={s} />
              <Row>
                <Button onClick={() => update({ series: defaults.series })}>Reset TV names</Button>
              </Row>
            </Stack>,
          ],
        ]}
      />
    </Form>
  )
}

export function NamingForm() {
  const q = useRead('naming')
  return <Data query={q}>{(initial) => <Fields initial={initial} />}</Data>
}
