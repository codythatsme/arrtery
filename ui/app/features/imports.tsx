import { useEffect, useMemo, useState } from 'react'
import { send } from '../api/client'
import type { Body, ImportChoice } from '../api/contract'
import type { ImportPreview } from '../api/schema'
import {
  Stack,
  Section,
  Row,
  Field,
  Button,
  Select,
  Muted,
  Notice,
  Toggle,
  ChoiceBox,
  Text,
  Disclosure,
} from '../design'
import { SetupCard, SetupList } from '../design/setup'
import { Facts, FileName } from '../design/inspector'
import { count, resolution } from '../format'
import { date } from './media'
import { FolderField } from './preferences'
import { Examples } from './naming'
import { poll, type ImportSession } from './import-session'
import {
  sources,
  heldCount,
  pageSize,
  qualityGroups,
  setGroup,
  titlesForReview,
  newPlan,
  selectedTitles,
  olderGaps,
  selectBlocks,
  trackingCounts,
  importProblem,
  revise,
  type ImportPlan,
  type SourceApp,
} from './import-review'

type Start = Extract<Body<'POST setup/import'>, { action: 'find' | 'read' }>
type PlanProps = { plan: ImportPlan; change: (plan: ImportPlan) => void }

export function ImportSource({
  app,
  session,
  done,
  local,
  onRead,
}: {
  app: SourceApp
  session: ImportSession
  done: () => void
  local?: string
  onRead?: () => void
}) {
  const plan = session.plans.find((p) => p.app === app)
  if (plan) return <ImportPreviewCard plan={plan} session={session} done={done} />
  return (
    <ReadSource
      key={app}
      app={app}
      back={done}
      local={local}
      ready={(next) => {
        onRead?.()
        session.change(next)
      }}
    />
  )
}

export function ReadSource({
  app,
  back,
  ready,
  local,
}: {
  app: SourceApp
  back: () => void
  ready: (plan: ImportPlan) => void
  local?: string
}) {
  const name = sources[app]
  const [address, set] = useState('')
  const [key, edit] = useState('')
  const [history, includeHistory] = useState(false)
  const [blocklist, includeBlocks] = useState(false)
  const [job, start] = useState<Start | undefined>({ action: 'find', app })
  const [message, say] = useState('')
  const [failure, fail] = useState<Error | null>(null)
  const [suggestions, list] = useState<string[]>([])
  const finding = job?.action === 'find'
  const pending = job?.action === 'read'
  useEffect(() => {
    if (!job) return
    const request = job
    let stopped = false,
      timer: number
    async function read(ticket?: string) {
      try {
        const p = await (ticket ? poll(ticket) : send('POST setup/import', request))
        if (stopped) return
        if (p.state === 'reading') {
          if (request.action === 'read') say(p.message || 'Reading ' + name + '…')
          timer = window.setTimeout(() => void read(p.ticket), ticket ? 1000 : 0)
          return
        }
        if (request.action === 'find') {
          list(p.addresses)
          set(p.addresses[0] ?? '')
          say(
            p.addresses.length
              ? 'Check the address before you enter your API key.'
              : 'Couldn’t find ' + name + '. Enter its address below.',
          )
        } else if (p.state === 'ready') {
          ready(newPlan(app, p, local))
        } else {
          fail(new Error(p.message || 'Couldn’t read ' + name + '. Check the address and API key.'))
          say('')
        }
      } catch (e) {
        if (stopped) return
        if (request.action === 'find') say('Couldn’t find ' + name + '. Enter its address below.')
        else {
          fail(e instanceof Error ? e : new Error('Couldn’t read ' + name + '.'))
          say('')
        }
      }
      start(undefined)
    }
    void read()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [job])
  function addressChanged(value: string) {
    if (finding) {
      start(undefined)
      say('Check the address before you enter your API key.')
    }
    set(value)
    edit('')
    fail(null)
  }
  return (
    <SetupCard
      title={'Import from ' + name}
      description={finding ? 'Looking for ' + name + '… You can also enter the address yourself.' : message}
      back={back}
      action="Read preview"
      pending={pending}
      disabled={!address.trim() || !key.trim()}
      error={failure}
      next={() => {
        fail(null)
        say('Reading ' + name + '…')
        start({ action: 'read', app, address: address.trim(), key, history, blocklist })
      }}
    >
      <Stack>
        <Field
          label="Server address"
          disabled={pending}
          required
          value={address}
          placeholder={
            finding
              ? 'Searching…'
              : 'http://server:' + { sonarr: 8989, radarr: 7878, prowlarr: 9696, lidarr: 8686 }[app]
          }
          onValue={addressChanged}
        />
        {suggestions.length > 1 && (
          <Row>
            {suggestions.map((v) => (
              <Button key={v} variant="link" disabled={pending} onClick={() => addressChanged(v)}>
                {v}
              </Button>
            ))}
          </Row>
        )}
        <Field
          label="Source API key"
          type="password"
          disabled={pending || !address.trim()}
          value={key}
          required
          onValue={(v) => {
            edit(v)
            fail(null)
          }}
          autoComplete="off"
          hint={name + ' → Settings → General → API Key'}
        />
        {app !== 'prowlarr' && app !== 'lidarr' && (
          <Disclosure title="More to preview">
            <ChoiceBox
              label="Preview blocked releases"
              checked={blocklist}
              onChange={includeBlocks}
              disabled={pending}
            />
            <ChoiceBox
              label="Preview activity history (latest 5,000 events)"
              checked={history}
              onChange={includeHistory}
              disabled={pending}
            />
          </Disclosure>
        )}
      </Stack>
    </SetupCard>
  )
}

export function importLabel(plan: ImportPlan) {
  const c = plan.choice
  const items = [
    c.root &&
      count(
        selectedTitles(plan).length,
        plan.app === 'lidarr' ? 'artist' : plan.app === 'sonarr' ? 'show' : 'film',
      ),
    c.links.length ? count(c.links.length, plan.app === 'prowlarr' ? 'site' : 'downloader') : '',
    c.notifications?.length ? count(c.notifications.length, 'notification') : '',
    c.history && 'Activity',
    c.naming && 'File names',
  ]
  return items.filter(Boolean).join(' · ') || 'Nothing selected'
}

export function ImportSummary({ plan, edit }: { plan: ImportPlan; edit?: () => void }) {
  const { app, preview: p, choice: c } = plan
  const selected = selectedTitles(plan)
  const held = heldCount(selected, c)
  const tagged = selected.filter((t) => t.tagged).length
  const skippedTags = selected.filter((t) => t.skipped_tags).length
  const other = p.titles.filter((t) => t.root !== c.root)
  const selectedLinks = new Set(c.links.map((l) => l.index))
  const unselected = p.links.filter((_, i) => !selectedLinks.has(i))
  const omitted = p.notifications.filter((_, i) => !c.notifications?.includes(i))
  const { following, missing } = trackingCounts(plan)
  const albumCount =
    app === 'lidarr' ? selected.reduce((n, t) => n + t.missing + t.present + t.unknown + t.upcoming, 0) : 0
  const notImported = [
    !c.naming && p.naming?.included.length && 'File names',
    !c.history && p.history?.ready && 'Activity',
    c.root && app !== 'lidarr' && !c.quality && 'Quality rules',
    c.root && !c.tracking && 'Monitoring',
    p.retention?.days && !c.retention_days && 'Retention period',
    p.blocks.length > c.blocks.length && count(p.blocks.length - c.blocks.length, 'blocked release'),
  ].filter(Boolean)
  return (
    <Stack gap="lg">
      <Section
        title="Importing"
        actions={
          edit && (
            <Button variant="link" onClick={edit}>
              Edit selection
            </Button>
          )
        }
      >
        <Facts
          items={[
            !!c.root && [
              app === 'lidarr' ? 'Artists' : app === 'sonarr' ? 'TV shows' : 'Films',
              selected.length.toLocaleString() +
                (tagged ? ' · ' + tagged.toLocaleString() + ' with tags' : ''),
            ],
            !!c.root &&
              app === 'lidarr' && [
                'Albums',
                albumCount.toLocaleString() +
                  ' · ' +
                  selected.reduce((n, t) => n + t.present, 0).toLocaleString() +
                  ' reported on disk',
              ],
            !!c.root && ['Local folder', c.local || (app === 'lidarr' ? 'Tracking only' : 'Choose a folder')],
            !!c.root &&
              c.tracking && [
                'Monitoring',
                app === 'lidarr'
                  ? c.upcoming
                    ? 'New albums for ' + count(following, 'artist')
                    : 'Upcoming albums off'
                  : following
                    ? 'Upcoming releases for ' + count(following, 'title')
                    : 'Upcoming releases off',
              ],
            !!c.root &&
              c.tracking && [
                'Older gaps',
                missing
                  ? count(missing, app === 'lidarr' ? 'album' : 'release') + ' requested'
                  : 'None requested',
              ],
            !!c.root &&
              c.quality && [
                'Quality',
                held
                  ? count(held, 'title') + (plan.reviewed ? ' paused' : ' paused for review')
                  : 'Assigned resolutions',
              ],
            c.retention_days !== undefined && [
              'Retention',
              count(c.retention_days, 'day') + ' · Cleanup off',
            ],
            !!c.links.length && [
              app === 'prowlarr' ? 'Search sites' : 'Downloaders',
              <Omissions names={p.links.filter((_, i) => selectedLinks.has(i)).map((l) => l.name)} />,
            ],
            !!c.notifications?.length && [
              'Notifications',
              count(c.notifications?.length ?? 0, 'destination') + ' · Paused',
            ],
            !!c.blocks.length && ['Blocked', count(c.blocks.length, 'release') + ' across all sites'],
            !!c.history && ['Activity', count(p.history?.ready ?? 0, 'event')],
            !!c.naming && ['File names', 'For new downloads'],
          ]}
        />
        {importLabel(plan) === 'Nothing selected' && <Muted>Nothing selected</Muted>}
      </Section>
      <Section title="Not importing">
        <Stack gap="sm">
          {!!notImported.length && <Muted>{notImported.join(', ')}</Muted>}
          {skippedTags > 0 && <Muted>Some tags on {count(skippedTags, 'title')} are unavailable.</Muted>}
          {held > 0 && !plan.reviewed && <Muted>Review unmatched rules in Quality before you finish.</Muted>}
          <SetupList>
            {other.length > 0 && (
              <Disclosure
                title={c.root ? 'Outside this folder' : 'Library skipped'}
                value={count(other.length, app === 'lidarr' ? 'artist' : 'title')}
              >
                <Omissions names={other.map((t) => t.name)} />
              </Disclosure>
            )}
            {unselected.length > 0 && (
              <Disclosure
                title={app === 'prowlarr' ? 'Sites left out' : 'Downloaders left out'}
                value={String(unselected.length)}
              >
                <Omissions names={unselected.map((l) => l.name)} />
              </Disclosure>
            )}
            {!!omitted.length && (
              <Disclosure title="Notifications left out" value={String(omitted.length)}>
                <Omissions names={omitted.map((n) => n.name)} />
              </Disclosure>
            )}
            <SkippedSettings plan={plan} />
          </SetupList>
        </Stack>
      </Section>
    </Stack>
  )
}

function SkippedSettings({ plan: { app, preview: p } }: { plan: ImportPlan }) {
  return (
    <>
      {p.omissions.map((o, i) => (
        <Disclosure title={o.reason} value={count(o.names.length, o.kind)} key={i}>
          <Omissions names={o.names} />
        </Disclosure>
      ))}
      <Disclosure title="Other settings not imported">
        {app === 'lidarr' ? (
          <Muted>
            Quality profiles, file naming, history and notifications stay in Lidarr. Only scanned tracks count
            as local files.
          </Muted>
        ) : app === 'prowlarr' ? (
          <Muted>Proxy settings, cookies and Prowlarr’s own limits stay in Prowlarr.</Muted>
        ) : (
          <>
            <Muted>Import lists, scripts and user accounts stay in {sources[app]}.</Muted>
            {!!p.notifications.length && (
              <Muted>Set up custom headers and message templates separately.</Muted>
            )}
            <Muted>
              Import search sites from Prowlarr. Connect media servers and subtitle services separately.
            </Muted>
          </>
        )}
      </Disclosure>
    </>
  )
}

function ImportPreviewCard({
  plan,
  session,
  done,
}: {
  plan: ImportPlan
  session: ImportSession
  done: () => void
}) {
  const { app, preview: p, choice: c } = plan
  const { change, discard } = session
  const problem = importProblem(plan)
  const sites = app === 'prowlarr'
  const [editing, edit] = useState(!sites && !!problem)
  const selected = useMemo(() => selectedTitles(plan), [p, c.root])
  const set = (part: Partial<ImportChoice>) => change(revise(plan, part))
  return (
    <SetupCard
      title={sources[app] + (editing ? ' selection' : ' preview')}
      description={
        editing
          ? 'Choose what to bring over. Everything else stays in ' + sources[app] + '.'
          : sites && p.links.length
            ? 'Select the search sites you want to connect directly.'
            : 'You’ll apply these choices at the end of setup.'
      }
      back={editing ? () => edit(false) : undefined}
      next={done}
      action="Keep selection"
      disabled={!!problem}
      error={discard.error}
      alternative={
        <Button
          variant="ghost"
          busy={discard.isPending}
          onClick={() => {
            void discard.mutateAsync(c.ticket).then(done, () => {})
          }}
        >
          Discard
        </Button>
      }
    >
      {sites ? (
        <>
          {p.links.length ? (
            <>
              <Notice>
                Arrtery can contact these sites even in dry run. Set limits that leave room for Prowlarr and
                other apps on the same account.
              </Notice>
              <ImportLinks plan={plan} change={change} />
            </>
          ) : (
            <Muted>No supported search sites were found. Discard this preview to continue.</Muted>
          )}
          <SetupList>
            <SkippedSettings plan={plan} />
          </SetupList>
        </>
      ) : editing ? (
        <Stack>
          {!!p.roots.length && (
            <>
              <Select
                label="Original folder"
                value={c.root}
                options={[['', 'Skip library'], ...p.roots.map((r) => [r, r] as const)]}
                onValue={(root) => set({ root })}
              />
              {c.root && (
                <>
                  <FolderField
                    label="Local folder"
                    value={c.local}
                    onValue={(local) => set({ local })}
                    hint={
                      app === 'lidarr'
                        ? 'Choose your music folder on this server. Leave blank to track without downloading.'
                        : 'Use the path as it appears on the arrtery server.'
                    }
                  />
                  <Toggle
                    label="Import monitoring"
                    checked={c.tracking}
                    onChange={(tracking) => set({ tracking })}
                  />
                  {app !== 'lidarr' && (
                    <Toggle
                      label="Keep assigned resolutions"
                      checked={c.quality}
                      onChange={(quality) => set({ quality })}
                    />
                  )}
                  {p.retention &&
                    (p.retention.days !== null ? (
                      <ChoiceBox
                        label={'Save ' + count(p.retention.days, 'day') + ' for removed videos'}
                        checked={c.retention_days === p.retention.days}
                        onChange={(v) =>
                          set({ retention_days: v ? (p.retention?.days ?? undefined) : undefined })
                        }
                      />
                    ) : (
                      <Muted>{p.retention.note}</Muted>
                    ))}
                  {c.retention_days && <Muted>Only the period is saved. Automatic cleanup stays off.</Muted>}
                </>
              )}
            </>
          )}
          <SetupList>
            {!!p.links.length && (
              <Disclosure
                title="Downloaders"
                value={String(c.links.length)}
                open={c.links.some((l) => p.links[l.index]?.needs_key && !l.key) || undefined}
              >
                <ImportLinks plan={plan} change={change} />
              </Disclosure>
            )}
            {!!p.notifications.length && (
              <Disclosure title="Notifications" value={String(c.notifications?.length ?? 0)}>
                <NotificationChoices plan={plan} change={change} />
              </Disclosure>
            )}
            {p.naming && (
              <Disclosure title="File names" value={c.naming ? 'Included' : undefined}>
                <Stack gap="sm">
                  {p.naming.included.length > 0 && (
                    <ChoiceBox
                      label={app === 'sonarr' ? 'Import TV naming' : 'Import film naming'}
                      checked={c.naming}
                      onChange={(naming) => set({ naming })}
                    />
                  )}
                  <Disclosure
                    title={
                      p.naming.included.length ? 'Preview file names and differences' : 'File names skipped'
                    }
                  >
                    <Stack gap="sm">
                      {!!p.naming.included.length && (
                        <>
                          <Muted>{p.naming.included.join(' · ')}</Muted>
                          <Muted>Applies to new downloads. Saved naming choices take priority.</Muted>
                        </>
                      )}
                      <Examples films={p.naming.films ?? undefined} series={p.naming.series ?? undefined} />
                      {p.naming.notes.map((note) => (
                        <Muted key={note}>{note}</Muted>
                      ))}
                    </Stack>
                  </Disclosure>
                </Stack>
              </Disclosure>
            )}
            {p.history && (
              <Disclosure title="Activity history" value={c.history ? 'Included' : undefined}>
                {p.history.message ? (
                  <Notice>{p.history.message}</Notice>
                ) : (
                  <Stack gap="xs">
                    {!!p.history.ready && (
                      <ChoiceBox
                        label="Import activity from all folders"
                        checked={!!c.history}
                        onChange={(history) => set({ history })}
                      />
                    )}
                    <Disclosure
                      title={
                        p.history.ready.toLocaleString() +
                        ' of ' +
                        p.history.total.toLocaleString() +
                        ' events available'
                      }
                    >
                      {!!p.history.ready && (
                        <Muted>
                          {date(p.history.first)} to {date(p.history.last)}
                        </Muted>
                      )}
                      <Facts
                        items={[
                          ['Failed downloads', p.history.failures],
                          ['Invalid or unsupported', p.history.skipped],
                          ['Duplicates', p.history.duplicates],
                          ['Beyond the limit', p.history.older],
                        ]}
                      />
                      <Muted>
                        Only new events are added. They link to matching titles without starting downloads or
                        sending alerts.
                      </Muted>
                    </Disclosure>
                  </Stack>
                )}
              </Disclosure>
            )}
            {c.root && p.block_notice && <Muted>{p.block_notice}</Muted>}
            {c.root && !!p.blocks.length && (
              <ReviewBlocks
                key={c.root}
                preview={p}
                titles={selected}
                ids={c.blocks}
                change={(blocks) => set({ blocks })}
              />
            )}
            {!!selected.length && (
              <Disclosure
                title={app === 'lidarr' ? 'Review artists' : 'Review titles'}
                value={String(selected.length)}
              >
                <TitleChoices key={c.root} plan={plan} change={change} />
              </Disclosure>
            )}
          </SetupList>
          {problem && <Muted>{problem}</Muted>}
        </Stack>
      ) : (
        <>
          {problem && <Notice>{problem}</Notice>}
          <ImportSummary plan={plan} edit={() => edit(true)} />
        </>
      )}
    </SetupCard>
  )
}

function ImportLinks({ plan, change }: PlanProps) {
  const { app, preview: p, choice: c } = plan
  const set = (part: Partial<ImportChoice>) => change(revise(plan, part))
  return (
    <SetupList>
      {p.links.map((l, index) => {
        const link = c.links.find((x) => x.index === index)
        function edit(values: Partial<ImportChoice['links'][number]>) {
          set({ links: c.links.map((x) => (x === link ? { ...x, ...values } : x)) })
        }
        return (
          <Stack key={index} gap="sm">
            <ChoiceBox
              label={
                <Stack as="span" gap="xs">
                  <Text strong>{l.name}</Text>
                  <Muted>{l.address}</Muted>
                </Stack>
              }
              checked={!!link}
              onChange={(on) =>
                set({
                  links: on
                    ? [...c.links, { index, address: '', key: '', folder: '' }]
                    : c.links.filter((x) => x !== link),
                })
              }
            />
            {link && (
              <>
                {(l.user || l.category) && (
                  <Facts items={[!!l.user && ['User', l.user], !!l.category && ['Category', l.category]]} />
                )}
                {app === 'prowlarr' ? (
                  <>
                    <Select
                      label="Searches"
                      value={link.search_mode ?? 'requests'}
                      options={[
                        ['requests', 'Feed and requests'],
                        ['all', 'Feed and searches'],
                        ['feed', 'New releases only'],
                        ['paused', 'Paused'],
                      ]}
                      onValue={(search_mode) => edit({ search_mode })}
                    />
                    <Muted>
                      {
                        {
                          requests:
                            'Search approved requests and manual picks. Imported gaps wait for new releases.',
                          all: 'Also search the imported backlog. This can use a lot of your allowance.',
                          feed: 'Check new releases only. Older requests may stay unfilled.',
                          paused: 'Send no requests to this site until you enable it.',
                        }[link.search_mode ?? 'requests']
                      }
                    </Muted>
                    <Row>
                      <Field
                        label="Requests per hour"
                        type="number"
                        min="1"
                        max="10000"
                        placeholder="60"
                        value={link.hourly_limit ?? ''}
                        onValue={(n) => edit({ hourly_limit: n ? Number(n) : undefined })}
                      />
                      <Field
                        label="Requests per day"
                        type="number"
                        min="1"
                        max="10000"
                        placeholder="500"
                        value={link.daily_limit ?? ''}
                        onValue={(n) => edit({ daily_limit: n ? Number(n) : undefined })}
                      />
                    </Row>
                  </>
                ) : (
                  <>
                    <Field
                      label="Override address"
                      value={link.address}
                      onValue={(address) => edit({ address, key: '' })}
                    />
                    <Field
                      label="Finished folder"
                      value={link.folder}
                      onValue={(folder) => edit({ folder })}
                    />
                  </>
                )}
                <Field
                  label={
                    app === 'prowlarr'
                      ? l.needs_key
                        ? 'Site API key'
                        : 'Replace site API key (optional)'
                      : l.needs_key || link.address
                        ? 'Required credential'
                        : 'Replacement credential'
                  }
                  required={l.needs_key || !!link.address}
                  hint={
                    app === 'prowlarr' && l.needs_key
                      ? 'Copy this key from your account at ' + l.name + '.'
                      : undefined
                  }
                  type="password"
                  value={link.key}
                  onValue={(key) => edit({ key })}
                />
              </>
            )}
          </Stack>
        )
      })}
    </SetupList>
  )
}

function NotificationChoices({ plan, change }: PlanProps) {
  const { preview: p, choice: c } = plan
  const set = (part: Partial<ImportChoice>) => change(revise(plan, part))
  return (
    <>
      {!!p.notifications.length && (
        <Stack gap="sm">
          <Muted>Destinations start paused. Test and enable them in Settings.</Muted>
          {p.notifications.map((item, index) => {
            const selected = c.notifications ?? []
            return (
              <Stack key={index} gap="sm">
                <ChoiceBox
                  label={
                    <Stack as="span" gap="xs">
                      <Text strong>{item.name}</Text>
                      <Muted>{item.service}</Muted>
                    </Stack>
                  }
                  checked={selected.includes(index)}
                  onChange={(on) =>
                    set({ notifications: on ? [...selected, index] : selected.filter((n) => n !== index) })
                  }
                />
                {selected.includes(index) && (
                  <Facts
                    items={[
                      ['Scope', 'All folders'],
                      ['Events', item.events.join(', ')],
                      [
                        'Destination',
                        item.origin ||
                          (item.needs_key
                            ? 'Enter address and key after setup'
                            : 'Enter address after setup'),
                      ],
                      !!item.skipped.length && ['Skipped', item.skipped.join(', ')],
                    ]}
                  />
                )}
              </Stack>
            )
          })}
        </Stack>
      )}
    </>
  )
}

export function QualityRules({ plan, change }: PlanProps) {
  const { preview: p, choice: c, reviewed = false } = plan
  const selected = useMemo(() => selectedTitles(plan), [p, c.root])
  const groups = useMemo(() => qualityGroups(selected), [selected])
  const held = heldCount(selected, c)
  const relaxed = new Set(c.relaxed)
  const set = (part: Partial<ImportChoice>) => change(revise(plan, part))
  return (
    <>
      {c.quality && groups.size > 0 && (
        <Section title={sources[plan.app] + ' quality rules'}>
          <Muted>
            Choose once per profile. Downloads stay paused until you accept the differences below.
          </Muted>
          {[...groups].map(([key, group]) => {
            const first = group[0]!
            const details = p.profiles.find((profile) => profile.id === first.profile_id)?.details
            return (
              <Stack key={key} gap="sm">
                <Disclosure title={first.profile || 'Unknown profile'} value={count(group.length, 'title')}>
                  {first.allowed.length > 0 && (
                    <>
                      <Text strong>Allowed releases</Text>
                      <Text>{first.allowed.map(resolution).join(', ')}</Text>
                      {first.upgrade_until && <Text>Upgrade until · {first.upgrade_until}</Text>}
                      {first.excluded_format && <Text>Excluded releases · {first.excluded_format}</Text>}
                      <Muted>
                        Arrtery skips releases it identifies as full discs. Remuxes must be listed here to
                        qualify.
                      </Muted>
                    </>
                  )}
                  <Text strong>Rules that won’t transfer</Text>
                  {first.warnings.map((warning, i) => (
                    <Text key={i}>{warning}</Text>
                  ))}
                  {details?.map((d, i) => (
                    <Muted key={i}>{d}</Muted>
                  ))}
                  {first.allowed.length > 0 && (
                    <ChoiceBox
                      label={'Allow downloads without these rules for ' + count(group.length, 'title')}
                      checked={group.every((t) => relaxed.has(t.id))}
                      onChange={(on) => set({ relaxed: setGroup(c.relaxed, group, on) })}
                    />
                  )}
                </Disclosure>
              </Stack>
            )
          })}
          {held > 0 && (
            <ChoiceBox
              label={'Keep new downloads paused for ' + held + (held === 1 ? ' title' : ' titles')}
              checked={reviewed}
              onChange={(on) => change({ ...plan, reviewed: on })}
            />
          )}
        </Section>
      )}
    </>
  )
}

export function TrackingChoices({ plan, change }: PlanProps) {
  const music = plan.app === 'lidarr'
  const { choice: c } = plan
  const selected = selectedTitles(plan)
  const gaps = olderGaps(plan)
  const { following, missing } = trackingCounts(plan)
  return (
    <Section title={sources[plan.app]}>
      <Toggle
        label={music ? 'Track upcoming albums' : 'Monitor upcoming releases'}
        checked={c.upcoming}
        hint={
          c.upcoming
            ? music
              ? 'Keep scheduled album requests and follow ' +
                count(following, 'artist') +
                ' for new albums and EPs.'
              : 'Follow ' + count(following, 'title') + ' using the original monitoring rules.'
            : 'New releases won’t be requested automatically.'
        }
        onChange={(upcoming) => change(revise(plan, { upcoming }))}
      />
      {!music && gaps.total > 0 && (
        <Toggle
          label={gaps.total === 1 ? 'Request 1 older gap' : 'Request all ' + count(gaps.total, 'older gap')}
          hint="Only missing releases monitored in this folder. Adjust individual titles below."
          checked={missing === gaps.total}
          onChange={(on) => change(revise(plan, { missing: on ? gaps.ids : [] }))}
        />
      )}
      <Disclosure
        title={music ? 'Review artists' : 'Review titles'}
        value={count(selected.length, music ? 'artist' : 'title')}
      >
        <TitleChoices key={c.root} plan={plan} change={change} />
      </Disclosure>
      {missing > 0 && (
        <Notice>
          {count(missing, music ? 'missing album' : 'missing release')} requested. Existing files stay in
          place.
        </Notice>
      )}
    </Section>
  )
}

function TitleChoices({ plan, change }: PlanProps) {
  const music = plan.app === 'lidarr'
  const { preview: p, choice: c } = plan
  const set = (part: Partial<ImportChoice>) => change(revise(plan, part))
  function option(k: 'missing' | 'relaxed' | 'paused' | 'stop_future', id: number, label: string) {
    return (
      <ChoiceBox
        label={label}
        checked={c[k].includes(id)}
        onChange={(v) => set({ [k]: v ? [...c[k], id] : c[k].filter((i) => i !== id) })}
      />
    )
  }
  const [words, search] = useState('')
  const [onlyMissing, filter] = useState(false)
  const [page, go] = useState(0)
  const selected = useMemo(() => selectedTitles(plan), [p, c.root])
  const visible = useMemo(() => titlesForReview(selected, words, onlyMissing), [selected, words, onlyMissing])
  return (
    <Stack>
      {selected.length > pageSize && (
        <Field
          label={music ? 'Filter artists' : 'Filter titles'}
          type="search"
          value={words}
          onValue={(v) => {
            search(v)
            go(0)
          }}
        />
      )}
      {selected.length > 1 && (
        <Toggle
          label={music ? 'Only show artists with missing albums' : 'Only show titles with missing releases'}
          checked={onlyMissing}
          onChange={(v) => {
            filter(v)
            go(0)
          }}
        />
      )}
      {!visible.length && <Muted>{music ? 'No matching artists' : 'No matching titles'}</Muted>}
      {visible.slice(page * pageSize, (page + 1) * pageSize).map((t) => (
        <Disclosure key={t.id} title={t.name} value={t.missing + ' missing'}>
          {!music && (
            <Muted>
              {t.present} present · {t.upcoming} upcoming
            </Muted>
          )}
          <Facts
            items={[
              music && ['Albums', count(t.present, 'album') + ' reported on disk'],
              music && ['Upcoming', t.upcoming],
              music && !!t.unknown && ['Skipped or undated', t.unknown],
              music && [
                'Monitoring',
                t.monitored ? (t.future ? 'New albums on' : 'New albums off') : 'Unmonitored',
              ],
              !music && [
                'Quality',
                [t.profile, t.allowed.map(resolution).join(', ')].filter(Boolean).join(' · ') ||
                  'Unspecified',
              ],
              c.quality && !!t.upgrade_until && ['Upgrade until', t.upgrade_until],
              c.quality && !!t.excluded_format && ['Excluded releases', t.excluded_format],
              !!t.warnings.length && ['Skipped rules', t.warnings.join(', ')],
            ]}
          />
          {!!t.seasons.length && (
            <Disclosure
              title="Seasons"
              value={t.seasons.filter((s) => s.monitored).length + ' of ' + t.seasons.length + ' monitored'}
            >
              <Facts
                items={t.seasons.map(
                  (s) =>
                    [
                      'Season ' + s.number,
                      <Stack as="span" gap="xs">
                        <Text>{s.monitored ? 'Monitored' : 'Unmonitored'}</Text>
                        {!!s.exceptions && <Muted>{count(s.exceptions, 'exception')}</Muted>}
                      </Stack>,
                    ] as const,
                )}
              />
            </Disclosure>
          )}
          {t.tagged && <Muted>Tags will transfer with this title.</Muted>}
          {t.skipped_tags && <Notice>Some tags are unavailable. Add them after import.</Notice>}
          {c.tracking && t.monitored && (
            <>
              {t.missing > 0 &&
                !c.paused.includes(t.id) &&
                option('missing', t.id, music ? 'Request missing albums' : 'Request missing releases')}
              {option('paused', t.id, 'Pause monitoring')}
              {t.future &&
                (!music || c.upcoming) &&
                option(
                  'stop_future',
                  t.id,
                  music ? 'Skip new albums after the scheduled releases' : 'Ignore future seasons',
                )}
            </>
          )}
          {c.quality &&
            !!t.warnings.length &&
            !!t.allowed.length &&
            option(
              'relaxed',
              t.id,
              'Allow downloads for this title without the skipped rules · keep ' +
                t.allowed.map(resolution).join(', '),
            )}
        </Disclosure>
      ))}
      <Pagination page={page} go={go} total={visible.length} />
    </Stack>
  )
}

function Pagination({ page, go, total }: { page: number; go: (page: number) => void; total: number }) {
  if (total <= pageSize) return null
  const count = Math.ceil(total / pageSize)
  return (
    <Row spread>
      <Button disabled={page === 0} onClick={() => go(page - 1)}>
        Previous
      </Button>
      <Muted>
        Page {page + 1} of {count}
      </Muted>
      <Button disabled={page + 1 >= count} onClick={() => go(page + 1)}>
        Next
      </Button>
    </Row>
  )
}
function Omissions({ names }: { names: string[] }) {
  const [page, go] = useState<number>()
  if (page === undefined)
    return (
      <Stack gap="sm">
        <Muted>{names.slice(0, 6).join(', ')}</Muted>
        {names.length > 6 && <Button onClick={() => go(0)}>View all</Button>}
      </Stack>
    )
  return (
    <Stack gap="sm">
      <Muted>{names.slice(page * pageSize, (page + 1) * pageSize).join(', ')}</Muted>
      <Pagination page={page} go={go} total={names.length} />
    </Stack>
  )
}

function ReviewBlocks({
  preview,
  titles,
  ids,
  change,
}: {
  preview: ImportPreview
  titles: ImportPreview['titles']
  ids: number[]
  change: (ids: number[]) => void
}) {
  const [words, search] = useState('')
  const [page, go] = useState(0)
  const releases = useMemo(() => {
    const names = new Map(titles.map((t) => [t.id, t.name]))
    return preview.blocks
      .map((b, i) => ({ ...b, index: i + 1, name: names.get(b.title) }))
      .filter((b) => b.name)
  }, [preview.blocks, titles])
  const selected = new Set(ids)
  const filtered = releases.filter((b) =>
    [b.release, b.name, b.way, b.site, b.reason].join(' ').toLowerCase().includes(words.trim().toLowerCase()),
  )
  if (!releases.length) return <Muted>No blocked releases in this folder.</Muted>
  const visible = filtered.slice(page * pageSize, (page + 1) * pageSize)
  return (
    <Disclosure title="Blocked releases" value={`${ids.length} of ${releases.length} selected`}>
      <Notice>Blocks this exact release name and download method for this title on every site.</Notice>
      <Field
        label="Filter blocked releases"
        type="search"
        value={words}
        onValue={(v) => {
          search(v)
          go(0)
        }}
      />
      {!visible.length && <Muted>No matching releases.</Muted>}
      {filtered.length > 1 && (
        <ChoiceBox
          label={
            'Select all ' + count(filtered.length, words.trim() ? 'matching release' : 'blocked release')
          }
          checked={filtered.every((b) => selected.has(b.index))}
          onChange={(on) => change(selectBlocks(ids, filtered, on))}
        />
      )}
      {filtered.length > pageSize && visible.length > 1 && (
        <ChoiceBox
          label="Select this page"
          checked={visible.every((b) => selected.has(b.index))}
          onChange={(on) => change(selectBlocks(ids, visible, on))}
        />
      )}
      {visible.map((b) => (
        <ChoiceBox
          key={b.index}
          label={
            <Stack as="span" gap="xs">
              <Text strong>{b.name}</Text>
              <FileName name={b.release} />
              <Muted>{[b.way, b.site].filter(Boolean).join(' · ')}</Muted>
              <Text>{b.reason}</Text>
              <Muted>{b.at ? date(b.at) : 'Date unknown'}</Muted>
            </Stack>
          }
          checked={selected.has(b.index)}
          onChange={(on) => change(on ? [...ids, b.index] : ids.filter((i) => i !== b.index))}
        />
      ))}
      <Pagination page={page} go={go} total={filtered.length} />
    </Disclosure>
  )
}
