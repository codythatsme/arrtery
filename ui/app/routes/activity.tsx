import { ReviewButton } from '../features/reviews'
import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { useRead, useWrite, useAction, sendWith } from '../api/client'
import type { UntrackedDownload, Download, Suggestion } from '../api/schema'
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
import { ActionRow, Actions, Comparison, Facts, FileName, Inspector, ItemHeading } from '../design/inspector'
import {
  CircleSlash,
  CircleStop,
  Download as DownloadIcon,
  FileQuestionMark,
  RefreshCw,
  Search,
} from '../design/icons'
import { duration, resolution } from '../format'
import { date, bytes, kindName, TitleLink, TitleRow } from '../features/media'
import { SearchTitles } from '../features/search'
import type { SearchHit } from '../features/search-results'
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
    <Page title="Activity" narrow={!!view && view !== 'timeline'}>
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
          {!!d.now.length && (
            <Panel>
              {d.now.map((x) => (
                <Transfer key={x.id} x={x} />
              ))}
            </Panel>
          )}
          {!!d.music.length && (
            <Section title="Music downloads" actions={<Link to="/music">Music</Link>}>
              <Panel>
                {d.music.map((job) => (
                  <MusicProgress key={job.id} job={job} />
                ))}
              </Panel>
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
                            {t.label && <Muted>{t.label}</Muted>}
                            <Muted>{t.said}</Muted>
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
    <>
      <Inspector
        summary={
          <Stack as="span" gap="sm">
            <ItemHeading
              art={<Poster size="sm" item={x.title} />}
              name={x.title.title}
              detail={x.label}
              status={x.said}
            />
            <Meter value={x.got} max={x.bytes} label={x.title.title} />
            <Row as="span" spread>
              <Muted>
                {bytes(x.got)} of {bytes(x.bytes)}
              </Muted>
              {x.left_s != null && <Text>{duration(x.left_s / 60)} left</Text>}
            </Row>
            {x.problem &&
              (x.problem.cause === 'turn' ? (
                <Muted>{x.problem.said}</Muted>
              ) : (
                <Notice>{x.problem.said}</Notice>
              ))}
          </Stack>
        }
      >
        <Facts
          items={[
            ['Title', <TitleLink item={x.title} />],
            ['Release', <FileName name={x.name} />],
            ['Downloader', x.downloader],
            x.rate != null && ['Speed', bytes(x.rate) + '/s'],
          ]}
        />
        <Button asChild variant="link">
          <Link to="/activity" search={{ title: x.title.id }}>
            View timeline
          </Link>
        </Button>
        <Actions>
          <ReviewButton
            label="Try next release"
            variant="row"
            icon={RefreshCw}
            danger={false}
            disabled={cancel.isPending}
            detail="Cancel this download, block this release and try another."
            run={(prompt) => cancel.mutateAsync('next', prompt)}
          />
          <ReviewButton
            variant="row"
            icon={CircleStop}
            label="Cancel download"
            disabled={cancel.isPending}
            detail="Block this release and stop searching for a replacement."
            run={(prompt) => cancel.mutateAsync('stop', prompt)}
          />
        </Actions>
      </Inspector>
      {x.question && (
        <Row>
          <Button asChild variant="link">
            <Link to="/questions" search={{ question: x.question }}>
              Answer question
            </Link>
          </Button>
        </Row>
      )}
    </>
  )
}

function Untracked() {
  const q = useRead('untracked-downloads')
  return (
    <Data query={q}>
      {({ untracked_downloads: items }) => {
        if (!items.length) return <Empty title="No untracked downloads" />
        const counts = new Map<string, number>()
        const rows = items.map((x) => {
          const title = x.title ? [x.title.id, x.label] : [null, x.name]
          const group = JSON.stringify(title)
          const source = x.downloader + ' · ' + bytes(x.bytes)
          const copy = JSON.stringify([...title, source])
          counts.set(group, (counts.get(group) ?? 0) + 1)
          counts.set(copy, (counts.get(copy) ?? 0) + 1)
          return { x, group, source, copy }
        })
        return (
          <Panel>
            {rows.map(({ x, group, source, copy }) => (
              <UntrackedItem
                key={x.id}
                x={x}
                source={counts.get(group)! > 1 ? source : undefined}
                showRelease={!!x.title && counts.get(copy)! > 1}
              />
            ))}
          </Panel>
        )
      }}
    </Data>
  )
}

function useDownloadAction(id: UntrackedDownload['id']) {
  return useWrite('POST untracked-downloads/:id', { id })
}

function UntrackedItem({
  x,
  source,
  showRelease,
}: {
  x: UntrackedDownload
  source?: string
  showRelease: boolean
}) {
  const save = useDownloadAction(x.id)
  const ignore = useDownloadAction(x.id)
  const [matching, show] = useState(false)
  const label = x.label || (x.title && [kindName(x.title.kind), x.title.year].filter(Boolean).join(' · '))
  return (
    <Inspector
      summary={
        <ItemHeading
          art={
            <Poster
              size="sm"
              item={x.title ?? { title: x.name, poster: null }}
              fallback={<FileQuestionMark />}
            />
          }
          name={x.title?.title ?? x.name}
          detail={
            source ? (
              <Stack as="span" gap="xs">
                {label}
                <Muted>{source}</Muted>
                {showRelease && <FileName name={x.name} />}
              </Stack>
            ) : (
              label
            )
          }
          status={x.said}
        />
      }
    >
      {(!!x.title || !source) && (
        <Facts
          items={[
            !!x.title && !showRelease && ['Release', <FileName name={x.name} />],
            !source && ['Size', bytes(x.bytes)],
            !source && ['Downloader', x.downloader],
            !!x.title && ['Match', <TitleLink item={x.title} />],
          ]}
        />
      )}
      <Actions>
        {x.can_file && (
          <ActionRow
            direct
            icon={DownloadIcon}
            disabled={save.isPending || ignore.isPending}
            onClick={() => save.mutate({ do: 'file' })}
          >
            Import file
          </ActionRow>
        )}
        <Modal
          title="Match download"
          open={matching}
          trigger={
            <ActionRow icon={Search} disabled={save.isPending || ignore.isPending}>
              Match manually
            </ActionRow>
          }
          onOpenChange={(open) => {
            if (open) save.reset()
            show(open)
          }}
        >
          <MatchDownload x={x} save={save} />
        </Modal>
        <ReviewButton
          label="Ignore download"
          icon={CircleSlash}
          variant="row"
          disabled={save.isPending}
          detail="Leave this download in its folder and remove it from this list."
          run={(prompt) => ignore.mutateAsync({ do: 'forget' }, prompt)}
        />
      </Actions>
      {!matching && <ErrorNote error={save.error} />}
    </Inspector>
  )
}

function MatchDownload({ x, save }: { x: UntrackedDownload; save: ReturnType<typeof useDownloadAction> }) {
  const draft = useState(x.guess ?? x.title?.title ?? '')
  const [found, set] = useState<SearchHit | null>(null)
  const title = useRead('titles/:id', { id: found?.id ?? 0 }, !!found?.id)
  return (
    <Stack>
      <Muted>
        <FileName name={x.name} />
      </Muted>
      {!found?.id ? (
        <SearchTitles mode="import" draft={draft} select={set} />
      ) : (
        <>
          <Row spread>
            <Text strong>{found.title}</Text>
            <Button
              variant="link"
              autoFocus
              disabled={save.isPending}
              onClick={() => {
                set(null)
                save.reset()
              }}
            >
              Change title
            </Button>
          </Row>
          <Data query={title}>
            {(t) =>
              t.unit ? (
                <Stack>
                  <Button
                    variant="primary"
                    busy={save.isPending}
                    onClick={() => save.mutate({ do: 'file', units: [t.unit!.id] })}
                  >
                    Import film
                  </Button>
                  <ErrorNote error={save.error} />
                </Stack>
              ) : (
                <UnitsPicker
                  key={t.id}
                  inline
                  action="Import episodes"
                  items={names(t)}
                  onSave={(units, present) => save.mutateAsync({ do: 'file', units }, present)}
                />
              )
            }
          </Data>
        </>
      )}
    </Stack>
  )
}

function Suggestions() {
  const q = useRead('suggestions')
  return (
    <Data query={q}>
      {(d) =>
        d.suggestions.length ? (
          <Panel>
            {d.suggestions.map((x) => (
              <Upgrade x={x} key={x.id} />
            ))}
          </Panel>
        ) : (
          <Empty title="No upgrades to review" />
        )
      }
    </Data>
  )
}

function Upgrade({ x }: { x: Suggestion }) {
  const save = useWrite('POST suggestions/:id', { id: x.id })
  return (
    <Inspector
      summary={
        <Stack as="span">
          <ItemHeading
            art={<Poster size="sm" item={x.title} />}
            name={x.title.title}
            detail={x.label}
            status={x.said}
          />
          <Comparison
            before={[resolution(x.now.resolution), bytes(x.now.bytes)]}
            after={[resolution(x.then.resolution), bytes(x.then.bytes)]}
          />
        </Stack>
      }
    >
      <Facts
        items={[
          ['Title', <TitleLink item={x.title} />],
          !!x.now.name && ['Current file', <FileName name={x.now.name!} />],
          !!x.then.name && ['New release', <FileName name={x.then.name!} />],
        ]}
      />
      <Row>
        <ReviewButton
          label="Replace copy"
          variant="outline"
          disabled={save.isPending}
          detail={
            'Download the upgrade. Earlier videos stay unless cleanup is enabled in Removed videos. Current copies include ' +
            x.goes.join(', ')
          }
          run={(prompt) => save.mutateAsync({ do: 'yes' }, prompt)}
        />
        <Button variant="ghost" disabled={save.isPending} onClick={() => save.mutate({ do: 'no' })}>
          Decline
        </Button>
      </Row>
      <ErrorNote error={save.directError} />
    </Inspector>
  )
}
