import { useState } from 'react'
import { send, useAction, useRead } from '../api/client'
import { Button, ErrorNote, Field, Form, Grow, List, Muted, Row, Select, Stack, Text } from '../design'
import { Sleeve } from '../design/music'
import { AlbumTracks, howSongsWork, songLength, songName, SongStatus, type AlbumChoice } from './music-tracks'

type Selection = { mbid: string; follow?: boolean } | { song: string }

export function MusicSearch({ initial, added }: { initial: string; added: (artist: number) => void }) {
  const [kind, select] = useState<'artist' | 'album' | 'song'>('artist')
  const [tracks, show] = useState<AlbumChoice>()
  const [words, change] = useState(initial)
  const [asked, ask] = useState(false)
  // No requests while typing, on focus, or when an unrelated connection changes.
  const query = useRead('music/find', { q: words.trim(), kind }, false)
  const add = useAction(
    (choice: Selection) => {
      if ('song' in choice) return send('POST music/songs', { recordings: [choice.song] })
      const { mbid, follow } = choice
      return follow === undefined
        ? send('POST music/albums', { mbid })
        : send('POST music/artists', { mbid, follow })
    },
    ({ artist }) => added(artist),
  )
  const matches = asked && !query.isFetching && !query.error ? query.data : undefined
  const reset = () => {
    ask(false)
    add.reset()
  }
  if (tracks) return <AlbumTracks album={tracks} back={() => show(undefined)} added={added} />
  return (
    <Stack>
      <Form
        action="Search MusicBrainz"
        submit={() => {
          ask(true)
          void query.refetch()
        }}
        pending={query.isFetching}
        disabled={!words.trim() || add.isPending}
        error={asked ? query.error : null}
      >
        <Select
          label="Search for"
          value={kind}
          onValue={(v) => {
            reset()
            select(v)
          }}
          options={[
            ['artist', 'Artist'],
            ['album', 'Album'],
            ['song', 'Song'],
          ]}
        />
        <Field
          label={kind === 'artist' ? 'Artist name' : kind === 'album' ? 'Album name' : 'Song title'}
          type="search"
          required
          maxLength={160}
          value={words}
          onValue={(value) => {
            reset()
            change(value)
          }}
        />
        <Muted>
          {kind === 'artist'
            ? 'Follow for new albums and EPs from today, or add an artist to pick releases yourself.'
            : kind === 'album'
              ? 'Request the whole album or pick individual tracks.'
              : howSongsWork}
        </Muted>
      </Form>
      <ErrorNote error={add.error} />
      {matches && (
        <List>
          {!matches.artists.length && !matches.albums.length && !matches.songs.length && (
            <Muted>No matches. Try another spelling.</Muted>
          )}
          {matches.artists.map((a) => (
            <Row key={a.mbid} spread>
              <Grow>
                <Row nowrap>
                  <Sleeve name={a.name} />
                  <Stack gap="xs">
                    <Text strong>{a.name}</Text>
                    {a.detail && <Muted>{a.detail}</Muted>}
                  </Stack>
                </Row>
              </Grow>
              <Row>
                <Button
                  size="sm"
                  disabled={add.isPending}
                  onClick={() => add.mutate({ mbid: a.mbid, follow: false })}
                >
                  Add only
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={add.isPending}
                  onClick={() => add.mutate({ mbid: a.mbid, follow: true })}
                >
                  Follow
                </Button>
              </Row>
            </Row>
          ))}
          {matches.albums.map(({ artist, album }) => (
            <Row key={album.mbid} spread>
              <Grow>
                <Stack gap="xs">
                  <Text strong>{album.title}</Text>
                  <Muted>
                    {[artist.name, album.kind, album.released.slice(0, 4)].filter(Boolean).join(' · ')}
                  </Muted>
                </Stack>
              </Grow>
              <Row>
                <Button
                  size="sm"
                  disabled={add.isPending}
                  aria-label={'Tracks on ' + album.title}
                  onClick={() => show({ mbid: album.mbid, title: album.title, artist: artist.name })}
                >
                  Tracks
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={add.isPending}
                  onClick={() => add.mutate({ mbid: album.mbid })}
                >
                  Request album
                </Button>
              </Row>
            </Row>
          ))}
          {matches.songs.map(({ artist, song, album }) => {
            const previous = matches.states.find((s) => s.mbid === song.mbid)
            return (
              <Row key={song.mbid} spread>
                <Grow>
                  <Stack gap="xs">
                    <Text strong>{songName(song)}</Text>
                    <Muted>
                      {[artist.name, album?.title, song.released.slice(0, 4), songLength(song.length_ms)]
                        .filter(Boolean)
                        .join(' · ')}
                    </Muted>
                  </Stack>
                </Grow>
                <SongStatus song={previous} />
                {!previous?.wanted && (
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={add.isPending}
                    aria-label={
                      (previous?.here ? 'Track ' : 'Request ') + songName(song) + ' by ' + artist.name
                    }
                    onClick={() => add.mutate({ song: song.mbid })}
                  >
                    {previous?.here ? 'Track song' : 'Request song'}
                  </Button>
                )}
              </Row>
            )
          })}
        </List>
      )}
    </Stack>
  )
}
