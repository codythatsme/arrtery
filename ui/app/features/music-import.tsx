import { useState } from 'react'
import { useRead, useWrite } from '../api/client'
import { Button, ErrorNote, Link, Muted, Notice, Row, Select, Stack, Toggle } from '../design'
import { count } from '../format'
import { ImportSummary, ReadSource, TrackingChoices } from './imports'
import { revise, selectedTitles, type ImportPlan } from './import-review'

// The saved settings are authoritative here. Only onboarding can import downloaders or choose new paths.
export function LidarrLibrary({ folder, back }: { folder: string; back: () => void }) {
  const [plan, change] = useState<ImportPlan>()
  const apply = useWrite('POST setup/import')
  const discard = useWrite('POST setup/import', {}, back, false)
  const dry = useRead('dry-run')
  const enable = useWrite('PUT dry-run')
  if (apply.data?.state === 'applied')
    return (
      <Stack>
        <Notice tone="blue">
          Music imported. Dry run is still on.
          {!!apply.data.conflicts &&
            ' Kept your existing choices for ' + count(apply.data.conflicts, 'item') + '.'}
        </Notice>
        <Row>
          <Link to="/music" onClick={back}>
            Open Music
          </Link>
          <Link to="/settings/$section" params={{ section: 'dry-run' }}>
            Review dry run
          </Link>
          <Button onClick={back}>Done</Button>
        </Row>
      </Stack>
    )
  if (!plan) return <ReadSource app="lidarr" back={back} ready={change} />
  const choice = { ...plan.choice, local: folder }
  const current = { ...plan, choice }
  const waiting = apply.isPending || discard.isPending || enable.isPending
  const hasArtists = selectedTitles(current).length > 0
  const ready = !!choice.root && hasArtists && !waiting
  return (
    <Stack>
      <Muted>
        Import artists and albums only. Existing artist choices, folders and downloaders stay unchanged.
      </Muted>
      {plan.preview.roots.length > 1 && (
        <Select
          label="Original folder"
          value={choice.root}
          options={plan.preview.roots.map((r) => [r, r] as const)}
          onValue={(root) => change(revise(current, { root }))}
        />
      )}
      <ImportSummary plan={current} />
      {!hasArtists ? (
        <Notice>There are no artists to import from this folder.</Notice>
      ) : (
        <Toggle
          label="Import monitoring"
          checked={choice.tracking}
          onChange={(tracking) => change(revise(current, { tracking }))}
        />
      )}
      {choice.tracking && hasArtists && <TrackingChoices plan={current} change={change} />}
      {!dry.data?.only && (
        <Muted>
          Dry run pauses downloads and file changes across arrtery. Turn it on to apply this import safely.
        </Muted>
      )}
      <ErrorNote error={dry.error ?? enable.error ?? apply.error ?? discard.error} />
      <Row>
        {dry.data?.only ? (
          <Button
            variant="primary"
            disabled={!ready}
            busy={apply.isPending}
            onClick={() =>
              apply.mutate(
                { action: 'apply', choices: [choice] },
                {
                  label: 'Import music',
                  danger: false,
                  detail: 'Save these choices and clear the preview. Dry run stays on.',
                },
              )
            }
          >
            Import music
          </Button>
        ) : (
          <Button
            variant="primary"
            disabled={!ready || !dry.data}
            busy={enable.isPending}
            onClick={() => enable.mutate({ only: true })}
          >
            Turn on dry run
          </Button>
        )}
        <Button
          disabled={waiting}
          busy={discard.isPending}
          onClick={() => discard.mutate({ action: 'discard', ticket: choice.ticket })}
        >
          Discard
        </Button>
      </Row>
    </Stack>
  )
}
