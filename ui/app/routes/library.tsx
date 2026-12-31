import { createFileRoute, useLocation } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { usePages, useDebounced, useRead } from '../api/client'
import {
  Link,
  Button,
  Data,
  Empty,
  Field,
  Grid,
  Modal,
  More,
  Muted,
  Notice,
  Page,
  Row,
  Select,
  Stack,
} from '../design'
import { LibraryTools } from '../design/library'
import { count } from '../format'
import { Cover, StatusTag, statuses } from '../features/media'
import { SearchTitles } from '../features/search'

export const Route = createFileRoute('/library')({ component: Library })

const defaults = { filter: '', kind: '', sort: '', status: '', selection: '', expanded: false }
const kinds = [
  ['', 'All titles'],
  ['film', 'Films'],
  ['show', 'TV shows'],
] as const
const states = [['', 'Any status'], ['missing', 'Missing'], ...Object.entries(statuses)] as const
const sorts = [
  ['', 'Name'],
  ['added', 'Recently added'],
  ['year', 'Year'],
] as const

function Library() {
  // Restore this visit on Back without putting search text in the URL or browser storage.
  const entry = useLocation({ select: (location) => location.state.__TSR_key })
  const client = useQueryClient()
  const key = ['library-view', entry]
  const [view, setView] = useState(() => client.getQueryData<typeof defaults>(key) ?? defaults)
  const { filter, kind, sort, status, selection, expanded } = view
  const input = useRef<HTMLInputElement>(null)
  function change(patch: Partial<typeof defaults>) {
    const next = { ...view, ...patch }
    setView(next)
    client.setQueryData(key, next)
  }

  const tags = useRead('tags')
  const tag = tags.data?.tags.find((t) => String(t.id) === selection)
  const words = useDebounced(filter)
  const filtered = !!(filter.trim() || kind || status || tag)
  function clearFilters() {
    change({ ...defaults, sort, expanded })
    input.current?.focus()
  }
  const query = usePages('titles', { words, kind, sort, status, tag: tag?.id }, !selection || !tags.isPending)
  const first = query.data?.pages[0]
  const summary = [
    kind && kinds.find(([value]) => value === kind)?.[1],
    status && states.find(([value]) => value === status)?.[1],
    tag?.name,
    sort === 'added' && 'Recently added first',
    sort === 'year' && 'Newest year first',
  ]
    .filter(Boolean)
    .join(' · ')
  const result = first
    ? count(first.total, 'title') + (first.total ? ' · ' + first.here.toLocaleString() + ' with files' : '')
    : ''
  return (
    <Page
      title="Library"
      actions={
        !first?.unknown && (
          <Button asChild>
            <Link to="/recognition">Review matches</Link>
          </Button>
        )
      }
    >
      <LibraryTools
        expanded={expanded}
        toggle={() => change({ expanded: !expanded })}
        field={
          <Field
            ref={input}
            label="Filter by title"
            type="search"
            value={filter}
            onValue={(filter) => change({ filter })}
          />
        }
        summary={summary}
        result={result}
        clear={filtered ? clearFilters : undefined}
      >
        <Select label="Type" value={kind} onValue={(kind) => change({ kind })} options={kinds} />
        <Select label="Status" value={status} onValue={(status) => change({ status })} options={states} />
        <Select
          label="Tags"
          value={tag ? String(tag.id) : ''}
          disabled={!tags.data?.tags.length}
          onValue={(selection) => change({ selection })}
          options={[
            [
              '',
              tags.isPending
                ? 'Loading…'
                : !tags.data
                  ? 'Unavailable'
                  : tags.data.tags.length
                    ? 'All tags'
                    : 'No tags',
            ],
            ...(tags.data?.tags ?? []).map((t) => [String(t.id), t.name] as const),
          ]}
        />
        <Select label="Sort by" value={sort} onValue={(sort) => change({ sort })} options={sorts} />
      </LibraryTools>
      {tags.error && (
        <Notice tone="danger">
          <Row spread>
            Couldn’t load tags. {tags.error.message}
            <Button size="sm" onClick={() => tags.refetch()}>
              Retry tags
            </Button>
          </Row>
        </Notice>
      )}
      <Data query={query}>
        {({ pages }) => {
          const first = pages[0]!
          const all = pages.flatMap((p) => p.titles)
          return (
            <Stack gap="lg">
              {first.unknown > 0 && (
                <Notice>
                  <Stack gap="xs">
                    {count(first.unknown, 'unidentified video')}
                    {first.unnamed.map((n) => (
                      <Muted key={n}>{n}</Muted>
                    ))}
                    <Row>
                      <Button asChild size="sm">
                        <Link to="/recognition">Review matches</Link>
                      </Button>
                    </Row>
                  </Stack>
                </Notice>
              )}
              {all.length ? (
                <Grid kind="posters">
                  {all.map((item) => (
                    <Cover
                      key={item.id}
                      item={item}
                      extra={
                        <Row>
                          {item.status === 'here' ? (
                            <Muted>Available</Muted>
                          ) : (
                            <StatusTag status={item.status} />
                          )}
                          {item.kind === 'show' && (
                            <Muted>
                              {item.here}/{item.of}
                              {item.status === 'suspect' && ' in library'}
                            </Muted>
                          )}
                        </Row>
                      }
                    />
                  ))}
                </Grid>
              ) : (
                (filtered || !first.unknown) && (
                  <Empty title={filtered ? 'No matching titles' : 'Your library is empty'}>
                    {filtered && <Muted>Try a different title or clear the filters.</Muted>}
                    {words ? (
                      <Modal title="Search catalogues" trigger={<Button>Search catalogues</Button>}>
                        <SearchTitles mode="add" initial={words} />
                      </Modal>
                    ) : (
                      <Button asChild>
                        <Link to="/add">Search catalogues</Link>
                      </Button>
                    )}
                  </Empty>
                )
              )}
              <More query={query} />
            </Stack>
          )
        }}
      </Data>
    </Page>
  )
}
