import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useRead } from '../api/client'
import { Link, Button, Data, Empty, Page, Panel } from '../design'
import { ConnectionForm } from '../features/connections'

export const Route = createFileRoute('/settings/connection/$id')({ component: ConnectionSettings })

function ConnectionSettings() {
  const { id } = Route.useParams()
  const connections = useRead('connections')
  const parts = useRead('parts')
  const navigate = useNavigate()
  const back = { to: '/settings/$section', params: { section: 'connections' } } as const
  return (
    <Page
      narrow
      title="Edit connection"
      actions={
        <Button asChild>
          <Link {...back}>All connections</Link>
        </Button>
      }
    >
      <Data query={connections}>
        {({ connections }) => {
          const connection = connections.find((c) => String(c.id) === id)
          if (!connection) return <Empty title="Connection not found" />
          return (
            <Data query={parts}>
              {({ parts }) => {
                const part = parts.find((p) => p.id === connection.part)
                if (!part) return <Empty title="Extension unavailable" />
                return (
                  <Panel>
                    <ConnectionForm
                      key={id}
                      part={part}
                      connection={connection}
                      done={() => void navigate(back)}
                    />
                  </Panel>
                )
              }}
            </Data>
          )
        }}
      </Data>
    </Page>
  )
}
