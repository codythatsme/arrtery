import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { Post } from './posts.ts'
import { as_json, Reply } from './serve.ts'

// The same release group IDs in the catalogue and in a separate Lidarr library.
const artists = [
  {
    id: '59a82d01-4d8a-4d79-90c8-ac4bd5712ed8',
    name: 'Summer Parade',
    type: 'Group',
    country: 'AU',
    disambiguation: 'Dream pop duo from Geelong',
  },
  {
    id: '059fd174-6742-473a-8c51-5849a2b1b994',
    name: 'Slow Circuits',
    type: 'Group',
    country: 'CA',
  },
  {
    id: 'cb94894f-fd9f-43a4-ac24-162fc29e2fa2',
    name: 'Finch Avenue',
    type: 'Group',
    country: 'NZ',
  },
]
function album(
  artist: number,
  id: string,
  title: string,
  date: string,
  kind = 'Album',
  extra: string[] = [],
) {
  return {
    id,
    title,
    'artist-credit': [{ artist: artists[artist] }],
    'primary-type': kind,
    'first-release-date': date,
    'secondary-types': extra,
  }
}
const albums = [
  album(0, 'fc81d1ab-bb1e-4e22-be09-58d5c1290668', 'Red Umbrellas', '2020-01-02'),
  album(0, '93237726-e380-4679-b96a-ad4a1d7d0b75', 'The First Jump', '2019-03-11', 'EP'),
  album(0, 'bcd2510d-a121-4a48-868e-109c61fd6f20', 'Pale Sun', '2090-10-03'),
  album(1, '4d53a80b-0375-4ca8-9424-9b05ffb0083e', 'In Transit', '2021-06-01'),
  album(2, '885052fe-9b43-48f5-8593-c0960eb34823', 'Evening Papers', '2022-05-24'),
  album(2, '2a41589e-1e22-4133-b175-a676cc929dc1', 'First Frost', '2090-09-13', 'EP'),
  album(2, '59c1713c-520f-4211-9347-3f1ebf15262c', 'An Outdoor Concert', '2091-01-01', 'Album', ['Live']),
]
function song(id: string, title: string, group: number | null, detail = '', artist = 0) {
  return {
    id,
    title,
    length: 181900,
    video: false,
    disambiguation: detail,
    'artist-credit': [{ artist: artists[artist] }],
    'first-release-date': group === null ? '2024-07-14' : albums[group]['first-release-date'],
    'release-groups': group === null ? [] : [albums[group]],
  }
}
const songs = [
  song('7c560b48-464c-4043-bba4-f614ed804b4f', 'High Street', 0),
  song('f724815c-c075-4619-ad16-a0269f18a004', 'Bus Stop', 0),
  song('e0907968-2e06-44d8-8c97-e7d7608ace0b', 'High Street', null, 'Live'),
  song('14667cf3-64ec-47dd-a43f-b45f32ad8925', 'Paper Kite', null, '', 2),
  song('79796e66-93f3-4f63-91d3-9430393270ce', 'Tomorrow Morning', 2),
  song('f404d01c-da81-4a12-90ee-cf7ca6e7a42a', 'Newsstand', 4, '', 2),
  song('3afc1d41-a194-4fdc-8e03-e23b6e577c91', 'Exit Ramp', 3, '', 1),
  song('ffcbd42b-ad8d-4d4e-b152-26b0f9c97e12', 'Green Signal', 3, '', 2),
  song('26b6c1ec-1039-4e9c-92d5-9df3f880ded3', 'Rear Seat', 3, '', 1),
]
export class MusicBrainz {
  answer(r, refuse) {
    if (refuse) return new Reply(503)
    if (r.method !== 'GET' || r.arg('fmt') !== 'json') return new Reply(400)
    const [, ws, two, what, id] = r.path.split('/')
    if (ws !== 'ws' || two !== '2') return new Reply(404)
    const matches = (name) => name.toLowerCase().includes(r.arg('query', '').toLowerCase())
    if (what === 'artist') {
      if (!id) return as_json({ artists: artists.filter((a) => matches(a.name)) })
      const artist = artists.find((a) => a.id === id)
      return artist ? as_json(artist) : new Reply(404)
    }
    if (what === 'recording') {
      if (!id)
        return as_json({
          recordings: songs
            .filter((s) => matches(s.title) || matches(s['artist-credit'][0].artist.name + ' ' + s.title))
            .map(({ 'release-groups': groups, ...s }) => ({
              ...s,
              releases: groups.map((group) => ({ 'release-group': group })),
            })),
        })
      const track = songs.find((t) => t.id === id)
      return track ? as_json(track) : new Reply(404)
    }
    if (what === 'release' && !id) {
      const group = albums.find((g) => g.id === r.arg('release-group'))
      if (!group) return as_json({ releases: [] })
      const tracks = songs
        .filter((t) => t['release-groups'].includes(group))
        .map((recording, i) => ({ position: i + 1, recording }))
      return as_json({
        releases: [{ title: group.title, 'release-group': group, media: [{ position: 1, tracks }] }],
      })
    }
    if (what !== 'release-group') return new Reply(404)
    if (id) {
      const record = albums.find((a) => a.id === id)
      return record ? as_json(record) : new Reply(404)
    }
    const groups = albums.filter((a) =>
      r.arg('artist') ? r.arg('artist') === a['artist-credit'][0].artist.id : matches(a.title),
    )
    return as_json({
      'release-group-count': groups.length,
      'release-groups': groups.slice(r.number('offset', 0)),
    })
  }
}
export function lidarr(home: string, path: string) {
  const root = join(home, 'media', 'music')
  if (path === 'api/v1/rootfolder') {
    mkdirSync(root, { recursive: true })
    return as_json([{ path: root }])
  }
  if (path === 'api/v1/artist')
    return as_json(
      artists.slice(0, 2).map((a, i) => ({
        id: i + 1,
        artistName: a.name,
        foreignArtistId: a.id,
        path: join(root, a.name),
        monitored: i === 0,
        monitorNewItems: 'all',
        disambiguation: a.disambiguation,
      })),
    )
  if (path === 'api/v1/album')
    return as_json(
      albums.slice(0, 4).map((a, i) => ({
        id: i + 1,
        artistId: i === 3 ? 2 : 1,
        title: a.title,
        foreignAlbumId: a.id,
        albumType: a['primary-type'],
        releaseDate: a['first-release-date'] + 'T00:00:00Z',
        monitored: true,
        statistics: { totalTrackCount: 2, trackFileCount: i === 1 ? 2 : 0 },
      })),
    )
  return new Reply(404)
}

// An ID3v2.3 identifier frame without any audio.
function tagged(id: string) {
  return Buffer.concat([
    Buffer.from([73, 68, 51, 3, 0, 0, 0, 0, 0, 69, 85, 70, 73, 68, 0, 0, 0, 59, 0, 0]),
    Buffer.from('http://musicbrainz.org\0' + id),
  ])
}

// Only make the posts in simulations that search for music. Files contain fixture bytes.
export function postMusic(mock) {
  if (mock.posts.some((p) => p.title.kind === 'album')) return
  const single = (name: string, key: string, file: string) =>
    new Post(name, { key, kind: 'album' }, [], 0, 'web', 'SOUND', mock.now() - 150, {
      bytes: 20_000_000,
      files: [[file, 'mock single ' + key]],
    })
  const record = (name: string, key: string, files: [string, string | Buffer][]) =>
    new Post(name, { key, kind: 'album' }, [], 0, 'web', 'SOUND', mock.now() - 120, {
      bytes: 210_000_000,
      files,
    })
  mock.posts.push(
    single('Summer Parade - Bus Stop (Single) 2020 MP3', 'bus-stop', 'Bus Stop.mp3'),
    single('Summer Parade - High Street (Live) FLAC', 'high-street-live', 'High Street (Live).flac'),
    single('Finch Avenue - Paper Kite (Single) FLAC', 'paper-kite', 'Paper Kite.flac'),
    record('Summer Parade - Red Umbrellas (2020) FLAC', 'red-umbrellas', [
      ['01 - High Street.flac', 'first mock track'],
      ['02 - Bus Stop.flac', 'second mock track'],
      ['cover.jpg', 'picture'],
    ]),
    record('Finch Avenue - Newsstand (Single) 2022 MP3', 'newsstand-wrong', [
      ['Newsstand.mp3', tagged('e0907968-2e06-44d8-8c97-e7d7608ace0b')],
    ]),
    record('Finch Avenue - Evening Papers (2022) MP3', 'evening-papers', [
      ['01.mp3', tagged('f404d01c-da81-4a12-90ee-cf7ca6e7a42a')],
      ['02.mp3', 'unrequested track'],
    ]),
    record('Slow Circuits - In Transit (2021) FLAC', 'in-transit', [
      ['01 - Exit Ramp.flac', 'first mock track'],
      ['02 - Finch Avenue - Green Signal.flac', 'guest track'],
      ['03 - Rear Seat.flac', 'unrequested track'],
    ]),
  )
}
