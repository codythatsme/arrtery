import { useState, type ReactNode } from 'react'
import {
  Link,
  Badge,
  Button,
  Data,
  Empty,
  Field,
  Grid,
  Grow,
  List,
  Muted,
  Poster,
  Row,
  Stack,
  Text,
} from '../design'
import { CoverTitle } from '../design/layout'
import { useDebounced, useRead } from '../api/client'
import type { Found, Status, TitleRef } from '../api/schema'

export const bytes = (n: number | null) => {
  if (n == null) return 'Unknown size'
  const i = Math.min(4, Math.max(0, Math.floor(Math.log10(Math.max(n, 1)) / 3)))
  return +(n / 1000 ** i).toFixed(i === 4 ? 2 : 1) + ' ' + ['B', 'KB', 'MB', 'GB', 'TB'][i]
}
export const date = (t: number | null) =>
  t ? new Date(t * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'Never'
export const kindName = (k: 'film' | 'show') => (k === 'film' ? 'Film' : 'TV show')
export const statuses: Record<Status, string> = {
  here: 'Available',
  not_out: 'Upcoming',
  wanted: 'Wanted',
  fetching: 'Downloading',
  filing: 'Importing',
  ordered: 'Queued',
  suspect: 'File unavailable',
  unwanted: 'Unmonitored',
}
export function StatusTag({ status }: { status: Status }) {
  return (
    <Badge
      tone={
        status === 'here'
          ? 'success'
          : status === 'suspect'
            ? 'warning'
            : status === 'fetching' || status === 'filing' || status === 'ordered'
              ? 'blue'
              : 'muted'
      }
    >
      {statuses[status]}
    </Badge>
  )
}
export function TitleLink({ item, children }: { item: TitleRef; children?: ReactNode }) {
  return (
    <TitleRow item={item}>
      <Text strong>{children ?? item.title}</Text>
    </TitleRow>
  )
}
export function TitleRow({ item, children }: { item: TitleRef; children: ReactNode }) {
  return item.id ? (
    <Link to="/title/$id" params={{ id: String(item.id) }}>
      {children}
    </Link>
  ) : (
    <>{children}</>
  )
}
export function Cover({ item, extra }: { item: TitleRef; extra?: ReactNode }) {
  return (
    <Link to="/title/$id" params={{ id: String(item.id) }} title={item.title}>
      <Stack gap="sm">
        <Poster item={item} />
        <Stack gap="xs">
          <CoverTitle>{item.title}</CoverTitle>
          <Muted>
            {kindName(item.kind)}
            {item.year && ' · ' + item.year}
          </Muted>
        </Stack>
        {extra}
      </Stack>
    </Link>
  )
}
export function FoundLink({ item }: { item: Found }) {
  const first = item.ids[0]
  const row = (
    <Row nowrap>
      <Poster item={item} size="sm" />
      <Grow>
        <Stack gap="xs">
          <Text strong>{item.title}</Text>
          <Muted>{[kindName(item.kind), item.year].filter(Boolean).join(' · ')}</Muted>
        </Stack>
      </Grow>
      {item.status ? <StatusTag status={item.status} /> : first && <Muted>Add</Muted>}
    </Row>
  )
  return item.id ? (
    <Link to="/title/$id" params={{ id: String(item.id) }}>
      {row}
    </Link>
  ) : first ? (
    <Link to="/find/$kind/$key" params={{ kind: item.kind, key: first.key + ':' + first.value }}>
      {row}
    </Link>
  ) : (
    row
  )
}
export function SearchTitles({
  local = true,
  initial = '',
  choose,
  kind,
}: {
  local?: boolean
  initial?: string
  choose?: (f: Found) => void
  kind?: string
}) {
  const [input, set] = useState(initial)
  const words = useDebounced(input)
  const own = useRead('titles', { words, kind }, local && !!words)
  const results = useRead('find', { words, kind }, !!words)
  return (
    <Stack>
      <Field label="Search films and shows" type="search" autoFocus value={input} onValue={set} />
      {words && local && own.data && own.data.titles.length > 0 && (
        <>
          <Text strong>In your library</Text>
          <Grid kind="tiles">
            {own.data.titles.slice(0, 6).map((t) => (
              <TitleLink key={t.id} item={t} />
            ))}
          </Grid>
        </>
      )}
      {words && (
        <Data query={results}>
          {(d) => (
            <Stack>
              {d.problem && <Muted>{d.problem.said}</Muted>}
              {d.looking && <Muted>Searching catalogues…</Muted>}
              {!d.looking &&
                !d.problem &&
                !d.found.length &&
                (!local || (own.data && !own.data.titles.length)) && (
                  <Empty title="No matches">Try another title.</Empty>
                )}
              <List>
                {d.found.map((item, i) =>
                  choose ? (
                    <Button key={i} variant="row" onClick={() => choose(item)}>
                      <Text>{[item.title, item.year].filter(Boolean).join(' · ')}</Text>
                      <Muted>Select</Muted>
                    </Button>
                  ) : (
                    <FoundLink item={item} key={i} />
                  ),
                )}
              </List>
            </Stack>
          )}
        </Data>
      )}
    </Stack>
  )
}
