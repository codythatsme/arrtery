import { ReviewButton, ReviewContent, useReview } from './reviews'
import { useState } from 'react'
import { ReleaseActions, Unblock } from './blocklist'
import { useRead, useWrite } from '../api/client'
import { day, duration, resolution } from '../format'
import type { Unit, Season, TitleDetail, Verdict } from '../api/schema'
import {
  Row,
  Stack,
  Field,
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
import { EpisodeActions, EpisodeRow, SeasonList, SeasonTable } from '../design/seasons'
import {
  Check,
  CalendarDays,
  Search,
  Download,
  PackageOpen,
  Clock,
  Pause,
  FolderX,
  FileQuestionMark,
} from '../design/icons'
import { bytes, date, statuses } from './media'
import { languageName, UnitsPicker } from './choices'

export function names(t: TitleDetail) {
  return t.seasons.flatMap((s) =>
    s.units.map((u) => ({
      unit: u.id,
      label: u.episode == null ? 'Extra' : 'Season ' + s.number + ', episode ' + u.episode,
      title: u.title,
      here: u.status === 'here',
    })),
  )
}
const verdicts: Record<Verdict, string> = {
  best: 'Best match',
  fine: 'Alternative',
  no: 'Not recommended',
  here: 'In library',
  coming: 'Downloading',
}

function Offers({ id }: { id: number }) {
  const [filter, search] = useState('')
  const offers = useRead('units/:id/offers', { id })
  const take = useWrite('POST downloads')
  return (
    <Data query={offers}>
      {(d) => {
        const term = filter.trim().toLowerCase()
        const visible = term
          ? d.offers.filter((o) => [o.name, o.source, o.said].join(' ').toLowerCase().includes(term))
          : d.offers
        return (
          <Stack>
            {d.looking && <Muted>Checking sources…</Muted>}
            {d.problem && <Notice>{d.problem.said}</Notice>}
            {!d.looking && !d.problem && !d.offers.length && <Empty title="No releases found" />}
            {(d.offers.length > 5 || filter) && (
              <Field label="Filter releases" type="search" value={filter} onValue={search} />
            )}
            {term && !d.looking && !d.problem && d.offers.length > 0 && !visible.length && (
              <Empty title="No matching releases" />
            )}
            <List>
              {visible.map((o) => (
                <Stack key={o.id} gap="sm">
                  <Row>
                    {o.verdict !== 'fine' && (
                      <Badge tone={o.verdict === 'no' || o.block ? 'warning' : 'muted'}>
                        {o.verdict === 'blocked' ? 'Blocked' : verdicts[o.verdict]}
                      </Badge>
                    )}
                    <Muted>
                      {[o.source, resolution(o.resolution), bytes(o.bytes), o.way]
                        .filter(Boolean)
                        .join(' · ')}
                    </Muted>
                  </Row>
                  <Text strong>{o.name}</Text>
                  {o.verdict !== 'coming' && o.verdict !== 'here' && o.said && <Muted>{o.said}</Muted>}
                  {o.verdict !== 'here' && o.verdict !== 'coming' && (
                    <Row>
                      {o.block ? (
                        <Unblock id={o.block} />
                      ) : (
                        <ReleaseActions
                          unit={id}
                          offer={o.id}
                          download={(prompt) => take.mutateAsync({ unit: id, offer: o.id }, prompt)}
                        />
                      )}
                    </Row>
                  )}
                </Stack>
              ))}
            </List>
            {take.isSuccess && <Notice tone="success">Download requested.</Notice>}
          </Stack>
        )
      }}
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
          {take.isSuccess && <Notice tone="success">Subtitles requested.</Notice>}
          {!d.found.length && !d.problem && !d.looking && <Empty title="No subtitles found" />}
          <List>
            {d.found.map((x) => (
              <Stack gap="sm" key={x.id}>
                <Text strong>{x.name}</Text>
                <Muted>
                  {x.source} · {x.said}
                </Muted>
                <Row>
                  {x.verdict !== 'fine' && (
                    <Badge tone={x.verdict === 'no' ? 'warning' : 'muted'}>
                      {x.verdict === 'here' ? 'In use' : verdicts[x.verdict]}
                    </Badge>
                  )}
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
const states = {
  here: { icon: Check, tone: 'success' },
  not_out: { icon: CalendarDays },
  wanted: { icon: Search },
  fetching: { icon: Download, tone: 'info' },
  filing: { icon: PackageOpen, tone: 'info' },
  ordered: { icon: Clock, tone: 'info' },
  unwanted: { icon: Pause },
} as const

function episodeStatus(u: Unit) {
  if (u.status !== 'suspect') return { ...states[u.status], status: statuses[u.status] }
  return {
    tone: 'warning' as const,
    icon: u.folder_unavailable ? FolderX : FileQuestionMark,
    status: u.folder_unavailable ? 'Folder unavailable' : 'File not found',
  }
}

function episodeReason(u: Unit) {
  if (u.status === 'suspect') {
    return u.folder_unavailable
      ? 'arrtery couldn’t reach the library folder. Check that the drive is connected.'
      : 'The last scan couldn’t find this file. Check whether it was moved or renamed.'
  }
  if (u.status === 'not_out' && !u.said) {
    return u.monitored ? 'Searches will start after it airs.' : 'Monitoring is off for this episode.'
  }
  return u.said
}

export function Seasons({ t }: { t: TitleDetail }) {
  if (!t.seasons.length) return null
  return (
    <SeasonList>
      {t.seasons.map((season, i) => (
        <Episodes key={season.number} t={t} season={season} initiallyOpen={i === 0} />
      ))}
    </SeasonList>
  )
}

function Episodes({ t, season, initiallyOpen }: { t: TitleDetail; season: Season; initiallyOpen: boolean }) {
  const monitor = useWrite('POST titles/:id/monitor', { id: t.id })
  const { decision, present, finish } = useReview()
  const { number, units } = season
  const listed = units.filter((u) => u.listed)
  return (
    <SeasonTable
      name={number ? 'Season ' + number : 'Specials'}
      available={units.filter((u) => u.status === 'here').length}
      total={season.of}
      listed={listed.length}
      monitored={listed.filter((u) => u.monitored).length}
      initiallyOpen={initiallyOpen}
      onMonitor={(enabled) =>
        monitor.mutateAsync(
          { monitor: enabled ? 'season' : 'none', season: number },
          enabled ? undefined : { label: 'Stop monitoring', detail: 'Keep files in the library.', present },
        )
      }
      review={decision && <ReviewContent decision={decision} finish={finish} inline />}
    >
      <EpisodeRows t={t} units={units} />
    </SeasonTable>
  )
}

function EpisodeRows({ t, units }: { t: TitleDetail; units: Unit[] }) {
  return units.map((u) => (
    <EpisodeRow
      key={u.id}
      number={u.episode}
      title={u.title}
      date={day(u.airs)}
      upcoming={u.status === 'not_out'}
      {...episodeStatus(u)}
    >
      <Video t={t} u={u} />
    </EpisodeRow>
  ))
}

export function Video({ t, u }: { t: TitleDetail; u: Unit }) {
  const monitor = useWrite('POST titles/:id/monitor', { id: t.id }),
    another = useWrite('POST units/:id/another', { id: u.id }),
    match = useWrite('POST titles/:id/match', { id: t.id })
  const file = u.file
  const show = t.kind === 'show'
  const detail = [
    show ? duration(u.minutes) : day(u.airs),
    !show && u.said !== t.said && u.said,
    resolution(file?.resolution),
    file && (show || file.bytes !== t.bytes) && bytes(file.bytes),
  ]
    .filter(Boolean)
    .join(' · ')
  const reason = show && episodeReason(u)
  const tracks = file && (
    <>
      <Text>{file.path}</Text>
      {file.tracks.map((track) => (
        <Track key={track.id} track={track} />
      ))}
      {file.lacks.map((l, i) => (
        <Notice key={i}>
          {languageName(l.language)} · {l.said}
        </Notice>
      ))}
      {show && (
        <Row>
          <UnitsPicker
            action="Change episode"
            items={names(t)}
            onSave={(units) => match.mutateAsync({ name: file.path, units })}
          />
        </Row>
      )}
    </>
  )
  const releases = u.listed && <Offers id={u.id} />
  const replace = file && u.listed && (
    <ReviewButton
      label="Find another copy"
      detail="Look for an equal or higher resolution. The current video stays unless cleanup is enabled in Removed videos."
      run={(prompt) => another.mutateAsync(undefined, prompt)}
    />
  )
  const subtitles = file && (
    <Modal title="Subtitles" trigger={<Button>Subtitles</Button>}>
      <Subtitles id={u.id} />
    </Modal>
  )
  return (
    <Stack gap="sm">
      {reason && <Text>{reason}</Text>}
      {show && !u.listed && u.status === 'suspect' && u.said && <Muted>{u.said}</Muted>}
      {detail && <Muted>{detail}</Muted>}
      {u.next_try && <Muted>Next attempt · {date(u.next_try)}</Muted>}
      {!!u.watched_by.length && <Muted>Watched by {u.watched_by.join(', ')}</Muted>}
      {show ? (
        <EpisodeActions
          title={u.title}
          releases={releases}
          file={tracks}
          more={
            file && (
              <Row>
                {subtitles}
                {replace}
              </Row>
            )
          }
        >
          {u.listed &&
            !file &&
            u.episode !== null &&
            (u.monitored ? (
              <ReviewButton
                label="Stop monitoring episode"
                detail="Cancel pending downloads for this episode. Your files will stay in the library."
                danger={false}
                run={(prompt) => monitor.mutateAsync({ monitor: 'none', unit: u.id }, prompt)}
              />
            ) : (
              <Button
                busy={monitor.isPending}
                onClick={() => monitor.mutate({ monitor: 'unit', unit: u.id })}
              >
                Monitor episode
              </Button>
            ))}
        </EpisodeActions>
      ) : (
        <>
          {tracks && <Disclosure title="File and tracks">{tracks}</Disclosure>}
          <Row>
            {releases && (
              <Modal title="Available releases" trigger={<Button>Choose release</Button>}>
                {releases}
              </Modal>
            )}
            {replace}
            {subtitles}
          </Row>
        </>
      )}
      <ErrorNote error={monitor.error} />
    </Stack>
  )
}
function Track({ track }: { track: NonNullable<Unit['file']>['tracks'][number] }) {
  const wrong = useWrite('POST tracks/:id', { id: track.id })
  return (
    <Row spread>
      <Text>
        {languageName(track.language)} · {track.kind === 'sound' ? 'Audio' : 'Subtitles'}{' '}
        {track.for_sdh ? '· SDH' : ''} {track.foreign_only ? '· Foreign only' : ''}{' '}
        {track.ours ? '· From arrtery' : ''}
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
      <Section title={group.season ? 'Match season ' + group.season + ' episodes' : 'Match episodes'}>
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
              {v.said !== group.said && <Muted>{v.said}</Muted>}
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
