import { SetupCard } from '../design/setup'
import { useSetupStatus } from './setup-status'
import { ReviewButton } from './reviews'
import { useState, useEffect } from 'react'
import { useRead, useWrite, useDraft, useAction, send, sendWith } from '../api/client'
import type { Part, Connection, Role, Settings, Passed } from '../api/schema'
import type { Body } from '../api/contract'
import {
  Alternative,
  IconButton,
  Disclosure,
  Panel,
  Section,
  Stack,
  Row,
  Grow,
  Text,
  Muted,
  Modal,
  Field,
  Select,
  Button,
  Data,
  ErrorNote,
  Notice,
  Toggle,
  Form,
  Badge,
} from '../design'
import { Plus, ArrowUp } from '../design/icons'
import { Actions, ActionRow } from '../design/inspector'
import { Credit, External } from '../design/layout'
import { bytes } from './media'
import { NotificationEvents, usualEvents } from './notification-events'
export const roles: Record<Role, string> = {
  media_server: 'Media server',
  source: 'Search sites',
  downloader: 'Downloaders',
  subtitles: 'Subtitle providers',
  requests: 'Watchlists',
  notifier: 'Notifications',
  catalogue: 'Catalogues',
}
const addLabels: Record<Role, string> = {
  media_server: 'Add media server',
  source: 'Add search site',
  downloader: 'Add downloader',
  subtitles: 'Add subtitle provider',
  requests: 'Add watchlist',
  notifier: 'Add destination',
  catalogue: 'Add catalogue',
}

function AddConnection({ parts, add }: { parts: Part[]; add: (part: Part) => void }) {
  if (!parts.length) return null
  const first = parts[0]!
  if (parts.length === 1)
    return (
      <ActionRow icon={Plus} disabled={!!first.not_yet} onClick={() => add(first)}>
        {first.role === 'notifier' ? addLabels.notifier : 'Add ' + first.name}
      </ActionRow>
    )
  return (
    <Disclosure title={addLabels[first.role]} icon={Plus}>
      <Actions>
        {parts.map((part) => (
          <ActionRow
            key={part.id}
            aria-label={'Add ' + part.name}
            disabled={!!part.not_yet}
            onClick={() => add(part)}
          >
            {part.name}
          </ActionRow>
        ))}
      </Actions>
    </Disclosure>
  )
}

export function Connections({ role }: { role?: Role }) {
  const parts = useRead('parts'),
    current = useRead('connections'),
    order = useWrite('POST connections/order')
  const [editing, set] = useState<{ part: Part; connection?: Connection }>()
  return (
    <Data query={parts}>
      {(catalogue) => (
        <Data query={current}>
          {(d) => (
            <Stack gap="lg">
              <ErrorNote error={order.error} />
              {Object.entries(roles)
                .filter(([key]) => !role || role === key)
                .map(([key, label]) => {
                  const list = d.connections.filter((c) => c.role === key)
                  const available = catalogue.parts.filter((p) => p.role === key)
                  return (
                    <Panel key={key}>
                      <Section title={label}>
                        {list.map((c, index) => {
                          const part = available.find((p) => p.id === c.part)
                          const detail = [
                            c.role === 'notifier' && c.settings.paused === 'true' && 'Paused',
                            part?.name !== c.name && part?.name,
                            typeof c.settings.address === 'string' && c.settings.address,
                          ]
                            .filter(Boolean)
                            .join(' · ')
                          const description = (
                            <Stack as="span" gap="xs">
                              <Text strong>{c.name}</Text>
                              {detail && <Muted>{detail}</Muted>}
                            </Stack>
                          )
                          return (
                            <Stack gap="sm" key={c.id}>
                              <Row>
                                <Grow>
                                  {part ? (
                                    <ActionRow
                                      aria-label={'Edit ' + c.name}
                                      onClick={() => set({ part, connection: c })}
                                    >
                                      {description}
                                    </ActionRow>
                                  ) : (
                                    description
                                  )}
                                </Grow>
                                {index > 0 && (
                                  <IconButton
                                    label={'Move ' + c.name + ' up'}
                                    icon={ArrowUp}
                                    disabled={order.isPending}
                                    onClick={() => {
                                      const ids = list.map((i) => i.id)
                                      ids.splice(index, 1)
                                      ids.splice(index - 1, 0, c.id)
                                      order.mutate({ ids })
                                    }}
                                  />
                                )}
                              </Row>
                              {c.problem && <Notice>{c.problem.said}</Notice>}
                              {c.hints.map((h) => (
                                <Muted key={h}>{h}</Muted>
                              ))}
                              {c.list && <Muted>{c.list.passed} existing items skipped</Muted>}
                            </Stack>
                          )
                        })}
                        <AddConnection
                          parts={available.filter(
                            (p) => key !== 'catalogue' || !list.some((c) => c.part === p.id),
                          )}
                          add={(part) => set({ part })}
                        />
                        {available.map((p) =>
                          p.not_yet ? (
                            <Muted key={p.id}>{p.not_yet}</Muted>
                          ) : p.credit ? (
                            <Credit key={p.id} provider={p.id} href={p.credit.link}>
                              {p.credit.said}
                            </Credit>
                          ) : null,
                        )}
                      </Section>
                    </Panel>
                  )
                })}
              {editing && (
                <Modal
                  title={
                    (editing.connection ? 'Edit ' : 'Add ') +
                    (editing.part.role === 'notifier' ? 'destination' : editing.part.name)
                  }
                  open
                  onOpenChange={() => set(undefined)}
                >
                  <ConnectionForm {...editing} done={() => set(undefined)} />
                </Modal>
              )}
            </Stack>
          )}
        </Data>
      )}
    </Data>
  )
}
function values(settings: Settings = {}) {
  return Object.fromEntries(
    Object.entries(settings).flatMap(([k, v]) => (typeof v === 'string' ? [[k, v]] : [])),
  ) as Record<string, string>
}
function saved(value: Settings[string] | undefined) {
  return typeof value === 'object' && value.set
}
export function ConnectionForm({
  part,
  connection: c,
  done,
  setup,
}: {
  part: Part
  connection?: Connection
  done: () => void
  setup?: { back: () => void; skip?: () => void; active: boolean }
}) {
  const notifier = part.role === 'notifier'
  const dryRun = useRead('state').data?.dry_run
  const chooseMethod = !c && part.role === 'media_server' && part.sign_in
  const [manual, setManual] = useState(false)
  const [fields, setFields] = useState<Record<string, string>>(() => ({
      ...(notifier ? { events: usualEvents } : {}),
      ...values(c?.settings),
    })),
    [name, setName] = useState(c?.name ?? '')
  const [clear, setClear] = useState<string[]>([])
  const [count, resize] = useState(() =>
    Math.max(1, ...Object.keys(c?.settings ?? {}).map((k) => Number(k.split('.')[1]) || 1)),
  )
  const [begin, setBegin] = useState<Body<'POST connections'>['begin']>()
  const [ticket, setTicket] = useState<string>(),
    [passed, setPassed] = useState<Passed>(),
    [selected, select] = useState<number>()
  const start = useWrite('POST connections/door', {}, (d) => setTicket(d.ticket), false)
  const [error, fail] = useState<Error | null>(null)
  const test = useDraft(
    c ?? part,
    'POST connections/try',
    {},
    (r) => {
      if (r.name && !name) setName(r.name)
    },
    false,
  )
  const save = useAction(
    (input: Body<'POST connections'>) =>
      c ? send('PUT connections/:id', input, { id: c.id }) : send('POST connections', input),
    done,
  )
  const remove = useAction(
    (id: number, prompt) => sendWith(prompt, 'DELETE connections/:id', undefined, { id }),
    done,
  )
  useEffect(() => {
    if (!ticket || passed || setup?.active === false) return
    const activeTicket = ticket
    let stop = false,
      timer: number
    async function check() {
      try {
        const result = await send('POST connections/door/:ticket', undefined, { ticket: activeTicket })
        if (stop) return
        if (result.passed) {
          test.reset()
          setPassed(result)
          setFields((f) => ({ ...f, ...values(result.settings ?? {}) }))
          return
        }
        timer = window.setTimeout(check, 2000)
      } catch (e) {
        if (!stop && e instanceof Error) fail(e)
      }
    }
    void check()
    return () => {
      stop = true
      clearTimeout(timer)
    }
  }, [ticket, passed, setup?.active])
  function change(k: string, v: string) {
    test.reset()
    save.reset()
    setClear(clear.filter((item) => item !== k))
    setFields({ ...fields, [k]: v })
  }
  const showFields = !chooseMethod || manual || !!passed
  function resetMethod() {
    select(undefined)
    setManual(false)
    setTicket(undefined)
    setPassed(undefined)
    setFields({})
    setName('')
    setClear([])
    fail(null)
    start.reset()
    test.reset()
    save.reset()
  }
  const custom = fields.kind === 'other'
  const addressHelp: Record<string, string> = {
    discord: 'Copy the webhook URL from Channel settings → Integrations.',
    slack: 'Paste the incoming webhook URL.',
    ntfy: 'Include the topic in the URL.',
    gotify: 'Use the server URL.',
    other: 'JSON POST URL. Redirects are blocked.',
  }
  const hints: Record<string, string> = {
    address: addressHelp[fields.kind ?? ''] ?? 'Webhook URL or server address',
    key:
      fields.kind === 'gotify'
        ? 'Application token'
        : custom || fields.kind === 'ntfy'
          ? 'Optional bearer token'
          : 'Only Gotify requires a key.',
    headers: 'Optional JSON object with text values.',
  }
  const examples: Record<string, string> = {
    headers: '{"X-Channel":"films"}',
    body: '{"text":"{{title}} — {{message}}"}',
  }
  const empty = notifier && !fields.events
  const settings = Object.fromEntries(
    Object.entries(fields).filter(
      ([k, v]) => v !== '' && (!k.includes('.') || Number(k.split('.')[1]) <= count),
    ),
  )
  const body = {
    part: part.id,
    settings: { ...settings, ...Object.fromEntries(clear.map((k) => [k, null])) },
    ticket: passed ? ticket : undefined,
  }
  const signIn = part.sign_in && (
    <Stack>
      {manual ? null : !start.data ? (
        <>
          <Button variant="primary" busy={start.isPending} onClick={() => start.mutate({ part: part.id })}>
            Sign in with {part.name}
          </Button>
          {chooseMethod && (
            <>
              <Alternative />
              <Button
                disabled={start.isPending}
                onClick={() => {
                  fail(null)
                  start.reset()
                  setManual(true)
                }}
              >
                Enter server details manually
              </Button>
            </>
          )}
        </>
      ) : passed ? (
        <Badge tone="success">Signed in</Badge>
      ) : (
        <Stack gap="sm">
          <External href={start.data.url}>Continue sign-in with {part.name}</External>
          {error ? (
            <Button onClick={resetMethod}>Try again</Button>
          ) : (
            <Muted>Waiting for approval in {part.name}…</Muted>
          )}
        </Stack>
      )}
      <ErrorNote error={start.error ?? error} />
      {chooseMethod && (manual || start.data) && !error && (
        <Button variant="link" disabled={test.isPending || save.isPending} onClick={resetMethod}>
          Change sign-in method
        </Button>
      )}
      {passed && passed.choices.length > 0 && (
        <Row>
          {passed.choices.map((server, i) => (
            <Button
              key={i}
              variant={selected === i ? 'primary' : 'outline'}
              onClick={() => {
                select(i)
                test.reset()
                setFields({ ...fields, ...values(server.settings) })
              }}
            >
              {server.name}
            </Button>
          ))}
        </Row>
      )}
    </Stack>
  )
  const submit = () => {
    if (test.data?.test) save.mutate({ test: test.data.test.id, name: name || undefined, begin })
  }
  const blocked = !showFields || empty || !test.data?.test || (!c && !!test.data.list?.ask && !begin)
  const testBlocked = empty || (!!passed?.choices.length && selected === undefined)
  const rejected =
    setup &&
    test.data &&
    !test.data.ok &&
    part.settings.some(
      (f) => f.key === test.data?.field && f.needed && ['text', 'secret', 'number'].includes(f.input),
    )
      ? test.data.field
      : undefined
  const displayName = <Field label="Display name" value={name} onValue={setName} placeholder={part.name} />
  function inputs(i: number, more = false) {
    return part.settings
      .filter((f) => {
        if (i && !f.each) return false
        const optional =
          !notifier && !f.needed && !['name', 'password'].includes(f.key) && part.role !== 'catalogue'
        return optional === more
      })
      .map((f) => {
        const k = f.key + (i ? '.' + (i + 1) : ''),
          v = fields[k] ?? ''
        const earned = selected === undefined ? passed?.settings : passed?.choices[selected]?.settings
        const stored = saved(c?.settings[k]) || saved(earned?.[k])
        if (f.input === 'events') {
          return (
            <NotificationEvents key={k} options={f.options} value={v} change={(text) => change(k, text)} />
          )
        }
        if (notifier && (k === 'headers' || k === 'body') && !custom && !stored && !v) return null
        if (
          notifier &&
          k === 'key' &&
          (fields.kind === 'discord' || fields.kind === 'slack') &&
          !stored &&
          !v
        )
          return null
        if (f.input === 'switch')
          return (
            <Toggle
              key={k}
              label={f.label}
              hint={f.help}
              checked={v === 'true'}
              onChange={(on) => change(k, String(on))}
            />
          )
        if (f.input === 'choice' && k === 'search_mode')
          return (
            <Stack key={k} gap="xs">
              <Select
                label={f.label}
                value={v || 'requests'}
                onValue={(v) => change(k, v)}
                options={f.options.map((o) => [o.id, o.label] as const)}
              />
              <Muted>{f.help}</Muted>
            </Stack>
          )
        if (f.input === 'choice')
          return (
            <Select
              key={k}
              label={f.label}
              value={notifier && k === 'kind' && v === 'auto' ? '' : v}
              onValue={(v) => change(k, v)}
              options={
                notifier && k === 'kind'
                  ? [
                      ['', 'Detect from address'],
                      ...f.options.filter((o) => o.id !== 'auto').map((o) => [o.id, o.label] as const),
                    ]
                  : [['', 'Default'], ...f.options.map((o) => [o.id, o.label] as const)]
              }
            />
          )
        const input = (
          <Field
            key={k}
            label={setup && k === 'name' && /^(user )?name$/i.test(f.label) ? 'Username' : f.label}
            invalid={rejected === k && test.data ? [test.data.said, ...test.data.hints].join(' ') : undefined}
            hint={notifier ? (hints[k] ?? f.help) : f.help}
            required={(f.needed || (notifier && k === 'key' && fields.kind === 'gotify')) && !stored}
            placeholder={
              clear.includes(k)
                ? 'Will be removed'
                : stored
                  ? 'Saved · leave blank to keep'
                  : notifier
                    ? examples[k]
                    : c?.found[k]
            }
            type={f.input === 'secret' ? 'password' : f.input === 'number' ? 'number' : 'text'}
            autoComplete={f.input === 'secret' ? 'new-password' : 'off'}
            value={v}
            onValue={(v) => change(k, v)}
          />
        )
        if (!notifier || !stored || f.needed || v) return input
        return (
          <Stack key={k} gap="sm">
            {input}
            <Toggle
              label={'Remove saved ' + f.label.toLowerCase()}
              checked={clear.includes(k)}
              onChange={(on) => {
                test.reset()
                setClear(on ? [...clear, k] : clear.filter((item) => item !== k))
              }}
            />
          </Stack>
        )
      })
  }
  const controls = showFields && (
    <>
      {!setup && displayName}
      {Array.from({ length: count }, (_, i) => {
        const more = inputs(i, true)
        const label = part.several ? 'Server options' : 'More options'
        return (
          <Stack key={i}>
            {part.several && (
              <Text strong>
                {part.several} {i + 1}
              </Text>
            )}
            {inputs(i)}
            {((setup && !i) || more.length > 0) && (
              <Disclosure title={label}>
                {setup && !i && displayName}
                {more}
              </Disclosure>
            )}
          </Stack>
        )
      })}
      {part.several && (
        <Row>
          <Button
            disabled={count === 9}
            onClick={() => {
              resize(count + 1)
              test.reset()
            }}
          >
            Add {part.several}
          </Button>
          {count > 1 && (
            <Button
              onClick={() => {
                resize(count - 1)
                test.reset()
              }}
            >
              Remove last server
            </Button>
          )}
        </Row>
      )}
      {part.role === 'requests' && (
        <Select
          label="Existing watchlist items"
          value={begin ?? ''}
          onValue={(v) => setBegin(v || undefined)}
          options={[
            ['', 'Choose an option'],
            ['new', 'New items only'],
            ['all', 'Include existing items'],
            ['none', 'Ignore my own items'],
            ['usual', 'Automatic'],
          ]}
        />
      )}
      {notifier && (dryRun || fields.paused === 'true') && (
        <Muted>
          {dryRun
            ? 'Dry run checks settings without sending a message.'
            : 'Test messages are sent even when paused.'}
        </Muted>
      )}
      {!setup && (
        <Row>
          <Button
            variant={test.data?.test ? 'ghost' : 'primary'}
            disabled={testBlocked || save.isPending}
            busy={test.isPending}
            onClick={() => test.mutate({ ...body, id: c?.id })}
          >
            {notifier ? (dryRun ? 'Check settings' : 'Send test message') : 'Test connection'}
          </Button>
        </Row>
      )}
      <ErrorNote error={test.error} />
      {test.data && !rejected && (
        <Stack gap="sm">
          <Notice tone={test.data.ok ? 'success' : 'danger'}>{test.data.said}</Notice>
          {test.data.hints.map((h) => (
            <Muted key={h}>{h}</Muted>
          ))}
          {test.data.waits && <Notice>{test.data.waits}</Notice>}
          {test.data.list && (
            <Notice>
              {test.data.list.count} watchlist items · {bytes(test.data.list.about_bytes)}
            </Notice>
          )}
        </Stack>
      )}
    </>
  )
  const disconnect = (
    <>
      {c && (
        <Row>
          <ReviewButton
            variant="ghost"
            disabled={test.isPending || save.isPending}
            label={part.role === 'catalogue' ? 'Reset catalogue' : 'Disconnect'}
            detail="Remove saved connection settings and credentials. This cannot be undone."
            run={(prompt) => remove.mutateAsync(c.id, prompt)}
          />
        </Row>
      )}
    </>
  )
  const failed = Boolean(
    start.error ||
    error ||
    test.error ||
    test.data?.ok === false ||
    (save.error && save.error.name !== 'AbortError'),
  )
  const dirty =
    !!ticket ||
    !!test.data ||
    name !== (c?.name ?? '') ||
    Object.entries(fields).some(([key, value]) => value !== (c?.settings[key] ?? ''))
  useSetupStatus(failed, dirty)
  if (setup) {
    const tested = test.data?.test
    const required = part.settings.filter((f) => f.needed)
    const missing = Array.from({ length: count }, (_, i) =>
      required.some((f) => {
        if (i && !f.each) return false
        const key = f.key + (i ? '.' + (i + 1) : '')
        const earned = selected === undefined ? passed?.settings : passed?.choices[selected]?.settings
        return !fields[key]?.trim() && !saved(c?.settings[key]) && !saved(earned?.[key])
      }),
    ).some(Boolean)
    return (
      <SetupCard
        title={(c ? 'Edit ' : 'Connect ') + part.name}
        description={
          chooseMethod && !showFields && !ticket
            ? 'Sign in to find your server, or enter its address and token.'
            : setup.skip
              ? 'Sign in to fetch subtitles, or connect this account later in Settings.'
              : undefined
        }
        back={setup.back}
        action={tested ? (c ? 'Save connection' : 'Connect') : 'Test connection'}
        next={!showFields ? undefined : tested ? submit : () => test.mutate({ ...body, id: c?.id })}
        pending={test.isPending || save.isPending}
        disabled={tested ? blocked : testBlocked || missing}
        error={save.error}
        alternative={
          setup.skip && (
            <Button variant="ghost" disabled={test.isPending || save.isPending} onClick={setup.skip}>
              Skip
            </Button>
          )
        }
      >
        {signIn}
        {controls}
        {disconnect}
      </SetupCard>
    )
  }
  return (
    <Stack>
      {part.about && !notifier && <Muted>{part.about}</Muted>}
      {signIn}
      <Form
        error={save.error}
        pending={save.isPending}
        action={test.data?.test ? (c ? 'Save connection' : 'Connect') : null}
        disabled={blocked || test.isPending}
        submit={submit}
      >
        {controls}
      </Form>
      {disconnect}
    </Stack>
  )
}
