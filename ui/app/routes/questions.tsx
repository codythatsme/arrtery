import { ReviewButton } from '../features/reviews'
import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { useRead, useWrite } from '../api/client'
import type { Question } from '../api/schema'
import {
  Page,
  Panel,
  Row,
  Stack,
  Text,
  Muted,
  Button,
  Field,
  Form,
  Data,
  Empty,
  ErrorNote,
  Disclosure,
  Poster,
  List,
} from '../design'
import { Facts, FileName, Inspector, ItemHeading } from '../design/inspector'
import { MatchSource } from '../design/episode-picker'
import { FileVideo, Folder } from '../design/icons'
import { count } from '../format'
import { TitleLink } from '../features/media'
import { UnitsPicker } from '../features/choices'
export const Route = createFileRoute('/questions')({
  component: Questions,
  validateSearch: (q: Record<string, unknown>): { question?: string } => ({
    question: typeof q.question === 'string' ? q.question : undefined,
  }),
})
function Questions() {
  const q = useRead('questions')
  const { question } = Route.useSearch()
  return (
    <Page narrow title="Questions">
      <Data query={q}>
        {(d) =>
          d.questions.length ? (
            <Panel>
              {d.questions
                .toSorted((a, b) => Number(b.id === question) - Number(a.id === question))
                .map((x) => (
                  <Answer key={x.id} x={x} open={d.questions.length === 1 || x.id === question} />
                ))}
            </Panel>
          ) : (
            <Empty title="No unanswered questions" />
          )
        }
      </Data>
    </Page>
  )
}
function question(x: Question) {
  switch (x.kind) {
    case 'password':
      return 'Archive password needed'
    case 'episode':
      return 'Check episode match'
    case 'name':
      return 'Check title match'
    case 'files':
      return count(x.count, 'video') + ' missing'
    case 'downloads':
      return count(x.count, 'download') + ' missing'
    case 'spoilt':
      return x.count === 1 ? '1 copy failed' : x.count.toLocaleString() + ' copies failed'
    case 'unread':
      return 'Downloads paused'
  }
}
function Answer({ x, open }: { x: Question; open: boolean }) {
  const ask = useWrite('POST questions/:id', { id: x.id })
  const [password, set] = useState('')
  const missing = x.kind === 'files' || x.kind === 'downloads'
  const source = x.kind === 'unread' || missing
  const subject = x.title?.title || (source && x.name)
  return (
    <Inspector
      open={open}
      summary={
        <ItemHeading
          art={x.title && <Poster size="sm" item={x.title} />}
          name={subject || question(x)}
          detail={[x.label, subject && question(x)].filter(Boolean).join(' · ')}
        />
      }
    >
      <Text>{x.said}</Text>
      {(x.title || (x.name && !source)) && (
        <Facts
          items={[
            !!x.title && ['Title', <TitleLink item={x.title} />],
            !!x.name && !source && [x.kind === 'password' ? 'Archive' : 'File', <FileName name={x.name} />],
          ]}
        />
      )}
      {!!x.files.length && (
        <Disclosure
          title={
            x.kind === 'unread'
              ? 'Affected folders'
              : x.kind === 'downloads'
                ? 'Missing downloads'
                : 'Affected files'
          }
          icon={x.kind === 'unread' ? Folder : FileVideo}
          value={x.count}
        >
          <List>
            {x.files.map((file) => (
              <Stack key={file}>
                <FileName name={file} />
              </Stack>
            ))}
          </List>
          {x.count > x.files.length && <Muted>And {x.count - x.files.length} more</Muted>}
        </Disclosure>
      )}
      {x.kind === 'password' ? (
        <Form action="Unlock download" submit={() => ask.mutate({ password })} pending={ask.isPending}>
          <Field label="Archive password" type="password" required onValue={set} />
        </Form>
      ) : missing ? (
        <Row>
          <Button disabled={ask.isPending} onClick={() => ask.mutate({ removed: false })}>
            Download again
          </Button>
          <ReviewButton
            label="Keep removed"
            variant="ghost"
            disabled={ask.isPending}
            detail="Stop searching for replacements for these items."
            run={(prompt) => ask.mutateAsync({ removed: true }, prompt)}
          />
        </Row>
      ) : x.kind === 'spoilt' || x.kind === 'unread' ? (
        <Row>
          <ReviewButton
            label="Continue downloading"
            danger={false}
            disabled={ask.isPending}
            detail={
              x.kind === 'unread'
                ? 'Downloads may duplicate files in unreadable folders.'
                : 'Resume searching for working copies.'
            }
            run={(prompt) => ask.mutateAsync({ go_on: true }, prompt)}
          />
          <Button variant="ghost" disabled={ask.isPending} onClick={() => ask.mutate({ go_on: false })}>
            Stop searching
          </Button>
        </Row>
      ) : (
        <Row spread>
          {x.could_be.length === 1 ? (
            <Button disabled={ask.isPending} onClick={() => ask.mutate({ units: [x.could_be[0]!.unit] })}>
              {x.title?.kind === 'film'
                ? 'Match film'
                : 'Match ' + [x.could_be[0]!.label, x.could_be[0]!.title].filter(Boolean).join(' · ')}
            </Button>
          ) : (
            x.could_be.length > 1 && (
              <UnitsPicker
                action="Match episodes"
                trigger={<Button disabled={ask.isPending}>Choose episodes</Button>}
                items={x.could_be}
                onSave={(units, present) => ask.mutateAsync({ units }, present)}
              >
                {x.name && <MatchSource name={x.name} reason={x.said} />}
              </UnitsPicker>
            )
          )}
          <ReviewButton
            label="Ignore match"
            variant="ghost"
            disabled={ask.isPending}
            detail="Exclude this match from future searches."
            run={(prompt) => ask.mutateAsync({ never: true }, prompt)}
          />
        </Row>
      )}
      <ErrorNote error={ask.directError} />
    </Inspector>
  )
}
