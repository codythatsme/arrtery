import type { Prompt } from '../api/review'
import { ReviewButton } from './reviews'
import { useState } from 'react'
import { useRead, useWrite } from '../api/client'
import type { CleanupPlan } from '../api/schema'
import { Button, Data, ErrorNote, Field, Muted, Notice, Row, Section, Stack, Toggle } from '../design'

export function CleanupSettings() {
  const q = useRead('cleanup')
  const only = useRead('state').data?.dry_run
  return (
    <Data query={q}>
      {({ libraries }) => (
        <Stack>
          <Muted>
            Each library has its own bin. To recover a video, move it back from .arrtery-removed, remove the
            number and double dash from its name, then rescan. Database backups don’t contain videos.
          </Muted>
          {only && <Notice>Dry run pauses cleanup. Turn it off before enabling either option.</Notice>}
          {!libraries.length && <Notice>Choose a library folder first.</Notice>}
          {libraries.map((p) => (
            <LibraryPlan key={p.root + p.path + p.revision} plan={p} only={!!only} />
          ))}
          <Muted>
            Cleanup leaves subtitles and other hard links in place. Downloaders manage their own files. Space
            stays in use until the last link is gone.
          </Muted>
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
  const action = 'Save ' + (p.root === 'tv' ? 'TV settings' : 'film settings')
  return (
    <Section title={library}>
      <Stack>
        <Muted>
          {p.path}/.arrtery-removed · {p.retained} recorded in bin · {p.scheduled} scheduled for deletion ·{' '}
          {p.pending} pending
        </Muted>
        {p.problem && <Notice>{p.problem}</Notice>}
        <Toggle
          label="Move replaced videos to bin"
          checked={recycle}
          disabled={only && !p.recycle}
          onChange={move}
        />
        <Muted>
          Only videos filed by arrtery can move after an upgrade or a replacement you choose. Scanned copies
          stay.
        </Muted>
        <Toggle
          label="Permanently delete new bin entries"
          checked={purge}
          disabled={only && !p.purge}
          onChange={expire}
        />
        <Field
          label="Days to keep videos"
          value={days}
          onValue={set}
          type="number"
          min="1"
          max="3650"
          hint={
            invalid
              ? 'Enter a whole number from 1 to 3650.'
              : purge
                ? 'Permanent deletion applies to future moves, including videos you send to the bin.'
                : 'Automatic deletion is off. Videos stay until you remove them.'
          }
        />
        {changed && (p.scheduled > 0 || p.pending > 0) && (
          <Notice>
            Saving cancels pending moves and existing deletion dates. Files already in the bin stay there.
          </Notice>
        )}
        <Row>
          {review ? (
            <ReviewButton
              label={action}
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
              disabled={!changed || invalid}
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
        {!review && <ErrorNote error={save.error} />}
      </Stack>
    </Section>
  )
}
