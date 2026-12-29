import type { Prompt } from '../api/review'
import { ReviewButton } from './reviews'
import { useState } from 'react'
import { useDebounced, usePages, useWrite } from '../api/client'
import {
  Badge,
  Button,
  Confirm,
  Data,
  Empty,
  ErrorNote,
  Field,
  Link,
  List,
  More,
  Muted,
  Row,
  Stack,
  Text,
} from '../design'
import { date } from './media'

export function ReleaseActions({
  unit,
  offer,
  download,
}: {
  unit: number
  offer: string
  download: (prompt: Prompt) => Promise<unknown>
}) {
  const [open, show] = useState(false)
  const [reason, set] = useState('')
  const block = useWrite('POST blocklist', {}, () => show(false))
  if (!open)
    return (
      <>
        <ReviewButton
          label="Download release"
          detail="This replaces the current download. Earlier videos stay unless cleanup is enabled in Removed videos."
          run={download}
        />
        <Button onClick={() => show(true)}>Block release</Button>
      </>
    )
  return (
    <Stack gap="sm">
      <Muted>
        Skip this upload for this title on every downloader, including any episodes in a pack. Other releases
        stay available.
      </Muted>
      <Field
        label="Reason (optional)"
        value={reason}
        onValue={set}
        maxLength={160}
        placeholder="Unwanted release"
      />
      <ErrorNote error={block.error} />
      <Row>
        <Button
          variant="primary"
          busy={block.isPending}
          onClick={() => block.mutate({ unit, offer, reason: reason.trim() || 'Unwanted release' })}
        >
          Confirm block
        </Button>
        <Button disabled={block.isPending} onClick={() => show(false)}>
          Cancel
        </Button>
      </Row>
    </Stack>
  )
}

export function Unblock({ id }: { id: number }) {
  const remove = useWrite('DELETE blocklist/:id', { id })
  return (
    <Confirm
      label="Unblock release"
      danger={false}
      detail="Allow this release in future searches. Existing requests may download it. Retry limits still apply."
      run={() => remove.mutateAsync(undefined)}
    />
  )
}

export function Blocklist() {
  const [words, search] = useState('')
  const list = usePages('blocklist', { words: useDebounced(words) })
  return (
    <Stack gap="lg">
      <Muted>
        These releases stay blocked for their title until you unblock them. Temporary download failures expire
        separately.
      </Muted>
      <Field
        label="Search blocked releases"
        type="search"
        placeholder="Title, release, site or reason"
        value={words}
        onValue={search}
      />
      <Data query={list}>
        {({ pages }) => (
          <Stack>
            {!pages[0]?.blocks.length && (
              <Empty title={words.trim() ? 'No matching releases' : 'No blocked releases'} />
            )}
            <List>
              {pages
                .flatMap((p) => p.blocks)
                .map((b) => (
                  <Stack key={b.id} gap="sm">
                    <Row>
                      <Link to="/title/$id" params={{ id: String(b.title) }}>
                        {b.name}
                      </Link>
                      <Badge tone="muted">
                        {b.origin === 'owner'
                          ? 'Blocked by you'
                          : b.origin === 'arrtery'
                            ? 'arrtery'
                            : b.origin + ' · exact name'}
                      </Badge>
                    </Row>
                    <Text strong>{b.release}</Text>
                    <Text>{b.reason}</Text>
                    <Muted>
                      {[b.site, b.way, b.at ? date(b.at) : 'Date unknown'].filter(Boolean).join(' · ')}
                    </Muted>
                    <Row>
                      <Unblock id={b.id} />
                    </Row>
                  </Stack>
                ))}
            </List>
            <More query={list} />
          </Stack>
        )}
      </Data>
    </Stack>
  )
}
