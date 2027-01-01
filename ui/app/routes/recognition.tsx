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
  Grow,
} from '../design'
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
                      Check the folder type for {x}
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
        <Muted>{u.path}</Muted>
        <Text>{u.said}</Text>
        {u.files.map((f) => (
          <Muted key={f}>{f}</Muted>
        ))}
        {u.guesses.map((g, i) => (
          <Row key={i} nowrap>
            <Poster size="sm" item={g} />
            <Grow>
              <Text strong>
                {g.title} · {g.year}
              </Text>
            </Grow>
            <Button disabled={choice.isPending} onClick={() => choice.mutate(g)}>
              Match
            </Button>
          </Row>
        ))}
        <Row>
          <Modal title="Find a match" trigger={<Button>Search catalogues</Button>}>
            <SearchTitles
              mode="match"
              kind={u.kind}
              match={(g) => choice.mutate(g)}
              pending={choice.isPending}
            />
            <ErrorNote error={choice.error} />
          </Modal>
          <ReviewButton
            label="Ignore"
            detail="Stop trying to identify this item."
            run={(prompt) => choice.mutateAsync({ never: true }, prompt)}
          />
          {u.folder && (
            <ReviewButton
              label="Ignore folder"
              detail={'Stop checking everything in ' + u.folder + ', including future files.'}
              run={(prompt) => choice.mutateAsync({ never: true, folder: true }, prompt)}
            />
          )}
        </Row>
        <ErrorNote error={choice.error} />
      </Section>
    </Panel>
  )
}
