import { ReviewButton } from '../features/reviews'
import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { useRead, usePages, useWrite, useAction, sendWith } from '../api/client'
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
  More,
  ErrorNote,
} from '../design'
import { date, bytes, duration, TitleLink, SearchTitles } from '../features/media'
import { UnitsPicker } from '../features/choices'
import { names } from '../features/units'
export const Route = createFileRoute('/activity')({ component: Activity })
function Activity() {
  return (
    <Page title="Activity">
      <TabSet
        items={[
          ['Downloads', <Queue />],
          ['Untracked', <Untracked />],
          ['Upgrades', <Suggestions />],
          ['History', <History />],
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
          {d.now.length ? (
            d.now.map((x) => <Transfer key={x.id} x={x} />)
          ) : (
            <Empty title="No active downloads" />
          )}
          <Section title="Waiting">
            <Panel>
              <List>
                {d.next.map((t) => (
                  <Row key={t.unit} nowrap>
                    <Poster item={t.title} size="sm" />
                    <Grow>
                      <Stack gap="xs">
                        <TitleLink item={t.title} />
                        <Muted>
                          {t.label} {t.said}
                        </Muted>
                        {t.next_try && <Muted>Next attempt · {date(t.next_try)}</Muted>}
                      </Stack>
                    </Grow>
                  </Row>
                ))}
              </List>
              {!d.next.length && <Muted>Nothing in the queue</Muted>}
              {!!d.more && <Muted>And {d.more} more titles</Muted>}
            </Panel>
          </Section>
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
        <Row nowrap>
          <Poster size="sm" item={x.title} />
          <Grow>
            <Stack gap="xs">
              <Row spread>
                <TitleLink item={x.title} />
                <Muted>
                  {x.label} · {x.downloader}
                </Muted>
              </Row>
              <Muted>{x.name}</Muted>
            </Stack>
          </Grow>
        </Row>
        <Meter value={x.got} max={x.bytes} label={x.title.title} />
        <Row spread>
          <Text>
            {x.said} · {bytes(x.got)} of {bytes(x.bytes)}
          </Text>
          <Muted>
            {x.rate != null && bytes(x.rate) + '/s'}{' '}
            {x.left_s != null && ' · ' + duration(x.left_s / 60) + ' left'}
          </Muted>
        </Row>
        {x.problem && <Notice>{x.problem.said}</Notice>}
        <Row>
          {x.question && (
            <Button asChild>
              <Link to="/questions">Answer question</Link>
            </Button>
          )}
          <ReviewButton
            label="Try next release"
            danger={false}
            detail="Cancel this download and try a different release."
            run={(prompt) => cancel.mutateAsync('next', prompt)}
          />
          <ReviewButton
            label="Cancel download"
            detail="Stop this download and stop looking for another copy."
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
          {x.can_file && (
            <Button variant="primary" onClick={() => save.mutate({ do: 'file' })}>
              Import file
            </Button>
          )}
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
                  <Text>
                    {x.label} {x.said}
                  </Text>
                  <Muted>
                    {x.now.resolution} · {bytes(x.now.bytes)} → {x.then.resolution} · {bytes(x.then.bytes)}
                  </Muted>
                  <Text>{x.then.name}</Text>
                  <Row>
                    <ReviewButton
                      label="Replace copy"
                      detail={
                        'The following files will be permanently deleted after replacement. ' +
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
function History() {
  const q = usePages('news')
  return (
    <Data query={q}>
      {({ pages }) => (
        <Stack>
          <List>
            {pages
              .flatMap((p) => p.news)
              .map((x) => (
                <Stack key={x.id} gap="xs">
                  {x.title ? (
                    <Link to="/title/$id" params={{ id: String(x.title) }}>
                      {x.said}
                    </Link>
                  ) : (
                    <Text>{x.said}</Text>
                  )}
                  <Muted>{date(x.at)}</Muted>
                </Stack>
              ))}
          </List>
          {!pages[0]?.news.length && <Empty title="No recent activity" />}
          <More query={q} />
        </Stack>
      )}
    </Data>
  )
}
