import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useRead, useWrite } from '../api/client'
import { Kind, type Asked, type FoundWhole, type Choice } from '../api/schema'
import { Data, Page, Stack, Grid, Poster, Text, Form, Select, ChoiceBox, Empty, Panel } from '../design'
import { Synopsis } from '../design/inspector'
import { count, duration } from '../format'
import { kindName, TitleLink } from '../features/media'
import { OptionalQuality } from '../features/choices'
export const Route = createFileRoute('/find/$kind/$key')({ component: Find })
function Find() {
  const { kind, key } = Route.useParams()
  const valid = Kind.safeParse(kind).success
  const item = useRead('find/:kind/:key', { kind, key }, valid)
  return valid ? (
    <Data query={item}>{(d) => <Add key={key} d={d} />}</Data>
  ) : (
    <Empty title="Unknown title type" />
  )
}
function Add({ d }: { d: FoundWhole }) {
  const navigate = useNavigate()
  const [monitor, set] = useState<'all' | 'new' | 'none' | 'season'>('all'),
    [season, select] = useState(String(d.seasons[0]?.number ?? '')),
    [quality, choose] = useState<Choice | null>(null),
    [early, toggle] = useState(false)
  const missingSeason = monitor === 'season' && !d.seasons.some((s) => String(s.number) === season)
  const save = useWrite(
    'POST titles',
    {},
    ({ id }: Asked) => void navigate({ to: '/title/$id', params: { id: String(id) } }),
  )
  return (
    <Page
      title={d.title}
      subtitle={[kindName(d.kind), d.year, d.minutes && duration(d.minutes)].filter(Boolean).join(' · ')}
      narrow
    >
      <Grid kind="detail">
        <Poster item={d} />
        <Stack>
          <Synopsis text={d.about} />
          {d.id ? (
            <TitleLink item={{ ...d, id: d.id }}>Open in library</TitleLink>
          ) : (
            <Panel>
              <Form
                action="Add to library"
                disabled={missingSeason}
                pending={save.isPending}
                error={save.error}
                submit={() =>
                  save.mutate({
                    kind: d.kind,
                    ids: d.ids,
                    monitor,
                    season: monitor === 'season' ? Number(season) : undefined,
                    quality: quality ?? undefined,
                    early: early || undefined,
                  })
                }
              >
                <Select
                  label="Monitor"
                  value={monitor}
                  onValue={set}
                  options={
                    d.kind === 'film'
                      ? [
                          ['all', 'Download when available'],
                          ['none', 'Add without downloading'],
                        ]
                      : [
                          ['all', 'All episodes'],
                          ['new', 'New episodes'],
                          ...(d.seasons.length || missingSeason ? [['season', 'One season'] as const] : []),
                          ['none', 'Add without downloading'],
                        ]
                  }
                />
                {monitor === 'season' && (
                  <Select
                    label="Season"
                    value={season}
                    onValue={select}
                    options={[
                      ...(missingSeason ? [['', 'Choose a season'] as const] : []),
                      ...d.seasons.map(
                        (s) =>
                          [
                            String(s.number),
                            'Season ' + s.number + ' · ' + count(s.units, 'episode'),
                          ] as const,
                      ),
                    ]}
                  />
                )}
                {missingSeason && <Text>That season is unavailable. Choose another monitoring option.</Text>}
                {d.kind === 'film' && monitor === 'all' && (
                  <ChoiceBox label="Search before home release" checked={early} onChange={toggle} />
                )}
                <OptionalQuality value={quality} onChange={choose} kind={d.kind} />
              </Form>
            </Panel>
          )}
        </Stack>
      </Grid>
    </Page>
  )
}
