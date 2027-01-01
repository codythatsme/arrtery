import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { useRead, useWrite } from '../api/client'
import type { Request, Choice } from '../api/schema'
import {
  Page,
  Panel,
  Poster,
  Row,
  Muted,
  Text,
  Button,
  Select,
  Avatar,
  Data,
  Empty,
  ErrorNote,
} from '../design'
import { Inspector, ItemHeading, Synopsis } from '../design/inspector'
import { bytes, date, kindName } from '../features/media'
import { OptionalQuality, sizeNames } from '../features/choices'
import { resolution } from '../format'
export const Route = createFileRoute('/requests')({ component: Requests })
const states: Record<string, string> = { asked: 'Pending', approved: 'Approved', declined: 'Declined' }
function Requests() {
  const [state, set] = useState('asked')
  const q = useRead('requests', { state })
  return (
    <Page
      narrow
      title="Requests"
      actions={
        <Select
          compact
          label="Status"
          value={state}
          onValue={set}
          options={[...Object.entries(states), ['', 'All requests']]}
        />
      }
    >
      <Data query={q}>
        {(d) =>
          d.requests.length ? (
            <Panel>
              {d.requests.map((item) => (
                <Review item={item} key={item.id} showStatus={!state} single={d.requests.length === 1} />
              ))}
            </Panel>
          ) : (
            <Empty title={state ? 'No ' + states[state]?.toLowerCase() + ' requests' : 'No requests'} />
          )
        }
      </Data>
    </Page>
  )
}
function Review({ item: x, showStatus, single }: { item: Request; showStatus: boolean; single: boolean }) {
  const action = useWrite('POST requests/:id', { id: x.id })
  const [quality, choose] = useState<Choice | null>(null),
    [only, set] = useState<'' | 'new' | 'latest'>('')
  const selection = [
    only === 'latest' ? 'Latest season' : only === 'new' ? 'New episodes' : '',
    quality && resolution(quality.resolution),
    quality && sizeNames[quality.size],
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <Inspector
      open={single}
      summary={
        <ItemHeading
          art={<Poster size="sm" item={x.title} />}
          name={x.title.title}
          detail={[kindName(x.title.kind), x.title.year, x.label].filter(Boolean).join(' · ')}
          status={[x.who.name, showStatus && states[x.state], selection || bytes(x.about_bytes)]
            .filter(Boolean)
            .join(' · ')}
        />
      }
    >
      <Row>
        <Avatar name={x.who.name} />
        <Text strong>{x.who.name}</Text>
        <Muted>{date(x.at)}</Muted>
      </Row>
      {x.much && <Text>{x.much}</Text>}
      <Synopsis text={x.about} />
      {x.state !== 'approved' && x.part === 'all' && x.title.kind === 'show' && (
        <Select
          label="Episodes"
          value={only}
          onValue={set}
          options={[
            ['', 'All episodes'],
            ['new', 'New episodes'],
            ['latest', 'Latest season'],
          ]}
        />
      )}
      {x.state !== 'approved' && <OptionalQuality value={quality} onChange={choose} kind={x.title.kind} />}
      {x.state !== 'approved' && (
        <>
          <Row>
            <Button
              variant="primary"
              busy={action.isPending}
              onClick={() => action.mutate({ do: 'approve', only: only || undefined, ...quality })}
            >
              Approve
            </Button>
            {x.state === 'asked' && (
              <Button
                variant="ghost"
                disabled={action.isPending}
                onClick={() => action.mutate({ do: 'decline' })}
              >
                Decline
              </Button>
            )}
          </Row>
          <ErrorNote error={action.error} />
        </>
      )}
    </Inspector>
  )
}
