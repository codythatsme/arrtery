import { useState } from 'react'
import { useRead, useWrite } from '../api/client'
import type { SongState, Recording } from '../api/schema'
import { Badge, Button, ChoiceBox, Data, ErrorNote, Grow, List, Muted, Row, Stack, Text } from '../design'
import { count } from '../format'

export function songName({ title, detail }: Recording['song']) {
  if (!detail) return title
  const suffix = detail.toLowerCase()
  const name = title.toLowerCase()
  return name.endsWith('(' + suffix + ')') ||
    name.endsWith('[' + suffix + ']') ||
    name.endsWith(' - ' + suffix)
    ? title
    : title + ' (' + detail + ')'
}

export function songLength(ms: number) {
  if (!ms) return ''
  const seconds = Math.round(ms / 1000)
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
}

export function SongStatus({ song }: { song?: SongState }) {
  if (song?.here) return <Badge tone="success">On disk</Badge>
  if (song?.wanted) return <Badge tone="brand">Requested</Badge>
  return null
}

export const howSongsWork =
  'arrtery looks for a single first. If it needs the album, it keeps only the songs you request.'

export type AlbumChoice = { mbid: string; title: string; artist: string }

export function AlbumTracks({
  album,
  back,
  added,
}: {
  album: AlbumChoice
  back?: () => void
  added: (artist: number) => void
}) {
  const [picked, pick] = useState<string[]>([])
  const query = useRead('music/tracks', { mbid: album.mbid })
  const request = useWrite('POST music/songs', {}, ({ artist }: { artist: number }) => added(artist))
  const known = new Map(query.data?.states.map((s) => [s.mbid, s]))
  const selected = picked.filter((id) => !known.get(id)?.wanted)
  return (
    <Stack>
      {back && (
        <Row>
          <Button variant="link" disabled={request.isPending} onClick={back}>
            Back to results
          </Button>
        </Row>
      )}
      <Stack gap="xs">
        <Text strong>
          {album.title} · {album.artist}
        </Text>
        <Muted>{howSongsWork}</Muted>
      </Stack>
      <Data query={query}>
        {({ tracks, edition }) => {
          if (!tracks.length) return <Muted>No tracks found on an official edition of this album.</Muted>
          const severalDiscs = tracks.some((t) => t.disc > 1)
          return (
            <Stack>
              {edition && edition !== album.title && <Muted>Edition · {edition}</Muted>}
              <List>
                {tracks.map(({ disc, number, recording: { artist, song } }, i) => {
                  const previous = known.get(song.mbid)
                  const chosen = !!previous?.wanted || selected.includes(song.mbid)
                  const position = (severalDiscs ? 'Disc ' + disc + ' · ' : '') + (number || i + 1)
                  return (
                    <Row nowrap key={[disc, number, song.mbid, i].join('/')}>
                      <Grow>
                        <Stack gap="xs">
                          <ChoiceBox
                            label={position + '. ' + songName(song)}
                            checked={chosen}
                            disabled={previous?.wanted || request.isPending}
                            onChange={(on) =>
                              pick(on ? [...selected, song.mbid] : selected.filter((id) => id !== song.mbid))
                            }
                          />
                          {artist.name !== album.artist && <Muted>{artist.name}</Muted>}
                        </Stack>
                      </Grow>
                      <SongStatus song={previous} />
                      <Muted>{songLength(song.length_ms)}</Muted>
                    </Row>
                  )
                })}
              </List>
              <ErrorNote error={request.error} />
              <Row spread>
                <Muted>Full album tracking stays unchanged.</Muted>
                <Button
                  variant="primary"
                  disabled={!selected.length}
                  busy={request.isPending}
                  onClick={() => request.mutate({ album: album.mbid, recordings: selected })}
                >
                  {selected.length ? 'Request ' + count(selected.length, 'song') : 'Request songs'}
                </Button>
              </Row>
            </Stack>
          )
        }}
      </Data>
    </Stack>
  )
}
