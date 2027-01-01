import { createFileRoute } from '@tanstack/react-router'
import { ChevronRight, Pause, Play } from '../design/icons'
import { useRead } from '../api/client'
import {
  Link,
  Page,
  Section,
  Panel,
  Grid,
  Row,
  Stack,
  Text,
  Muted,
  Data,
  Empty,
  Badge,
  Metric,
  Meter,
  Grow,
  Poster,
  Button,
  Avatar,
  List,
  Chart,
  Modal,
  Notice,
} from '../design'
import { Shelf } from '../design/layout'
import { count, day, duration } from '../format'
import { Cover, TitleLink, TitleRow, bytes } from '../features/media'
import type { Playback } from '../api/schema'

export const Route = createFileRoute('/')({ component: Home })
function Playing({ p }: { p: Playback }) {
  return (
    <Panel>
      <Row nowrap>
        <Poster item={p.title} size="md" />
        <Grow>
          <Stack gap="sm">
            <Row spread>
              <Row nowrap>
                <Avatar name={p.who.name} />
                <Text strong small>
                  {p.who.name}
                </Text>
              </Row>
              <Badge tone={p.paused ? 'muted' : 'success'}>
                {p.paused ? <Pause /> : <Play />}
                {p.paused ? 'Paused' : 'Playing'}
              </Badge>
            </Row>
            <Stack gap="none">
              <TitleLink item={p.title} />
              <Muted>{p.label ?? p.player}</Muted>
            </Stack>
            <Meter label={p.title.title} value={p.at_ms} max={p.length_ms} />
            <Row spread>
              <Muted>
                {duration(p.at_ms / 60000)} / {duration(p.length_ms / 60000)}
              </Muted>
              <Modal title={p.title.title} trigger={<Button variant="link">Details</Button>}>
                <Stack>
                  <Text>{p.unit_title}</Text>
                  <Text>
                    {p.player} · {p.address} · {p.away ? 'Remote' : 'Local'}
                  </Text>
                  <Text>
                    Video {p.video} · Audio {p.sound} · {p.kbps} kbps
                  </Text>
                  <Muted>{p.why}</Muted>
                  {p.captions && <Text>Subtitles · {p.captions}</Text>}
                </Stack>
              </Modal>
            </Row>
          </Stack>
        </Grow>
      </Row>
    </Panel>
  )
}
function Home() {
  const overview = useRead('overview'),
    now = useRead('now'),
    scan = useRead('recognition'),
    downloads = useRead('downloads')
  return (
    <Page title="Overview">
      {scan.data?.first && (
        <Notice>
          <Link to="/recognition">
            Scanning your library · {scan.data.known} of {scan.data.of} videos identified
          </Link>
        </Notice>
      )}
      <Data query={overview}>
        {(d) => (
          <>
            <Grid kind="summary">
              <Metric
                subject="reel"
                label="Films"
                value={d.films.count.toLocaleString()}
                detail={bytes(d.films.bytes)}
              />
              <Metric
                subject="television"
                label="TV shows"
                value={d.shows.count.toLocaleString()}
                detail={count(d.shows.episodes, 'episode')}
              />
              <Metric
                subject="drives"
                label="Free space"
                value={d.free_bytes === null ? 'Unknown' : bytes(d.free_bytes)}
                detail={bytes(d.films.bytes + d.shows.bytes) + ' used'}
              />
              <Metric
                subject="stopwatch"
                label="Watch time"
                value={duration(d.days.reduce((v, day) => v + day.minutes, 0))}
                detail={'Last ' + count(d.days.length, 'day')}
              />
            </Grid>
            <Shelf
              title="Recently added"
              actions={
                <Button asChild variant="link">
                  <Link to="/library">
                    View library <ChevronRight />
                  </Link>
                </Button>
              }
            >
              {d.fresh.length ? (
                d.fresh.map((f) => (
                  <Cover
                    key={f.title.id + '-' + f.at + '-' + f.label}
                    item={f.title}
                    extra={f.label && <Muted>{f.label}</Muted>}
                  />
                ))
              ) : (
                <Empty title="No recent files">
                  <Button asChild>
                    <Link to="/add">Add a title</Link>
                  </Button>
                </Empty>
              )}
            </Shelf>
            <Data query={now}>
              {(n) => (
                <Section
                  title={
                    <>
                      Now playing <Badge>{n.playbacks.length}</Badge>
                    </>
                  }
                  actions={
                    <Button asChild variant="link">
                      <Link to="/watching">
                        Watch history <ChevronRight />
                      </Link>
                    </Button>
                  }
                >
                  {n.playbacks.length ? (
                    <Grid>
                      {n.playbacks.map((p) => (
                        <Playing p={p} key={p.id} />
                      ))}
                    </Grid>
                  ) : (
                    <Empty title="Nothing playing" />
                  )}
                </Section>
              )}
            </Data>
            <Grid kind="split">
              <Section
                title="Downloads"
                actions={
                  <Button asChild variant="link">
                    <Link to="/activity" search={{ view: 'downloads' }}>
                      View activity <ChevronRight />
                    </Link>
                  </Button>
                }
              >
                <Panel>
                  <Data query={downloads}>
                    {(dl) =>
                      dl.now.length || dl.music.length ? (
                        <List>
                          {dl.music.slice(0, dl.now.length ? 1 : 4).map((x) => (
                            <Stack gap="sm" key={x.id}>
                              <Link to="/music">{x.name}</Link>
                              <Muted>
                                {x.said} · {bytes(x.got)} of {bytes(x.bytes)}
                              </Muted>
                              <Meter label={x.name} value={x.got} max={x.bytes} />
                            </Stack>
                          ))}
                          {dl.now.slice(0, dl.music.length ? 3 : 4).map((x) => (
                            <TitleRow key={x.id} item={x.title}>
                              <Row nowrap>
                                <Poster item={x.title} size="sm" />
                                <Grow>
                                  <Stack gap="sm">
                                    <Text strong>{x.title.title}</Text>
                                    <Muted>
                                      {x.said} · {bytes(x.got)} of {bytes(x.bytes)}
                                    </Muted>
                                    <Meter label={x.title.title} value={x.got} max={x.bytes} />
                                  </Stack>
                                </Grow>
                              </Row>
                            </TitleRow>
                          ))}
                        </List>
                      ) : (
                        <Muted>No active downloads</Muted>
                      )
                    }
                  </Data>
                </Panel>
              </Section>
              <Section title="Coming soon">
                <Panel>
                  {d.soon.length ? (
                    <List>
                      {d.soon.map((t) => (
                        <TitleRow key={t.title.id + '-' + t.day + t.label} item={t.title}>
                          <Row nowrap>
                            <Poster item={t.title} size="sm" />
                            <Grow>
                              <Stack gap="xs">
                                <Text strong>{t.title.title}</Text>
                                {t.label && <Muted>{t.label}</Muted>}
                              </Stack>
                            </Grow>
                            <Muted>{day(t.day)}</Muted>
                          </Row>
                        </TitleRow>
                      ))}
                    </List>
                  ) : (
                    <Muted>No upcoming releases</Muted>
                  )}
                </Panel>
              </Section>
            </Grid>
            {!!d.days.length && (
              <Section title="Daily watch time">
                <Panel>
                  <Chart days={d.days} />
                  <Row spread>
                    <Muted>{day(d.days[0]?.day)}</Muted>
                    <Muted>{day(d.days.at(-1)?.day)}</Muted>
                  </Row>
                </Panel>
              </Section>
            )}
          </>
        )}
      </Data>
    </Page>
  )
}
