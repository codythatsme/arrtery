import { Fragment, useMemo, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useDebounced, useLatestActivity, useRead } from '../api/client'
import type { Params, ResponseOf } from '../api/contract'
import type { HistoryEvent } from '../api/schema'
import {
  Badge,
  Button,
  Data,
  Disclosure,
  Empty,
  Field,
  Grid,
  Link,
  Muted,
  Notice,
  Panel,
  Row,
  Select,
  Stack,
  Text,
} from '../design'
import { Facts } from '../design/inspector'
import { CallTiming, TimelineDay, TimelineEntry, TimelineTools } from '../design/timeline'
import { activityQuery, bounds, elapsed, filters, type Filters, type ActivityTarget } from './activity-filter'
import { date } from './media'

const outcomes = {
  failure: ['Failed', 'danger'],
  success: ['Succeeded', 'success'],
  pending: ['Pending', 'warning'],
  started: ['Started', 'blue'],
  cancelled: ['Cancelled', 'muted'],
  info: ['Info', 'muted'],
} as const
const sources: Record<string, string> = { arrtery: 'arrtery', sonarr: 'Sonarr', radarr: 'Radarr' }
const periods = [
  ['', 'All time'],
  ['3600', 'Last hour'],
  ['86400', 'Last 24 hours'],
  ['604800', 'Last 7 days'],
  ['2592000', 'Last 30 days'],
  ['custom', 'Date range'],
] as const
const actions = [
  'backup.completed',
  'backup.failed',
  'connection.problem',
  'download.cancelled',
  'download.completed',
  'download.drop',
  'download.failed',
  'download.files',
  'download.ignored',
  'download.poll',
  'download.queued',
  'download.submit',
  'file.deleted',
  'file.imported',
  'file.moved',
  'file.removed',
  'file.renamed',
  'folder.problem',
  'import.completed',
  'import.failed',
  'library.added',
  'library.removed',
  'question.raised',
  'request.approved',
  'request.created',
  'request.declined',
  'request.ready',
  'request.withdrawn',
  'scan.completed',
  'scan.failed',
  'scan.started',
  'source.feed',
  'source.fetch',
  'source.search',
  'subtitle.added',
  'upgrade.accepted',
  'upgrade.completed',
  'upgrade.declined',
  'upgrade.suggested',
]
type Change = (values: ActivityTarget) => void

function selection({ event, title, action, job, trace }: ActivityTarget): Filters {
  return {
    ...filters,
    id: event?.toString() ?? '',
    title: title?.toString() ?? '',
    action: action ?? '',
    job: job ?? '',
    trace: trace ?? '',
  }
}
export function Timeline(target: ActivityTarget) {
  const [f, set] = useState(() => selection(target))
  const [expanded, show] = useState(false)
  const navigate = useNavigate()
  const update = (values: Partial<Filters>) => set({ ...f, ...values })
  const search = useDebounced(f.q)
  const job = useDebounced(f.job)
  const trace = useDebounced(f.trace)
  const since = useMemo(() => Date.now(), [f.period])
  const params = activityQuery({ ...f, q: search, job, trace }, since)
  const filtered = Object.values(f).some(Boolean)
  const related: Change = (values) => {
    window.scrollTo(0, 0)
    set(selection(values))
    show(false)
    void navigate({ to: '/activity', search: values })
  }
  const fields = [
    ['title', 'Title ID'],
    ['id', 'Event ID'],
    ['job', 'Job ID'],
    ['trace', 'Trace ID'],
  ] as const
  return (
    <Stack>
      <TimelineTools>
        <Field
          label="Search activity"
          placeholder="Title, action or ID"
          type="search"
          value={f.q}
          onValue={(q) => update({ q })}
        />
        <Select
          label="Outcome"
          value={f.outcome}
          onValue={(outcome) => update({ outcome })}
          options={[
            ['', 'All outcomes'],
            ...Object.entries(outcomes).map(([id, [name]]) => [id, name] as const),
          ]}
        />
        <Button
          aria-expanded={expanded}
          variant={expanded ? 'soft' : 'outline'}
          onClick={() => show(!expanded)}
        >
          Filters
        </Button>
      </TimelineTools>
      {expanded && (
        <Panel>
          <Stack>
            <Grid>
              <Select
                label="Period"
                value={f.period}
                onValue={(period) => update({ period, from: '', to: '' })}
                options={periods}
              />
              <Select
                label="Source"
                value={f.source}
                onValue={(source) => update({ source })}
                options={[
                  ['', 'All sources'],
                  ['arrtery', 'arrtery'],
                  ['sonarr', 'Sonarr'],
                  ['radarr', 'Radarr'],
                ]}
              />
              {f.period === 'custom' && (
                <>
                  <Field type="date" label="From" value={f.from} onValue={(from) => update({ from })} />
                  <Field type="date" label="Through" value={f.to} onValue={(to) => update({ to })} />
                </>
              )}
            </Grid>
            <Select
              label="Action"
              value={f.action}
              onValue={(action) => update({ action })}
              options={[
                ['', 'All actions'],
                ...[...new Set([...actions, ...(f.action ? [f.action] : [])])].map(
                  (a) => [a, a.replace('.', ' · ')] as const,
                ),
              ]}
            />
            <Disclosure title="Filter by ID" open={fields.some(([key]) => !!f[key]) || undefined}>
              <Grid>
                {fields.map(([key, label]) => (
                  <Field
                    key={key}
                    label={label}
                    maxLength={128}
                    inputMode={key === 'id' || key === 'title' ? 'numeric' : 'text'}
                    value={f[key]}
                    onValue={(value) => update({ [key]: value })}
                  />
                ))}
              </Grid>
            </Disclosure>
          </Stack>
        </Panel>
      )}
      {filtered && (
        <Row spread>
          <Muted>
            {[
              f.source && (sources[f.source] ?? f.source),
              f.action,
              f.period === 'custom'
                ? [f.from, f.to].filter(Boolean).join(' – ')
                : f.period && periods.find(([id]) => id === f.period)?.[1],
              ...fields.map(([key, label]) => f[key] && label + ' ' + f[key]),
            ]
              .filter(Boolean)
              .join(' · ')}
          </Muted>
          <Button size="sm" variant="link" onClick={() => related({})}>
            Clear filters
          </Button>
        </Row>
      )}
      {typeof params === 'string' ? (
        <Notice>{params}</Notice>
      ) : (
        <EventPages key={JSON.stringify(params)} params={params} filtered={filtered} related={related} />
      )}
    </Stack>
  )
}

function EventPages({
  params,
  filtered,
  related,
}: {
  params: Params<'history'>
  filtered: boolean
  related: Change
}) {
  const latest = useLatestActivity(params)
  return (
    <Data query={latest}>
      {(data) => <WindowOfEvents params={params} latest={data} filtered={filtered} related={related} />}
    </Data>
  )
}

function WindowOfEvents({
  latest,
  params,
  filtered,
  related,
}: {
  latest: ResponseOf<'history'>
  params: Params<'history'>
  filtered: boolean
  related: Change
}) {
  const [head, snapshot] = useState(latest)
  const [cursors, change] = useState<string[]>([])
  const before = cursors.at(-1)
  const older = useRead('history', { ...params, before }, !!before)
  const query = before ? older : { data: head, error: null, refetch: () => {} }
  const showLatest = () => {
    snapshot(latest)
    change([])
  }
  const changed = latest.events[0]?.id !== head.events[0]?.id
  const move = (stack: string[]) => {
    change(stack)
    window.scrollTo(0, 0)
  }
  return (
    <Stack>
      {(changed || before) && (
        <Row>
          <Button variant={changed ? 'primary' : 'outline'} onClick={showLatest}>
            {changed ? 'Show new activity' : 'Back to latest'}
          </Button>
        </Row>
      )}
      <Data query={query}>
        {(page) =>
          page.events.length ? (
            <Stack>
              <Stack gap="none">
                {page.events.map((e, i) => {
                  const day = new Date(e.at * 1000)
                  const [status, tone] = outcomes[e.outcome]
                  const meta = [
                    e.historical && 'Imported from ' + (sources[e.source] ?? e.source),
                    e.duration_ms != null && elapsed(e.duration_ms),
                  ]
                    .filter(Boolean)
                    .join(' · ')
                  return (
                    <Fragment key={e.id}>
                      {(i === 0 ||
                        new Date(page.events[i - 1]!.at * 1000).toDateString() !== day.toDateString()) && (
                        <TimelineDay>{day.toLocaleDateString(undefined, { dateStyle: 'full' })}</TimelineDay>
                      )}
                      <TimelineEntry
                        initial={!!params.id || (!!params.trace && page.events.length === 1)}
                        at={e.at}
                        label={e.said}
                        meta={meta}
                        outcome={
                          e.outcome === 'failure' || e.outcome === 'pending' ? (
                            <Badge tone={tone}>{status}</Badge>
                          ) : (
                            <Muted>{status}</Muted>
                          )
                        }
                      >
                        <EventDetails event={e} related={related} />
                      </TimelineEntry>
                    </Fragment>
                  )
                })}
              </Stack>
              {(before || page.next) && (
                <Row spread>
                  <Muted>Page {cursors.length + 1}</Muted>
                  <Row>
                    {before && <Button onClick={() => move(cursors.slice(0, -1))}>Newer events</Button>}
                    {page.next && (
                      <Button onClick={() => move([...cursors, page.next!])}>Older events</Button>
                    )}
                  </Row>
                </Row>
              )}
            </Stack>
          ) : (
            <Empty title={filtered ? 'No matching activity' : 'No activity yet'}>
              <Muted>
                {filtered
                  ? 'Try a different period or clear the filters.'
                  : 'Searches, downloads and other work will appear here.'}
              </Muted>
            </Empty>
          )
        }
      </Data>
    </Stack>
  )
}

function EventDetails({ event: e, related }: { event: HistoryEvent; related: Change }) {
  return (
    <Stack>
      <Disclosure title="Event details" open={!e.trace && !e.title && !e.job ? true : undefined}>
        <Facts
          items={[
            [
              'Event',
              <Link to="/activity" search={{ event: e.id }}>
                #{e.id}
              </Link>,
            ],
            ['Time', date(e.at)],
            [
              'Action',
              <Button variant="link" onClick={() => related({ action: e.action })}>
                {e.action}
              </Button>,
            ],
            !!e.title && [
              'Title activity',
              <Button variant="link" onClick={() => related({ title: e.title! })}>
                #{e.title}
              </Button>,
            ],
            !!e.job &&
              !e.historical && [
                'Job',
                <Button variant="link" onClick={() => related({ job: e.job })}>
                  {e.job}
                </Button>,
              ],
            !!e.trace &&
              e.trace !== e.job && [
                'Trace',
                <Button variant="link" onClick={() => related({ trace: e.trace })}>
                  {e.trace}
                </Button>,
              ],
          ]}
        />
        {e.historical && <Muted>Imported record only. No actions or alerts were triggered.</Muted>}
      </Disclosure>
      {e.trace.startsWith('run:') && <Calls event={e} related={related} />}
      <Row>
        {e.title && (
          <Button size="sm" variant="ghost" asChild>
            <Link to="/title/$id" params={{ id: String(e.title) }}>
              Open title
            </Link>
          </Button>
        )}
        {!e.historical && e.action.startsWith('download.') && (
          <Button size="sm" variant="ghost" asChild>
            <Link to="/activity" search={{ view: 'downloads' }}>
              View downloads
            </Link>
          </Button>
        )}
        {e.action === 'question.raised' && (
          <Button size="sm" variant="ghost" asChild>
            <Link to="/review">Review files and downloads</Link>
          </Button>
        )}
        {e.action === 'request.created' && e.outcome === 'pending' && (
          <Button size="sm" variant="ghost" asChild>
            <Link to="/requests">Review requests</Link>
          </Button>
        )}
        {e.action === 'upgrade.suggested' && (
          <Button size="sm" variant="ghost" asChild>
            <Link to="/activity" search={{ view: 'upgrades' }}>
              Review upgrades
            </Link>
          </Button>
        )}
        {!e.historical && e.outcome === 'failure' && (
          <Button size="sm" variant="ghost" asChild>
            <Link to="/health">Check health</Link>
          </Button>
        )}
      </Row>
    </Stack>
  )
}
function Calls({ event: e, related }: { event: HistoryEvent; related: Change }) {
  const query = useRead('traces/:id', { id: e.trace })
  return (
    <Data query={query}>
      {({ trace: t }) =>
        t && t.id === e.trace ? (
          <Stack gap="sm">
            <Facts
              items={[
                [
                  'Connection',
                  <Link to="/settings/connection/$id" params={{ id: String(t.connection) }}>
                    #{t.connection}
                  </Link>,
                ],
                [
                  'Attempt',
                  <Row>
                    <Text>{t.attempt}</Text>
                    {t.cause && <Badge tone="danger">{t.cause}</Badge>}
                    {t.previous && (
                      <Button variant="link" size="sm" onClick={() => related({ trace: t.previous })}>
                        Previous attempt
                      </Button>
                    )}
                  </Row>,
                ],
                !!t.retry_at && ['Retry after', date(t.retry_at)],
              ]}
            />
            {t.calls.length ? (
              <Muted>HTTP calls · start offset and duration</Muted>
            ) : (
              <Muted>No HTTP calls recorded</Muted>
            )}
            {t.calls.map((c, i) => (
              <CallTiming
                key={i}
                label={`#${i + 1} · ${c.method} ${c.status ?? c.cause}`}
                timing={`+${c.offset_ms} ms · ${elapsed(c.duration_ms)}`}
                failed={c.status == null || c.status >= 400}
                {...bounds(c.offset_ms, c.duration_ms, e.duration_ms ?? 0)}
              />
            ))}
            {!!t.omitted && <Muted>{t.omitted} additional calls omitted.</Muted>}
          </Stack>
        ) : (
          <Muted>Call details have expired. The operation summary stays in Activity.</Muted>
        )
      }
    </Data>
  )
}
