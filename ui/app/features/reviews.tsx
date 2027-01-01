import { useCallback, useContext, useEffect, useRef, useState, type ComponentProps } from 'react'
import {
  Button,
  Disclosure,
  ErrorNote,
  IconButton,
  InlineConfirmations,
  InlineWarning,
  Modal,
  Muted,
  Notice,
  Row,
  Stack,
  Text,
} from '../design'
import { listenForReviews, type Decision, type Prompt } from '../api/review'
import { ActionRow, Facts } from '../design/inspector'
import { count } from '../format'
import { sources } from './import-review'

// A review belongs to the control that requested it. Closing a panel must
// also cancel a late response or an unanswered review.
export function useReview() {
  const [decision, show] = useState<Decision>()
  const current = useRef<Decision | undefined>(undefined)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      current.current?.settle(false)
      current.current = undefined
    }
  }, [])
  const present = useCallback((next: Decision) => {
    if (!mounted.current || current.current) {
      next.settle(false)
      return
    }
    current.current = next
    show(next)
  }, [])
  function finish(ok: boolean) {
    current.current?.settle(ok)
    current.current = undefined
    show(undefined)
  }
  return { decision, present, finish }
}

// The server computes the effects before the review opens. The button stays
// attached to the same mutation until the person cancels or the save finishes.
export function ReviewButton({
  label,
  detail,
  danger = true,
  variant,
  icon,
  disabled,
  run,
}: Prompt & {
  variant?: 'primary' | 'outline' | 'link' | 'row' | 'ghost'
  icon?: ComponentProps<typeof IconButton>['icon']
  disabled?: boolean
  run: (prompt: Prompt) => Promise<unknown>
}) {
  const inline = useContext(InlineConfirmations)
  const { decision, present, finish } = useReview()
  const trigger = useRef<HTMLButtonElement>(null)
  const restore = useRef(false)
  const [pending, wait] = useState(false)
  const [error, fail] = useState<Error | null>(null)
  useEffect(() => {
    if (!pending && restore.current) {
      restore.current = false
      trigger.current?.focus()
    }
  }, [pending])
  const control = {
    ref: trigger,
    hidden: !!decision,
    disabled,
    busy: pending,
    onClick() {
      wait(true)
      fail(null)
      void run({ label, detail, danger, present: inline ? present : undefined })
        .catch((e: unknown) => fail(e instanceof Error ? e : new Error('Try again.')))
        .finally(() => wait(false))
    },
  }
  return (
    <>
      {variant === 'row' ? (
        <ActionRow {...control} icon={icon}>
          {label}
        </ActionRow>
      ) : icon ? (
        <IconButton {...control} icon={icon} label={label} />
      ) : (
        <Button {...control} variant={variant ?? (danger ? 'danger' : 'outline')}>
          {label}
        </Button>
      )}
      {decision && (
        <InlineWarning label={label} detail={detail}>
          <ReviewContent
            decision={decision}
            inline
            finish={(ok) => {
              restore.current = !ok
              finish(ok)
            }}
          />
        </InlineWarning>
      )}
      <ErrorNote error={error} />
    </>
  )
}

function describe(value: unknown): string {
  if (value == null || value === '') return 'None'
  if (Array.isArray(value)) return value.map(describe).join(', ') || 'None'
  if (typeof value === 'object')
    return Object.entries(value)
      .map(([key, x]) => label(key) + ' ' + describe(x))
      .join(' · ')
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  return String(value)
}
function label(name: string) {
  if (name === 'tv') return 'TV shows'
  if (name === 'id') return 'ID'
  if (name === 'affected_titles') return 'Affected title IDs'
  return name.charAt(0).toUpperCase() + name.slice(1).replaceAll('_', ' ').replaceAll('.', ' / ')
}

function FolderEffect({
  effect,
  changes,
}: {
  effect: Record<string, unknown>
  changes: Decision['report']['changes']
}) {
  const { root, videos, replaced, trust_type } = effect
  const name = root === 'tv' ? 'TV shows' : 'Films'
  const change = changes.find((c) => c.path === root)
  return (
    <Stack gap="xs">
      <Text strong>
        {name}
        {typeof videos === 'number' && ` · ${videos.toLocaleString()} ${videos === 1 ? 'video' : 'videos'}`}
      </Text>
      {change ? (
        <Muted>
          {describe(change.before)} → {describe(change.after)}
        </Muted>
      ) : (
        <Muted>{describe(effect.path)}</Muted>
      )}
      {replaced === true && <Muted>Accept the contents of the replacement disk.</Muted>}
      {trust_type === true && <Muted>Use this folder even if another media type is detected.</Muted>}
    </Stack>
  )
}

function EffectDetails({ details }: { details: Record<string, unknown> }) {
  const fields: [string, string][] = []
  const lists: [string, unknown[]][] = []
  for (const [name, value] of Object.entries(details)) {
    if (Array.isArray(value) && (value.length > 5 || value.some((item) => typeof item === 'object'))) {
      lists.push([label(name), value])
    } else fields.push([label(name), describe(value)])
  }
  return (
    <>
      {!!fields.length && <Facts items={fields} />}
      {lists.map(([title, items]) => (
        <Disclosure key={title} title={title} value={items.length}>
          {items.map((item, i) => (
            <Muted key={i}>{describe(item)}</Muted>
          ))}
        </Disclosure>
      ))}
    </>
  )
}

function MonitoringEffect({ details }: { details: Record<string, unknown> }) {
  const target = details.to
  const mode = target && typeof target === 'object' && 'monitor' in target ? target.monitor : undefined
  const outcome =
    mode === 'none' ? 'Off' : mode === 'new' ? 'New episodes' : mode === 'all' ? 'All' : undefined
  return (
    <Stack gap="sm">
      {details.replaces_import === true && <Notice>This replaces the imported monitoring choices.</Notice>}
      <Disclosure title="Monitoring details" value={outcome}>
        <EffectDetails details={details} />
      </Disclosure>
    </Stack>
  )
}

function ImportEffect({ effect }: { effect: Record<string, unknown> }) {
  const [open, show] = useState(false)
  const app = Object.entries(sources).find(([id]) => id === effect.app)?.[1]
  const size = (key: string) => (Array.isArray(effect[key]) ? effect[key].length : 0)
  const summary = [
    effect.titles
      ? count(Number(effect.titles), app === 'Lidarr' ? 'artist' : app === 'Sonarr' ? 'show' : 'film')
      : '',
    size('links') ? count(size('links'), app === 'Prowlarr' ? 'site' : 'downloader') : '',
    size('paused_destinations') ? count(size('paused_destinations'), 'paused notification') : '',
    effect.history && 'Activity',
    effect.naming && 'File names',
  ].filter(Boolean)
  return (
    <Stack gap="sm">
      <Disclosure title={app || 'Import'} value={summary.join(' · ')} open={open} onOpenChange={show}>
        {open && <EffectDetails details={effect} />}
      </Disclosure>
      {!!effect.local && <Muted>{describe(effect.local)}</Muted>}
      {!!size('held') && <Muted>New downloads paused for {count(size('held'), 'title')}.</Muted>}
      {!!effect.missing_releases && (
        <Muted>
          {count(Number(effect.missing_releases), app === 'Lidarr' ? 'missing album' : 'missing release')}{' '}
          requested.
        </Muted>
      )}
      {!!size('blocks') && <Muted>{count(size('blocks'), 'release')} blocked across all sites.</Muted>}
    </Stack>
  )
}

export function ReviewDialog() {
  const { decision, present, finish } = useReview()
  useEffect(() => listenForReviews(present), [present])
  if (!decision) return null
  const { prompt } = decision
  return (
    <Modal
      title={prompt.label + '?'}
      description={prompt.detail}
      open
      onOpenChange={(open) => {
        if (!open) finish(false)
      }}
    >
      <ReviewContent decision={decision} finish={finish} />
    </Modal>
  )
}

export function ReviewContent({
  decision,
  finish,
  inline = false,
}: {
  decision: Decision
  finish: (ok: boolean) => void
  inline?: boolean
}) {
  const { prompt, report } = decision
  const monitoring = report.effects.find((effect) => effect.kind === 'monitor')
  // The affected request IDs can include the owner. Only asked_by identifies other people.
  const declined =
    Array.isArray(monitoring?.affected_requests) &&
    monitoring.affected_requests.length &&
    Array.isArray(monitoring.asked_by)
      ? monitoring.asked_by
      : []
  const changes = report.changes.filter(
    (c) =>
      !report.effects.some(
        (e) =>
          (e.kind === 'change_folder' && e.root === c.path) ||
          (e.kind === 'close_imports' && c.path === 'setup' && c.after === 'done'),
      ),
  )
  return (
    <Stack>
      {!!declined.length && (
        <Notice>This also declines pending and approved requests from {declined.join(', ')}.</Notice>
      )}
      {changes.map(({ path, before, after }, i) => (
        <Stack gap="xs" key={i}>
          <Text strong>{label(path)}</Text>
          <Muted>
            {describe(before)} → {describe(after)}
          </Muted>
        </Stack>
      ))}
      {report.effects.map(({ kind, said, ...details }, i) =>
        kind === 'change_folder' ? (
          <FolderEffect key={i} effect={details} changes={report.changes} />
        ) : kind === 'import' ? (
          <ImportEffect key={i} effect={details} />
        ) : kind === 'monitor' ? (
          <MonitoringEffect key={i} details={details} />
        ) : kind === 'remove_tag' && Array.isArray(details.affected_titles) ? (
          details.affected_titles.length > 0 && (
            <Disclosure key={i} title="Affected title IDs" value={details.affected_titles.length}>
              <Muted>{describe(details.affected_titles)}</Muted>
            </Disclosure>
          )
        ) : (
          <Stack gap="sm" key={i}>
            <Text strong>{typeof said === 'string' ? said : label(kind)}</Text>
            <EffectDetails details={details} />
          </Stack>
        ),
      )}
      {report.deferred.map((note) => (
        <Muted key={note}>{note}</Muted>
      ))}
      <Row>
        <Button autoFocus={inline} onClick={() => finish(false)}>
          Cancel
        </Button>
        <Button variant={prompt.danger === false ? 'primary' : 'danger'} onClick={() => finish(true)}>
          {prompt.label}
        </Button>
      </Row>
    </Stack>
  )
}
