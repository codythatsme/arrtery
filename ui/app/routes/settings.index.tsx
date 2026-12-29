import { createFileRoute } from '@tanstack/react-router'
import { Link, Page, Grid, Panel, Stack, Text, Muted, Row } from '../design'
import { settings } from '../features/settings'
export const Route = createFileRoute('/settings/')({ component: Settings })
function Settings() {
  return (
    <Page title="Settings">
      <Grid kind="tiles">
        {settings.map(([section, label, Icon, , hint]) => (
          <Link key={section} to="/settings/$section" params={{ section }}>
            <Panel>
              <Stack gap="sm">
                <Row>
                  <Icon />
                  <Text strong>{label}</Text>
                </Row>
                <Muted>{hint}</Muted>
              </Stack>
            </Panel>
          </Link>
        ))}
      </Grid>
    </Page>
  )
}
