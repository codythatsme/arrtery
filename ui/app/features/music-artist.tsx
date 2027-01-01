import { useState } from 'react'
import { sendWith, useAction, useWrite } from '../api/client'
import type { Music, MusicArtist, MusicAlbum, MusicSong } from '../api/schema'
import {
  Badge,
  Button,
  Disclosure,
  ErrorNote,
  Link,
  Meter,
  Modal,
  Muted,
  Notice,
  Row,
  Stack,
  Toggle,
} from '../design'
import { ActionRow, Actions, Facts, FileName, Inspector, ItemHeading } from '../design/inspector'
import { CircleStop, Music as MusicIcon, Plus, RefreshCw } from '../design/icons'
import { ArtistPanel } from '../design/music'
import { AlbumTracks, songName, songLength, type AlbumChoice } from './music-tracks'
import { count } from '../format'
import { date, bytes } from './media'
import { ReviewButton } from './reviews'

type MusicJob = Music['downloads'][number]

function MusicMeter({ job }: { job: MusicJob }) {
  if (!job.bytes) return null
  return (
    <>
      <Meter label={job.name} value={job.got} max={job.bytes} />
      <Muted>
        {bytes(job.got)} of {bytes(job.bytes)}
      </Muted>
    </>
  )
}

function DownloadActions({ job }: { job: MusicJob }) {
  const what = job.song ? 'song' : 'album'
  const cancel = useAction((then: 'stop' | 'next', prompt) =>
    sendWith(prompt, 'DELETE downloads/:id', undefined, { id: job.id, then }),
  )
  if (job.closing) return null
  return (
    <Actions>
      <ReviewButton
        label="Try next release"
        variant="row"
        icon={RefreshCw}
        danger={false}
        disabled={cancel.isPending}
        detail={'Stop this download and look for a different copy of the ' + what + '.'}
        run={(prompt) => cancel.mutateAsync('next', prompt)}
      />
      <ReviewButton
        label="Stop download"
        variant="row"
        icon={CircleStop}
        disabled={cancel.isPending}
        detail={'Cancel this download and stop looking for the ' + what + '.'}
        run={(prompt) => cancel.mutateAsync('stop', prompt)}
      />
    </Actions>
  )
}

function DownloadQuestion({ job }: { job: MusicJob }) {
  if (job.closing || !job.question) return null
  return (
    <Row>
      <Link to="/questions" search={{ question: job.question }}>
        Answer question
      </Link>
    </Row>
  )
}

export function MusicProgress({ job }: { job: MusicJob }) {
  return (
    <>
      <Inspector
        summary={
          <Stack as="span" gap="sm">
            <ItemHeading name={job.name} status={job.said} />
            <MusicMeter job={job} />
          </Stack>
        }
      >
        <Facts items={[['Downloader', job.downloader]]} />
        <DownloadActions job={job} />
      </Inspector>
      <DownloadQuestion job={job} />
    </>
  )
}

function inventory(b: MusicAlbum) {
  const tracks = b.tracks || b.reported
  return !tracks
    ? ''
    : b.individual === tracks
      ? count(tracks, 'individual song')
      : (b.expected > tracks ? tracks + ' of ' + b.expected + ' tracks' : count(tracks, 'track')) +
        (!b.tracks ? ' reported' : '')
}

function ReleaseLine({
  item,
  today,
  job,
  tracks,
}: {
  item: MusicAlbum | MusicSong
  today: string
  job?: MusicJob
  tracks?: () => void
}) {
  const song = 'here' in item
  const request = useWrite(song ? 'POST music/songs/:id' : 'POST music/albums/:id', { id: item.id })
  const title = song ? songName(item) : item.title
  const here = song ? item.here : item.tracks > item.individual
  const reported = !song && item.reported > 0
  const scheduled = item.released > today
  const status = job ? (
    <Badge tone="blue">{job.said || 'Downloading'}</Badge>
  ) : here ? (
    <Badge tone="success">On disk</Badge>
  ) : reported ? (
    <Badge>In Lidarr</Badge>
  ) : item.wanted ? (
    <Badge tone={scheduled ? 'blue' : 'brand'}>{scheduled ? 'Scheduled' : 'Wanted'}</Badge>
  ) : scheduled ? (
    <Badge>Upcoming</Badge>
  ) : (
    <Badge>Not requested</Badge>
  )
  const info = song
    ? ['Song', item.album_title || 'Singles', songLength(item.length_ms)]
    : [item.kind, item.released.slice(0, 4)]
  const label = item.wanted
    ? song
      ? 'Stop tracking'
      : 'Skip'
    : song && here
      ? 'Track'
      : reported
        ? 'Request a copy'
        : 'Request'
  const waiting = !job && item.wanted && !here && !reported
  return (
    <>
      <Inspector
        summary={
          <Stack as="span" gap="sm">
            <ItemHeading name={title} detail={info.filter(Boolean).join(' · ')} status={status} />
            {job && <MusicMeter job={job} />}
            {waiting && item.said && <Muted>{item.said}</Muted>}
          </Stack>
        }
      >
        <Facts
          items={[
            ['Released', item.released || 'Date unknown'],
            !song && !!(item.tracks || item.reported) && ['On disk', inventory(item)],
            waiting && item.due > 0 && ['Next search', date(item.due)],
            job && ['Release', <FileName name={job.name} />],
            job && ['Downloader', job.downloader],
          ]}
        />
        {(tracks || (!job && (song || !here))) && (
          <Actions>
            {tracks && (
              <ActionRow icon={MusicIcon} onClick={tracks} aria-label={'Tracks on ' + title}>
                Choose songs
              </ActionRow>
            )}
            {!job && (song || !here) && (
              <>
                {item.wanted && !here && item.due > 0 && (
                  <ActionRow
                    direct
                    icon={RefreshCw}
                    disabled={request.isPending}
                    onClick={() => request.mutate({ wanted: true })}
                  >
                    Retry now
                  </ActionRow>
                )}
                <ActionRow
                  direct
                  icon={item.wanted ? CircleStop : Plus}
                  busy={request.isPending}
                  onClick={() => request.mutate({ wanted: !item.wanted })}
                  aria-label={(reported && !item.wanted ? 'Request another copy of' : label) + ' ' + title}
                >
                  {label}
                </ActionRow>
              </>
            )}
          </Actions>
        )}
        {job && <DownloadActions job={job} />}
        <ErrorNote error={request.error} />
      </Inspector>
      {job && <DownloadQuestion job={job} />}
    </>
  )
}

export function Artist({
  artist: a,
  albums,
  collection,
  find,
  added,
  initiallyOpen,
}: {
  artist: MusicArtist
  albums: MusicAlbum[]
  collection: Music
  find: (name: string) => void
  added: (artist: number) => void
  initiallyOpen: boolean
}) {
  const [expanded, toggle] = useState(initiallyOpen)
  const [limit, more] = useState(12)
  const [songLimit, moreSongs] = useState(12)
  const [tracks, show] = useState<AlbumChoice>()
  const follow = useWrite('POST music/artists/:id', { id: a.id })
  const remove = useWrite('DELETE music/artists/:id', { id: a.id })
  const songs = collection.songs.filter((s) => s.artist === a.id)
  const albumsInProgress = new Map(collection.downloads.map((d) => [d.album, d]))
  const songsInProgress = new Map(collection.downloads.map((d) => [d.song, d]))
  const local = albums.filter((b) => b.tracks > b.individual).length + songs.filter((s) => s.here).length
  const wanted =
    albums.filter(
      (b) => b.wanted && b.tracks === b.individual && !b.reported && b.released <= collection.today,
    ).length + songs.filter((s) => s.wanted && !s.here && s.released <= collection.today).length
  const summary = [
    songs.length ? count(songs.length, 'song') : '',
    albums.length ? count(albums.length, 'album') : '',
    wanted ? wanted + ' wanted' : '',
    a.refreshing ? 'Updating…' : !expanded && a.following ? 'Following' : '',
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <>
      <ArtistPanel
        name={a.name}
        expanded={expanded}
        toggle={() => toggle(!expanded)}
        description={<Muted>{summary}</Muted>}
      >
        {a.problem && <Notice>{a.problem}</Notice>}
        {!albums.length && !songs.length && (
          <Muted>{a.refreshing ? 'Checking MusicBrainz for albums…' : 'No albums listed yet.'}</Muted>
        )}
        {songs.slice(0, songLimit).map((s) => (
          <ReleaseLine key={s.id} item={s} job={songsInProgress.get(s.id)} today={collection.today} />
        ))}
        {songs.length > songLimit && (
          <Row>
            <Button variant="link" onClick={() => moreSongs(songLimit + 24)}>
              Show more songs ({songs.length - songLimit} left)
            </Button>
          </Row>
        )}
        {albums.slice(0, limit).map((b) => (
          <ReleaseLine
            key={b.id}
            item={b}
            job={albumsInProgress.get(b.id)}
            today={collection.today}
            tracks={b.mbid ? () => show({ mbid: b.mbid!, title: b.title, artist: a.name }) : undefined}
          />
        ))}
        {albums.length > limit && (
          <Row>
            <Button variant="link" onClick={() => more(limit + 24)}>
              Show more albums ({albums.length - limit} left)
            </Button>
          </Row>
        )}
        <Disclosure title="Artist settings" value={a.following ? 'Following' : undefined}>
          {a.detail && <Muted>{a.detail}</Muted>}
          {(local > 0 || wanted > 0) && (
            <Facts
              items={[
                ['On disk', local],
                ['Wanted', wanted],
              ]}
            />
          )}
          {a.mbid ? (
            <>
              <Toggle
                label="Follow new albums"
                checked={a.following}
                disabled={follow.isPending}
                hint="Request new studio albums and EPs as they come out."
                onChange={(followArtist) => follow.mutate({ follow: followArtist })}
              />
              <ErrorNote error={follow.error} />
              <ReviewButton
                variant="link"
                label="Forget artist"
                detail="Remove this artist’s song and album choices. Your files stay on disk."
                run={(prompt) => remove.mutateAsync(undefined, prompt)}
              />
            </>
          ) : (
            <Row>
              <Button variant="link" onClick={() => find(a.name)}>
                Find artist
              </Button>
              <Muted>Match this folder to MusicBrainz to follow new releases.</Muted>
            </Row>
          )}
        </Disclosure>
      </ArtistPanel>
      <Modal
        title="Choose songs"
        open={!!tracks}
        onOpenChange={(open) => {
          if (!open) show(undefined)
        }}
      >
        {tracks && (
          <AlbumTracks
            album={tracks}
            added={(id) => {
              show(undefined)
              added(id)
            }}
          />
        )}
      </Modal>
    </>
  )
}
