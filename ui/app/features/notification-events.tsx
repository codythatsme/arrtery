import type { ChoiceOption } from '../api/schema'
import { Button, ChoiceBox, Disclosure, Muted, Notice, Row, Select, Stack, Text } from '../design'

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
  return (
    <Stack gap="sm">
      <Text strong>Send notifications for</Text>
      <Row>
        <Button size="sm" onClick={() => change(usualEvents)}>
          Use defaults
        </Button>
        <Button size="sm" onClick={() => change(problems.join(','))}>
          Problems only
        </Button>
        <Button size="sm" onClick={() => change('request.ready')}>
          Ready only
        </Button>
      </Row>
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
          <Disclosure key={group} title={group + ' · ' + count + ' selected'}>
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
      {!selected.size && <Notice>Choose at least one event.</Notice>}
      <Muted>
        Arrtery groups events after 90 seconds of quiet. Messages can include titles and requester names.
      </Muted>
    </Stack>
  )
}
