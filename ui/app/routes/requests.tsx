import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { useRead, useWrite } from '../api/client'
import type { Request, Choice } from '../api/schema'
import {
  Page,
  Panel,
  Grid,
  Poster,
  Stack,
  Row,
  Muted,
  Text,
  Button,
  Select,
  Avatar,
  Disclosure,
  Data,
  Empty,
  ErrorNote,
} from '../design'
import { bytes, date, kindName } from '../features/media'
import { OptionalQuality } from '../features/choices'
export const Route = createFileRoute('/requests')({ component: Requests })
const states: Record<string, string> = { asked: 'Pending', approved: 'Approved', declined: 'Declined' }
function Requests() {
  const [state, set] = useState('asked')
  const q = useRead('requests', { state })
  return (
    <Page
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
            d.requests.map((item) => <Review item={item} key={item.id} showStatus={!state} />)
          ) : (
            <Empty title={state ? 'No ' + states[state]?.toLowerCase() + ' requests' : 'No requests'} />
          )
        }
      </Data>
    </Page>
  )
}
function Review({ item: x, showStatus }: { item: Request; showStatus: boolean }) {
  const action = useWrite('POST requests/:id', { id: x.id })
  const [quality, choose] = useState<Choice | null>(null),
    [only, set] = useState<'' | 'new' | 'latest'>('')
  return (
    <Panel>
      <Grid kind="detail">
        <Poster item={x.title} />
        <Stack>
          <Row>
            <Avatar name={x.who.name} />
            <Text strong>{x.who.name}</Text>
            <Muted>
              {date(x.at)}
              {showStatus && ' · ' + states[x.state]}
            </Muted>
          </Row>
          <Text strong>
            {x.title.title} · {kindName(x.title.kind)} {x.title.year}
          </Text>
          {x.about && <Text>{x.about}</Text>}
          <Muted>{[x.label, x.much, bytes(x.about_bytes)].filter(Boolean).join(' · ')}</Muted>
          {x.state !== 'approved' && (
            <>
              <Disclosure title="Download options">
                {x.part === 'all' && x.title.kind === 'show' && (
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
                <OptionalQuality value={quality} onChange={choose} kind={x.title.kind} />
              </Disclosure>
              <Row>
                <Button
                  busy={action.isPending}
                  onClick={() => action.mutate({ do: 'approve', only: only || undefined, ...quality })}
                >
                  Approve
                </Button>
                {x.state === 'asked' && (
                  <Button disabled={action.isPending} onClick={() => action.mutate({ do: 'decline' })}>
                    Decline
                  </Button>
                )}
              </Row>
              <ErrorNote error={action.error} />
            </>
          )}
        </Stack>
      </Grid>
    </Panel>
  )
}
