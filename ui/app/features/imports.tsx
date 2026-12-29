import { useState, useEffect } from 'react'
import { useAction, send } from '../api/client'
import type { ImportChoice, Body } from '../api/contract'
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
import { Browse } from './preferences'
import { saveImports, loadImports } from './import-storage'

type App = 'sonarr' | 'radarr' | 'prowlarr'
type Plan = { app: App; preview: ImportPreview; choice: ImportChoice }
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
      links: [],
    },
  }
}
export function Imports() {
  const [app, choose] = useState<App>('sonarr'),
    [address, set] = useState(''),
    [key, edit] = useState('')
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
      say('Import complete. ' + p.conflicts + ' conflicts skipped. Dry run is on.')
      update([])
    },
  )
  const busy = restoring || !!pending || start.isPending || discard.isPending || apply.isPending
  const missing = plans.some(
    ({ preview, choice }) =>
      choice.links.some((l) => (preview.links[l.index]?.needs_key || !!l.address) && !l.key) ||
      (!!choice.root && !choice.local),
  )
  return (
    <Stack>
      <Muted>Preview connections and titles before importing. Nothing is applied until you confirm.</Muted>
      {restoring && <Muted>Restoring previews…</Muted>}
      <Form
        pending={busy}
        action="Read preview"
        error={start.error ?? failure}
        submit={() => start.mutate({ action: 'read', app, address, key })}
      >
        <Select
          label="Source app"
          disabled={busy}
          value={app}
          onValue={(v) => {
            choose(v)
            edit('')
            set('')
            list([])
          }}
          options={apps}
        />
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
          change={(choice) => update(plans.map((old) => (old === p ? { ...p, choice } : old)))}
        />
      ))}
      <ErrorNote error={discard.error ?? apply.error} />
      {plans.length > 0 && (
        <Confirm
          label="Apply import"
          disabled={busy || missing}
          danger={false}
          detail="Turn on dry run, import selected titles and save these connections. This consumes all previews and cannot be undone."
          run={() => apply.mutateAsync()}
        />
      )}
    </Stack>
  )
}
function Review({
  plan: { app, preview: p, choice: c },
  change,
  remove,
}: {
  plan: Plan
  change: (v: ImportChoice) => void
  remove: () => void
}) {
  function set(part: Partial<ImportChoice>) {
    change({ ...c, ...part })
  }
  function option(k: 'missing' | 'relaxed' | 'paused' | 'stop_future', id: number, label: string) {
    return (
      <ChoiceBox
        label={label}
        checked={c[k].includes(id)}
        onChange={(v) => set({ [k]: v ? [...c[k], id] : c[k].filter((i) => i !== id) })}
      />
    )
  }
  const selected = p.titles.filter((x) => x.root === c.root)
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
            onValue={(root) => set({ root, local: root })}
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
                onChange={(tracking) => set({ tracking })}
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
                onChange={(quality) => set({ quality })}
              />
              <Text>
                {selected.length} titles selected · {p.titles.length - selected.length} outside this folder
              </Text>
              {selected.map((t) => (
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
                  {t.tagged && <Muted>Tags will be omitted.</Muted>}
                  {c.tracking && t.monitored && (
                    <>
                      {t.missing > 0 && option('missing', t.id, 'Request missing releases')}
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
              {p.profiles.map((profile) => (
                <Muted key={profile.id}>
                  Profile {profile.id} · {profile.details.join(' · ')}
                </Muted>
              ))}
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
          <Muted>{o.names.join(', ')}</Muted>
        </Disclosure>
      ))}
    </Section>
  )
}
