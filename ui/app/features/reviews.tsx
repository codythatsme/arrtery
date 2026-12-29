import { useEffect, useRef, useState } from 'react'
import { Button, Disclosure, ErrorNote, Modal, Muted, Row, Stack, Text } from '../design'
import { listenForReviews, type Decision, type Prompt } from '../api/review'

// The server computes the effects before the dialog opens. The button stays
// attached to the same mutation until the person cancels or the save finishes.
export function ReviewButton({
  label,
  detail,
  danger = true,
  disabled,
  run,
}: Prompt & {
  disabled?: boolean
  run: (prompt: Prompt) => Promise<unknown>
}) {
  const [pending, wait] = useState(false)
  const [error, fail] = useState<Error | null>(null)
  return (
    <>
      <Button
        disabled={disabled}
        variant={danger ? 'danger' : 'outline'}
        busy={pending}
        onClick={() => {
          wait(true)
          fail(null)
          void run({ label, detail, danger })
            .catch((e: unknown) => fail(e instanceof Error ? e : new Error('Try again.')))
            .finally(() => wait(false))
        }}
      >
        {label}
      </Button>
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

function Detail({ name, value }: { name: string; value: unknown }) {
  if (Array.isArray(value) && value.length > 5)
    return (
      <Disclosure title={label(name) + ' (' + value.length + ')'}>
        {value.map((x, i) => (
          <Muted key={i}>{describe(x)}</Muted>
        ))}
      </Disclosure>
    )
  return (
    <Muted>
      {label(name)} · {describe(value)}
    </Muted>
  )
}

export function ReviewDialog() {
  const [decision, show] = useState<Decision>()
  const current = useRef<Decision | undefined>(undefined)
  useEffect(() => {
    const stop = listenForReviews((next) => {
      if (current.current) {
        next.settle(false)
        return
      }
      current.current = next
      show(next)
    })
    return () => {
      stop()
      current.current?.settle(false)
      current.current = undefined
    }
  }, [])
  if (!decision) return null
  const { prompt, report, settle } = decision
  const changes = report.changes.filter(
    (c) => !report.effects.some((e) => e.kind === 'change_folder' && e.root === c.path),
  )
  const finish = (ok: boolean) => {
    current.current = undefined
    show(undefined)
    settle(ok)
  }
  return (
    <Modal
      title={prompt.label + '?'}
      description={prompt.detail}
      open
      onOpenChange={(open) => {
        if (!open) finish(false)
      }}
    >
      <Stack>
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
          ) : kind === 'remove_tag' && Array.isArray(details.affected_titles) ? (
            details.affected_titles.length > 0 && (
              <Detail key={i} name="affected_titles" value={details.affected_titles} />
            )
          ) : (
            <Stack gap="xs" key={i}>
              <Text strong>{typeof said === 'string' ? said : label(kind)}</Text>
              {Object.entries(details).map(([name, value]) => (
                <Detail key={name} name={name} value={value} />
              ))}
            </Stack>
          ),
        )}
        {report.deferred.map((note) => (
          <Muted key={note}>{note}</Muted>
        ))}
        <Row>
          <Button onClick={() => finish(false)}>Cancel</Button>
          <Button variant={prompt.danger === false ? 'primary' : 'danger'} onClick={() => finish(true)}>
            {prompt.label}
          </Button>
        </Row>
      </Stack>
    </Modal>
  )
}
