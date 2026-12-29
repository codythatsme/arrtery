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
import { TitleLink, date, duration } from '../features/media'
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
              <Section title={duration(d.minutes) + ' watched · ' + d.plays + ' plays'}>
                <Chart days={d.days} />
                <Row spread>
                  <Muted>{d.days[0]?.day}</Muted>
                  <Muted>{d.days.at(-1)?.day}</Muted>
                </Row>
              </Section>
            </Panel>
            <Grid kind="split">
              <Panel>
                <Section title="Viewers">
                  {d.people.map((p) => (
                    <Row key={p.who.id} spread>
                      <Button variant="link" onClick={() => select(String(p.who.id))}>
                        {p.who.name}
                      </Button>
                      <Muted>
                        {duration(p.minutes)} · {p.plays} plays
                      </Muted>
                    </Row>
                  ))}
                </Section>
              </Panel>
              <Panel>
                <Section title="Most watched">
                  {d.titles.slice(0, 6).map((t, i) => (
                    <Row spread key={i}>
                      <Button variant="link" disabled={!t.title.id} onClick={() => filter(t.title.id)}>
                        {t.title.title}
                      </Button>
                      <Muted>{duration(t.minutes)}</Muted>
                    </Row>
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
                          <Muted>
                            {p.label} {p.unit_title}
                          </Muted>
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
