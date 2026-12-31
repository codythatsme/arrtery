import { ReviewButton } from '../features/reviews'
import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { useRead, useWrite, useAction, sendWith } from '../api/client'
import type { UntrackedDownload, Download, Found } from '../api/schema'
import {
  Link,
  Page,
  Stack,
  Row,
  Section,
  Panel,
  Poster,
  Muted,
  Text,
  Grow,
  TabSet,
  List,
  Button,
  Meter,
  Data,
  Empty,
  Notice,
  Modal,
  ErrorNote,
} from '../design'
import { duration, resolution } from '../format'
import { date, bytes, TitleLink, TitleRow, SearchTitles } from '../features/media'
import { UnitsPicker } from '../features/choices'
import { names } from '../features/units'
import { MusicProgress } from '../features/music-artist'
import { Timeline } from '../features/timeline'
import { activityTarget, type ActivityTarget } from '../features/activity-filter'

const views = ['Timeline', 'Downloads', 'Untracked', 'Upgrades']
export const Route = createFileRoute('/activity')({
  component: Activity,
  validateSearch: (q: Record<string, unknown>): ActivityTarget & { view?: string } => ({
    view: views.find((v) => v.toLowerCase() === q.view)?.toLowerCase(),
    ...activityTarget(q),
  }),
})
function Activity() {
  const { view, ...target } = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <Page title="Activity">
      <TabSet
        value={views.find((v) => v.toLowerCase() === view) ?? 'Timeline'}
        onChange={(v) => void navigate({ search: v === 'Timeline' ? {} : { view: v.toLowerCase() } })}
        items={[
          ['Timeline', <Timeline key={JSON.stringify(target)} {...target} />],
          ['Downloads', <Queue />],
          ['Untracked', <Untracked />],
          ['Upgrades', <Suggestions />],
        ]}
      />
    </Page>
  )
}
function Queue() {
  const query = useRead('downloads')
  return (
    <Data query={query}>
      {(d) => (
        <Stack gap="xl">
          {!d.now.length && !d.music.length && <Empty title="No active downloads" />}
          {d.now.map((x) => (
            <Transfer key={x.id} x={x} />
          ))}
          {d.music.length > 0 && (
            <Section title="Music downloads" actions={<Link to="/music">Music</Link>}>
              {d.music.map((job) => (
                <Panel key={job.id}>
                  <MusicProgress job={job} />
                </Panel>
              ))}
            </Section>
          )}
          {!!d.next.length && (
            <Section title="Waiting">
              <Panel>
                <List>
                  {d.next.map((t) => (
                    <TitleRow key={t.unit} item={t.title}>
                      <Row nowrap>
                        <Poster item={t.title} size="sm" />
                        <Grow>
                          <Stack gap="xs">
                            <Text strong>{t.title.title}</Text>
                            <Muted>{[t.label, t.said].filter(Boolean).join(' · ')}</Muted>
                            {t.next_try && <Muted>Next attempt · {date(t.next_try)}</Muted>}
                          </Stack>
                        </Grow>
                      </Row>
                    </TitleRow>
                  ))}
                </List>
                {!!d.more && <Muted>And {d.more} more titles</Muted>}
              </Panel>
            </Section>
          )}
        </Stack>
      )}
    </Data>
  )
}
function Transfer({ x }: { x: Download }) {
  const cancel = useAction((then: 'next' | 'stop', prompt) =>
    sendWith(prompt, 'DELETE downloads/:id', undefined, { id: x.id, then }),
  )
  return (
    <Panel>
      <Stack>
        <TitleRow item={x.title}>
          <Row nowrap>
            <Poster size="sm" item={x.title} />
            <Grow>
              <Stack gap="xs">
                <Row spread>
                  <Text strong>{x.title.title}</Text>
                  <Muted>{[x.label, x.downloader].filter(Boolean).join(' · ')}</Muted>
                </Row>
                <Muted>{x.name}</Muted>
              </Stack>
            </Grow>
          </Row>
        </TitleRow>
        <Meter value={x.got} max={x.bytes} label={x.title.title} />
        <Row spread>
          <Text>
            {x.said} · {bytes(x.got)} of {bytes(x.bytes)}
          </Text>
          {(x.rate != null || x.left_s != null) && (
            <Muted>
              {[x.rate != null && bytes(x.rate) + '/s', x.left_s != null && duration(x.left_s / 60) + ' left']
                .filter(Boolean)
                .join(' · ')}
            </Muted>
          )}
        </Row>
        {x.problem && <Notice>{x.problem.said}</Notice>}
        <Row>
          <Button asChild variant="link">
            <Link to="/activity" search={{ title: x.title.id }}>
              View timeline
            </Link>
          </Button>
          {x.question && (
            <Button asChild>
              <Link to="/questions">Answer question</Link>
            </Button>
          )}
          <ReviewButton
            label="Try next release"
            danger={false}
            detail="Cancel this download, block this release and try another."
            run={(prompt) => cancel.mutateAsync('next', prompt)}
          />
          <ReviewButton
            variant="outline"
            label="Cancel download"
            detail="Block this release and stop searching for a replacement."
            run={(prompt) => cancel.mutateAsync('stop', prompt)}
          />
        </Row>
      </Stack>
    </Panel>
  )
}
function Untracked() {
  const q = useRead('untracked-downloads')
  return (
    <Data query={q}>
      {(d) =>
        d.untracked_downloads.length ? (
          <Stack>
            {d.untracked_downloads.map((x) => (
              <UntrackedItem key={x.id} x={x} />
            ))}
          </Stack>
        ) : (
          <Empty title="No untracked downloads" />
        )
      }
    </Data>
  )
}
function UntrackedItem({ x }: { x: UntrackedDownload }) {
  const [found, set] = useState<Found | null>(null)
  const title = useRead('titles/:id', { id: found?.id ?? 0 }, !!found?.id)
  const save = useWrite('POST untracked-downloads/:id', { id: x.id })
  return (
    <Panel>
      <Stack>
        <Text strong>{x.name}</Text>
        <Muted>
          {x.downloader} · {bytes(x.bytes)} · {x.said}
        </Muted>
        {x.title && <TitleLink item={x.title} />}
        <Row>
          {x.can_file && <Button onClick={() => save.mutate({ do: 'file' })}>Import file</Button>}
          <Modal title="Match download" trigger={<Button>Match manually</Button>}>
            <SearchTitles initial={x.guess ?? x.title?.title} choose={set} />
            {found && !found.id && <Notice>Add this title to the library first.</Notice>}
            {found?.id && (
              <Data query={title}>
                {(t) => (
                  <Row>
                    <Text strong>{t.title}</Text>
                    {t.unit ? (
                      <Button onClick={() => save.mutate({ do: 'file', units: [t.unit!.id] })}>
                        Import film
                      </Button>
                    ) : (
                      <UnitsPicker
                        key={t.id}
                        inline
                        action="Import episodes"
                        items={names(t)}
                        onSave={(units) => save.mutateAsync({ do: 'file', units })}
                      />
                    )}
                  </Row>
                )}
              </Data>
            )}
            <ErrorNote error={save.error} />
          </Modal>
          <ReviewButton
            label="Ignore download"
            detail="Leave this download in its folder and remove it from this list."
            run={(prompt) => save.mutateAsync({ do: 'forget' }, prompt)}
          />
        </Row>
        <ErrorNote error={save.error} />
      </Stack>
    </Panel>
  )
}
function Suggestions() {
  const q = useRead('suggestions')
  const save = useAction(({ id, accept }: { id: number; accept: boolean }, prompt) =>
    sendWith(prompt, 'POST suggestions/:id', { do: accept ? 'yes' : 'no' }, { id }),
  )
  return (
    <Data query={q}>
      {(d) =>
        d.suggestions.length ? (
          <Stack>
            <ErrorNote error={save.error} />
            {d.suggestions.map((x) => (
              <Panel key={x.id}>
                <Stack>
                  <TitleLink item={x.title} />
                  <Text>{[x.label, x.said].filter(Boolean).join(' · ')}</Text>
                  <Muted>
                    Current {resolution(x.now.resolution)} ({bytes(x.now.bytes)}) · Replacement{' '}
                    {resolution(x.then.resolution)} ({bytes(x.then.bytes)})
                  </Muted>
                  <Text>{x.then.name}</Text>
                  <Row>
                    <ReviewButton
                      label="Replace copy"
                      detail={
                        'Download the upgrade. Earlier videos stay unless cleanup is enabled in Removed videos. Current copies include ' +
                        x.goes.join(', ')
                      }
                      run={(prompt) => save.mutateAsync({ id: x.id, accept: true }, prompt)}
                    />
                    <Button onClick={() => save.mutate({ id: x.id, accept: false })}>Decline</Button>
                  </Row>
                </Stack>
              </Panel>
            ))}
          </Stack>
        ) : (
          <Empty title="No upgrades to review" />
        )
      }
    </Data>
  )
}
