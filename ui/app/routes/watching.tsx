import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { useRead, usePages } from '../api/client'
import {
  Page,
  Data,
  Select,
  Row,
  Panel,
  Section,
  Chart,
  Text,
  Muted,
  Grid,
  List,
  Poster,
  Stack,
  More,
  Grow,
  Disclosure,
  Empty,
  Button,
} from '../design'
import { count, day, duration } from '../format'
import { TitleLink, date } from '../features/media'
export const Route = createFileRoute('/watching')({ component: Watching })
function Watching() {
  const people = useRead('people')
  const [who, select] = useState(''),
    [days, range] = useState('28'),
    [title, filter] = useState<number>()
  const totals = useRead('plays/totals', { days, who }),
    history = usePages('plays', { who, title })
  return (
    <Page
      title="Watch history"
      actions={
        <Row>
          <Select
            compact
            label="Viewer"
            value={who}
            onValue={select}
            options={[
              ['', 'Everyone'],
              ...(people.data?.people ?? []).map((p) => [String(p.id), p.name] as const),
            ]}
          />
          <Select
            compact
            label="Period for totals"
            value={days}
            onValue={range}
            options={[
              ['7', 'Last 7 days'],
              ['28', 'Last 28 days'],
              ['90', 'Last 90 days'],
            ]}
          />
        </Row>
      }
    >
      <Data query={totals}>
        {(d) => (
          <Stack gap="lg">
            <Panel>
              <Section title={duration(d.minutes) + ' watched · ' + count(d.plays, 'play')}>
                <Chart days={d.days} />
                <Row spread>
                  <Muted>{day(d.days[0]?.day)}</Muted>
                  <Muted>{day(d.days.at(-1)?.day)}</Muted>
                </Row>
              </Section>
            </Panel>
            <Grid kind="split">
              <Panel>
                <Section title="Viewers">
                  {d.people.map((p) => (
                    <Button key={p.who.id} variant="row" onClick={() => select(String(p.who.id))}>
                      {p.who.name}
                      <Muted>
                        {duration(p.minutes)} · {count(p.plays, 'play')}
                      </Muted>
                    </Button>
                  ))}
                </Section>
              </Panel>
              <Panel>
                <Section title="Most watched">
                  {d.titles.slice(0, 6).map((t, i) => (
                    <Button key={i} variant="row" disabled={!t.title.id} onClick={() => filter(t.title.id)}>
                      {t.title.title}
                      <Muted>{duration(t.minutes)}</Muted>
                    </Button>
                  ))}
                </Section>
              </Panel>
            </Grid>
          </Stack>
        )}
      </Data>
      <Section
        title="Recent plays"
        actions={title && <Button onClick={() => filter(undefined)}>Clear title filter</Button>}
      >
        <Data query={history}>
          {({ pages }) => (
            <Stack>
              {!pages[0]?.plays.length && <Empty title="No plays yet" />}
              <List>
                {pages
                  .flatMap((p) => p.plays)
                  .map((p) => (
                    <Row key={p.id} nowrap>
                      <Poster item={p.title} size="sm" />
                      <Grow>
                        <Stack gap="xs">
                          <TitleLink item={p.title} />
                          {(p.label || p.unit_title) && (
                            <Muted>{[p.label, p.unit_title].filter(Boolean).join(' · ')}</Muted>
                          )}
                          <Disclosure title={p.who.name + ' · ' + date(p.began)}>
                            <Text>
                              {p.player} · {p.video} {p.why}
                            </Text>
                            <Muted>
                              {p.address} {p.captions}
                            </Muted>
                          </Disclosure>
                        </Stack>
                      </Grow>
                      <Muted>
                        {duration(p.watched_ms / 60000)} {p.finished ? '· Finished' : ''}
                      </Muted>
                    </Row>
                  ))}
              </List>
              <More query={history} />
            </Stack>
          )}
        </Data>
      </Section>
    </Page>
  )
}
