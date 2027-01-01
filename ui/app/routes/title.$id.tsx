import { ReviewButton } from '../features/reviews'
import { TitleTags } from '../features/tags'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useRead, useWrite, useDraft, sendWith, useAction } from '../api/client'
import type { TitleDetail, Choice } from '../api/schema'
import {
  Link,
  Button,
  Disclosure,
  Data,
  Page,
  Panel,
  Poster,
  Row,
  Section,
  Stack,
  Text,
  Muted,
  Notice,
  Modal,
  Field,
  Form,
  Toggle,
  Select,
  ErrorNote,
  List,
  Empty,
} from '../design'
import { Actions, Synopsis, TitleOverview, TitleSettings, TitleValue } from '../design/inspector'
import { Activity, ArrowLeft, Folder, Trash2, Archive } from '../design/icons'
import { count, duration, resolution } from '../format'
import { bytes, kindName, StatusTag } from '../features/media'
import { OptionalQuality, splitWords, languageName, sizeNames } from '../features/choices'
import { Video, Matches, Seasons } from '../features/units'
export const Route = createFileRoute('/title/$id')({ component: Title })
function Title() {
  const id = Number(Route.useParams().id)
  const valid = Number.isSafeInteger(id) && id > 0
  const query = useRead('titles/:id', { id }, valid)
  return valid ? (
    <Data query={query}>{(t) => <Details key={id} t={t} />}</Data>
  ) : (
    <Empty title="Invalid title number" />
  )
}
function Details({ t }: { t: TitleDetail }) {
  const navigate = useNavigate(),
    id = t.id
  const only = useRead('state').data?.dry_run
  const plan = useRead('cleanup').data?.libraries.find((p) => p.root === (t.kind === 'film' ? 'films' : 'tv'))
  const remove = useAction(
    (files: 'keep' | 'bin' | 'delete', prompt) =>
      sendWith(prompt, 'DELETE titles/:id', undefined, {
        id,
        files,
        ...(files === 'bin' && plan ? { revision: plan.revision } : {}),
      }),
    () => void navigate({ to: '/library' }),
  )
  const unmatch = useWrite('POST titles/:id/not-it', { id }, () => void navigate({ to: '/recognition' }))
  return (
    <Page
      title={t.title}
      subtitle={[kindName(t.kind), t.year, t.minutes && duration(t.minutes), t.bytes && bytes(t.bytes)]
        .filter(Boolean)
        .join(' · ')}
      actions={
        <Row>
          <Button asChild variant="link">
            <Link to="/library">
              <ArrowLeft aria-hidden /> View library
            </Link>
          </Button>
          <Button asChild variant="link">
            <Link to="/activity" search={{ title: t.id }}>
              <Activity aria-hidden /> View activity
            </Link>
          </Button>
        </Row>
      }
    >
      <TitleOverview>
        <Poster item={t} />
        <Stack gap="sm">
          {t.kind === 'film' ? (
            t.status === 'suspect' && t.said ? (
              <Notice>{t.said}</Notice>
            ) : (
              <Row>
                <StatusTag status={t.status} />
                {t.said && <Muted>{t.said}</Muted>}
              </Row>
            )
          ) : t.status === 'suspect' ? (
            <Notice>Some episode files are unavailable. Check the affected episodes below.</Notice>
          ) : (
            !t.seasons.length && <Muted>No episodes yet</Muted>
          )}
          <Synopsis text={t.about} />
          {!!t.asked_by.length && <Muted>Requested by {t.asked_by.join(', ')}</Muted>}
          {t.quality.hold && <Notice>{t.quality.hold}</Notice>}
          {!!t.pending_imports.length &&
            (t.kind === 'film' ? (
              <Notice>Waiting for a release date. Arrtery checks the catalogue automatically.</Notice>
            ) : (
              <Disclosure title={count(t.pending_imports.length, 'imported episode') + ' awaiting a match'}>
                <Stack gap="sm">
                  <Muted>
                    Arrtery checks again when the catalogue updates. These Sonarr episodes stay on hold until
                    the episode and air date are confirmed.
                  </Muted>
                  {t.pending_imports.map(({ label, day, reason }, i) => (
                    <Text key={i}>{[label, day, reason].filter(Boolean).join(' · ')}</Text>
                  ))}
                </Stack>
              </Disclosure>
            ))}
        </Stack>
        <TitleSettings>
          <Monitoring t={t} />
          <Preferences t={t} />
          <TitleTags title={t} />
        </TitleSettings>
      </TitleOverview>
      <Matches t={t} />
      {t.unit && (
        <Panel>
          <Section title="Film">
            <Video t={t} u={t.unit} />
          </Section>
        </Panel>
      )}
      <Seasons t={t} />
      {!!t.folders.length && (
        <Section title="Folders">
          <List>
            {t.folders.map((f) => (
              <Row key={f.path} spread>
                <Stack gap="xs">
                  <Text>{f.path}</Text>
                  <Muted>{count(f.videos, 'video')}</Muted>
                </Stack>
                <ReviewButton
                  label="Change match"
                  variant="link"
                  danger={false}
                  detail="Remove this folder from the title and choose the correct match in Recognition."
                  run={(prompt) => unmatch.mutateAsync({ path: f.path }, prompt)}
                />
              </Row>
            ))}
          </List>
        </Section>
      )}
      <Disclosure title="Remove title">
        {only && <Muted>Dry run keeps videos on disk. Turn it off to move or delete them.</Muted>}
        <Actions>
          <ReviewButton
            variant="row"
            icon={Folder}
            label="Remove from library"
            detail={`Remove “${t.title}” from your library and stop monitoring it. Keep its files on disk.`}
            run={(prompt) => remove.mutateAsync('keep', prompt)}
          />
          <ReviewButton
            variant="row"
            icon={Archive}
            label="Move videos to bin"
            key={plan && plan.path + plan.revision}
            disabled={!!only || !plan}
            detail={
              plan
                ? `Remove “${t.title}” from your library and move its videos to ` +
                  plan.path +
                  '/.arrtery-removed. Separate subtitle files stay in place. ' +
                  (plan.purge
                    ? 'Permanent deletion after ' + count(plan.days, 'day') + ' cannot be undone.'
                    : 'Videos stay in the bin indefinitely.')
                : ''
            }
            run={(prompt) => remove.mutateAsync('bin', prompt)}
          />
          <ReviewButton
            variant="row"
            icon={Trash2}
            label="Delete videos permanently"
            disabled={!!only}
            detail={`Remove “${t.title}” from your library and permanently delete its videos, including scanned copies. This skips the bin and can’t be undone. Separate subtitle files stay in place.`}
            run={(prompt) => remove.mutateAsync('delete', prompt)}
          />
        </Actions>
      </Disclosure>
    </Page>
  )
}

function Monitoring({ t }: { t: TitleDetail }) {
  const save = useWrite('POST titles/:id/monitor', { id: t.id })
  const all =
    t.monitor === 'all' &&
    !t.seasons.some((s) => s.number !== 0 && s.units.some((u) => u.listed && !u.monitored))
  const mode = all ? 'all' : t.monitor === 'none' || t.monitor === 'new' ? t.monitor : 'selected'
  function change(monitor: 'all' | 'new' | 'none' | 'selected') {
    if (monitor === 'selected') return
    save.mutate(
      { monitor },
      monitor === 'none'
        ? {
            label: 'Stop monitoring',
            detail: `Stop searching for “${t.title}”. Files stay in your library. Downloads in progress may still finish.`,
            danger: false,
          }
        : undefined,
    )
  }
  return (
    <>
      {t.kind === 'show' ? (
        <Select
          label="Monitoring"
          value={mode}
          onValue={change}
          disabled={save.isPending}
          options={[
            ...(mode === 'selected' ? [['selected', 'Selected episodes'] as const] : []),
            ['all', 'All episodes'],
            ['new', 'New episodes'],
            ['none', 'Off'],
          ]}
        />
      ) : (
        <Toggle
          label="Monitor film"
          checked={t.monitor !== 'none'}
          disabled={save.isPending}
          onChange={(on) => change(on ? 'all' : 'none')}
        />
      )}
      {t.kind === 'film' && t.status === 'not_out' && (
        <Button
          variant="link"
          disabled={save.isPending}
          onClick={() => save.mutate({ monitor: 'all', early: true })}
        >
          Search before release
        </Button>
      )}
      <ErrorNote error={save.error} />
    </>
  )
}
function Preferences({ t }: { t: TitleDetail }) {
  const [open, show] = useState(false),
    [subs, showSubs] = useState(false)
  const languages = t.languages.subtitles.map(languageName)
  const summary =
    languages.length > 2
      ? languages[0] + ' + ' + (languages.length - 1) + ' more'
      : languages.join(', ') || 'None'
  return (
    <>
      <Modal
        title="Video quality"
        open={open}
        onOpenChange={show}
        trigger={
          <TitleValue
            label="Quality"
            aria-label="Change quality"
            value={resolution(t.quality.resolution) + ' · ' + sizeNames[t.quality.size]}
          />
        }
      >
        <EditQuality t={t} done={() => show(false)} />
      </Modal>
      <Modal
        title="Subtitle languages"
        open={subs}
        onOpenChange={showSubs}
        trigger={<TitleValue label="Subtitles" aria-label="Change subtitle languages" value={summary} />}
      >
        <EditLanguages t={t} done={() => showSubs(false)} />
      </Modal>
    </>
  )
}

type PreferenceEditor = { t: TitleDetail; done: () => void }
function EditQuality({ t, done }: PreferenceEditor) {
  const [choice, choose] = useState<Choice | null>(t.quality.own ? t.quality : null)
  const quality = useDraft(t, 'PUT titles/:id/quality', { id: t.id }, done)
  return (
    <Form pending={quality.isPending} error={quality.error} submit={() => quality.mutate({ own: choice })}>
      {t.quality.upgrade_until && <Text>Upgrade until · {t.quality.upgrade_until}</Text>}
      {t.quality.excluded_format && <Text>Excluded releases · {t.quality.excluded_format}</Text>}
      <OptionalQuality kind={t.kind} value={choice} onChange={choose} />
      {(t.quality.hold || !!t.quality.allowed.length) && (
        <Notice>Saving replaces imported quality rules.</Notice>
      )}
    </Form>
  )
}
function EditLanguages({ t, done }: PreferenceEditor) {
  const [own, setOwn] = useState(t.languages.own),
    [languages, set] = useState(t.languages.subtitles.join(', '))
  const captions = useDraft(t, 'PUT titles/:id/languages', { id: t.id }, done)
  return (
    <Form
      pending={captions.isPending}
      error={captions.error}
      submit={() => captions.mutate({ own: own ? splitWords(languages) : null })}
    >
      <Toggle label="Custom subtitle languages" checked={own} onChange={setOwn} />
      {own && (
        <Field
          label="Language codes"
          value={languages}
          onValue={set}
          hint="Separate codes with commas. Leave blank for no subtitles."
        />
      )}
    </Form>
  )
}
