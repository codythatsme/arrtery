import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { useDebounced, useRead, useWrite } from '../api/client'
import {
  Button,
  Data,
  Empty,
  ErrorNote,
  Field,
  IconButton,
  Link,
  Modal,
  Muted,
  Notice,
  Page,
  Panel,
  Row,
  Section,
  Stack,
} from '../design'
import { CollectionTools, MusicIntro } from '../design/music'
import { Plus, RefreshCw, Settings2 } from '../design/icons'
import { count } from '../format'
import { MusicSearch } from '../features/music-search'
import { LidarrLibrary } from '../features/music-import'
import { Artist } from '../features/music-artist'
import { date } from '../features/media'

export const Route = createFileRoute('/music')({ component: Music })
const filters = [
  ['all', 'All music'],
  ['songs', 'Songs'],
  ['wanted', 'Wanted'],
  ['upcoming', 'Upcoming'],
  ['here', 'On disk'],
] as const
type Filter = (typeof filters)[number][0]

function Music() {
  const state = useRead('state')
  return (
    <Data query={state}>
      {(s) =>
        s.music ? (
          <Collection dry={!!s.dry_run} />
        ) : (
          <Page title="Music">
            <Empty title="Music tracking is off">
              <Link to="/settings/$section" params={{ section: 'music' }}>
                Enable music tracking in Settings
              </Link>
            </Empty>
          </Page>
        )
      }
    </Data>
  )
}

function Collection({ dry }: { dry: boolean }) {
  const [search, showSearch] = useState<string>()
  const [importFolder, showImport] = useState<string>()
  const [filter, select] = useState<Filter>('all')
  const [text, change] = useState('')
  const [page, go] = useState(0)
  const [artist, focus] = useState<number>()
  const q = useDebounced(text.trim())
  const query = useRead('music', { q, show: filter, artist, page })
  const scan = useWrite('POST music/scan')
  const filtered = !!(filter !== 'all' || q || artist)
  function clear(id?: number) {
    focus(id)
    go(0)
    select('all')
    change('')
  }
  if (importFolder !== undefined)
    return (
      <Page narrow title="Music">
        <Panel>
          <LidarrLibrary folder={importFolder} back={() => showImport(undefined)} />
        </Panel>
      </Page>
    )
  const settings = (
    <Link to="/settings/$section" params={{ section: 'music' }}>
      Music settings
    </Link>
  )
  return (
    <Page
      title="Music"
      actions={
        <Row>
          <Button asChild variant="ghost" size="icon" aria-label="Music settings">
            <Link to="/settings/$section" params={{ section: 'music' }}>
              <Settings2 />
            </Link>
          </Button>
          <Button variant="primary" onClick={() => showSearch('')}>
            <Plus /> Add music
          </Button>
        </Row>
      }
    >
      <Modal
        title="Add music"
        open={search !== undefined}
        onOpenChange={(open) => {
          if (!open) showSearch(undefined)
        }}
      >
        <MusicSearch
          initial={search ?? ''}
          added={(id) => {
            showSearch(undefined)
            clear(id)
          }}
        />
      </Modal>
      {dry && (
        <Notice tone="blue">
          Dry run is on. You can track songs and albums and see which releases would be downloaded.{' '}
          <Link to="/settings/$section" params={{ section: 'dry-run' }}>
            Review dry run
          </Link>
        </Notice>
      )}
      {(filtered || !!text || !!query.data?.total) && (
        <CollectionTools
          items={filters}
          selected={filter}
          choose={(value) => {
            go(0)
            select(value)
          }}
          filter={
            <Field
              type="search"
              label="Filter your collection"
              placeholder="Artist, album or song"
              value={text}
              onValue={(value) => {
                go(0)
                change(value)
              }}
            />
          }
        />
      )}
      {artist && (
        <Row>
          <Button variant="link" onClick={() => clear()}>
            Show all artists
          </Button>
        </Row>
      )}
      <Data query={query}>
        {(d) => (
          <Stack>
            {d.problem ? (
              <Notice>
                {d.problem} {settings}
              </Notice>
            ) : (
              d.waiting && (
                <Row>
                  <Muted>{d.waiting}</Muted>
                  {d.folder && d.scanned ? (
                    <Link to="/settings/$section" params={{ section: 'connections' }}>
                      Connections
                    </Link>
                  ) : (
                    !d.folder && settings
                  )}
                </Row>
              )
            )}
            {!d.total && !filtered ? (
              <MusicIntro>
                <Section title="Start your collection">
                  <Muted>
                    Request a song or an album, or follow an artist for new studio albums and EPs.
                  </Muted>
                  <Row>
                    <Button onClick={() => showSearch('')}>Find an artist, album or song</Button>
                    <Button variant="link" onClick={() => showImport(d.folder)}>
                      Import from Lidarr
                    </Button>
                  </Row>
                </Section>
              </MusicIntro>
            ) : d.artists.length ? (
              <Section title={count(d.total, 'artist')}>
                {d.artists.map((a, index) => (
                  <Artist
                    key={[a.id, filter, q, artist].join('/')}
                    artist={a}
                    albums={d.albums.filter((b) => b.artist === a.id)}
                    collection={d}
                    find={showSearch}
                    added={clear}
                    initiallyOpen={index === 0 || filter !== 'all' || !!q}
                  />
                ))}
              </Section>
            ) : (
              <Empty title="No matching music">
                <Button onClick={() => clear()}>Show all artists</Button>
              </Empty>
            )}
            {(page > 0 || d.total > d.page_size) && (
              <Row spread>
                <Button disabled={page === 0} onClick={() => go(page - 1)}>
                  Previous
                </Button>
                <Muted>
                  Page {page + 1} of {Math.max(1, Math.ceil(d.total / d.page_size))}
                </Muted>
                <Button disabled={(page + 1) * d.page_size >= d.total} onClick={() => go(page + 1)}>
                  Next
                </Button>
              </Row>
            )}
            {d.folder && (
              <Row>
                <IconButton
                  icon={RefreshCw}
                  label="Scan music folder"
                  busy={scan.isPending}
                  disabled={!d.scanned && !d.problem}
                  onClick={() => scan.mutate(undefined)}
                />
                <Muted>
                  {d.folder} ·{' '}
                  {d.scanned ? 'Last scanned ' + date(d.scanned) : d.problem ? 'Scan paused' : 'Scanning…'}
                </Muted>
              </Row>
            )}
            <ErrorNote error={scan.error} />
          </Stack>
        )}
      </Data>
    </Page>
  )
}
