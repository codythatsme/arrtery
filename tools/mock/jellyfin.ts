import * as paths from 'node:path'
import { createHash } from 'node:crypto'
import {
  present,
  orElse,
  contains,
  by,
  integer,
  roundTo,
  splitOnce,
  trimChars,
  splitExt,
} from './fixtures.ts'
import { PEOPLE } from './catalogue.ts'
import { iso } from './clock.ts'
import { Library } from './library.ts'
import { LONG, credits_at } from './plex.ts'
import { Reply, as_json } from './serve.ts'

// A mock Jellyfin, after its OpenAPI document (12.4).
//
// * Time is counted in ticks: ten million to the second. Dates have seven decimals.
// * Ids are 32 hexadecimal digits without dashes.
// * /Sessions lists every open app, playing or not. Only those with NowPlayingItem are watching.
// * `Path` and `ProviderIds` come only when `fields` asks for them.
// * The key goes in `Authorization: MediaBrowser Token="…"`, or in the address as ?ApiKey=, which ends up in logs.
//   The old ways, X-Emby-Token, X-MediaBrowser-Token, X-Emby-Authorization and ?api_key=, are refused since 12
//   unless the owner turned them on again: `./dev mock library old_keys=1`.
// * POST /Library/Media/Updated says 204 to anything, and looks a while later.
// * It keeps no history: of each thing only how often somebody saw it and when they last did.
// * Where the credits begin is a "media segment" of the type Outro, since 10.10.
export const KEY = 'mock-jellyfin-key'
export const PASSWORD = 'mock-password'
export const VERSION = '12.4.0'
export const TICKS = 10000000
export function ident(what) {
  return createHash('md5')
    .update(Buffer.from('jellyfin' + String(what)))
    .digest('hex')
}
export class Jellyfin {
  declare mock
  declare library: Library
  declare tokens: Record<string, any>
  declare quick: Record<string, any>
  declare server
  declare said: any[]
  declare old_keys: boolean

  constructor(mock) {
    this.mock = mock
    this.library = new Library(mock, 'jellyfin')
    this.library.delay = 2.0
    ;[this.tokens, this.quick] = [{}, {}]
    this.server = ident('server')
    this.said = []
    this.old_keys = false
  }
  who(r, refuse) {
    // (may it, who): an API key is nobody in particular.
    const m = new RegExp('Token="?([^",]+)', '').exec(this.introduction(r))
    const token = present(m)
      ? m[1]
      : (this.old_keys && (r.header('X-Emby-Token') || r.header('X-MediaBrowser-Token'))) ||
        r.arg('ApiKey') ||
        (this.old_keys && r.arg('api_key'))
    if (refuse || !present(token)) {
      return [false, null]
    }
    return token === KEY ? [true, null] : [contains(this.tokens, token), this.tokens[token] ?? null]
  }
  introduction(r) {
    // What an app says of itself: 'MediaBrowser Client="…", Token="…"'.
    const said = r.header('Authorization') || (this.old_keys && r.header('X-Emby-Authorization')) || ''
    return said.toLowerCase().startsWith('mediabrowser ') || this.old_keys ? said : ''
  }
  answer(r, refuse) {
    const path = trimChars(r.path, '/', 'r')
    const low = path.toLowerCase()
    const now = this.mock.now()
    const shared = {
      LocalAddress: r.base + '/jellyfin',
      ServerName: 'Attic Two',
      Version: VERSION,
      ProductName: 'Jellyfin Server',
      OperatingSystem: '',
      Id: this.server,
      StartupWizardCompleted: true,
    }
    if (low === '/system/info/public') {
      return as_json(shared)
    }
    if (low === '/system/ping') {
      return as_json('Jellyfin Server')
    }
    if (low === '/users/authenticatebyname' && r.method === 'POST') {
      const ask = orElse(r.json(), {})
      if (!contains(this.introduction(r).toLowerCase(), 'client="')) {
        return new Reply(400, 'Error processing request.')
      }
      var who = PEOPLE.filter((p) => p.username === (ask.Username ?? null))[0] ?? null
      if (refuse || !present(who) || (ask.Pw ?? null) !== PASSWORD) {
        return new Reply(401, 'Error processing request.')
      }
      return as_json(this.signed_in(who))
    }
    if (low === '/quickconnect/enabled') {
      return as_json(true)
    }
    if (low === '/quickconnect/initiate') {
      const secret = ident(`quick${Object.keys(this.quick).length}`)
      var q = {
        Authenticated: false,
        Secret: secret,
        Code: `${String(parseInt(secret.slice(0, 8), 16) % 1000000).padStart(6, '0')}`,
        DeviceId: '',
        DeviceName: '',
        AppName: '',
        AppVersion: '',
        DateAdded: date(now),
      }
      this.quick[secret] = [q, null]
      return as_json(q)
    }
    if (low === '/quickconnect/connect') {
      q = this.quick[r.arg('secret') || r.arg('Secret')] ?? null
      return present(q) ? as_json(q[0]) : new Reply(404, 'Unknown secret')
    }
    if (low === '/users/authenticatewithquickconnect') {
      q = this.quick[orElse(r.json(), {}).Secret ?? null] ?? null
      return q && q[1] ? as_json(this.signed_in(q[1])) : new Reply(401, '')
    }
    let ok
    ;[ok, who] = this.who(r, refuse)
    if (!present(ok)) {
      return new Reply(401, '')
    }
    const lib = this.library
    if (low === '/system/info') {
      return as_json({
        ...shared,
        HasPendingRestart: false,
        IsShuttingDown: false,
        SupportsLibraryMonitor: true,
        WebSocketPortNumber: 8096,
        CanSelfRestart: true,
        HasUpdateAvailable: false,
        SystemArchitecture: 'X64',
      })
    }
    if (low === '/users') {
      return as_json(PEOPLE.map((p) => this.user(p)))
    }
    if (low === '/users/me') {
      return present(who) ? as_json(this.user(who)) : new Reply(400, '')
    }
    if (low === '/sessions') {
      return as_json([...lib.playing.map((p) => this.session(p, now)), ...[this.idle(PEOPLE[0], now)]])
    }
    if (low === '/library/virtualfolders') {
      return as_json(
        lib.sections.map((s) => ({
          Name: s.name,
          Locations: [s.theirs],
          CollectionType: s.kind === 'film' ? 'movies' : 'tvshows',
          LibraryOptions: {},
          ItemId: ident(s.kind),
          RefreshStatus: 'Idle',
        })),
      )
    }
    if (low === '/library/refresh' && r.method === 'POST') {
      for (const s of lib.sections) {
        lib.told(s)
      }
      return new Reply(204)
    }
    if (low === '/library/media/updated' && r.method === 'POST') {
      for (const u of orElse(r.json(), {}).Updates ?? []) {
        this.said.push(u)
        for (const s of lib.sections) {
          const ours = s.ours(u.Path ?? '')
          if (present(ours)) {
            lib.told(s, !contains(splitOnce(ours, '/', true)[1], '.') ? ours : splitOnce(ours, '/', true)[0])
          }
        }
      }
      return new Reply(204)
    }
    let m = new RegExp('^(?:' + '/mediasegments/([0-9a-f]+)' + ')$', '').exec(low)
    if (present(m)) {
      const length =
        Object.values(lib.items)
          .filter((i) => i.unit && this.item(i).Id === m[1])
          .map((i) => i.unit.minutes * 60 * TICKS)[0] ?? null
      const wanted = (r.arg('includeSegmentTypes') || 'Outro').toLowerCase().split(',')
      const found =
        length && contains(wanted, 'outro')
          ? [
              {
                Id: ident('outro' + m[1]),
                ItemId: m[1],
                Type: 'Outro',
                StartTicks: credits_at(length),
                EndTicks: length,
              },
            ]
          : []
      return present(length)
        ? as_json({ Items: found, TotalRecordCount: found.length, StartIndex: 0 })
        : new Reply(404, '')
    }
    m = new RegExp('^(?:' + '(?:/users/([^/]+))?/items(?:/([0-9a-f]+))?' + ')$', '').exec(low)
    if (present(m)) {
      const user =
        PEOPLE.filter((p) => ident(p.key) === (m[1] || (r.arg('userId') || '').replaceAll('-', '')))[0] ?? who
      return this.items(r, user, m[2])
    }
    if (present(new RegExp('^(?:' + '/items/[0-9a-f]+/images/primary' + ')$', '').exec(low))) {
      const one = this.mock.catalogue.titles.filter((t) => ident(t.key) === low.split('/')[2])[0] ?? null
      return this.mock.picture(one)
    }
    return null
  }
  items(r, user, one) {
    const [lib, wanted] = [
      this.library,
      (r.arg('includeItemTypes') || '')
        .toLowerCase()
        .split(',')
        .filter((w) => present(w)),
    ]
    const fields = [
      ...(r.arg('fields') || '').toLowerCase().split(','),
      ...((r.arg('sortBy') || '').toLowerCase().split(',')[0] === 'datecreated' ? ['datecreated'] : []),
    ]
    let found = []
    for (const i of Object.values(lib.items)) {
      found.push([
        this.kind(i),
        this.item(i, [...fields, ...(present(one) ? ['path', 'providerids', 'mediasources'] : [])], user),
      ])
    }
    for (const t of this.mock.catalogue.known.filter((t) => t.kind === 'show')) {
      const mine = Object.values(lib.items).filter((i) => i.unit && i.unit.title === t)
      if (present(mine)) {
        found.push([
          'series',
          one || contains(fields, 'providerids')
            ? {
                Name: lib.called(t),
                ServerId: this.server,
                Id: ident(t.key),
                Type: 'Series',
                IsFolder: true,
                ProductionYear: t.year,
                PremiereDate: t.premiered + 'T00:00:00.0000000Z',
                ProviderIds: provider(t),
              }
            : {
                Name: lib.called(t),
                ServerId: this.server,
                Id: ident(t.key),
                Type: 'Series',
                IsFolder: true,
                ProductionYear: t.year,
              },
        ])
      }
    }
    if (present(one)) {
      const hit = found.filter(([, d]) => d.Id === one).map(([, d]) => d)[0] ?? null
      return present(hit) ? as_json(hit) : new Reply(404, 'Error processing request.')
    }
    if (present(r.arg('ids'))) {
      found = found.filter((f) => contains(r.arg('ids').replaceAll('-', '').split(','), f[1].Id))
    } else if (r.arg('recursive', 'false').toLowerCase() !== 'true') {
      found = !present(r.arg('parentId'))
        ? lib.sections.map((s) => [
            'collectionfolder',
            { Name: s.name, Id: ident(s.kind), Type: 'CollectionFolder', IsFolder: true },
          ])
        : found.filter((f) => ['movie', 'series'].includes(f[0]))
    } else if (present(r.arg('parentId'))) {
      found = found.filter((f) =>
        [f[1].SeriesId ?? null, f[1].SeasonId ?? null].includes(r.arg('parentId').replaceAll('-', '')),
      )
    }
    if (present(wanted)) {
      found = found.filter((f) => contains(wanted, f[0]))
    }
    for (const [asked, key] of [
      ['parentIndexNumber', 'ParentIndexNumber'],
      ['indexNumber', 'IndexNumber'],
    ]) {
      if (present(r.arg(asked))) {
        found = found.filter((f) => String(f[1][key] ?? null) === r.arg(asked))
      }
    }
    if (present(r.arg('searchTerm'))) {
      found = found.filter((f) => contains(f[1].Name.toLowerCase(), r.arg('searchTerm').toLowerCase()))
    }
    if (
      contains((r.arg('filters') || '').toLowerCase(), 'isplayed') ||
      r.arg('isPlayed', '').toLowerCase() === 'true'
    ) {
      found = found.filter((f) => present((f[1].UserData ?? {}).Played ?? null))
    }
    const order =
      {
        datecreated: (f) => f[1].DateCreated ?? '',
        dateplayed: (f) => (f[1].UserData ?? {}).LastPlayedDate ?? '',
      }[(r.arg('sortBy') || '').toLowerCase().split(',')[0]] ?? null
    if (present(order)) {
      found.sort(by(order, r.arg('sortOrder', '').toLowerCase().startsWith('desc')))
    }
    const [start, limit] = [r.number('startIndex'), r.number('limit')]
    return as_json({
      Items: (present(limit) ? found.slice(start, start + limit) : found.slice(start)).map(([, d]) => d),
      TotalRecordCount: found.length,
      StartIndex: start,
    })
  }
  kind(i) {
    return i.section.kind === 'film' ? 'movie' : 'episode'
  }
  item(i, fields = [], user = null) {
    const u = i.unit
    const out: Record<string, any> = {
      Name: present(u)
        ? u.name || (this.library.calls[u.title.key] ?? null) || u.title.title
        : splitExt(paths.basename(i.path))[0],
      ServerId: this.server,
      Id: ident(u && u.title.kind === 'film' ? u.title.key : present(u) ? u.key : i.path),
      Type: i.section.kind === 'film' ? 'Movie' : 'Episode',
      IsFolder: false,
      MediaType: 'Video',
      RunTimeTicks: (present(u) ? u.minutes : 0) * 60 * TICKS,
      Container: 'mkv',
      LocationType: 'FileSystem',
    }
    if (present(u)) {
      const t = u.title
      out.ProductionYear = t.year
      if (t.kind === 'show') {
        Object.assign(out, {
          SeriesName: this.library.called(t),
          SeriesId: ident(t.key),
          SeasonId: ident([t.key, u.season]),
          SeasonName: `Season ${u.season}`,
          IndexNumber: present(u.special) ? u.tmdb[1] : u.episode,
          ParentIndexNumber: present(u.special) ? 0 : u.season,
          PremiereDate: u.day + 'T00:00:00.0000000Z',
        })
      } else {
        out.PremiereDate = this.mock.day(t.cinema) + 'T00:00:00.0000000Z'
      }
      if (contains(fields, 'providerids')) {
        out.ProviderIds = t.kind === 'film' ? provider(t) : { Tvdb: String(8000000 + (u.ident % 1000000)) }
      }
    }
    if (contains(fields, 'datecreated')) {
      out.DateCreated = date(i.added)
    }
    if (contains(fields, 'path')) {
      out.Path = i.section.seen(i.path)
    }
    if (contains(fields, 'mediasources')) {
      out.MediaSources = [
        {
          Id: out.Id,
          Path: i.section.seen(i.path),
          Protocol: 'File',
          Container: 'mkv',
          Size: i.bytes,
          Name: paths.basename(i.path),
        },
      ]
    }
    if (user && u) {
      const plays = this.library.past.filter((p) => p.who === user && p.unit === u)
      out.UserData = {
        PlaybackPositionTicks: 0,
        PlayCount: plays.length,
        IsFavorite: false,
        Played: present(plays),
        Key: out.Id,
        ItemId: out.Id,
      }
      if (present(plays)) {
        out.UserData.LastPlayedDate = date(plays.at(-1).at)
      }
    }
    return out
  }
  user(who) {
    return {
      Name: who.username,
      ServerId: this.server,
      Id: ident(who.key),
      HasPassword: true,
      HasConfiguredPassword: true,
      HasConfiguredEasyPassword: false,
      EnableAutoLogin: false,
      LastLoginDate: date(this.mock.now() - 7200),
      LastActivityDate: date(this.mock.now() - 60),
      Configuration: {},
      Policy: { IsAdministrator: present(who.owner ?? null), IsHidden: false, IsDisabled: false },
    }
  }
  signed_in(who) {
    const token = ident('token' + who.key)
    this.tokens[token] = who
    return {
      User: this.user(who),
      SessionInfo: this.idle(who, this.mock.now()),
      AccessToken: token,
      ServerId: this.server,
    }
  }
  idle(who, now) {
    return {
      PlayState: {
        CanSeek: false,
        IsPaused: false,
        IsMuted: false,
        RepeatMode: 'RepeatNone',
        PlaybackOrder: 'Default',
      },
      AdditionalUsers: [],
      Capabilities: { PlayableMediaTypes: [], SupportedCommands: [] },
      RemoteEndPoint: '10.0.0.30', // check: invented
      PlayableMediaTypes: [],
      Id: ident('idle' + who.key),
      UserId: ident(who.key),
      UserName: who.username,
      Client: 'Jellyfin Web',
      LastActivityDate: date(now - 40),
      LastPlaybackCheckIn: '0001-01-01T00:00:00.0000000Z',
      DeviceName: 'Browser',
      DeviceId: 'mock-browser',
      ApplicationVersion: VERSION,
      IsActive: true,
      SupportsMediaControl: false,
      SupportsRemoteControl: false,
      NowPlayingQueue: [],
      HasCustomDeviceName: false,
      ServerId: this.server,
      SupportedCommands: [],
    }
  }
  session(p, now) {
    const item = this.library.item(p.unit)
    const out: Record<string, any> = this.idle(p.who, now)
    const playing: Record<string, any> = present(item)
      ? this.item(item, ['path', 'providerids'])
      : {
          Name: p.unit.name || p.unit.title.title,
          Id: ident(p.unit.key),
          Type: p.unit.title.kind === 'film' ? 'Movie' : 'Episode',
          RunTimeTicks: p.unit.minutes * 60 * TICKS,
          ProductionYear: p.unit.title.year,
          Path: `/media/${p.unit.key}.mkv`,
        }
    playing.MediaStreams = [
      { Index: 0, Type: 'Video', Codec: 'h264', IsDefault: true },
      { Index: 1, Type: 'Audio', Codec: 'ac3', Language: 'eng', Channels: 6 },
    ]
    if (present(p.captions)) {
      playing.MediaStreams.push({
        Index: 2,
        Type: 'Subtitle',
        Codec: 'subrip',
        Language: LONG[p.captions] ?? p.captions,
        IsExternal: false,
      })
    }
    if (!present(item) && p.unit.title.kind === 'show') {
      Object.assign(playing, {
        SeriesName: p.unit.title.title,
        IndexNumber: p.unit.episode,
        ParentIndexNumber: p.unit.season,
      })
    }
    Object.assign(out, {
      Id: ident(`session${p.number}`),
      RemoteEndPoint: present(p.away) ? '198.51.100.20' : p.address,
      Client: p.product,
      DeviceName: p.player,
      DeviceId: 'mock-' + p.player.toLowerCase().replaceAll(' ', '-'),
      LastActivityDate: date(now),
      LastPlaybackCheckIn: date(now),
      NowPlayingItem: playing,
    })
    Object.assign(out.PlayState, {
      PositionTicks: integer(p.at(now) * TICKS),
      CanSeek: true,
      IsPaused: p.paused,
      VolumeLevel: 100,
      AudioStreamIndex: 1,
      SubtitleStreamIndex: present(p.captions) ? 2 : -1,
      MediaSourceId: playing.Id,
      PlayMethod: { direct: 'DirectPlay', remux: 'DirectStream', convert: 'Transcode' }[p.delivery],
    })
    if (p.delivery !== 'direct') {
      out.TranscodingInfo = {
        AudioCodec: 'aac',
        VideoCodec: 'h264',
        Container: 'ts',
        IsVideoDirect: p.delivery === 'remux',
        IsAudioDirect: p.sound !== 'convert',
        Bitrate: (p.kbps || 4000) * 1000,
        Framerate: 24.0,
        CompletionPercentage: roundTo((100 * p.at(now)) / p.length, 1),
        Width: 1280,
        Height: 720,
        AudioChannels: 2,
        HardwareAccelerationType: 'none',
        TranscodeReasons: [p.why || 'ContainerNotSupported'],
      }
    }
    return out
  }
}
export function provider(t) {
  return { Imdb: t.imdb_id, Tmdb: String(t.tmdb_id), Tvdb: String(t.tvdb_id) }
}
export function date(at) {
  return iso(at, '%Y-%m-%dT%H:%M:%S') + '.0000000Z'
}
