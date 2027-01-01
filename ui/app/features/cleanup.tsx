import { Facts } from '../design/inspector'
import { count } from '../format'
import type { Prompt } from '../api/review'
import { ReviewButton } from './reviews'
import { useState } from 'react'
import { useRead, useWrite } from '../api/client'
import type { CleanupPlan } from '../api/schema'
import {
  Button,
  Data,
  Disclosure,
  ErrorNote,
  Field,
  Muted,
  Notice,
  Panel,
  Row,
  Section,
  Stack,
  Text,
  Toggle,
} from '../design'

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
          <Disclosure title="How to restore a video">
            <Text>
              Move the video out of .arrtery-removed, remove the number and double dash from its name, then
              rescan the library.
            </Text>
            <Muted>
              Backups exclude videos. Subtitles and downloader files stay in place. Hard links keep using
              space until the last copy is removed.
            </Muted>
          </Disclosure>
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
  const period = Number(days)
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
  const periodField = (
    <Field
      label="Days to keep videos"
      type="number"
      value={days}
      onValue={set}
      min="1"
      max="3650"
      aria-invalid={invalid}
      hint={
        invalid
          ? 'Enter a whole number from 1 to 3650.'
          : purge
            ? 'Includes videos you move to the bin manually. Deletion is permanent.'
            : 'Automatic deletion is off.'
      }
    />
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
          label="Move replaced videos to bin"
          checked={recycle}
          disabled={only && !p.recycle}
          hint={recycle ? 'Scanned videos stay in place.' : undefined}
          onChange={move}
        />
        <Toggle
          label="Permanently delete new bin entries"
          checked={purge}
          disabled={only && !p.purge}
          onChange={expire}
        />
        {purge || invalid ? (
          periodField
        ) : (
          <Disclosure title="Retention period" value={count(period, 'day')}>
            {periodField}
          </Disclosure>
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
