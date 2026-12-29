import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { usePages, useDebounced, useRead } from '../api/client'
import {
  Link,
  Button,
  Data,
  Empty,
  ErrorNote,
  Field,
  Grid,
  More,
  Muted,
  Notice,
  Page,
  Row,
  Select,
  Stack,
} from '../design'
import { count } from '../format'
import { Cover, StatusTag, statuses } from '../features/media'
export const Route = createFileRoute('/library')({ component: Library })
function Library() {
  const [filter, set] = useState(''),
    [kind, change] = useState(''),
    [sort, order] = useState(''),
    [status, show] = useState(''),
    [selection, select] = useState('')
  const tags = useRead('tags')
  const tag = tags.data?.tags.find((t) => String(t.id) === selection)?.id
  const words = useDebounced(filter)
  const filtered = !!(words || kind || status || tag)
  function clearFilters() {
    set('')
    change('')
    show('')
    select('')
  }
  const query = usePages('titles', { words, kind, sort, status, tag })
  return (
    <Page
      title="Library"
      actions={
        <Button asChild>
          <Link to="/recognition">Review matches</Link>
        </Button>
      }
    >
      <Grid kind="filters">
        <Field label="Filter by title" type="search" value={filter} onValue={set} />

        <Select
          label="Type"
          value={kind}
          onValue={change}
          options={[
            ['', 'All titles'],
            ['film', 'Films'],
            ['show', 'TV shows'],
          ]}
        />
        <Select
          label="Status"
          value={status}
          onValue={show}
          options={[['', 'Any status'], ['missing', 'Missing'], ...Object.entries(statuses)]}
        />
        <Select
          label="Tags"
          value={tag ? String(tag) : ''}
          disabled={!tags.data}
          onValue={select}
          options={[['', 'All tags'], ...(tags.data?.tags ?? []).map((t) => [String(t.id), t.name] as const)]}
        />
        <Select
          label="Sort by"
          value={sort}
          onValue={order}
          options={[
            ['', 'Name'],
            ['added', 'Recently added'],
            ['year', 'Year'],
          ]}
        />
      </Grid>
      <ErrorNote error={tags.error} />
      <Data query={query}>
        {({ pages }) => {
          const first = pages[0]!
          const all = pages.flatMap((p) => p.titles)
          return (
            <Stack gap="lg">
              {!!all.length && (
                <Row spread>
                  <Muted>
                    {count(first.total, 'title')} · {first.here.toLocaleString()} with files
                  </Muted>
                  {filtered && (
                    <Button variant="link" onClick={clearFilters}>
                      Clear filters
                    </Button>
                  )}
                </Row>
              )}
              {first.unknown > 0 && (
                <Notice>
                  <Link to="/recognition">{count(first.unknown, 'unidentified video')} · Review matches</Link>
                  {first.unnamed.map((n) => (
                    <Stack key={n}>{n}</Stack>
                  ))}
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
                <Empty title={filtered ? 'No matching titles' : 'Your library is empty'}>
                  {filtered && <Button onClick={clearFilters}>Clear filters</Button>}
                  <Button asChild variant={filtered ? 'link' : 'outline'}>
                    <Link to="/add">Search catalogues</Link>
                  </Button>
                </Empty>
              )}
              <More query={query} />
            </Stack>
          )
        }}
      </Data>
    </Page>
  )
}
