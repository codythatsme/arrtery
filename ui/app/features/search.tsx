import { useEffect, useState, type ReactNode } from 'react'
import { useDebounced, usePages, useRead } from '../api/client'
import type { Found } from '../api/schema'
import { Button, Empty, Field, Link, More, Muted, Notice, Poster, Row, Stack, Text } from '../design'
import { ResultGroup, ResultRow, SearchPanel } from '../design/search'
import { count } from '../format'
import { kindName, StatusTag } from './media'
import { groupResults, type SearchHit } from './search-results'

const previewLimit = 6
type Draft = readonly [string, (value: string) => void]
type SearchOptions =
  | { mode: 'search' }
  | { mode: 'add'; initial?: string; draft?: Draft }
  | { mode: 'import'; draft: Draft; select: (item: SearchHit) => void }
  | { mode: 'match'; kind: string; match: (item: Found) => void; pending: boolean }

function Result({ item, options, detail }: { item: SearchHit; options: SearchOptions; detail?: string }) {
  const first = 'ids' in item && item.ids[0]
  function row(action: ReactNode) {
    return (
      <ResultRow poster={<Poster item={item} size="sm" />} action={action}>
        <Text strong>{item.title}</Text>
        <Muted>{[kindName(item.kind), item.year].filter(Boolean).join(' · ')}</Muted>
        {detail && <Muted>{detail}</Muted>}
      </ResultRow>
    )
  }
  if (options.mode === 'match' && 'ids' in item)
    return (
      <Button variant="row" disabled={options.pending} onClick={() => options.match(item)}>
        {row('Match')}
      </Button>
    )
  if (item.id) {
    if (options.mode === 'import')
      return (
        <Button variant="row" onClick={() => options.select(item)}>
          {row('Select')}
        </Button>
      )
    return (
      <Link to="/title/$id" params={{ id: String(item.id) }}>
        {row(item.status && <StatusTag status={item.status} />)}
      </Link>
    )
  }
  if (first)
    return (
      <Link to="/find/$kind/$key" params={{ kind: item.kind, key: first.key + ':' + first.value }}>
        {row('Add')}
      </Link>
    )
  return row(null)
}

function SearchError({
  message,
  retry,
  setup,
  retryAt = 0,
  fetching,
}: {
  message: string
  retry: () => void
  setup?: boolean
  retryAt?: number
  fetching: boolean
}) {
  const [queued, queue] = useState(false)
  useEffect(() => {
    if (!queued) return
    const timer = setTimeout(
      () => {
        queue(false)
        retry()
      },
      Math.max(0, retryAt - Date.now()),
    )
    return () => clearTimeout(timer)
  }, [queued, retryAt, retry])
  return (
    <Notice tone="danger">
      <Stack gap="sm">
        {message}
        <Row>
          {setup ? (
            <Button size="sm" asChild>
              <Link to="/settings/$section" params={{ section: 'connections' }}>
                Open Connections
              </Link>
            </Button>
          ) : (
            <Button size="sm" disabled={queued || fetching} onClick={() => queue(true)}>
              {queued || fetching ? 'Retrying…' : 'Try again'}
            </Button>
          )}
        </Row>
      </Stack>
    </Notice>
  )
}

export function SearchTitles(options: SearchOptions) {
  const local = useState('initial' in options ? (options.initial ?? '') : '')
  const [input, set] = 'draft' in options && options.draft ? options.draft : local
  const [expanded, expand] = useState(false)
  const words = useDebounced(input)
  const term = input.trim()
  const recent = !term && options.mode === 'search'
  const tooLong = new TextEncoder().encode(term).length > 200
  const searching = !!words && words === term
  const readLibrary = recent || (searching && (options.mode === 'search' || options.mode === 'import'))
  const readCatalogues = searching && !tooLong
  const kind = options.mode === 'match' ? options.kind : undefined
  const own = usePages('titles', recent ? { sort: 'added' } : { words }, readLibrary)
  const results = useRead('find', { words, kind }, readCatalogues)
  const data = readCatalogues ? results.data : undefined
  const cards = readLibrary ? (own.data?.pages.flatMap((p) => p.titles) ?? []) : []
  const { library, catalogue } = groupResults(cards, data?.found ?? [])
  const preview = readLibrary && !expanded ? library.slice(0, previewLimit) : library
  const libraryError = readLibrary && own.error
  const catalogueError = readCatalogues && (results.error?.message ?? data?.problem?.said)
  const loadingLibrary = readLibrary && own.isPending
  const loading = loadingLibrary || (readCatalogues && !results.error && (results.isPending || data?.looking))
  const total = library.length + catalogue.length
  const empty = (searching || recent) && !loading && !total && !libraryError && !catalogueError && !tooLong
  const summary = total ? count(total, 'result') + ' loaded' : empty ? 'No matches' : ''
  const hits = [...library, ...catalogue]

  function render(item: SearchHit, index: number) {
    const first = 'ids' in item && item.ids[0]
    const namesake =
      'ids' in item &&
      hits.some(
        (other) =>
          other !== item &&
          other.title === item.title &&
          other.year === item.year &&
          other.kind === item.kind,
      )
    return (
      <Result
        key={item.id ?? (first ? first.key + ':' + first.value : 'unknown-' + index)}
        item={item}
        options={options}
        detail={namesake ? item.about : undefined}
      />
    )
  }

  return (
    <SearchPanel
      quick={options.mode === 'search'}
      query={words}
      field={
        <Field
          label="Search films and shows"
          type="search"
          autoFocus
          value={input}
          invalid={tooLong ? 'Shorten the title to search catalogues.' : undefined}
          onValue={(value) => {
            set(value)
            expand(false)
          }}
        />
      }
      announcement={searching && !loading ? summary : ''}
    >
      {!!library.length && (
        <ResultGroup
          title={recent ? 'Recently added' : 'In your library'}
          focusIndex={expanded ? previewLimit : undefined}
        >
          {preview.map(render)}
          {searching &&
            !expanded &&
            (preview.length < library.length || (readLibrary && own.hasNextPage)) && (
              <Button variant="link" onClick={() => expand(true)}>
                Show more library matches
              </Button>
            )}
          {expanded && !own.isFetchNextPageError && <More query={own} />}
        </ResultGroup>
      )}
      {libraryError && (
        <SearchError
          message={'Library search failed. ' + libraryError.message}
          retry={own.isFetchNextPageError ? own.fetchNextPage : own.refetch}
          fetching={own.isFetching}
        />
      )}
      {!!catalogue.length && <ResultGroup title="From catalogues">{catalogue.map(render)}</ResultGroup>}
      {catalogueError && (
        <SearchError
          message={'Catalogue search failed. ' + catalogueError}
          setup={data?.problem?.cause === 'login' || data?.problem?.cause === 'setup'}
          retry={results.refetch}
          fetching={results.isFetching}
          // Searches.Remembered reuses a failed catalogue answer for five seconds.
          retryAt={data?.problem && !results.error ? results.dataUpdatedAt + 5000 : 0}
        />
      )}
      {loading && <Muted>{loadingLibrary ? 'Searching your library…' : 'Searching catalogues…'}</Muted>}
      {empty &&
        (recent ? (
          <Muted>Search catalogues to find a film or TV show to add.</Muted>
        ) : (
          <Empty title="No matches">Check the spelling or try a shorter title.</Empty>
        ))}
    </SearchPanel>
  )
}
