import { ReviewButton } from '../features/reviews'
import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { useRead, useWrite } from '../api/client'
import type { Question } from '../api/schema'
import { Page, Panel, Row, Stack, Text, Muted, Button, Field, Form, Data, Empty, ErrorNote } from '../design'
import { TitleLink } from '../features/media'
import { UnitsPicker } from '../features/choices'
export const Route = createFileRoute('/questions')({ component: Questions })
function Questions() {
  const q = useRead('questions')
  return (
    <Page narrow title="Questions">
      <Data query={q}>
        {(d) =>
          d.questions.length ? (
            d.questions.map((x) => <Answer key={x.id} x={x} />)
          ) : (
            <Empty title="All caught up" />
          )
        }
      </Data>
    </Page>
  )
}
function Answer({ x }: { x: Question }) {
  const ask = useWrite('POST questions/:id', { id: x.id })
  const [password, set] = useState('')
  return (
    <Panel>
      <Stack>
        {x.title && <TitleLink item={x.title} />}
        <Text strong>{x.said}</Text>
        <Muted>
          {x.name} {x.label}
        </Muted>
        {x.files.map((file) => (
          <Muted key={file}>{file}</Muted>
        ))}
        {x.kind === 'password' ? (
          <Form action="Unlock download" submit={() => ask.mutate({ password })} pending={ask.isPending}>
            <Field label="Archive password" type="password" required onValue={set} />
          </Form>
        ) : (
          <Row>
            {x.kind === 'files' || x.kind === 'downloads' ? (
              <>
                <Button onClick={() => ask.mutate({ removed: false })}>Download again</Button>
                <ReviewButton
                  label="Confirm removal"
                  detail="These items will stay removed."
                  run={(prompt) => ask.mutateAsync({ removed: true }, prompt)}
                />
              </>
            ) : x.kind === 'spoilt' || x.kind === 'unread' ? (
              <>
                <ReviewButton
                  label="Continue downloading"
                  danger={false}
                  detail={
                    x.kind === 'unread'
                      ? 'Downloads may duplicate files in unreadable folders.'
                      : 'Resume searching for working copies.'
                  }
                  run={(prompt) => ask.mutateAsync({ go_on: true }, prompt)}
                />
                <Button onClick={() => ask.mutate({ go_on: false })}>Stop searching</Button>
              </>
            ) : (
              <>
                {x.could_be.map((u) => (
                  <Button key={u.unit} onClick={() => ask.mutate({ units: [u.unit] })}>
                    {u.label} {u.title}
                  </Button>
                ))}
                {x.could_be.length > 1 && (
                  <UnitsPicker
                    action="Match several"
                    items={x.could_be}
                    onSave={(units) => ask.mutateAsync({ units })}
                  />
                )}
                <ReviewButton
                  label="Ignore"
                  detail="Ignore this match in future."
                  run={(prompt) => ask.mutateAsync({ never: true }, prompt)}
                />
              </>
            )}
          </Row>
        )}
        <ErrorNote error={ask.error} />
      </Stack>
    </Panel>
  )
}
