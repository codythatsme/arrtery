import { useState } from 'react'
import { sendWith, useAction, useWrite } from '../api/client'
import type { Music, MusicArtist, MusicAlbum, MusicSong } from '../api/schema'
import { Badge, Button, ErrorNote, Link, Meter, Modal, Muted, Notice, Row, Stack, Text } from '../design'
import { Check, Plus } from '../design/icons'
import { ArtistPanel, MusicLine } from '../design/music'
import { AlbumTracks, songName, songLength, type AlbumChoice } from './music-tracks'
import { count } from '../format'
import { date, bytes } from './media'
import { ReviewButton } from './reviews'

type MusicJob = Music['downloads'][number]

export function MusicProgress({ job }: { job: MusicJob }) {
  const what = job.song ? 'song' : 'album'
  const cancel = useAction((then: 'stop' | 'next', prompt) =>
    sendWith(prompt, 'DELETE downloads/:id', undefined, { id: job.id, then }),
  )
  return (
    <Stack gap="sm">
      {job.bytes > 0 && <Meter label={job.name} value={job.got} max={job.bytes} />}
      <Row spread>
        <Text small>
          {job.downloader} · {job.said}
          {job.bytes > 0 && ' · ' + bytes(job.got) + ' of ' + bytes(job.bytes)}
        </Text>
        {!job.closing && (
          <Row>
            {job.question && <Link to="/questions">Answer question</Link>}
            <ReviewButton
              label="Try next release"
              variant="link"
              danger={false}
              detail={'Stop this download and look for a different copy of the ' + what + '.'}
              run={(prompt) => cancel.mutateAsync('next', prompt)}
            />
            <ReviewButton
              label="Stop download"
              variant="link"
              detail={'Cancel this download and stop looking for the ' + what + '.'}
              run={(prompt) => cancel.mutateAsync('stop', prompt)}
            />
          </Row>
        )}
      </Row>
      <Muted>{job.name}</Muted>
      <ErrorNote error={cancel.error} />
    </Stack>
  )
}

function albumDetails(b: MusicAlbum) {
  const tracks = b.tracks || b.reported
  const inventory = !tracks
    ? ''
    : b.individual === tracks
      ? count(tracks, 'individual song')
      : (b.expected > tracks ? tracks + ' of ' + b.expected + ' tracks' : count(tracks, 'track')) +
        (!b.tracks ? ' reported' : '')
  return [b.kind, b.released || 'Date unknown', inventory]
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
    <Badge tone="blue">Downloading</Badge>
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
    ? ['Song', item.album_title || 'Singles', item.released.slice(0, 4), songLength(item.length_ms)]
    : albumDetails(item)
  const label = item.wanted
    ? song
      ? 'Stop tracking'
      : 'Skip'
    : song && here
      ? 'Track'
      : reported
        ? 'Request a copy'
        : 'Request'
  return (
    <MusicLine
      title={title}
      info={<Muted>{info.filter(Boolean).join(' · ')}</Muted>}
      status={status}
      actions={
        <>
          {tracks && (
            <Button size="sm" variant="link" onClick={tracks} aria-label={'Tracks on ' + title}>
              Tracks
            </Button>
          )}
          {!job && (song || !here) && (
            <>
              {item.wanted && !here && item.due > 0 && (
                <Button
                  size="sm"
                  variant="link"
                  disabled={request.isPending}
                  onClick={() => request.mutate({ wanted: true })}
                >
                  Retry now
                </Button>
              )}
              <Button
                size="sm"
                busy={request.isPending}
                onClick={() => request.mutate({ wanted: !item.wanted })}
                aria-label={(reported && !item.wanted ? 'Request another copy of' : label) + ' ' + title}
              >
                {label}
              </Button>
            </>
          )}
        </>
      }
    >
      {job ? (
        <MusicProgress job={job} />
      ) : (
        item.wanted &&
        !here &&
        !reported &&
        item.said && (
          <Muted>
            {item.said}
            {item.due > 0 && ' · Next search ' + date(item.due)}
          </Muted>
        )
      )}
      <ErrorNote error={request.error} />
    </MusicLine>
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
    a.detail,
    songs.length ? count(songs.length, 'song') : '',
    albums.length ? count(albums.length, 'album') : '',
    local ? local + ' on disk' : '',
    wanted ? wanted + ' wanted' : '',
    a.refreshing ? 'Updating…' : '',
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
        action={
          a.mbid ? (
            <Button
              size="sm"
              variant={a.following ? 'soft' : 'outline'}
              busy={follow.isPending}
              aria-pressed={a.following}
              aria-label={(a.following ? 'Stop following ' : 'Follow ') + a.name}
              onClick={() => follow.mutate({ follow: !a.following })}
            >
              {a.following ? <Check /> : <Plus />}
              {a.following ? 'Following' : 'Follow'}
            </Button>
          ) : (
            <Button size="sm" onClick={() => find(a.name)}>
              Find artist
            </Button>
          )
        }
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
        <Row spread>
          <Muted>
            {!a.mbid
              ? 'From your music folder. Find this artist on MusicBrainz to follow new releases.'
              : a.following
                ? 'Following new studio albums and EPs.'
                : 'Only songs and albums you request will be downloaded.'}
          </Muted>
          {a.mbid && (
            <ReviewButton
              variant="link"
              label="Forget artist"
              detail="Remove this artist’s song and album choices. Your files stay on disk."
              run={(prompt) => remove.mutateAsync(undefined, prompt)}
            />
          )}
        </Row>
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
      <ErrorNote error={follow.error} />
    </>
  )
}
