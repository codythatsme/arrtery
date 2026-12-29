import { useState } from 'react'
import { ReviewButton } from './reviews'
import { Step, type ServerState } from '../api/schema'
import { useWrite } from '../api/client'
import {
  Stack,
  Section,
  Meter,
  Text,
  Button,
  Row,
  Panel,
  ErrorNote,
  Notice,
  Disclosure,
  Modal,
} from '../design'
import { Connections } from './connections'
import { FoldersForm, LanguageForm, QualityForm } from './preferences'
import { DryRun } from './settings'
import { Imports } from './imports'

function FolderSetup({ next }: { next: () => void }) {
  const [importing, setImporting] = useState(false)
  return (
    <>
      <Panel>
        <Disclosure title="Import from Sonarr, Radarr or Prowlarr" onOpenChange={setImporting}>
          <Imports />
        </Disclosure>
      </Panel>
      <Panel>
        <FoldersForm next={next} secondary={importing} />
      </Panel>
      <Disclosure title="Film and TV catalogues">
        <Connections role="catalogue" />
      </Disclosure>
    </>
  )
}

export function Setup({ state }: { state: ServerState }) {
  const step = state.setup,
    steps = Step.options,
    index = steps.indexOf(step)
  const advance = useWrite('POST setup/step')
  const go = (at: Step) => advance.mutate({ at })
  const next = () => go(steps[index + 1] ?? 'done')
  const back = steps[index - 1]
  const connect = step === 'media_server' || step === 'source' || step === 'downloader'
  const title = step === 'folders' ? 'Library folders' : step === 'quality' ? 'Video quality' : 'Subtitles'
  return (
    <Stack key={step}>
      <Row spread>
        <Text>Step {index + 1} of 7</Text>
        <Modal title="Dry run" trigger={<Button size="sm">Dry run</Button>}>
          <DryRun />
        </Modal>
      </Row>
      <Meter label="Setup progress" value={index + 1} max={7} />
      {state.dry_run && <Notice>Dry run is on. Files and downloads will stay unchanged.</Notice>}
      {connect ? (
        <Connections role={step} />
      ) : (
        <Section title={title}>
          {step === 'folders' && <FolderSetup next={next} />}
          {step === 'quality' && (
            <Panel>
              <QualityForm next={next} />
            </Panel>
          )}
          {step === 'subtitles' && (
            <>
              <Connections role="subtitles" />
              <Panel>
                <LanguageForm next={next} />
              </Panel>
            </>
          )}
        </Section>
      )}
      <ErrorNote error={advance.error} />
      <Row spread>
        {back && back !== 'owner' && <Button onClick={() => go(back)}>Back</Button>}
        {connect ? (
          <Button variant="primary" busy={advance.isPending} onClick={next}>
            Continue
          </Button>
        ) : step === 'subtitles' ? (
          <ReviewButton
            danger={false}
            label="Finish without changes"
            detail="This ends setup. Imports are only available during setup."
            run={(prompt) => advance.mutateAsync({ at: 'done' }, prompt)}
          />
        ) : (
          <Button onClick={next}>Skip for now</Button>
        )}
      </Row>
    </Stack>
  )
}
