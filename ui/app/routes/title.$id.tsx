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
  Grid,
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
  ErrorNote,
  List,
  Empty,
} from '../design'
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
  const monitoringAll =
    t.monitor === 'all' &&
    !t.seasons.some((s) => s.number !== 0 && s.units.some((u) => u.listed && !u.monitored))
  const monitor = useWrite('POST titles/:id/monitor', { id })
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
          <Button asChild>
            <Link to="/activity" search={{ title: t.id }}>
              View activity
            </Link>
          </Button>
          <Button asChild>
            <Link to="/library">View library</Link>
          </Button>
        </Row>
      }
    >
      <Grid kind="detail">
        <Poster item={t} />
        <Stack>
          {t.kind === 'show' && (t.status === 'suspect' || t.status === 'here') && t.said ? (
            t.status === 'suspect' ? (
              <Notice>{t.said}</Notice>
            ) : (
              <Text strong>{t.said}</Text>
            )
          ) : (
            <Row>
              <StatusTag status={t.status} />
              {t.said && <Muted>{t.said}</Muted>}
            </Row>
          )}
          {t.about && <Text>{t.about}</Text>}
          <TitleTags title={t} />
          <Muted>
            {resolution(t.quality.resolution)} · {sizeNames[t.quality.size]} ·{' '}
            {t.languages.subtitles.length
              ? t.languages.subtitles.map(languageName).join(', ') + ' subtitles'
              : 'No subtitles'}
          </Muted>
          {t.quality.hold && <Notice>{t.quality.hold}</Notice>}
          {!!t.quality.allowed.length && (
            <Text>Allowed resolutions · {t.quality.allowed.map(resolution).join(', ')}</Text>
          )}
          {!!t.asked_by.length && <Text>Requested by {t.asked_by.join(', ')}</Text>}
          <Text strong>
            {t.monitor === 'none'
              ? 'Monitoring off'
              : t.kind === 'film'
                ? 'Monitoring on'
                : monitoringAll
                  ? 'Monitoring all episodes'
                  : t.monitor === 'new'
                    ? 'Monitoring new episodes'
                    : 'Monitoring selected episodes'}
          </Text>
          <Row>
            {!monitoringAll && (
              <Button
                variant="primary"
                busy={monitor.isPending}
                onClick={() => monitor.mutate({ monitor: 'all' })}
              >
                {t.kind === 'film' ? 'Monitor film' : 'Monitor all episodes'}
              </Button>
            )}
            {t.kind === 'show' && t.monitor !== 'new' && (
              <Button onClick={() => monitor.mutate({ monitor: 'new' })}>Monitor new episodes</Button>
            )}
            {t.status === 'not_out' && t.kind === 'film' && (
              <Button onClick={() => monitor.mutate({ monitor: 'all', early: true })}>
                Search before release
              </Button>
            )}
            {t.monitor !== 'none' && (
              <ReviewButton
                label="Stop monitoring"
                danger={false}
                detail={`Stop searching for “${t.title}”. Files stay in your library. Downloads in progress may still finish.`}
                run={(prompt) => monitor.mutateAsync({ monitor: 'none' }, prompt)}
              />
            )}
          </Row>
          <ErrorNote error={monitor.error} />
          <Preferences t={t} />
        </Stack>
      </Grid>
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
                <Muted>
                  {f.path} · {count(f.videos, 'video')}
                </Muted>
                <ReviewButton
                  label="Change match"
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
        <Row>
          <ReviewButton
            variant="outline"
            label="Remove from library"
            detail={`Remove “${t.title}” from your library and stop monitoring it. Keep its files on disk.`}
            run={(prompt) => remove.mutateAsync('keep', prompt)}
          />
          <ReviewButton
            variant="outline"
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
            label="Delete videos permanently"
            disabled={!!only}
            detail={`Remove “${t.title}” from your library and permanently delete its videos, including scanned copies. This skips the bin and can’t be undone. Separate subtitle files stay in place.`}
            run={(prompt) => remove.mutateAsync('delete', prompt)}
          />
        </Row>
      </Disclosure>
    </Page>
  )
}
function Preferences({ t }: { t: TitleDetail }) {
  const [open, show] = useState(false),
    [subs, showSubs] = useState(false)
  return (
    <Row>
      <Modal title="Video quality" open={open} onOpenChange={show} trigger={<Button>Change quality</Button>}>
        <EditQuality t={t} done={() => show(false)} />
      </Modal>
      <Modal
        title="Subtitle languages"
        open={subs}
        onOpenChange={showSubs}
        trigger={<Button>Change languages</Button>}
      >
        <EditLanguages t={t} done={() => showSubs(false)} />
      </Modal>
    </Row>
  )
}

type PreferenceEditor = { t: TitleDetail; done: () => void }
function EditQuality({ t, done }: PreferenceEditor) {
  const [choice, choose] = useState<Choice | null>(t.quality.own ? t.quality : null)
  const quality = useDraft(t, 'PUT titles/:id/quality', { id: t.id }, done)
  return (
    <Form pending={quality.isPending} error={quality.error} submit={() => quality.mutate({ own: choice })}>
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
