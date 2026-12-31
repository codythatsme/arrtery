import { createFileRoute } from '@tanstack/react-router'
import { useRead } from '../api/client'
import { Link, Page, Data, Panel, Section, Row, Muted, Button, Notice, Stack } from '../design'
import { date, bytes } from '../features/media'
export const Route = createFileRoute('/health')({ component: Health })
function Health() {
  const q = useRead('health')
  return (
    <Page
      title="Health"
      narrow
      actions={
        <Button asChild>
          <Link to="/settings">Open settings</Link>
        </Button>
      }
    >
      <Data query={q}>
        {(d) => (
          <Stack gap="lg">
            <Panel>
              <Section title="Connections">
                {d.connections.map((c) => (
                  <Link key={c.id} to="/settings/connection/$id" params={{ id: String(c.id) }}>
                    <Stack gap="xs">
                      <Row spread>
                        {c.name}
                        {c.problem ? (
                          <Notice>{c.problem.said}</Notice>
                        ) : (
                          <Muted>
                            {c.traffic?.search_mode === 'paused'
                              ? 'Paused'
                              : c.traffic?.search_mode === 'feed'
                                ? 'New releases only'
                                : 'Connected'}
                          </Muted>
                        )}
                      </Row>
                      {c.traffic && (
                        <Muted>
                          {c.traffic.hourly_used} of {c.traffic.hourly_limit} requests in the last hour ·{' '}
                          {c.traffic.daily_used} of {c.traffic.daily_limit} in 24 hours
                          {c.traffic.retry_at && ' · Retry after ' + date(c.traffic.retry_at)}
                        </Muted>
                      )}
                    </Stack>
                  </Link>
                ))}
                {!d.connections.length && <Muted>No connections</Muted>}
              </Section>
            </Panel>
            <Panel>
              <Section title="Storage">
                {d.roots.map((r) => (
                  <Link key={r.id} to="/settings/$section" params={{ section: 'folders' }}>
                    <Stack gap="xs">
                      <Row spread>
                        {r.path}
                        <Muted>
                          {!r.there
                            ? 'Unavailable'
                            : r.free_bytes == null
                              ? 'Free space unknown'
                              : bytes(r.free_bytes) + ' free'}
                        </Muted>
                      </Row>
                      {r.problem && <Notice>{r.problem.said}</Notice>}
                    </Stack>
                  </Link>
                ))}
              </Section>
            </Panel>
            <Panel>
              <Section title="Backups">
                <Link to="/settings/$section" params={{ section: 'backups' }}>
                  <Stack gap="xs">
                    {d.backups.last ? 'Last backup · ' + date(d.backups.last) : 'No backups yet'}
                    {d.backups.problem && <Notice>{d.backups.problem.said}</Notice>}
                  </Stack>
                </Link>
              </Section>
            </Panel>
          </Stack>
        )}
      </Data>
    </Page>
  )
}
