import { ReviewButton } from '../features/reviews'
import { TitleTags } from '../features/tags'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useRead, useWrite, useDraft, sendWith, useAction } from '../api/client'
import type { TitleDetail, Choice } from '../api/schema'
import {
  Link,
  Button,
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
  Disclosure,
  Empty,
} from '../design'
import { bytes, kindName, StatusTag } from '../features/media'
import { OptionalQuality, splitWords, languageName } from '../features/choices'
import { Video, Matches } from '../features/units'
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
  const monitor = useWrite('POST titles/:id/monitor', { id })
  const remove = useAction(
    (files: 'keep' | 'delete', prompt) => sendWith(prompt, 'DELETE titles/:id', undefined, { id, files }),
    () => void navigate({ to: '/library' }),
  )
  const unmatch = useWrite('POST titles/:id/not-it', { id }, () => void navigate({ to: '/recognition' }))
  return (
    <Page
      title={t.title}
      subtitle={[kindName(t.kind), t.year, t.minutes + ' min', bytes(t.bytes)].filter(Boolean).join(' · ')}
      actions={
        <Button asChild>
          <Link to="/library">View library</Link>
        </Button>
      }
    >
      <Grid kind="detail">
        <Poster item={t} />
        <Stack>
          <Row>
            <StatusTag status={t.status} />
            <Muted>{t.said}</Muted>
          </Row>
          <Text>{t.about}</Text>
          <TitleTags title={t} />
          <Muted>
            {t.quality.resolution} · {t.quality.size} ·{' '}
            {t.languages.subtitles.map(languageName).join(', ') || 'No subtitles'}
          </Muted>
          {t.quality.hold && <Notice>{t.quality.hold}</Notice>}
          {!!t.quality.allowed.length && <Text>Allowed resolutions · {t.quality.allowed.join(', ')}</Text>}
          {!!t.asked_by.length && <Text>Requested by {t.asked_by.join(', ')}</Text>}
          <Text strong>
            {t.monitor === 'none'
              ? 'Monitoring off'
              : t.kind === 'film'
                ? 'Monitoring on'
                : t.monitor === 'all'
                  ? 'Monitoring all episodes'
                  : t.monitor === 'new'
                    ? 'Monitoring new episodes'
                    : 'Monitoring selected episodes'}
          </Text>
          <Row>
            {t.monitor !== 'all' && (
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
                Look before release
              </Button>
            )}
            {t.monitor !== 'none' && (
              <ReviewButton
                label="Stop monitoring"
                danger={false}
                detail="This cancels outstanding downloads for this title."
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
      {t.seasons.map((s, index) => (
        <Panel key={s.number}>
          <Disclosure
            title={'Season ' + s.number + ' · ' + s.here + ' of ' + s.of + ' available'}
            open={index === 0}
          >
            <Row>
              <Button onClick={() => monitor.mutate({ monitor: 'season', season: s.number })}>
                Monitor season
              </Button>
              <ReviewButton
                label="Stop monitoring season"
                detail="This cancels outstanding downloads for this season."
                run={(prompt) => monitor.mutateAsync({ monitor: 'none', season: s.number }, prompt)}
              />
            </Row>
            <List>
              {s.units.map((u) => (
                <Disclosure
                  key={u.id}
                  title={
                    (u.episode ?? 'Extra') +
                    ' · ' +
                    u.title +
                    ' · ' +
                    (u.file ? 'Available' : u.status.replace('_', ' '))
                  }
                >
                  <Video t={t} u={u} />
                </Disclosure>
              ))}
            </List>
          </Disclosure>
        </Panel>
      ))}
      {!!t.folders.length && (
        <Section title="Folders">
          <List>
            {t.folders.map((f) => (
              <Row key={f.path} spread>
                <Muted>
                  {f.path} · {f.videos} videos
                </Muted>
                <ReviewButton
                  label="Change match"
                  detail="Remove this folder from the title and choose the correct match in Recognition."
                  run={(prompt) => unmatch.mutateAsync({ path: f.path }, prompt)}
                />
              </Row>
            ))}
          </List>
        </Section>
      )}
      <Section title="Remove title">
        <Row>
          <ReviewButton
            label="Remove from library"
            detail="Stop monitoring and remove this title. Keep its files."
            run={(prompt) => remove.mutateAsync('keep', prompt)}
          />
          <ReviewButton
            label="Delete title and files"
            detail="Permanently delete all files for this title. This cannot be undone."
            run={(prompt) => remove.mutateAsync('delete', prompt)}
          />
        </Row>
      </Section>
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
