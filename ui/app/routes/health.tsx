import { createFileRoute } from '@tanstack/react-router'
import { useRead } from '../api/client'
import { Link, Page, Data, Panel, Section, Row, Muted, Badge, Button, Notice, Stack } from '../design'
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
                  <Stack key={c.id} gap="xs">
                    <Row spread>
                      <Link to="/settings/connection/$id" params={{ id: String(c.id) }}>
                        {c.name}
                      </Link>
                      <Badge tone={c.problem ? 'warning' : 'success'}>
                        {c.problem ? 'Check connection' : 'Connected'}
                      </Badge>
                    </Row>
                    {c.problem && <Notice>{c.problem.said}</Notice>}
                  </Stack>
                ))}
                {!d.connections.length && <Muted>No connections</Muted>}
              </Section>
            </Panel>
            <Panel>
              <Section title="Storage">
                {d.roots.map((r) => (
                  <Stack key={r.id} gap="xs">
                    <Row spread>
                      <Link to="/settings/$section" params={{ section: 'folders' }}>
                        {r.path}
                      </Link>
                      <Muted>{r.there ? bytes(r.free_bytes) + ' free' : 'Unavailable'}</Muted>
                    </Row>
                    {r.problem && <Notice>{r.problem.said}</Notice>}
                  </Stack>
                ))}
              </Section>
            </Panel>
            <Panel>
              <Section title="Backups">
                <Link to="/settings/$section" params={{ section: 'backups' }}>
                  Last backup · {date(d.backups.last)}
                </Link>
                {d.backups.problem && <Notice>{d.backups.problem.said}</Notice>}
              </Section>
            </Panel>
          </Stack>
        )}
      </Data>
    </Page>
  )
}
