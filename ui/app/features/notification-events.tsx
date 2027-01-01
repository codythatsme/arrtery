import type { ChoiceOption } from '../api/schema'
import { ChoiceBox, Disclosure, Muted, Notice, Select, Stack } from '../design'

export const usualEvents =
  'request.pending,request.ready,import.failed,question.raised,connection.problem,folder.problem'

const groups = [
  ['Requests', ['request']],
  ['Downloads and imports', ['download', 'import', 'upgrade']],
  ['Library and scans', ['library', 'file', 'subtitle', 'scan']],
  ['System', ['question', 'connection', 'folder', 'backup']],
] as const

export function NotificationEvents({
  options,
  value,
  change,
}: {
  options: ChoiceOption[]
  value: string
  change: (value: string) => void
}) {
  const selected = new Set(value.split(',').filter(Boolean))
  const requests = ['request.created', 'request.pending']
  const problems = [
    'import.failed',
    'download.failed',
    'scan.failed',
    'backup.failed',
    'connection.problem',
    'folder.problem',
    'question.raised',
  ]
  function replace(ids: string[], add: string) {
    for (const id of ids) selected.delete(id)
    if (add) selected.add(add)
    change([...selected].join(','))
  }
  const presets = [
    [usualEvents, 'Default events'],
    [problems.join(','), 'Problems only'],
    ['request.ready', 'Ready requests only'],
  ] as const
  const current = presets.find(([ids]) => {
    const events = ids.split(',')
    return events.length === selected.size && events.every((id) => selected.has(id))
  })
  return (
    <Stack gap="sm">
      <Disclosure title="Events" value={current?.[1] ?? selected.size + ' selected'}>
        <Select
          label="Event preset"
          options={current ? presets : [['', 'Custom events'], ...presets]}
          value={current?.[0] ?? ''}
          onValue={change}
        />
        <Select
          label="New requests"
          value={requests.find((id) => selected.has(id)) ?? ''}
          options={[
            ['request.pending', 'Only those needing approval'],
            ['request.created', 'All new requests'],
            ['', 'Off'],
          ]}
          onValue={(v) => replace(requests, v)}
        />
        {groups.map(([group, prefixes]) => {
          const choices = options.filter(
            (o) => prefixes.some((p) => o.id.startsWith(p + '.')) && !requests.includes(o.id),
          )
          const count = choices.filter((o) => selected.has(o.id)).length
          return (
            <Disclosure key={group} title={group} value={count ? count + ' selected' : undefined}>
              {choices.map((o) => (
                <ChoiceBox
                  key={o.id}
                  label={o.label}
                  checked={selected.has(o.id)}
                  onChange={(on) => replace([o.id], on ? o.id : '')}
                />
              ))}
            </Disclosure>
          )
        })}
      </Disclosure>
      {!selected.size && <Notice>Choose at least one event.</Notice>}
      <Muted>Messages may include titles and requester names.</Muted>
    </Stack>
  )
}
