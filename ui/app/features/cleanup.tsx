import { Facts } from '../design/inspector'
import { count } from '../format'
import type { Prompt } from '../api/review'
import { ReviewButton } from './reviews'
import { useState } from 'react'
import { useRead, useWrite } from '../api/client'
import type { CleanupPlan } from '../api/schema'
import { Button, Data, ErrorNote, Field, Muted, Notice, Panel, Row, Section, Stack, Toggle } from '../design'

export function CleanupSettings() {
  const q = useRead('cleanup')
  const only = useRead('state').data?.dry_run
  return (
    <Data query={q}>
      {({ libraries }) => (
        <Stack gap="lg">
          {only && <Notice>Turn off dry run to enable cleanup.</Notice>}
          {!libraries.length && <Notice>Choose a library folder first.</Notice>}
          {libraries.map((p) => (
            <Panel key={p.root + p.path + p.revision}>
              <LibraryPlan plan={p} only={!!only} />
            </Panel>
          ))}
        </Stack>
      )}
    </Data>
  )
}

function LibraryPlan({ plan: p, only }: { plan: CleanupPlan; only: boolean }) {
  const [recycle, move] = useState(p.recycle)
  const [purge, expire] = useState(p.purge)
  const [days, set] = useState(String(p.days))
  const save = useWrite('PUT cleanup')
  const library = p.root === 'tv' ? 'TV shows' : 'Films'
  const period = purge ? Number(days) : p.days
  const invalid = !Number.isInteger(period) || period < 1 || period > 3650
  const review = (recycle && !p.recycle) || (purge && (!p.purge || period !== p.days))
  const changed = recycle !== p.recycle || purge !== p.purge || period !== p.days
  const submit = (prompt: Prompt) =>
    save.mutateAsync(
      {
        root: p.root,
        path: p.path,
        revision: p.revision,
        recycle,
        purge,
        days: period,
        reviewed: review,
      },
      prompt,
    )
  const action = 'Save ' + (p.root === 'tv' ? 'TV settings' : 'film settings')
  return (
    <Section title={library}>
      <Stack>
        <Muted>{p.path}/.arrtery-removed</Muted>
        {(p.retained > 0 || p.scheduled > 0 || p.pending > 0) && (
          <Facts
            items={[
              p.retained > 0 && ['In the bin', count(p.retained, 'video')],
              p.scheduled > 0 && ['Scheduled for deletion', count(p.scheduled, 'video')],
              p.pending > 0 && ['Pending', count(p.pending, 'video')],
            ]}
          />
        )}
        {p.problem && <Notice>{p.problem}</Notice>}
        <Toggle
          label="Move replaced videos to the bin"
          checked={recycle}
          disabled={only && !p.recycle}
          hint="Only applies to videos arrtery downloaded. When off, the old copy stays in the library."
          onChange={move}
        />
        <Toggle
          label="Permanently delete binned videos after a delay"
          hint={
            purge
              ? 'Applies to future bin entries, including videos you move manually.'
              : 'New bin entries are kept indefinitely, including videos you move manually.'
          }
          checked={purge}
          disabled={only && !p.purge}
          onChange={expire}
        />
        {purge && (
          <Field
            label="Days to keep videos in the bin"
            type="number"
            value={days}
            onValue={set}
            min="1"
            max="3650"
            aria-invalid={invalid}
            hint={
              invalid
                ? 'Enter a whole number from 1 to 3650.'
                : 'Deletion is permanent once this period ends.'
            }
          />
        )}
        {changed && (p.scheduled > 0 || p.pending > 0) && (
          <Notice>Saving cancels pending moves and deletion dates. Binned videos stay.</Notice>
        )}
        {changed && (
          <Row>
            {review ? (
              <ReviewButton
                label={action}
                variant="primary"
                disabled={invalid || only || save.isPending}
                detail={[
                  'Library folder “' + p.path + '”.',
                  recycle
                    ? 'Move replaced arrtery videos to .arrtery-removed.'
                    : 'Keep earlier copies in the library.',
                  purge
                    ? 'Permanently delete new bin entries after ' +
                      days +
                      (period === 1 ? ' day.' : ' days.') +
                      ' This includes manual moves. Recover videos before then. Deletion cannot be undone.'
                    : 'Keep binned videos indefinitely.',
                ].join(' ')}
                run={submit}
              />
            ) : (
              <Button
                variant="primary"
                disabled={invalid}
                busy={save.isPending}
                onClick={() =>
                  save.mutate({
                    root: p.root,
                    path: p.path,
                    revision: p.revision,
                    recycle,
                    purge,
                    days: period,
                    reviewed: false,
                  })
                }
              >
                {action}
              </Button>
            )}
          </Row>
        )}
        {!review && <ErrorNote error={save.error} />}
      </Stack>
    </Section>
  )
}
