import { createFileRoute } from '@tanstack/react-router'
import { useRef } from 'react'
import { useDebounced, useRead } from '../api/client'
import {
  Link,
  Button,
  Data,
  Empty,
  Field,
  Grid,
  Loading,
  Modal,
  Muted,
  Notice,
  Page,
  Row,
  Select,
  Stack,
} from '../design'
import { LibraryPages, LibraryTools } from '../design/library'
import { count } from '../format'
import { Cover, StatusTag, statuses } from '../features/media'
import { SearchTitles } from '../features/search'
import { useVisitState } from '../features/visit'

export const Route = createFileRoute('/library')({ component: Library })

const defaults = { page: 1, filter: '', kind: '', sort: '', status: '', selection: '', expanded: false }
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
  const [view, setView] = useVisitState(defaults)
  const { page, filter, kind, sort, status, selection, expanded } = view
  const input = useRef<HTMLInputElement>(null)
  function change(patch: Partial<typeof defaults>) {
    setView({ ...view, ...patch, page: 1 })
  }
  function go(page: number) {
    setView({ ...view, page })
    window.scrollTo({ top: 0 })
  }

  const tags = useRead('tags')
  const tag = tags.data?.tags.find((t) => String(t.id) === selection)
  const resolvingTag = !!selection && !tags.data
  const words = useDebounced(filter)
  const filtered = !!(filter.trim() || kind || status || tag || resolvingTag)
  function clearFilters() {
    change({ ...defaults, sort, expanded })
    input.current?.focus()
  }
  const query = useRead('titles', { words, kind, sort, status, tag: tag?.id, page }, !resolvingTag)
  const data = resolvingTag ? undefined : query.data
  const pagination = data && data.pages > 1 && (
    <LibraryPages current={Math.min(page, data.pages)} pages={data.pages} go={go} />
  )
  const summary = [
    kind && kinds.find(([value]) => value === kind)?.[1],
    status && states.find(([value]) => value === status)?.[1],
    tag?.name,
    sort === 'added' && 'Recently added first',
    sort === 'year' && 'Newest year first',
  ]
    .filter(Boolean)
    .join(' · ')
  const result = data
    ? count(data.total, 'title') + (data.total ? ' · ' + data.here.toLocaleString() + ' with files' : '')
    : ''
  return (
    <Page
      title="Library"
      actions={
        !data?.unknown && (
          <Button asChild>
            <Link to="/recognition">Review matches</Link>
          </Button>
        )
      }
    >
      <LibraryTools
        expanded={expanded}
        toggle={() => setView({ ...view, expanded: !expanded })}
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
        pagination={pagination}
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
      {resolvingTag ? (
        tags.isPending && <Loading />
      ) : (
        <Data query={query}>
          {({ titles, unknown, unnamed }) => (
            <Stack gap="lg">
              {unknown > 0 && (
                <Notice>
                  <Stack gap="xs">
                    {count(unknown, 'unidentified video')}
                    {unnamed.map((n) => (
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
              {titles.length ? (
                <Grid kind="posters">
                  {titles.map((item) => (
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
                (filtered || !unknown) && (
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
              {pagination}
            </Stack>
          )}
        </Data>
      )}
    </Page>
  )
}
