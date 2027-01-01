import { ConnectClient } from './connect-client'
import { ReviewButton } from './reviews'
import { useCallback, useEffect, useState } from 'react'
import { useRead, useWrite, useAction, sendWith } from '../api/client'
import type { Requester } from '../api/schema'
import {
  Avatar,
  Button,
  Section,
  Stack,
  Row,
  Text,
  Muted,
  Notice,
  Data,
  Form,
  Field,
  Toggle,
  ErrorNote,
  List,
  Select,
  Modal,
  Meter,
} from '../design'
import { Actions, Facts, Inspector, ItemHeading } from '../design/inspector'
import { KeyRound } from '../design/icons'
import { Credit, External } from '../design/layout'
import { AppearanceSettings } from './appearance'
import { count } from '../format'
import { date } from './media'

export function Password() {
  const [password, set] = useState(''),
    [replacement, change] = useState(''),
    [end, toggle] = useState(false)
  const save = useWrite('PUT owner', {}, () => {
    set('')
    change('')
  })
  return (
    <Form
      pending={save.isPending}
      error={save.error}
      action="Change password"
      submit={() => save.mutate({ password, new: replacement, end_keys: end })}
    >
      <Notice>Changing the password signs out all other devices.</Notice>
      <Field
        type="password"
        label="Current password"
        autoComplete="current-password"
        required
        value={password}
        onValue={set}
      />
      <Field
        type="password"
        label="New password"
        minLength={8}
        hint="Use at least 8 characters."
        autoComplete="new-password"
        required
        value={replacement}
        onValue={change}
      />
      <Toggle label="Permanently revoke all API keys" checked={end} onChange={toggle} />
      {save.data && <Notice tone="success">Password changed. {save.data.keys} keys remain active.</Notice>}
    </Form>
  )
}
export function Keys() {
  const state = useRead('state')
  const q = useRead('keys')
  const [client, setClient] = useState<number>()
  const connected = useCallback(
    (id: number) => {
      setClient(id)
      void q.refetch()
    },
    [q.refetch],
  )
  const [name, set] = useState(''),
    [readOnly, toggle] = useState(true)
  const make = useWrite('POST keys', {}, () => set(''))
  const remove = useAction((id: number, prompt) => sendWith(prompt, 'DELETE keys/:id', undefined, { id }))
  return (
    <Stack gap="lg">
      {state.data?.access === 'owner' && (
        <ConnectClient key={String(state.data.music)} music={state.data.music} connected={connected} />
      )}
      <Form
        pending={make.isPending}
        error={make.error}
        action="Create key"
        submit={() => make.mutate({ name, read_only: readOnly })}
      >
        <Field label="Key name" value={name} required onValue={set} />
        <Toggle label="Read only" checked={readOnly} onChange={toggle} />
        {!readOnly && <Notice>This key can change settings and delete files.</Notice>}
      </Form>
      {make.data && (
        <Modal
          title="Save your key"
          description="This key appears only once. Store it somewhere safe."
          open
          onOpenChange={() => make.reset()}
        >
          <Field label="API key" readOnly value={make.data.key} onFocus={(e) => e.target.select()} />
          <Button onClick={() => make.reset()}>Done</Button>
        </Modal>
      )}
      <Data query={q}>
        {(d) => (
          <List>
            {d.keys.toReversed().map((k) => (
              <Inspector
                key={k.id}
                open={client === k.id}
                summary={
                  <ItemHeading
                    name={k.name}
                    detail={
                      k.music_only ? 'Music only · #' + k.id : k.read_only ? 'Read only' : 'Full access'
                    }
                    status={k.used ? 'Used ' + date(k.used) : 'Never used'}
                  />
                }
              >
                {client === k.id && (
                  <Notice tone="success">{k.name} connected. Revoke this key to disconnect it.</Notice>
                )}
                <Facts items={[['Created', date(k.made)]]} />
                <Actions>
                  <ReviewButton
                    label="Revoke key"
                    variant="row"
                    icon={KeyRound}
                    detail={'Apps using “' + k.name + '” will permanently lose access.'}
                    run={(prompt) => remove.mutateAsync(k.id, prompt)}
                  />
                </Actions>
              </Inspector>
            ))}
          </List>
        )}
      </Data>
    </Stack>
  )
}
export function People() {
  const q = useRead('requesters')
  return (
    <Data query={q}>
      {(d) =>
        d.requesters.length ? (
          <List>
            {d.requesters.map((p) => (
              <Person key={p.id} p={p} people={d.requesters} />
            ))}
          </List>
        ) : (
          <Muted>No requests yet</Muted>
        )
      }
    </Data>
  )
}
function Person({ p, people }: { p: Requester; people: Requester[] }) {
  const [other, set] = useState('')
  const save = useWrite('PUT requesters/:id', { id: p.id })
  const requireApproval = useWrite('PUT requesters/:id', { id: p.id })
  const pending = save.isPending || requireApproval.isPending
  return (
    <Inspector
      summary={
        <ItemHeading
          art={<Avatar name={p.name} />}
          name={p.name}
          detail={p.through + ' · ' + count(p.asked, 'request')}
          status={p.approve === 'ask' ? 'Approval required' : 'Auto-approved'}
        />
      }
    >
      <Row>
        {p.approve === 'ask' ? (
          <ReviewButton
            label="Always approve"
            disabled={pending}
            danger={false}
            detail={'Approve pending and future requests from ' + p.name + ' automatically.'}
            run={(prompt) => save.mutateAsync({ approve: 'always' }, prompt)}
          />
        ) : (
          <Button
            busy={requireApproval.isPending}
            disabled={save.isPending}
            onClick={() => requireApproval.mutate({ approve: 'ask' })}
          >
            Require approval
          </Button>
        )}
      </Row>
      {people.length > 1 && (
        <>
          <Select
            label="Merge with"
            options={[
              ['', 'Choose a person'],
              ...people
                .filter((x) => x.id !== p.id)
                .map((x) => [String(x.id), x.name + ' · ' + x.through] as const),
            ]}
            value={other}
            disabled={pending}
            onValue={set}
          />
          {other && (
            <Row>
              <ReviewButton
                label="Merge people"
                disabled={pending}
                detail="Combine both histories and remove this entry. This cannot be undone."
                run={(prompt) => save.mutateAsync({ same_as: Number(other) }, prompt)}
              />
            </Row>
          )}
        </>
      )}
      <ErrorNote error={requireApproval.error} />
    </Inspector>
  )
}
export function About() {
  const state = useRead('state'),
    q = useRead('updates'),
    parts = useRead('parts')
  const tell = useWrite('PUT updates'),
    update = useWrite('POST updates')
  const build = state.data?.build
  const [initialVersion] = useState(state.data?.version)
  const active = !!q.data?.progress || update.isSuccess
  const runningVersion = q.data?.version
  useEffect(() => {
    if (initialVersion && runningVersion && runningVersion !== initialVersion) location.reload()
  }, [initialVersion, runningVersion])
  useEffect(() => {
    if (!active) return
    const timer = setInterval(async () => {
      const result = await q.refetch()
      if (result.data?.failed) update.reset()
    }, 3000)
    return () => clearInterval(timer)
  }, [active, q.refetch, update.reset])
  return (
    <Stack gap="lg">
      <Section title={'arrtery ' + (state.data?.version ?? '')}>
        {build && (
          <Stack gap="xs">
            <Text>{build.system}</Text>
            <Muted>{build.parts}</Muted>
            {build.commit && (
              <Muted>
                {build.commit.slice(0, 12)} · {date(build.made)}
              </Muted>
            )}
          </Stack>
        )}
        <External href="/licences.txt">Open licences</External>
      </Section>
      <AppearanceSettings />
      <Data query={q}>
        {(d) => (
          <Section title="Updates">
            <Toggle
              label="Check for updates daily"
              hint="Check GitHub for new versions. You choose when to install them."
              checked={d.tell}
              disabled={tell.isPending}
              onChange={(v) => tell.mutate({ tell: v })}
            />
            <ErrorNote error={tell.error} />
            {d.failed && <Notice tone="danger">{d.failed.said}</Notice>}
            {d.problem && <Notice>{d.problem.said}</Notice>}
            {d.progress ? (
              <Stack>
                <Text>
                  {
                    {
                      downloading: 'Downloading',
                      checking: 'Checking files',
                      waiting: 'Waiting',
                      restarting: 'Restarting',
                    }[d.progress.step]
                  }
                  {d.progress.files != null && ' · ' + count(d.progress.files, 'file')}
                </Text>
                {d.progress.percent != null && (
                  <Meter label="Update progress" value={d.progress.percent} max={100} />
                )}
              </Stack>
            ) : d.newest ? (
              <Row>
                <External href={d.newest.link}>Version {d.newest.version}</External>
                {d.can_update ? (
                  <ReviewButton
                    label="Install update"
                    danger={false}
                    detail="arrtery will restart after installation."
                    run={(prompt) => update.mutateAsync({ version: d.newest!.version }, prompt)}
                  />
                ) : (
                  <Text>{d.how}</Text>
                )}
              </Row>
            ) : (
              <Muted>{d.looked ? 'Last checked ' + date(d.looked) : d.how}</Muted>
            )}
          </Section>
        )}
      </Data>
      <Section title="Credits">
        {parts.data?.parts.map(
          (p) =>
            p.credit && (
              <Credit key={p.id} provider={p.id} href={p.credit.link}>
                {p.credit.said}
              </Credit>
            ),
        )}
      </Section>
    </Stack>
  )
}
