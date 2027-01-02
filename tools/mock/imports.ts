import * as paths from 'node:path'
import { lidarr } from './music.ts'
import { compare, range, enumerate, integer, partition, splitOnce, trimChars } from './fixtures.ts'
import { Reply, as_json } from './serve.ts'

// Read-only setup sources with overlapping downloaders and selective tracking.
export class SetupSource {
  declare mock

  constructor(mock) {
    this.mock = mock
  }
  answer(r, refuse) {
    if (r.method !== 'GET') {
      return new Reply(405)
    }
    if (refuse || r.header('X-Api-Key') !== 'mock-preview') {
      return new Reply(401)
    }
    if (r.path === '/prowlarr/api/v1/indexer') {
      const site = (i, service, priority, key) => {
        return {
          id: i,
          name: this.mock.services[service].name,
          protocol: 'usenet',
          implementation: 'Newznab',
          enable: true,
          tags: [],
          appProfileId: 1,
          priority,
          fields: [
            { name: 'baseUrl', value: `${r.base}/${service}/` },
            { name: 'apiPath', value: '/api' },
            { name: 'apiKey', value: key },
          ],
        }
      }
      return as_json([
        site(2, 'newznab2', 50, '********'),
        site(1, 'newznab', 25, this.mock.services.newznab.key),
        { id: 3, name: 'Inactive', enable: false, priority: 51 },
        {
          id: 4,
          name: 'Web only',
          protocol: 'torrent',
          implementation: 'Cardigann',
          enable: true,
          tags: [],
          appProfileId: 1,
          priority: 52,
        },
      ])
    }
    if (r.path === '/prowlarr/api/v1/appprofile') {
      return as_json([{ id: 1, enableRss: true, enableAutomaticSearch: true, enableInteractiveSearch: true }])
    }
    const [app, , path] = partition(trimChars(r.path, '/', 'l'), '/')
    if (app === 'lidarr' && path !== 'api/v1/downloadclient') return lidarr(this.mock.home, path)
    if (!['sonarr', 'radarr', 'lidarr'].includes(app)) {
      return new Reply(404)
    }
    const root = paths.join(this.mock.home, 'media', app === 'sonarr' ? 'tv' : 'films')
    if (path === 'api/v3/history') {
      if (
        compare(
          [r.arg('sortKey'), r.arg('sortDirection'), r.arg('pageSize')],
          ['date', 'descending', '200'],
        ) !== 0
      ) {
        return new Reply(400)
      }
      if (!['1', '2'].includes(r.arg('page'))) {
        return new Reply(400)
      }
      var page = integer(r.arg('page'))
      const ref = app === 'sonarr' ? { seriesId: 9, episodeId: 12 } : { movieId: 1 }
      const event = (i, kind) => {
        return {
          id: i,
          eventType: kind,
          date: '2020-04-12T09:00:00.123Z',
          sourceTitle: 'private-release',
          downloadId: 'private-job',
          data: { message: 'private-detail' },
          ...ref,
        }
      }
      var rows: Record<string, unknown>[] =
        page === 1
          ? range(200, 0, -1).map((i) => event(i, 'grabbed'))
          : [
              event(1, 'grabbed'),
              event(201, 'downloadFailed'),
              event(202, 'unknown'),
              event(203, app === 'sonarr' ? 'episodeFileRenamed' : 'movieFileDeleted'),
              { ...event(204, 'downloadFolderImported'), date: 'not a date' },
              {
                ...event(205, 'downloadFolderImported'),
                seriesId: 99,
                movieId: 99,
                date: '2020-04-11T18:00:00Z',
              },
            ]
      return as_json({ page, pageSize: 200, totalRecords: 206, records: rows })
    }
    if (path === 'api/v3/config/mediamanagement') {
      return as_json({
        recycleBin: '/source/old-copies',
        recycleBinCleanupDays: app === 'sonarr' ? 14 : 45,
        deleteEmptyFolders: true,
        other: 'mock-preview',
      })
    }
    if (path === 'api/v3/rootfolder') {
      return as_json([{ path: root }])
    }
    if (path === 'api/v3/config/naming') {
      if (app === 'radarr') {
        return as_json({
          renameMovies: true,
          movieFolderFormat: '{Movie CleanTitle} ({Release Year}) {tmdb-{TmdbId}}',
          standardMovieFormat: '{Movie Title} ({Release Year})',
        })
      }
      return as_json({
        renameEpisodes: true,
        seriesFolderFormat: '{Series Title}',
        standardEpisodeFormat: '{Series Title} - S{season:00}E{episode:00} - {Episode Title}',
        seasonFolderFormat: 'S{season:00}',
        specialsFolderFormat: 'Specials',
        dailyEpisodeFormat: '{Series Title} {Air-Date}',
        multiEpisodeStyle: 3,
      })
    }
    if (path === 'api/v3/tag') {
      return as_json([
        { id: 1, label: app === 'sonarr' ? 'Rainy days' : 'Weekend' },
        { id: 2, label: app === 'sonarr' ? 'Family' : 'family' },
        { id: 3, label: 'Unused' },
      ])
    }
    if (path === 'api/v3/notification') {
      return as_json([
        {
          id: 1,
          name: 'Projection room',
          implementation: 'Discord',
          tags: [],
          onGrab: true,
          onDownload: true,
          onHealthIssue: true,
          fields: [{ name: 'webHookUrl', value: 'mock-private-path' }],
        },
        {
          id: 2,
          name: 'Arrivals',
          implementation: 'Webhook',
          tags: [],
          onUpgrade: true,
          onRename: true,
          fields: [
            { name: 'method', value: 'POST' },
            { name: 'url', value: r.base, privacy: 'normal' },
          ],
        },
        { id: 3, name: 'Watch', implementation: 'CustomScript', tags: [], onDownload: true },
      ])
    }
    if (path === 'api/v3/downloadclient' || (app === 'lidarr' && path === 'api/v1/downloadclient')) {
      return as_json([
        {
          name: 'News',
          implementation: 'Sabnzbd',
          enable: true,
          tags: [],
          fields: [
            { name: 'host', value: '127.0.0.1' },
            { name: 'port', value: integer(splitOnce(this.mock.base, ':', true)[1]) },
            { name: 'urlBase', value: '/sabnzbd' },
            { name: 'apiKey', value: '********' },
          ],
        },
        { name: 'Omitted', implementation: 'Sabnzbd', enable: false, tags: [] },
      ])
    }
    if (path === 'api/v3/blocklist') {
      page = integer(r.arg('page'))
      if (r.arg('pageSize') !== '100' || r.arg('sortKey') !== 'date' || ![1, 2].includes(page)) {
        return new Reply(400)
      }
      if (app === 'sonarr') {
        var first: Record<string, unknown> = {
          seriesId: 9,
          episodeIds: [2003],
          sourceTitle: 'The.Moth.Department.S02E03.720p.WEB-WIND',
        }
      } else {
        const film = this.mock.catalogue.films[0]
        first = { movieId: 1, sourceTitle: `${film.title.replaceAll(' ', '.')}.${film.year}.1080p.WEB-WIND` }
      }
      rows = [
        {
          ...first,
          id: 7,
          protocol: 'usenet',
          date: '2023-03-04T05:06:07Z',
          message: 'Missing articles at https://hidden.example/key',
          indexer: 'Tidal',
        },
        {
          ...first,
          id: 8,
          protocol: 'torrent',
          date: 'unknown',
          message: 'Manually blocked',
          indexer: 'https://hidden.example/',
        },
        { ...first, id: 9, protocol: 'usenet', date: '2022-01-01T00:00:00Z' },
        { ...first, id: 10, protocol: 'torrent', sourceTitle: 'https://hidden.example/' },
      ]
      return as_json({ page, pageSize: 2, totalRecords: 4, records: rows.slice((page - 1) * 2, page * 2) })
    }
    if (app === 'radarr' && path === 'api/v3/customformat') {
      return as_json([
        {
          id: 5,
          name: 'Disc image',
          specifications: [
            {
              implementation: 'ReleaseTitleSpecification',
              negate: false,
              required: true,
              fields: [{ name: 'value', value: 'BD3D|ISO' }],
            },
          ],
        },
      ])
    }
    if (path === 'api/v3/qualityprofile') {
      return as_json(
        enumerate([480, 720, 1080, 2160], 1).map(([i, n]) => ({
          id: i,
          name: String(n),
          minFormatScore: 0,
          formatItems: app === 'radarr' && i === 3 ? [{ format: 5, score: -10000 }] : [],
          items: ['webdl', 'bluray'].map((s) => ({ allowed: true, quality: { resolution: n, source: s } })),
        })),
      )
    }
    if (app === 'radarr' && path === 'api/v3/movie') {
      return as_json(
        enumerate(this.mock.catalogue.films.slice(0, 4), 1).map(([i, t]) => ({
          id: i,
          tmdbId: t.tmdb_id,
          title: t.title,
          year: t.year,
          rootFolderPath: root,
          qualityProfileId: i,
          minimumAvailability: 'released',
          monitored: i !== 2,
          digitalRelease: '2020-01-01',
          hasFile: i === 1,
          tags: { 1: [2], 2: [1, 2, 2], 4: [8] }[i] ?? [],
        })),
      )
    }
    if (app !== 'sonarr') {
      return new Reply(404)
    }
    const show = this.mock.catalogue.shows.filter((t) => t.title === 'The Moth Department')[0] ?? null
    if (path === 'api/v3/series') {
      return as_json([
        {
          id: 9,
          title: show.title,
          tvdbId: show.tvdb_id,
          year: show.year,
          monitored: true,
          rootFolderPath: root,
          qualityProfileId: 2,
          tags: [1, 2],
          monitorNewItems: 'all',
          seasons: [1, 2].map((i) => ({ seasonNumber: i, monitored: i === 2 })),
        },
      ])
    }
    if (path === 'api/v3/episode' && r.arg('seriesId') === '9') {
      return as_json(
        show.units.map((u) => ({
          id: u.season * 1000 + u.episode,
          seriesId: 9,
          tvdbId: u.ident,
          seasonNumber: u.season,
          episodeNumber: u.episode,
          airDate: u.day,
          hasFile: u.episode === 1,
          monitored: u.season === 2 && u.episode !== 2,
        })),
      )
    }
    return new Reply(404)
  }
}
