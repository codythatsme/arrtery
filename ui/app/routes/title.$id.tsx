import { TitleTags } from '../features/tags'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useRead, useWrite, send, useAction } from '../api/client'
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
  Confirm,
  ErrorNote,
  List,
  Disclosure,
  Empty,
} from '../design'
import { count, duration, resolution } from '../format'
import { bytes, kindName, statuses, StatusTag } from '../features/media'
import { OptionalQuality, splitWords, languageName, sizeNames } from '../features/choices'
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
    (files: 'keep' | 'delete') => send('DELETE titles/:id', undefined, { id, files }),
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
        <Button asChild>
          <Link to="/library">View library</Link>
        </Button>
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
                Search before release
              </Button>
            )}
            {t.monitor !== 'none' && (
              <Confirm
                label="Stop monitoring"
                danger={false}
                detail="This cancels outstanding downloads for this title."
                run={() => monitor.mutateAsync({ monitor: 'none' })}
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
            title={
              (s.number ? 'Season ' + s.number : 'Specials') +
              (s.of
                ? ' · ' + s.units.filter((u) => u.status === 'here').length + ' of ' + s.of + ' available'
                : '')
            }
            open={index === 0}
          >
            <Row>
              <Button onClick={() => monitor.mutate({ monitor: 'season', season: s.number })}>
                Monitor season
              </Button>
              <Confirm
                label="Stop monitoring season"
                danger={false}
                detail="This cancels outstanding downloads for this season."
                run={() => monitor.mutateAsync({ monitor: 'none', season: s.number })}
              />
            </Row>
            <List>
              {s.units.map((u) => (
                <Disclosure
                  key={u.id}
                  title={[u.episode ?? 'Extra', u.title, statuses[u.status]].join(' · ')}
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
                  {f.path} · {count(f.videos, 'video')}
                </Muted>
                <Confirm
                  label="Change match"
                  danger={false}
                  detail="Remove this folder from the title and choose the correct match in Recognition."
                  run={() => unmatch.mutateAsync({ path: f.path })}
                />
              </Row>
            ))}
          </List>
        </Section>
      )}
      <Section title="Remove title">
        <Row>
          <Confirm
            label="Remove from library"
            detail="Stop monitoring and remove this title. Keep its files."
            run={() => remove.mutateAsync('keep')}
          />
          <Confirm
            label="Delete title and files"
            detail="Permanently delete all files for this title. This cannot be undone."
            run={() => remove.mutateAsync('delete')}
          />
        </Row>
      </Section>
    </Page>
  )
}
function Preferences({ t }: { t: TitleDetail }) {
  const [choice, choose] = useState<Choice | null>(t.quality.own ? t.quality : null)
  const [own, setOwn] = useState(t.languages.own),
    [languages, set] = useState(t.languages.subtitles.join(', '))
  const [open, show] = useState(false),
    [subs, showSubs] = useState(false)
  const quality = useWrite('PUT titles/:id/quality', { id: t.id }, () => show(false)),
    captions = useWrite('PUT titles/:id/languages', { id: t.id }, () => showSubs(false))
  return (
    <Row>
      <Modal title="Video quality" open={open} onOpenChange={show} trigger={<Button>Change quality</Button>}>
        <Form
          pending={quality.isPending}
          error={quality.error}
          submit={() => quality.mutate({ own: choice })}
        >
          <OptionalQuality kind={t.kind} value={choice} onChange={choose} />
          {(t.quality.hold || !!t.quality.allowed.length) && (
            <Notice>Saving replaces imported quality rules.</Notice>
          )}
        </Form>
      </Modal>
      <Modal
        title="Subtitle languages"
        open={subs}
        onOpenChange={showSubs}
        trigger={<Button>Change languages</Button>}
      >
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
      </Modal>
    </Row>
  )
}
