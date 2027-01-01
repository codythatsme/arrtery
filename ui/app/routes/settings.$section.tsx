import { createFileRoute } from '@tanstack/react-router'
import { Link, Button, Page, Panel, Empty } from '../design'
import { settings } from '../features/settings'
export const Route = createFileRoute('/settings/$section')({ component: Preference })
function Preference() {
  const { section } = Route.useParams()
  const spec = Object.values(settings)
    .flat()
    .find(([k]) => k === section)
  if (!spec)
    return (
      <Empty title="Unknown setting">
        <Link to="/settings">Open settings</Link>
      </Empty>
    )
  const [, label, , Screen] = spec
  return (
    <Page
      narrow
      title={label}
      actions={
        <Button asChild>
          <Link to="/settings">All settings</Link>
        </Button>
      }
    >
      {section === 'connections' || section === 'cleanup' ? (
        <Screen />
      ) : (
        <Panel>
          <Screen />
        </Panel>
      )}
    </Page>
  )
}
