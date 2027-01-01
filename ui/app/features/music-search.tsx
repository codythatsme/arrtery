import { useState } from 'react'
import { send, useAction, useRead } from '../api/client'
import { ErrorNote, Field, Form, List, Muted, Select, Stack } from '../design'
import { ActionRow, Actions, Facts, Inspector, ItemHeading } from '../design/inspector'
import { Music, Plus } from '../design/icons'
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
        {kind === 'song' && !matches && <Muted>{howSongsWork}</Muted>}
      </Form>
      <ErrorNote error={add.error} />
      {matches && (
        <List>
          {!matches.artists.length && !matches.albums.length && !matches.songs.length && (
            <Muted>No matches. Try another spelling.</Muted>
          )}
          {matches.artists.map((a) => (
            <Inspector
              key={a.mbid}
              open={matches.artists.length === 1}
              summary={<ItemHeading art={<Sleeve name={a.name} />} name={a.name} detail={a.detail} />}
            >
              <Actions>
                <ActionRow
                  direct
                  icon={Plus}
                  aria-label="Follow"
                  value="New albums and EPs"
                  disabled={add.isPending}
                  onClick={() => add.mutate({ mbid: a.mbid, follow: true })}
                >
                  Follow
                </ActionRow>
                <ActionRow
                  direct
                  icon={Music}
                  aria-label="Add only"
                  value="Choose releases yourself"
                  disabled={add.isPending}
                  onClick={() => add.mutate({ mbid: a.mbid, follow: false })}
                >
                  Add only
                </ActionRow>
              </Actions>
            </Inspector>
          ))}
          {matches.albums.map(({ artist, album }) => (
            <Inspector
              key={album.mbid}
              open={matches.albums.length === 1}
              summary={
                <ItemHeading
                  name={album.title}
                  detail={[artist.name, album.kind, album.released.slice(0, 4)].filter(Boolean).join(' · ')}
                />
              }
            >
              <Actions>
                <ActionRow
                  icon={Music}
                  disabled={add.isPending}
                  aria-label={'Tracks on ' + album.title}
                  onClick={() => show({ mbid: album.mbid, title: album.title, artist: artist.name })}
                >
                  Choose songs
                </ActionRow>
                <ActionRow
                  direct
                  icon={Plus}
                  disabled={add.isPending}
                  onClick={() => add.mutate({ mbid: album.mbid })}
                >
                  Request album
                </ActionRow>
              </Actions>
            </Inspector>
          ))}
          {matches.songs.map(({ artist, song, album }) => {
            const previous = matches.states.find((s) => s.mbid === song.mbid)
            return (
              <Inspector
                key={song.mbid}
                open={matches.songs.length === 1}
                summary={
                  <ItemHeading
                    name={songName(song)}
                    detail={[artist.name, album?.title, songLength(song.length_ms)]
                      .filter(Boolean)
                      .join(' · ')}
                    status={(previous?.here || previous?.wanted) && <SongStatus song={previous} />}
                  />
                }
              >
                <Facts items={[['Released', song.released || 'Date unknown']]} />
                {!previous?.wanted && (
                  <Actions>
                    <ActionRow
                      direct
                      icon={Plus}
                      disabled={add.isPending}
                      aria-label={
                        (previous?.here ? 'Track ' : 'Request ') + songName(song) + ' by ' + artist.name
                      }
                      onClick={() => add.mutate({ song: song.mbid })}
                    >
                      {previous?.here ? 'Track song' : 'Request song'}
                    </ActionRow>
                  </Actions>
                )}
              </Inspector>
            )
          })}
        </List>
      )}
    </Stack>
  )
}
