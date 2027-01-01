import type { Prompt } from '../api/review'
import { ReviewButton } from './reviews'
import { useState } from 'react'
import { useDebounced, usePages, useWrite } from '../api/client'
import {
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
} from '../design'
import { ActionRow, Facts, FileName, Inspector, ItemHeading } from '../design/inspector'
import { Ban, Download } from '../design/icons'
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
          variant="row"
          icon={Download}
          detail="This replaces the current download. Earlier videos stay unless cleanup is enabled in Removed videos."
          run={download}
        />
        <ActionRow icon={Ban} onClick={() => show(true)}>
          Block release
        </ActionRow>
      </>
    )
  return (
    <Stack gap="sm">
      <Muted>Blocks the entire release, including all episodes in a pack.</Muted>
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
          Block this release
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
      detail="Existing requests may download this release again. Retry limits still apply."
      run={() => remove.mutateAsync(undefined)}
    />
  )
}

export function Blocklist() {
  const [words, search] = useState('')
  const list = usePages('blocklist', { words: useDebounced(words) })
  return (
    <Stack gap="lg">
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
                  <Inspector
                    key={b.id}
                    summary={
                      <ItemHeading name={b.name} detail={<FileName name={b.release} />} status={b.reason} />
                    }
                  >
                    <Facts
                      items={[
                        [
                          'Title',
                          <Link to="/title/$id" params={{ id: String(b.title) }}>
                            {b.name}
                          </Link>,
                        ],
                        [
                          'Blocked by',
                          b.origin === 'owner'
                            ? 'You'
                            : b.origin === 'arrtery'
                              ? 'arrtery'
                              : b.origin + ' (exact name)',
                        ],
                        !!b.site && ['Site', b.site],
                        !!b.way && ['Method', b.way],
                        ['Date', b.at ? date(b.at) : 'Date unknown'],
                      ]}
                    />
                    <Row>
                      <Unblock id={b.id} />
                    </Row>
                  </Inspector>
                ))}
            </List>
            <More query={list} />
          </Stack>
        )}
      </Data>
    </Stack>
  )
}
