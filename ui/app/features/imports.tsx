import { useState, useEffect, useMemo } from 'react'
import { useAction, send } from '../api/client'
import type { ImportChoice, Body } from '../api/contract'
import { heldCount, pageSize, qualityGroups, setGroup, titlesForReview } from './import-review'
import type { ImportPreview } from '../api/schema'
import {
  Stack,
  Section,
  Row,
  Field,
  Button,
  ErrorNote,
  Select,
  Muted,
  Notice,
  Toggle,
  ChoiceBox,
  Text,
  Disclosure,
  Confirm,
  Form,
} from '../design'
import { resolution } from '../format'
import { date } from './media'
import { Browse } from './preferences'
import { saveImports, loadImports } from './import-storage'

type App = 'sonarr' | 'radarr' | 'prowlarr'
type Plan = { app: App; preview: ImportPreview; choice: ImportChoice; reviewed?: boolean }
type Start = Extract<Body<'POST setup/import'>, { action: 'find' | 'read' }>
const apps = [
  ['sonarr', 'Sonarr'],
  ['radarr', 'Radarr'],
  ['prowlarr', 'Prowlarr'],
] as const
const poll = (ticket: string) => send('POST setup/import', { action: 'poll', ticket })
function plan(app: App, p: ImportPreview): Plan {
  const root = p.roots[0] ?? ''
  return {
    app,
    preview: p,
    choice: {
      ticket: p.ticket,
      root,
      local: root,
      tracking: true,
      quality: true,
      upcoming: true,
      missing: [],
      paused: [],
      stop_future: [],
      relaxed: [],
      blocks: [],
      links: [],
    },
  }
}
export function Imports() {
  const [app, choose] = useState<App>('sonarr'),
    [address, set] = useState(''),
    [key, edit] = useState('')
  const [blocklist, includeBlocks] = useState(false)
  const [stored] = useState(loadImports)
  const [restoring, setRestoring] = useState(stored.length > 0)
  const [plans, update] = useState<Plan[]>([]),
    [suggestions, list] = useState<string[]>([])
  const [message, say] = useState('')
  const [pending, wait] = useState<{ app: App; find: boolean; ticket: string }>()
  const [failure, fail] = useState<Error | null>(null)
  useEffect(() => {
    if (!stored.length) return
    let stopped = false
    const restore = async () => {
      const results = await Promise.allSettled(
        stored.map(async (plan) => ({
          ...plan,
          preview: await poll(plan.choice.ticket),
        })),
      )
      if (stopped) return
      const restored = results.flatMap((result) =>
        result.status === 'fulfilled' && result.value.preview.state === 'ready' ? [result.value] : [],
      )
      if (restored.length !== stored.length)
        say('Some previews could not be restored. Read them again to continue.')
      else if (restored.some((p) => p.choice.links.length))
        say('Re-enter any custom connection settings before applying.')
      update(restored)
      setRestoring(false)
    }
    void restore()
    return () => {
      stopped = true
    }
  }, [stored])
  useEffect(() => {
    if (!restoring) saveImports(plans)
  }, [restoring, plans])
  const start = useAction(
    async (input: Start) => ({ ...(await send('POST setup/import', input)), find: input.action === 'find' }),
    (p) => {
      say('')
      fail(null)
      edit('')
      wait({ app, find: p.find, ticket: p.ticket })
    },
    false,
  )
  useEffect(() => {
    if (!pending) return
    let stopped = false,
      timer: number
    const read = async () => {
      try {
        const p = await poll(pending.ticket)
        if (stopped) return
        if (p.state === 'reading') {
          timer = window.setTimeout(read, 1000)
          return
        }
        wait(undefined)
        if (pending.find) list(p.addresses)
        else if (p.state === 'ready') {
          update((prev) => [...prev.filter((x) => x.app !== pending.app), plan(pending.app, p)])
          set('')
          list([])
        }
        say(p.message)
      } catch (e) {
        if (!stopped) {
          wait(undefined)
          if (e instanceof Error) fail(e)
        }
      }
    }
    void read()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [pending])
  const discard = useAction(
    async (ticket: string) => {
      await send('POST setup/import', { action: 'discard', ticket })
      return ticket
    },
    (ticket) => update((p) => p.filter((x) => x.choice.ticket !== ticket)),
    false,
  )
  const apply = useAction(
    async () => {
      await send('PUT dry-run', { only: true })
      return send('POST setup/import', { action: 'apply', choices: plans.map((p) => p.choice) })
    },
    (p) => {
      say(
        'Import complete. ' +
          (p.conflicts ? p.conflicts + (p.conflicts === 1 ? ' conflict' : ' conflicts') + ' skipped. ' : '') +
          'Dry run is on.',
      )
      update([])
    },
  )
  const busy = restoring || !!pending || start.isPending || discard.isPending || apply.isPending
  const needsReview = plans.some((p) => !p.reviewed && heldCount(p.preview.titles, p.choice) > 0)
  const empty = plans.some(({ choice }) => !choice.root && !choice.links.length)
  const missing = plans.some(
    ({ preview, choice }) =>
      choice.links.some((l) => (preview.links[l.index]?.needs_key || !!l.address) && !l.key) ||
      (!!choice.root && !choice.local.trim()),
  )
  return (
    <Stack>
      <Muted>Preview connections and titles before importing. Nothing is applied until you confirm.</Muted>
      {restoring && <Muted>Restoring previews…</Muted>}
      <Form
        pending={busy}
        action="Read preview"
        error={start.error ?? failure}
        submit={() =>
          start.mutate({ action: 'read', app, address, key, blocklist: app !== 'prowlarr' && blocklist })
        }
      >
        <Select
          label="Source app"
          disabled={busy}
          value={app}
          onValue={(v) => {
            choose(v)
            includeBlocks(false)
            edit('')
            set('')
            list([])
          }}
          options={apps}
        />
        {app !== 'prowlarr' && (
          <ChoiceBox
            label="Preview blocked releases (up to 5,000)"
            checked={blocklist}
            onChange={includeBlocks}
            disabled={busy}
          />
        )}
        <Field label="Server address" required value={address} onValue={set} />
        <Row>
          <Button disabled={busy} onClick={() => start.mutate({ action: 'find', app, address })}>
            Find server
          </Button>
          {suggestions.map((v) => (
            <Button key={v} onClick={() => set(v)}>
              {v}
            </Button>
          ))}
        </Row>
        <Field
          label="Source API key"
          type="password"
          value={key}
          required
          onValue={edit}
          autoComplete="off"
        />
      </Form>
      {message && <Notice>{message}</Notice>}
      {plans.map((p) => (
        <Review
          key={p.choice.ticket}
          plan={p}
          remove={() => discard.mutate(p.choice.ticket)}
          change={(choice, reviewed) =>
            update(plans.map((old) => (old === p ? { ...p, choice, reviewed } : old)))
          }
        />
      ))}
      {empty && (
        <Notice>Select a folder or connection in each preview, or discard the unused preview.</Notice>
      )}
      <ErrorNote error={discard.error ?? apply.error} />
      {plans.length > 0 && (
        <Confirm
          label="Apply import"
          disabled={busy || missing || needsReview || empty}
          danger={false}
          detail={`This turns on dry run, imports the selected titles, saves the connections and clears all previews. ${plans.some((p) => p.choice.blocks.length) ? 'Selected release names will be blocked across sites. ' : ''}You can’t undo this import.`}
          run={() => apply.mutateAsync()}
        />
      )}
    </Stack>
  )
}
function Review({
  plan: { app, preview: p, choice: c, reviewed = false },
  change,
  remove,
}: {
  plan: Plan
  change: (v: ImportChoice, reviewed: boolean) => void
  remove: () => void
}) {
  function set(part: Partial<ImportChoice>) {
    const rulesChanged = 'relaxed' in part || 'quality' in part || 'root' in part
    change({ ...c, ...part }, reviewed && !rulesChanged)
  }
  function option(k: 'missing' | 'relaxed' | 'paused' | 'stop_future', id: number, label: string) {
    return (
      <ChoiceBox
        label={label}
        checked={c[k].includes(id)}
        onChange={(v) =>
          set({
            [k]: v ? [...c[k], id] : c[k].filter((i) => i !== id),
            ...(v && k === 'paused' ? { missing: c.missing.filter((i) => i !== id) } : {}),
          })
        }
      />
    )
  }
  const [words, search] = useState('')
  const [onlyMissing, filter] = useState(false)
  const [page, go] = useState(0)
  const selected = useMemo(() => p.titles.filter((x) => x.root === c.root), [p.titles, c.root])
  const visible = useMemo(() => titlesForReview(selected, words, onlyMissing), [selected, words, onlyMissing])
  const tagged = selected.filter((t) => t.tagged).length
  const skippedTags = selected.filter((t) => t.skipped_tags).length
  const held = heldCount(selected, c)
  const groups = useMemo(() => qualityGroups(selected), [selected])
  const relaxed = new Set(c.relaxed)
  const missing = new Set(c.missing)
  const paused = new Set(c.paused)
  const totalMissing = selected.reduce(
    (n, t) => n + (c.tracking && !paused.has(t.id) && missing.has(t.id) ? t.missing : 0),
    0,
  )
  return (
    <Section
      title={apps.find(([id]) => id === app)?.[1] + ' preview'}
      actions={<Button onClick={remove}>Discard</Button>}
    >
      {!!p.roots.length && (
        <>
          <Select
            label="Original folder"
            value={c.root}
            options={[['', 'Skip library'], ...p.roots.map((r) => [r, r] as const)]}
            onValue={(root) => {
              go(0)
              search('')
              filter(false)
              set({
                root,
                local: c.local === c.root || !root ? root : c.local,
                missing: [],
                paused: [],
                stop_future: [],
                relaxed: [],
                blocks: [],
              })
            }}
          />
          {c.root && (
            <>
              <Field label="Local folder" value={c.local} onValue={(local) => set({ local })} />
              <Row>
                <Browse path={c.local} onChoose={(local) => set({ local })} />
              </Row>
              <Toggle
                label="Import monitoring"
                checked={c.tracking}
                onChange={(tracking) => set({ tracking, missing: [], paused: [], stop_future: [] })}
              />
              <Toggle
                label="Monitor upcoming releases"
                checked={c.upcoming}
                disabled={!c.tracking}
                onChange={(upcoming) => set({ upcoming })}
              />
              <Toggle
                label="Keep assigned resolutions"
                checked={c.quality}
                onChange={(quality) => set({ quality, relaxed: [] })}
              />
              <Text>
                {selected.length} {selected.length === 1 ? 'title' : 'titles'} selected
                {tagged > 0 && ' · ' + tagged + ' with tags'}
                {p.titles.length > selected.length &&
                  ' · ' + (p.titles.length - selected.length) + ' outside this folder'}
              </Text>
              {skippedTags > 0 && (
                <Notice>
                  Some tags on {skippedTags} {skippedTags === 1 ? 'title' : 'titles'} are unavailable. Add
                  missing tags after import.
                </Notice>
              )}
              {c.quality && groups.size > 0 && (
                <Section title="Review quality rules">
                  <Notice>
                    Unsupported rules and custom format scores cannot block or rank releases. Affected titles
                    stay paused, including in dry run, unless you choose to use their resolutions alone.
                  </Notice>
                  {[...groups].map(([key, group]) => {
                    const first = group[0]!
                    const details = p.profiles.find((profile) => profile.id === first.profile_id)?.details
                    return (
                      <Stack key={key} gap="sm">
                        <Text strong>
                          {first.profile || 'Unknown profile'} · {group.length}{' '}
                          {group.length === 1 ? 'title' : 'titles'}
                        </Text>
                        <Muted>{first.warnings.join(' · ')}</Muted>
                        {!!details?.length && (
                          <Disclosure title="Profile details">
                            {details.map((d, i) => (
                              <Muted key={i}>{d}</Muted>
                            ))}
                          </Disclosure>
                        )}
                        {first.allowed.length > 0 && (
                          <ChoiceBox
                            label={'Use resolution only · ' + first.allowed.map(resolution).join(', ')}
                            checked={group.every((t) => relaxed.has(t.id))}
                            onChange={(on) => set({ relaxed: setGroup(c.relaxed, group, on) })}
                          />
                        )}
                      </Stack>
                    )
                  })}
                  {held > 0 && (
                    <ChoiceBox
                      label={'Keep ' + held + (held === 1 ? ' title' : ' titles') + ' paused for review'}
                      checked={reviewed}
                      onChange={(on) => change(c, on)}
                    />
                  )}
                </Section>
              )}
              {c.tracking && (
                <Muted>
                  {totalMissing} missing {totalMissing === 1 ? 'release' : 'releases'} requested. Existing
                  files stay in place.
                </Muted>
              )}
              {selected.length > pageSize && (
                <Field
                  label="Filter titles"
                  type="search"
                  value={words}
                  onValue={(v) => {
                    search(v)
                    go(0)
                  }}
                />
              )}
              <Toggle
                label="Only show titles with missing releases"
                checked={onlyMissing}
                onChange={(v) => {
                  filter(v)
                  go(0)
                }}
              />
              {!visible.length && <Muted>No matching titles</Muted>}
              {visible.slice(page * pageSize, (page + 1) * pageSize).map((t) => (
                <Disclosure key={t.id} title={t.name + ' · ' + t.missing + ' missing'}>
                  <Muted>
                    {t.present} present · {t.upcoming} upcoming · {t.profile} · {t.allowed.join(', ')}
                  </Muted>
                  {t.seasons.map((s) => (
                    <Muted key={s.number}>
                      Season {s.number} · {s.monitored ? 'Monitored' : 'Unmonitored'} · {s.exceptions}{' '}
                      exceptions
                    </Muted>
                  ))}
                  {t.warnings.map((w) => (
                    <Notice key={w}>{w}</Notice>
                  ))}
                  {t.tagged && <Muted>Tags will transfer with this title.</Muted>}
                  {t.skipped_tags && <Notice>Some tags are unavailable. Add them after import.</Notice>}
                  {c.tracking && t.monitored && (
                    <>
                      {t.missing > 0 &&
                        !c.paused.includes(t.id) &&
                        option('missing', t.id, 'Request missing releases')}
                      {option('paused', t.id, 'Pause monitoring')}
                      {t.future && option('stop_future', t.id, 'Ignore future seasons')}
                    </>
                  )}
                  {c.quality &&
                    !!t.warnings.length &&
                    !!t.allowed.length &&
                    option('relaxed', t.id, 'Ignore unsupported rules and use resolution only')}
                </Disclosure>
              ))}
              <Pagination page={page} go={go} total={visible.length} />
              {p.block_notice && <Notice>Blocked releases · {p.block_notice}</Notice>}
              {!!p.blocks.length && (
                <ReviewBlocks
                  key={c.root}
                  preview={p}
                  titles={selected}
                  ids={c.blocks}
                  change={(blocks) => set({ blocks })}
                />
              )}
            </>
          )}
        </>
      )}
      {p.links.map((l, index) => {
        const link = c.links.find((x) => x.index === index)
        function edit(values: Partial<ImportChoice['links'][number]>) {
          set({ links: c.links.map((x) => (x === link ? { ...x, ...values } : x)) })
        }
        return (
          <Stack key={index} gap="sm">
            <ChoiceBox
              label={l.name + ' · ' + l.address}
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
                <Muted>
                  {l.user} {l.category}
                </Muted>
                {app !== 'prowlarr' && (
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
                  label={l.needs_key || link.address ? 'Required credential' : 'Replacement credential'}
                  type="password"
                  value={link.key}
                  onValue={(key) => edit({ key })}
                />
              </>
            )}
          </Stack>
        )
      })}
      {p.omissions.map((o, i) => (
        <Disclosure title={o.reason + ' · ' + o.names.length + ' skipped'} key={i}>
          <Omissions names={o.names} />
        </Disclosure>
      ))}
    </Section>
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
    <Disclosure title={`Blocked releases · ${ids.length} of ${releases.length} selected`}>
      <Notice>
        Select only releases you recognize. These names can be reused. Each selection blocks the exact name
        and download method for this title across all sites.
      </Notice>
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
      {visible.length > 1 && (
        <ChoiceBox
          label="Select this page"
          checked={visible.every((b) => selected.has(b.index))}
          onChange={(on) => {
            for (const b of visible)
              if (on) selected.add(b.index)
              else selected.delete(b.index)
            change([...selected])
          }}
        />
      )}
      {visible.map((b) => (
        <Stack gap="xs" key={b.index}>
          <ChoiceBox
            label={b.release}
            checked={selected.has(b.index)}
            onChange={(on) => change(on ? [...ids, b.index] : ids.filter((i) => i !== b.index))}
          />
          <Muted>{[b.name, b.way, b.site].filter(Boolean).join(' · ')}</Muted>
          <Text>
            {b.reason} · {b.at ? date(b.at) : 'Date unknown'}
          </Text>
        </Stack>
      ))}
      <Pagination page={page} go={go} total={filtered.length} />
    </Disclosure>
  )
}
