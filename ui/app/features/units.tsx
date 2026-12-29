import { ReviewButton } from './reviews'
import { useState } from 'react'
import { useRead, useWrite } from '../api/client'
import type { Unit, TitleDetail } from '../api/schema'
import {
  Row,
  Stack,
  Text,
  Muted,
  Panel,
  Button,
  Section,
  Modal,
  Data,
  Select,
  List,
  Disclosure,
  Empty,
  ErrorNote,
  Notice,
  Badge,
} from '../design'
import { bytes, date, StatusTag } from './media'
import { languageName, UnitsPicker } from './choices'

export function names(t: TitleDetail) {
  return t.seasons.flatMap((s) =>
    s.units.map((u) => ({
      unit: u.id,
      label: 'Season ' + s.number + ', episode ' + u.episode,
      title: u.title,
      here: !!u.file,
    })),
  )
}
function Offers({ id }: { id: number }) {
  const offers = useRead('units/:id/offers', { id })
  const take = useWrite('POST downloads')
  return (
    <Data query={offers}>
      {(d) => (
        <Stack>
          {d.looking && <Muted>Checking sources…</Muted>}
          {d.problem && <Notice>{d.problem.said}</Notice>}
          {!d.looking && !d.offers.length && <Empty title="No releases found" />}
          <List>
            {d.offers.map((o) => (
              <Stack key={o.id} gap="sm">
                <Row>
                  <Badge tone={o.verdict === 'best' ? 'success' : 'muted'}>{o.verdict}</Badge>
                  <Muted>
                    {o.source} · {o.resolution} · {bytes(o.bytes)} {o.way}
                  </Muted>
                </Row>
                <Text strong>{o.name}</Text>
                <Muted>{o.said}</Muted>
                {o.verdict !== 'here' && o.verdict !== 'coming' && (
                  <Row>
                    <ReviewButton
                      label="Download release"
                      detail="This replaces the current download and may delete the existing file after import."
                      run={(prompt) => take.mutateAsync({ unit: id, offer: o.id }, prompt)}
                    />
                  </Row>
                )}
              </Stack>
            ))}
          </List>
          {take.isSuccess && <Notice tone="success">Download requested.</Notice>}
        </Stack>
      )}
    </Data>
  )
}
function Subtitles({ id }: { id: number }) {
  const [language, set] = useState('')
  const results = useRead('units/:id/subtitles', { id, language })
  const take = useWrite('POST units/:id/subtitles', { id })
  return (
    <Data query={results}>
      {(d) => (
        <Stack>
          <Row spread>
            <Select
              label="Language"
              value={language || d.language}
              onValue={set}
              options={Array.from(
                new Set([
                  ...d.languages,
                  d.language,
                  'en',
                  'fr',
                  'de',
                  'es',
                  'it',
                  'nl',
                  'pt',
                  'sv',
                  'da',
                  'no',
                  'fi',
                  'pl',
                  'ja',
                  'ko',
                  'zh',
                  'ar',
                  'hi',
                  'ru',
                ]),
              ).map((l) => [l, languageName(l)])}
            />
            <Button busy={take.isPending} onClick={() => take.mutate({ do: 'search' })}>
              Search again
            </Button>
          </Row>
          <ErrorNote error={take.error} />
          {d.looking && <Muted>Searching for subtitles…</Muted>}
          {d.problem && <Notice>{d.problem.said}</Notice>}
          {take.isSuccess && <Notice tone="success">Request sent.</Notice>}
          {!d.found.length && !d.looking && <Empty title="No subtitles found" />}
          <List>
            {d.found.map((x) => (
              <Stack gap="sm" key={x.id}>
                <Text strong>{x.name}</Text>
                <Muted>
                  {x.source} · {x.said}
                </Muted>
                <Row>
                  <Badge>{x.verdict}</Badge>
                  {x.verdict !== 'here' && (
                    <ReviewButton
                      label="Use subtitles"
                      danger={false}
                      detail="These replace subtitles arrtery added in this language."
                      run={(prompt) =>
                        take.mutateAsync({ do: 'take', id: x.id, language: d.language }, prompt)
                      }
                    />
                  )}
                </Row>
              </Stack>
            ))}
          </List>
        </Stack>
      )}
    </Data>
  )
}
export function Video({ t, u }: { t: TitleDetail; u: Unit }) {
  const monitor = useWrite('POST titles/:id/monitor', { id: t.id }),
    another = useWrite('POST units/:id/another', { id: u.id }),
    match = useWrite('POST titles/:id/match', { id: t.id })
  const file = u.file
  return (
    <Stack gap="sm">
      <Row>
        <StatusTag status={u.status} />
        <Muted>
          {[u.airs, u.minutes ? u.minutes + ' min' : '', u.said, file?.resolution, file && bytes(file.bytes)]
            .filter(Boolean)
            .join(' · ')}
        </Muted>
      </Row>
      {u.next_try && <Muted>Next attempt · {date(u.next_try)}</Muted>}
      {!!u.watched_by.length && <Muted>Watched by {u.watched_by.join(', ')}</Muted>}
      {file && (
        <Disclosure title="File and tracks">
          <Text>{file.path}</Text>
          {file.tracks.map((track) => (
            <Track key={track.id} track={track} />
          ))}
          {file.lacks.map((l, i) => (
            <Notice key={i}>
              {languageName(l.language)} · {l.said}
            </Notice>
          ))}
          {t.kind === 'show' && (
            <Row>
              <UnitsPicker
                action="Change episode"
                items={names(t)}
                onSave={(units) => match.mutateAsync({ name: file.path, units })}
              />
            </Row>
          )}
        </Disclosure>
      )}
      <Row>
        {u.listed && (
          <>
            <Modal title="Available releases" trigger={<Button>Choose release</Button>}>
              <Offers id={u.id} />
            </Modal>
            {file && (
              <ReviewButton
                label="Find another copy"
                detail="Keep this file until an equal or sharper replacement arrives. The current file will then be deleted."
                run={(prompt) => another.mutateAsync(undefined, prompt)}
              />
            )}
            {!file && u.episode !== null && (
              <Button
                onClick={() =>
                  monitor.mutate({ monitor: u.status === 'unwanted' ? 'unit' : 'none', unit: u.id })
                }
              >
                {u.status === 'unwanted' ? 'Monitor episode' : 'Stop monitoring episode'}
              </Button>
            )}
          </>
        )}
        {file && (
          <Modal title="Subtitles" trigger={<Button>Subtitles</Button>}>
            <Subtitles id={u.id} />
          </Modal>
        )}
      </Row>
      <ErrorNote error={monitor.error} />
    </Stack>
  )
}
function Track({ track }: { track: NonNullable<Unit['file']>['tracks'][number] }) {
  const wrong = useWrite('POST tracks/:id', { id: track.id })
  return (
    <Row spread>
      <Text>
        {languageName(track.language)} · {track.kind} {track.for_sdh ? '· SDH' : ''}{' '}
        {track.foreign_only ? '· Foreign only' : ''} {track.ours ? '· From arrtery' : ''}
      </Text>
      {track.ours && (
        <ReviewButton
          label="Remove subtitles"
          detail="Delete this track and look for a different one. This cannot be undone."
          run={(prompt) => wrong.mutateAsync({ do: 'wrong' }, prompt)}
        />
      )}
    </Row>
  )
}
export function Matches({ t }: { t: TitleDetail }) {
  const match = useWrite('POST titles/:id/match', { id: t.id })
  return t.unsure.map((group, i) => (
    <Panel key={i}>
      <Section title="Match episodes">
        <Notice>{group.said}</Notice>
        {group.videos.every((v) => v.likely.length) && (
          <Row>
            <Button
              busy={match.isPending}
              onClick={() =>
                match.mutate({
                  all: group.videos.map((v) => ({ name: v.name, units: v.likely.map((u) => u.unit) })),
                })
              }
            >
              Accept all suggested matches
            </Button>
          </Row>
        )}
        <ErrorNote error={match.error} />
        <List>
          {group.videos.map((v) => (
            <Stack key={v.name}>
              <Text strong>{v.name}</Text>
              <Muted>{v.said}</Muted>
              {v.likely.length > 0 && (
                <Text>Suggested · {v.likely.map((l) => l.label + ' ' + (l.title ?? '')).join(', ')}</Text>
              )}
              <Row>
                <UnitsPicker
                  action="Match episodes"
                  initial={v.likely.map((l) => l.unit)}
                  items={names(t)}
                  onSave={(units) => match.mutateAsync({ name: v.name, units })}
                />
                {v.name.includes('/') && (
                  <Button onClick={() => match.mutate({ name: v.name, unlisted: true })}>
                    Mark unlisted
                  </Button>
                )}
                <ReviewButton
                  label="Ignore video"
                  detail="This video will no longer be matched."
                  run={(prompt) => match.mutateAsync({ name: v.name, never: true }, prompt)}
                />
              </Row>
            </Stack>
          ))}
        </List>
      </Section>
    </Panel>
  ))
}
