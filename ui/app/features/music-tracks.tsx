import { useState } from 'react'
import { useRead, useWrite } from '../api/client'
import type { SongState, Recording } from '../api/schema'
import { Badge, Button, ChoiceBox, Data, Form, Muted, Row, Stack, Text } from '../design'
import { ChoiceList } from '../design/inspector'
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
  'If a single isn’t available, arrtery downloads the album and keeps only the songs you choose.'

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
        <Muted>Only selected songs are kept. Album tracking stays unchanged.</Muted>
      </Stack>
      <Data query={query}>
        {({ tracks, edition }) => {
          if (!tracks.length) return <Muted>No tracks found on an official edition of this album.</Muted>
          const severalDiscs = tracks.some((t) => t.disc > 1)
          return (
            <Form
              action={selected.length ? 'Request ' + count(selected.length, 'song') : 'Request songs'}
              disabled={!selected.length}
              pending={request.isPending}
              error={request.error}
              submit={() => request.mutate({ album: album.mbid, recordings: selected })}
            >
              {edition && edition !== album.title && <Muted>Edition · {edition}</Muted>}
              <ChoiceList>
                {tracks.map(({ disc, number, recording: { artist, song } }, i) => {
                  const previous = known.get(song.mbid)
                  const chosen = !!previous?.wanted || selected.includes(song.mbid)
                  const position = (severalDiscs ? 'Disc ' + disc + ' · ' : '') + (number || i + 1)
                  return (
                    <ChoiceBox
                      key={[disc, number, song.mbid, i].join('/')}
                      label={
                        <>
                          <Stack as="span" gap="xs">
                            <Text>{position + '. ' + songName(song)}</Text>
                            {artist.name !== album.artist && <Muted>{artist.name}</Muted>}
                            <SongStatus song={previous} />
                          </Stack>
                          <Muted>{songLength(song.length_ms)}</Muted>
                        </>
                      }
                      checked={chosen}
                      disabled={previous?.wanted || request.isPending}
                      onChange={(on) =>
                        pick(on ? [...selected, song.mbid] : selected.filter((id) => id !== song.mbid))
                      }
                    />
                  )
                })}
              </ChoiceList>
            </Form>
          )
        }}
      </Data>
    </Stack>
  )
}
