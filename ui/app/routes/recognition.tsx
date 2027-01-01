import { ReviewButton } from '../features/reviews'
import { createFileRoute } from '@tanstack/react-router'
import { useRead, useWrite } from '../api/client'
import type { Unclear } from '../api/schema'
import {
  Link,
  Page,
  Stack,
  Row,
  Section,
  Panel,
  Text,
  Muted,
  Button,
  Data,
  Meter,
  Notice,
  ErrorNote,
  Empty,
  Modal,
  Poster,
  Disclosure,
  List,
} from '../design'
import { Actions, ActionRow, FileName, ItemHeading } from '../design/inspector'
import { CircleSlash, Folder, FolderX, Search } from '../design/icons'
import { count, duration } from '../format'
import { TitleLink, TitleRow } from '../features/media'
import { SearchTitles } from '../features/search'
export const Route = createFileRoute('/recognition')({ component: Recognition })
function Recognition() {
  const query = useRead('recognition'),
    scan = useWrite('POST recognition')
  return (
    <Page narrow title="Recognition">
      <Data query={query}>
        {(d) => (
          <Stack gap="lg">
            <Panel>
              <Stack>
                <Row spread>
                  <Text strong>
                    {d.of
                      ? d.known.toLocaleString() + ' of ' + count(d.of, 'video') + ' identified'
                      : d.busy
                        ? 'Scanning folders'
                        : 'No videos found'}
                  </Text>
                  <Button busy={scan.isPending} onClick={() => scan.mutate({ do: d.busy ? 'stop' : 'go' })}>
                    {d.busy ? 'Pause scan' : 'Scan folders'}
                  </Button>
                </Row>
                {d.of > 0 && d.known < d.of && <Meter label="Identified videos" value={d.known} max={d.of} />}
                {d.busy && !!(d.of || d.pending_titles || d.left_s) && (
                  <Muted>
                    {d.pending_titles
                      ? count(d.pending_titles, 'catalogue lookup') + ' left'
                      : d.left_s
                        ? duration(d.left_s / 60) + ' left'
                        : 'Scanning folders…'}
                  </Muted>
                )}
                {d.problem && <Notice>{d.problem.said}</Notice>}
                {d.odd.map((x) => (
                  <Notice key={x}>
                    <Link to="/settings/$section" params={{ section: 'folders' }}>
                      {x === 'films'
                        ? 'The films folder looks like it contains TV episodes'
                        : 'The TV shows folder looks like it contains films'}{' '}
                      · Review folder
                    </Link>
                  </Notice>
                ))}
                <ErrorNote error={scan.error} />
              </Stack>
            </Panel>
            {!!d.episodes.length && (
              <Section title="Match episodes">
                {d.episodes.map((e, i) => (
                  <TitleRow key={i} item={e.title}>
                    <Row spread>
                      <Text strong>{e.title.title}</Text>
                      <Muted>
                        {e.season != null && 'Season ' + e.season + ' · '}
                        {count(e.videos, 'video')}
                      </Muted>
                    </Row>
                  </TitleRow>
                ))}
              </Section>
            )}
            {d.unclear.map((u) => (
              <Identify key={u.id} u={u} />
            ))}
            {!!d.more && <Muted>{d.more} more to review</Muted>}
            {!d.busy &&
              !d.problem &&
              d.known < d.of &&
              !d.episodes.length &&
              !d.unclear.length &&
              !d.more && <Empty title="No matches to review" />}
            {!!d.fresh.length && (
              <Section title="Recently identified">
                {d.fresh.map((t) => (
                  <TitleLink key={t.id} item={t} />
                ))}
              </Section>
            )}
          </Stack>
        )}
      </Data>
    </Page>
  )
}
function Identify({ u }: { u: Unclear }) {
  const choice = useWrite('POST recognition/:id', { id: u.id })
  return (
    <Panel>
      <Section title={u.name}>
        <Muted>{u.said}</Muted>
        <Actions>
          {u.guesses.map((g, i) => (
            <Button key={i} variant="row" disabled={choice.isPending} onClick={() => choice.mutate(g)}>
              <ItemHeading art={<Poster size="sm" item={g} />} name={g.title} detail={g.year} />
              <Text>Match</Text>
            </Button>
          ))}
          <Modal
            title="Find a match"
            trigger={
              <ActionRow icon={Search} disabled={choice.isPending}>
                Search catalogues
              </ActionRow>
            }
          >
            <SearchTitles
              mode="match"
              pending={choice.isPending}
              kind={u.kind}
              match={(g) => choice.mutate(g)}
            />
            <ErrorNote error={choice.directError} />
          </Modal>
          <Disclosure title="Files and folders" icon={Folder} value={count(u.videos, 'video')}>
            <Text>{u.path}</Text>
            <List>
              {u.files.map((f) => (
                <Stack key={f}>
                  <FileName name={f} />
                </Stack>
              ))}
            </List>
            <Actions>
              <ReviewButton
                label="Ignore"
                variant="row"
                icon={CircleSlash}
                disabled={choice.isPending}
                detail="Stop trying to identify this item."
                run={(prompt) => choice.mutateAsync({ never: true }, prompt)}
              />
              {u.folder && (
                <ReviewButton
                  label="Ignore folder"
                  variant="row"
                  icon={FolderX}
                  disabled={choice.isPending}
                  detail={'Stop checking everything in ' + u.folder + ', including future files.'}
                  run={(prompt) => choice.mutateAsync({ never: true, folder: true }, prompt)}
                />
              )}
            </Actions>
          </Disclosure>
        </Actions>
        <ErrorNote error={choice.directError} />
      </Section>
    </Panel>
  )
}
