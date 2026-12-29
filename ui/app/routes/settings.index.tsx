import { createFileRoute } from '@tanstack/react-router'
import { Link, Page, Grid, Section, Row, Grow } from '../design'
import { ChevronRight } from '../design/icons'
import { settings } from '../features/settings'
export const Route = createFileRoute('/settings/')({ component: Settings })
function Settings() {
  return (
    <Page title="Settings">
      <Grid kind="settings">
        {Object.entries(settings).map(([group, entries]) => (
          <Section key={group} title={group}>
            {entries.map(([section, label, Icon]) => (
              <Link key={section} to="/settings/$section" params={{ section }}>
                <Row nowrap>
                  <Icon />
                  <Grow>{label}</Grow>
                  <ChevronRight />
                </Row>
              </Link>
            ))}
          </Section>
        ))}
      </Grid>
    </Page>
  )
}
