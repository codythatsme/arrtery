import { ReviewButton, ReviewContent, useReview } from './reviews'
import { useRef, useState } from 'react'
import { ReleaseActions, Unblock } from './blocklist'
import { useRead, useWrite } from '../api/client'
import { count, day, resolution } from '../format'
import type { Unit, Season, TitleDetail, Track, Verdict } from '../api/schema'
import {
  Row,
  Stack,
  Field,
  Text,
  Muted,
  Panel,
  Button,
  Data,
  Select,
  Toggle,
  Disclosure,
  InlineWarning,
  Empty,
  ErrorNote,
  Notice,
  Badge,
} from '../design'
import { Actions, ActionRow, FileName, InspectorItem, InspectorList, ItemHeading } from '../design/inspector'
import { EpisodeInspector, SeasonList, SeasonPanel } from '../design/seasons'
import { VideoChoice, VideoInspector } from '../design/video'
import {
  Trash2,
  CircleCheck,
  CircleSlash,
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
      season: s.number,
      label: u.episode == null ? 'Extra' : 'Episode ' + u.episode,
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
            {d.problem &&
              (d.problem.cause === 'turn' && d.problem.until ? (
                <Muted>
                  {d.problem.said} Try again after {date(d.problem.until)}.
                </Muted>
              ) : (
                <Notice>{d.problem.said}</Notice>
              ))}
            {!d.looking && !d.problem && !d.offers.length && <Empty title="No releases found" />}
            {(d.offers.length > 5 || filter) && (
              <Field label="Filter releases" type="search" value={filter} onValue={search} />
            )}
            {term && !d.looking && !d.problem && d.offers.length > 0 && !visible.length && (
              <Empty title="No matching releases" />
            )}
            <InspectorList>
              {visible.map((o) => (
                <VideoChoice
                  key={o.id}
                  name={o.name}
                  showName={!!term && o.name.toLowerCase().includes(term)}
                  actions={
                    o.verdict !== 'here' &&
                    o.verdict !== 'coming' &&
                    (o.block ? (
                      <Unblock id={o.block} />
                    ) : (
                      <ReleaseActions
                        unit={id}
                        offer={o.id}
                        download={(prompt) => take.mutateAsync({ unit: id, offer: o.id }, prompt)}
                      />
                    ))
                  }
                >
                  <Row as="span">
                    <Text strong>{resolution(o.resolution ?? 'unknown')}</Text>
                    <Muted>{bytes(o.bytes)}</Muted>
                    {o.verdict !== 'fine' && (
                      <Badge tone={o.verdict === 'no' || o.block ? 'warning' : 'muted'}>
                        {o.verdict === 'blocked' ? 'Blocked' : verdicts[o.verdict]}
                      </Badge>
                    )}
                  </Row>
                  <Muted>{[o.source, o.way].filter(Boolean).join(' · ')}</Muted>
                  {o.verdict !== 'coming' && o.verdict !== 'here' && o.said && <Muted>{o.said}</Muted>}
                </VideoChoice>
              ))}
            </InspectorList>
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
          <ErrorNote error={take.directError} />
          {d.looking && <Muted>Searching for subtitles…</Muted>}
          {d.problem && <Notice>{d.problem.said}</Notice>}
          {take.isSuccess && <Notice tone="success">Subtitles requested.</Notice>}
          {!d.found.length && !d.problem && !d.looking && <Empty title="No subtitles found" />}
          <InspectorList>
            {d.found.map((x) => (
              <VideoChoice
                key={x.id}
                name={x.name}
                actions={
                  x.verdict !== 'here' && (
                    <ReviewButton
                      variant="row"
                      label="Use subtitles"
                      icon={Download}
                      danger={false}
                      detail="These replace subtitles arrtery added in this language."
                      run={(prompt) =>
                        take.mutateAsync({ do: 'take', id: x.id, language: d.language }, prompt)
                      }
                    />
                  )
                }
              >
                <Text strong>{x.said || x.source}</Text>
                <Row as="span">
                  {x.said && <Muted>{x.source}</Muted>}
                  {x.verdict !== 'fine' && (
                    <Badge tone={x.verdict === 'no' ? 'warning' : 'muted'}>
                      {x.verdict === 'here' ? 'In use' : verdicts[x.verdict]}
                    </Badge>
                  )}
                </Row>
              </VideoChoice>
            ))}
          </InspectorList>
        </Stack>
      )}
    </Data>
  )
}
const states = {
  here: { icon: CircleCheck, tone: 'success' },
  not_out: { icon: CalendarDays },
  wanted: { icon: Search, tone: 'warning' },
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
    <SeasonPanel
      name={number ? 'Season ' + number : 'Specials'}
      availability={units.map((u) => u.status === 'here')}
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
      <EpisodeList t={t} units={units} />
    </SeasonPanel>
  )
}

function EpisodeList({ t, units }: { t: TitleDetail; units: Unit[] }) {
  return (
    <EpisodeInspector
      episodes={units.map((u) => ({
        id: u.id,
        number: u.episode,
        title: u.title,
        date: day(u.airs),
        runtime: u.minutes > 0 ? u.minutes + ' min' : '',
        ...episodeStatus(u),
        content: <Video t={t} u={u} />,
      }))}
    />
  )
}

function EpisodeMonitoring({ title, u }: { title: number; u: Unit }) {
  const monitor = useWrite('POST titles/:id/monitor', { id: title })
  const { decision, present, finish } = useReview()
  const trigger = useRef<HTMLButtonElement>(null)
  const label = 'Stop monitoring episode'
  const detail =
    'Stop searching for this episode. Files stay in your library. Downloads in progress may still finish.'
  function change(enabled: boolean) {
    if (enabled) return monitor.mutate({ monitor: 'unit', unit: u.id })
    void monitor
      .mutateAsync({ monitor: 'none', unit: u.id }, { label, detail, danger: false, present })
      .catch(() => {
        // ErrorNote handles failed saves and ignores cancellation.
        requestAnimationFrame(() => trigger.current?.focus())
      })
  }
  return (
    <Stack gap="sm">
      <Toggle
        ref={trigger}
        label="Monitor episode"
        checked={u.monitored}
        disabled={monitor.isPending}
        onChange={change}
      />
      {decision && (
        <InlineWarning label={label} detail={detail}>
          <ReviewContent decision={decision} finish={finish} inline />
        </InlineWarning>
      )}
      <ErrorNote error={monitor.error} />
    </Stack>
  )
}

function trackName(track: Track) {
  const flags = [track.for_sdh && 'SDH', track.foreign_only && 'foreign only'].filter(Boolean)
  return languageName(track.language) + (flags.length ? ' (' + flags.join(', ') + ')' : '')
}

function trackNames(tracks: Track[]) {
  return [...new Set(tracks.map(trackName))]
}

export function Video({ t, u }: { t: TitleDetail; u: Unit }) {
  const another = useWrite('POST units/:id/another', { id: u.id })
  const match = useWrite('POST titles/:id/match', { id: t.id })
  const file = u.file
  const show = t.kind === 'show'
  const reason = show ? episodeReason(u) : u.said !== t.said && u.said
  const subtitles = file?.tracks.filter((track) => track.kind === 'subtitles') ?? []
  return (
    <VideoInspector
      inline={show}
      watchedBy={u.watched_by}
      file={
        file && {
          quality: resolution(file.resolution),
          size: bytes(file.bytes),
          path: file.path,
          audio: trackNames(file.tracks.filter((track) => track.kind === 'sound')),
          subtitles: trackNames(subtitles),
          assignment: show && (
            <UnitsPicker
              action="Change episode"
              items={names(t)}
              onSave={(units, present) => match.mutateAsync({ name: file.path, units }, present)}
            />
          ),
        }
      }
      releases={
        u.listed && (
          <Stack>
            {file && (
              <Row>
                <ReviewButton
                  variant="link"
                  label="Find another copy"
                  detail="Look for an equal or higher resolution. The current video stays unless cleanup is enabled in Removed videos."
                  run={(prompt) => another.mutateAsync(undefined, prompt)}
                />
              </Row>
            )}
            {another.isSuccess && <Notice tone="success">Search requested.</Notice>}
            <Offers id={u.id} />
          </Stack>
        )
      }
      subtitles={
        file && (
          <Stack>
            {subtitles.length > 0 && (
              <Disclosure title="Current subtitles" value={subtitles.length} open={subtitles.length <= 2}>
                {subtitles.map((track) =>
                  track.ours ? (
                    <SavedSubtitles key={track.id} track={track} />
                  ) : (
                    <Row key={track.id} spread>
                      <Text strong>{trackName(track)}</Text>
                      <Muted>{track.inside ? 'In video' : 'External file'}</Muted>
                    </Row>
                  ),
                )}
              </Disclosure>
            )}
            <Subtitles id={u.id} />
          </Stack>
        )
      }
      monitoring={show && u.listed && !file && u.episode !== null && <EpisodeMonitoring title={t.id} u={u} />}
    >
      {!show && u.airs && <Muted>Released {day(u.airs)}</Muted>}
      {reason && (u.status === 'suspect' ? <Notice>{reason}</Notice> : <Text>{reason}</Text>)}
      {show && !u.listed && u.status === 'suspect' && u.said && <Muted>{u.said}</Muted>}
      {u.next_try && <Muted>Next attempt · {date(u.next_try)}</Muted>}
      {file?.lacks.map((l, i) => (
        <Notice key={i}>
          {languageName(l.language)} · {l.said}
        </Notice>
      ))}
    </VideoInspector>
  )
}

function SavedSubtitles({ track }: { track: Track }) {
  const wrong = useWrite('POST tracks/:id', { id: track.id })
  return (
    <Row spread>
      <Stack gap="xs">
        <Text strong>{trackName(track)}</Text>
        <Muted>From arrtery</Muted>
      </Stack>
      <ReviewButton
        icon={Trash2}
        label="Remove subtitles"
        detail="Delete this track and look for a different one. This cannot be undone."
        run={(prompt) => wrong.mutateAsync({ do: 'wrong' }, prompt)}
      />
    </Row>
  )
}

export function Matches({ t }: { t: TitleDetail }) {
  const match = useWrite('POST titles/:id/match', { id: t.id })
  if (!t.unsure.length) return null
  const episodes = names(t)
  return (
    <Panel>
      <InspectorList>
        {t.unsure.map((group) => (
          <InspectorItem
            key={group.season ?? group.videos[0]?.name ?? group.said}
            summary={
              <ItemHeading
                name={group.season ? 'Match season ' + group.season + ' episodes' : 'Match episodes'}
                detail={group.said}
                status={count(group.videos.length, 'video')}
              />
            }
          >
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
            <Actions>
              {group.videos.map((v) => (
                <UnitsPicker
                  key={v.name}
                  action="Match episodes"
                  initial={v.likely.map((l) => l.unit)}
                  items={episodes}
                  disabled={match.isPending}
                  onSave={(units, present) => match.mutateAsync({ name: v.name, units }, present)}
                  trigger={
                    <ActionRow disabled={match.isPending} onClick={() => match.reset()}>
                      <Stack as="span" gap="xs">
                        <FileName name={v.name.split(/[/\\]/).at(-1)!} />
                        {v.said && v.said !== group.said && <Muted>{v.said}</Muted>}
                        {v.likely.map((l) => (
                          <Muted key={l.unit}>
                            Suggested · {l.label} {l.title}
                          </Muted>
                        ))}
                      </Stack>
                    </ActionRow>
                  }
                >
                  <FileName name={v.name} />
                  <ErrorNote error={match.directError} />
                  <Disclosure title="File options">
                    <Actions>
                      {v.name.includes('/') && (
                        <ActionRow
                          disabled={match.isPending}
                          onClick={() => match.mutate({ name: v.name, unlisted: true })}
                        >
                          Mark unlisted
                        </ActionRow>
                      )}
                      <ReviewButton
                        icon={CircleSlash}
                        variant="row"
                        label="Ignore video"
                        disabled={match.isPending}
                        detail="This video will no longer be matched."
                        run={(prompt) => match.mutateAsync({ name: v.name, never: true }, prompt)}
                      />
                    </Actions>
                  </Disclosure>
                </UnitsPicker>
              ))}
            </Actions>
          </InspectorItem>
        ))}
      </InspectorList>
      <ErrorNote error={match.directError} />
    </Panel>
  )
}
