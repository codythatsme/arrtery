import { z } from 'zod'

// The browser's script policy rules out generated validators, including Zod's startup probe.
if (typeof window !== 'undefined') z.config({ jitless: true })

export const Step = z.enum([
  'owner',
  'folders',
  'media_server',
  'source',
  'downloader',
  'quality',
  'subtitles',
  'done',
])
export type Step = z.infer<typeof Step>

export const Kind = z.enum(['film', 'show'])
export type Kind = z.infer<typeof Kind>

export const Role = z.enum([
  'source',
  'downloader',
  'media_server',
  'requests',
  'subtitles',
  'notifier',
  'catalogue',
])
export type Role = z.infer<typeof Role>

export const Input = z.enum(['text', 'secret', 'number', 'switch', 'choice', 'events'])
export type Input = z.infer<typeof Input>

export const Status = z.enum([
  'unwanted',
  'not_out',
  'wanted',
  'ordered',
  'fetching',
  'filing',
  'here',
  'suspect',
])
export type Status = z.infer<typeof Status>

export const Cause = z.enum([
  'turn',
  'supply',
  'paused',
  'storage',
  'login',
  'offline',
  'setup',
  'unclear',
  'stopping',
  'skipped',
])
export type Cause = z.infer<typeof Cause>

export const Size = z.enum(['small', 'standard', 'best'])
export type Size = z.infer<typeof Size>

export const Delivery = z.enum(['direct', 'remuxed', 'converted'])
export type Delivery = z.infer<typeof Delivery>

export const TrackKind = z.enum(['sound', 'subtitles'])
export type TrackKind = z.infer<typeof TrackKind>

export const Sdh = z.enum(['either', 'rather', 'never'])
export type Sdh = z.infer<typeof Sdh>

export const Verdict = z.enum(['best', 'fine', 'no', 'here', 'coming'])
export type Verdict = z.infer<typeof Verdict>

export const Approve = z.enum(['always', 'ask'])
export type Approve = z.infer<typeof Approve>

export const Doubt = z.enum(['downloads', 'files', 'password', 'episode', 'name', 'spoilt', 'unread'])
export type Doubt = z.infer<typeof Doubt>

export const UpdateStep = z.enum(['downloading', 'checking', 'waiting', 'restarting'])
export type UpdateStep = z.infer<typeof UpdateStep>

export const Extent = z.enum(['all', 'new', 'season', 'unit'])
export type Extent = z.infer<typeof Extent>

export const Resolution = z.enum(['sd', '720p', '1080p', '4k'])
export type Resolution = z.infer<typeof Resolution>

export const Settings = z.record(z.string(), z.union([z.string(), z.object({ set: z.boolean() })]))
export type Settings = z.infer<typeof Settings>

export const Build = z.object({
  commit: z.string().nullable(),
  made: z.number().nullable(),
  system: z.string(),
  parts: z.string(),
})
export type Build = z.infer<typeof Build>

export const ServerState = z.object({
  version: z.string(),
  setup: Step,
  signed_in: z.boolean(),
  music: z.boolean(),
  access: z.enum(['anonymous', 'owner', 'full', 'read_only', 'music']),
  dry_run: z.boolean().nullable(),
  build: Build.nullable(),
})
export type ServerState = z.infer<typeof ServerState>

export const MusicSettings = z.object({ enabled: z.boolean(), folder: z.string() })
export type MusicSettings = z.infer<typeof MusicSettings>
const artist = z.object({ mbid: z.string(), name: z.string(), detail: z.string() })
const album = z.object({ mbid: z.string(), title: z.string(), released: z.string(), kind: z.string() })
const song = z.object({
  mbid: z.string(),
  title: z.string(),
  detail: z.string(),
  length_ms: z.number(),
  released: z.string(),
})
const recording = z.object({ artist, song, album: album.nullable(), album_artist: artist.nullable() })
export type Recording = z.infer<typeof recording>
const songState = z.object({ mbid: z.string(), wanted: z.boolean(), here: z.boolean() })
export type SongState = z.infer<typeof songState>
export const TrackList = z.object({
  edition: z.string(),
  tracks: z.array(z.object({ disc: z.number(), number: z.number(), recording })),
  states: z.array(songState),
})
export const MusicMatches = z.object({
  artists: z.array(artist),
  albums: z.array(z.object({ artist, album })),
  songs: z.array(recording),
  states: z.array(songState),
})
export type MusicMatches = z.infer<typeof MusicMatches>
export const MusicArtist = artist.extend({
  id: z.number(),
  mbid: z.string().nullable(),
  following: z.boolean(),
  refreshing: z.boolean(),
  problem: z.string(),
})
export type MusicArtist = z.infer<typeof MusicArtist>
export const MusicAlbum = album.extend({
  id: z.number(),
  artist: z.number(),
  mbid: z.string().nullable(),
  wanted: z.boolean(),
  tracks: z.number(),
  individual: z.number(),
  reported: z.number(),
  expected: z.number(),
  said: z.string(),
  due: z.number(),
})
export type MusicAlbum = z.infer<typeof MusicAlbum>
export const MusicSong = song.extend({
  id: z.number(),
  artist: z.number(),
  album: z.number().nullable(),
  album_title: z.string(),
  wanted: z.boolean(),
  here: z.boolean(),
  said: z.string(),
  due: z.number(),
})
export type MusicSong = z.infer<typeof MusicSong>
const musicDownload = z.object({
  id: z.string(),
  closing: z.boolean(),
  album: z.number().nullable(),
  song: z.number().nullable(),
  name: z.string(),
  downloader: z.string(),
  got: z.number(),
  bytes: z.number(),
  said: z.string(),
  question: z.string().nullable(),
})
export const Music = z.object({
  total: z.number(),
  page_size: z.number(),
  artists: z.array(MusicArtist),
  albums: z.array(MusicAlbum),
  songs: z.array(MusicSong),
  downloads: z.array(musicDownload),
  folder: z.string(),
  scanned: z.number(),
  problem: z.string(),
  waiting: z.string(),
  today: z.string(),
})
export type Music = z.infer<typeof Music>

export const Mode = z.enum(['system', 'light', 'dark'])
export const Theme = z.object({
  theme: Mode,
  browsers: z.array(z.object({ id: z.string(), theme: Mode.nullable() })),
})

export const DryRun = z.object({
  only: z.boolean(),
  fixed: z.boolean(),
  begins: z.string().nullable(),
  subtitles: z.boolean(),
  shut: z.string().nullable(),
})
export type DryRun = z.infer<typeof DryRun>

export const Session = z.object({ name: z.string() })
export type Session = z.infer<typeof Session>

export const PasswordChanged = z.object({ name: z.string(), keys: z.number() })
export type PasswordChanged = z.infer<typeof PasswordChanged>

export const Done = z.object({})
export type Done = z.infer<typeof Done>

export const Problem = z.object({ cause: Cause, said: z.string(), until: z.number().nullable() })
export type Problem = z.infer<typeof Problem>

export const UnreadIn = z.object({
  folders: z.array(z.string()),
  count: z.number(),
  said: z.string(),
  go_on: z.boolean().nullable(),
})
export type UnreadIn = z.infer<typeof UnreadIn>

export const Folder = z.object({
  path: z.string(),
  there: z.boolean(),
  writable: z.boolean(),
  free_bytes: z.number().nullable(),
  videos: z.number(),
  counting: z.boolean(),
  said: z.string().nullable(),
  unread: UnreadIn.nullable(),
})
export type Folder = z.infer<typeof Folder>

export const Folders = z.object({ tv: Folder.nullable(), films: Folder.nullable() })
export type Folders = z.infer<typeof Folders>

export const Named = z.object({ name: z.string(), path: z.string() })
export type Named = z.infer<typeof Named>

export const Browse = z.object({ path: z.string(), up: z.string().nullable(), folders: z.array(Named) })
export type Browse = z.infer<typeof Browse>

export const ChoiceOption = z.object({ id: z.string(), label: z.string() })
export type ChoiceOption = z.infer<typeof ChoiceOption>

export const Setting = z.object({
  key: z.string(),
  label: z.string(),
  help: z.string(),
  input: Input,
  needed: z.boolean(),
  options: z.array(ChoiceOption),
  each: z.boolean(),
})
export type Setting = z.infer<typeof Setting>

export const Credit = z.object({ said: z.string(), link: z.string() })
export type Credit = z.infer<typeof Credit>

export const Part = z.object({
  id: z.string(),
  name: z.string(),
  role: Role,
  about: z.string(),
  sign_in: z.boolean(),
  settings: z.array(Setting),
  credit: Credit.nullable(),
  not_yet: z.string().nullable(),
  several: z.string().nullable(),
})
export type Part = z.infer<typeof Part>

export const Parts = z.object({ parts: z.array(Part) })
export type Parts = z.infer<typeof Parts>

export const ListOf = z.object({ begin: z.string(), passed: z.number() })
export type ListOf = z.infer<typeof ListOf>

export const Connection = z.object({
  id: z.number(),
  part: z.string(),
  name: z.string(),
  role: Role,
  settings: Settings,
  found: z.record(z.string(), z.string()).default({}),
  problem: Problem.nullable(),
  hints: z.array(z.string()).default([]),
  list: ListOf.nullable(),
})
export type Connection = z.infer<typeof Connection>

export const Connections = z.object({ connections: z.array(Connection) })
export type Connections = z.infer<typeof Connections>

export const OnList = z.object({
  count: z.number(),
  yours: z.number(),
  films: z.number(),
  episodes: z.number(),
  about_bytes: z.number(),
  ask: z.boolean(),
})
export type OnList = z.infer<typeof OnList>

export const Receipt = z.object({ id: z.string().min(1), expires_in_s: z.number().int().positive() })
export const Impact = z.object({
  changes: z.array(z.object({ path: z.string(), before: z.unknown(), after: z.unknown() })),
  effects: z.array(z.object({ kind: z.string() }).catchall(z.unknown())),
  deferred: z.array(z.string()),
  review: Receipt.nullable(),
})
export type Impact = z.infer<typeof Impact>

export const Tried = z.object({
  test: Receipt.nullable(),
  ok: z.boolean(),
  said: z.string(),
  hints: z.array(z.string()),
  field: z.string().nullable(),
  list: OnList.nullable(),
  waits: z.string().nullable(),
  name: z.string().nullable(),
})
export type Tried = z.infer<typeof Tried>

export const Door = z.object({ url: z.string(), ticket: z.string() })
export type Door = z.infer<typeof Door>

export const Earned = z.object({ name: z.string(), settings: Settings })
export type Earned = z.infer<typeof Earned>

export const Passed = z.object({
  passed: z.boolean(),
  settings: Settings.nullable(),
  choices: z.array(Earned),
})
export type Passed = z.infer<typeof Passed>

export const Choice = z.object({ resolution: Resolution, size: Size })
export type Choice = z.infer<typeof Choice>

export const Weighed = z.object({ resolution: Resolution, size: Size, gb_per_hour: z.number() })
export type Weighed = z.infer<typeof Weighed>

const Formats = z.object({
  full_disc: z.boolean(),
  remux: z.boolean(),
  three_d: z.boolean(),
})
export const Exclusions = z.object({ films: Formats, tv: Formats })

export const QualityHolds = z.object({ shows: z.number(), films: z.number(), other: z.number() })
export type QualityHolds = z.infer<typeof QualityHolds>

export const Quality = z.object({
  tv: Choice,
  films: Choice,
  choices: z.array(Weighed),
  exclude: Exclusions,
  holds: QualityHolds,
})
export type Quality = z.infer<typeof Quality>

export const Languages = z.object({
  subtitles: z.array(z.string()),
  sound: z.string().nullable(),
  sdh: Sdh,
  foreign: z.boolean(),
  only_new: z.boolean(),
})
export type Languages = z.infer<typeof Languages>

export const Outlook = z.object({
  linked_files: z.number(),
  files: z.number(),
  texts: z.number(),
  unseen: z.number(),
  per_day: z.number().nullable(),
  said: z.string(),
})
export type Outlook = z.infer<typeof Outlook>

const separator = z.enum(['dash', 'space', 'dot'])
export const FilmNames = z.object({
  folder: z.enum(['title', 'year', 'tmdb', 'imdb']),
  year: z.boolean(),
  resolution: z.boolean(),
  separator,
})
export const SeriesNames = z.object({
  folder: z.enum(['title', 'year', 'tvdb', 'imdb']),
  season: z.enum(['padded', 'plain', 'short', 'number', 'none']),
  specials: z.boolean(),
  prefix: z.enum(['year', 'title', 'none']),
  episode_title: z.boolean(),
  resolution: z.boolean(),
  separator,
  multi: z.enum(['range', 'repeat']),
})
export const FileNaming = z.object({ films: FilmNames, series: SeriesNames })
export type FileNaming = z.infer<typeof FileNaming>
export const CleanupPlan = z.object({
  root: z.enum(['tv', 'films']),
  path: z.string(),
  revision: z.number().int().nonnegative(),
  recycle: z.boolean(),
  purge: z.boolean(),
  days: z.number().int().min(1).max(3650),
  pending: z.number(),
  retained: z.number(),
  scheduled: z.number(),
  problem: z.string(),
})
export type CleanupPlan = z.infer<typeof CleanupPlan>
export const Cleanup = z.object({ libraries: z.array(CleanupPlan) })

export const Advanced = z.object({
  avoid: z.array(z.string()),
  prefer: z.array(z.string()),
  most_gb_per_hour: z.number().nullable(),
  replace_by_itself: z.boolean(),
})
export type Advanced = z.infer<typeof Advanced>

export const Address = z.object({
  address: z.string().nullable(),
  seen: z.string().nullable(),
  links: z.boolean(),
})
export type Address = z.infer<typeof Address>

export const SiteTraffic = z.object({
  search_mode: z.enum(['all', 'requests', 'feed', 'paused']),
  hourly_used: z.number(),
  daily_used: z.number(),
  retry_at: z.number().nullable(),
})

export const HealthOf = z.object({
  id: z.number(),
  part: z.string(),
  name: z.string(),
  role: Role,
  problem: Problem.nullable(),
  traffic: SiteTraffic.nullable(),
})
export type HealthOf = z.infer<typeof HealthOf>

export const RootHealth = z.object({
  id: z.string(),
  path: z.string(),
  there: z.boolean(),
  free_bytes: z.number().nullable(),
  problem: Problem.nullable(),
})
export type RootHealth = z.infer<typeof RootHealth>

export const BackupHealth = z.object({ last: z.number().nullable(), problem: Problem.nullable() })
export type BackupHealth = z.infer<typeof BackupHealth>

export const Health = z.object({
  connections: z.array(HealthOf),
  roots: z.array(RootHealth),
  backups: BackupHealth,
})
export type Health = z.infer<typeof Health>

export const BackupFile = z.object({ name: z.string(), at: z.number(), bytes: z.number() })
export type BackupFile = z.infer<typeof BackupFile>

export const Backups = z.object({
  folder: z.string(),
  named: z.boolean(),
  keep: z.number(),
  last: z.number().nullable(),
  next: z.number().nullable(),
  problem: Problem.nullable(),
  backups: z.array(BackupFile),
})
export type Backups = z.infer<typeof Backups>

export const Newest = z.object({ version: z.string(), link: z.string(), at: z.number().nullable() })
export type Newest = z.infer<typeof Newest>

export const UpdateProgress = z.object({
  step: UpdateStep,
  percent: z.number().nullable(),
  files: z.number().nullable(),
})
export type UpdateProgress = z.infer<typeof UpdateProgress>

export const UpdateFailed = z.object({ said: z.string(), at: z.number() })
export type UpdateFailed = z.infer<typeof UpdateFailed>

export const Updates = z.object({
  tell: z.boolean(),
  version: z.string(),
  newest: Newest.nullable(),
  looked: z.number().nullable(),
  problem: Problem.nullable(),
  can_update: z.boolean(),
  how: z.string(),
  progress: UpdateProgress.nullable(),
  failed: UpdateFailed.nullable(),
})
export type Updates = z.infer<typeof Updates>

export const TitleRef = z.object({
  id: z.number(),
  kind: Kind,
  title: z.string(),
  year: z.number().nullable(),
  poster: z.string().nullable(),
})
export type TitleRef = z.infer<typeof TitleRef>

export const Card = z.object({
  ...TitleRef.shape,
  status: Status,
  said: z.string().nullable(),
  here: z.number(),
  of: z.number(),
  added: z.number(),
})
export type Card = z.infer<typeof Card>

export const Titles = z.object({
  titles: z.array(Card),
  total: z.number(),
  pages: z.number(),
  here: z.number(),
  next: z.number().nullable(),
  unknown: z.number(),
  unnamed: z.array(z.string()),
})
export type Titles = z.infer<typeof Titles>

export const Pair = z.object({ key: z.string(), value: z.string() })
export type Pair = z.infer<typeof Pair>

export const OwnQuality = z.object({
  resolution: Resolution,
  size: Size,
  own: z.boolean(),
  allowed: z.array(z.string()),
  excluded_format: z.string(),
  upgrade_until: z.string(),
  hold: z.string(),
})
export type OwnQuality = z.infer<typeof OwnQuality>

export const OwnLanguages = z.object({ subtitles: z.array(z.string()), own: z.boolean() })
export type OwnLanguages = z.infer<typeof OwnLanguages>

export const UnitName = z.object({
  unit: z.number(),
  label: z.string(),
  title: z.string().nullable(),
  here: z.boolean(),
})
export type UnitName = z.infer<typeof UnitName>

export const Unsure = z.object({
  name: z.string(),
  said: z.string(),
  likely: z.array(UnitName),
  could_be: z.array(UnitName),
})
export type Unsure = z.infer<typeof Unsure>

export const Doubts = z.object({
  season: z.number().nullable(),
  said: z.string(),
  alike: z.boolean(),
  videos: z.array(Unsure),
})
export type Doubts = z.infer<typeof Doubts>

export const OwnFolder = z.object({ path: z.string(), videos: z.number() })
export type OwnFolder = z.infer<typeof OwnFolder>

export const Track = z.object({
  id: z.number(),
  kind: TrackKind,
  language: z.string(),
  inside: z.boolean(),
  for_sdh: z.boolean(),
  foreign_only: z.boolean(),
  pictures: z.boolean(),
  ours: z.boolean(),
})
export type Track = z.infer<typeof Track>

export const Lack = z.object({
  language: z.string(),
  foreign_only: z.boolean(),
  said: z.string(),
  next_try: z.number().nullable(),
})
export type Lack = z.infer<typeof Lack>

export const VideoFile = z.object({
  resolution: z.union([Resolution, z.literal('unknown')]),
  bytes: z.number(),
  path: z.string(),
  tracks: z.array(Track),
  lacks: z.array(Lack),
})
export type VideoFile = z.infer<typeof VideoFile>

export const Unit = z.object({
  id: z.number(),
  episode: z.number().nullable(),
  title: z.string(),
  listed: z.boolean(),
  monitored: z.boolean(),
  folder_unavailable: z.boolean(),
  airs: z.string().nullable(),
  minutes: z.number(),
  status: Status,
  said: z.string().nullable(),
  next_try: z.number().nullable(),
  got: z.number().nullable(),
  bytes: z.number().nullable(),
  file: VideoFile.nullable(),
  watched_by: z.array(z.string()),
})
export type Unit = z.infer<typeof Unit>

export const Season = z.object({ number: z.number(), here: z.number(), of: z.number(), units: z.array(Unit) })
export type Season = z.infer<typeof Season>

const Tag = z.object({ id: z.number(), name: z.string() })
export const Tags = z.object({ tags: z.array(Tag.extend({ titles: z.number() })) })
export type Tags = z.infer<typeof Tags>

export const TitleDetail = z.object({
  tags: z.array(Tag),
  ...TitleRef.shape,
  about: z.string(),
  minutes: z.number(),
  ended: z.boolean(),
  ids: z.array(Pair),
  status: Status,
  said: z.string().nullable(),
  here: z.number(),
  of: z.number(),
  bytes: z.number(),
  monitor: z.string(),
  pending_imports: z.array(z.object({ label: z.string(), day: z.string(), reason: z.string() })),
  asked_by: z.array(z.string()),
  quality: OwnQuality,
  languages: OwnLanguages,
  unsure: z.array(Doubts),
  folders: z.array(OwnFolder),
  unit: Unit.nullable(),
  seasons: z.array(Season),
})
export type TitleDetail = z.infer<typeof TitleDetail>

export const Subtitle = z.object({
  id: z.string(),
  name: z.string(),
  source: z.string(),
  connection: z.number(),
  for_sdh: z.boolean(),
  verdict: Verdict,
  said: z.string(),
})
export type Subtitle = z.infer<typeof Subtitle>

export const Subtitles = z.object({
  unit: z.number(),
  language: z.string(),
  foreign_only: z.boolean(),
  languages: z.array(z.string()),
  looking: z.boolean(),
  at: z.number().nullable(),
  found: z.array(Subtitle),
  problem: Problem.nullable(),
})
export type Subtitles = z.infer<typeof Subtitles>

export const Download = z.object({
  id: z.string(),
  unit: z.number(),
  title: TitleRef,
  label: z.string().nullable(),
  name: z.string(),
  status: Status,
  said: z.string(),
  got: z.number(),
  bytes: z.number(),
  left_s: z.number().nullable(),
  rate: z.number().nullable(),
  downloader: z.string(),
  problem: Problem.nullable(),
  since: z.number(),
  question: z.string().nullable(),
})
export type Download = z.infer<typeof Download>

export const NextUp = z.object({
  unit: z.number(),
  title: TitleRef,
  label: z.string().nullable(),
  status: Status,
  said: z.string(),
  next_try: z.number().nullable(),
})
export type NextUp = z.infer<typeof NextUp>

export const Downloads = z.object({
  now: z.array(Download),
  music: z.array(musicDownload),
  next: z.array(NextUp),
  more: z.number(),
})
export type Downloads = z.infer<typeof Downloads>

export const UntrackedDownload = z.object({
  id: z.string(),
  name: z.string(),
  bytes: z.number(),
  downloader: z.string(),
  title: TitleRef.nullable(),
  label: z.string().nullable(),
  said: z.string(),
  can_file: z.boolean(),
  guess: z.string().nullable(),
})
export type UntrackedDownload = z.infer<typeof UntrackedDownload>

export const UntrackedDownloads = z.object({ untracked_downloads: z.array(UntrackedDownload) })
export type UntrackedDownloads = z.infer<typeof UntrackedDownloads>

export const Copied = z.object({
  name: z.string().nullable(),
  resolution: z.union([Resolution, z.literal('unknown')]),
  bytes: z.number(),
})
export type Copied = z.infer<typeof Copied>

export const Suggestion = z.object({
  id: z.number(),
  title: TitleRef,
  label: z.string().nullable(),
  said: z.string(),
  now: Copied,
  then: Copied,
  goes: z.array(z.string()),
  at: z.number(),
})
export type Suggestion = z.infer<typeof Suggestion>

export const Suggestions = z.object({ suggestions: z.array(Suggestion) })
export type Suggestions = z.infer<typeof Suggestions>

export const Question = z.object({
  id: z.string(),
  kind: Doubt,
  said: z.string(),
  title: TitleRef.nullable(),
  label: z.string().nullable(),
  name: z.string().nullable(),
  files: z.array(z.string()),
  count: z.number(),
  could_be: z.array(UnitName),
  download: z.string().nullable(),
})
export type Question = z.infer<typeof Question>

export const Questions = z.object({ questions: z.array(Question) })
export type Questions = z.infer<typeof Questions>

export const Person = z.object({ id: z.number(), name: z.string() })
export type Person = z.infer<typeof Person>

export const Request = z.object({
  id: z.number(),
  who: Person,
  title: TitleRef,
  part: Extent,
  label: z.string().nullable(),
  about: z.string(),
  much: z.string().nullable(),
  about_bytes: z.number().nullable(),
  at: z.number(),
  state: z.string(),
})
export type Request = z.infer<typeof Request>

export const Requests = z.object({
  requests: z.array(Request),
  watchlist: z.object({
    waiting: z.number(),
    unclear: z.number(),
    absent: z.number(),
    next_lookup_at: z.number().nullable(),
  }),
})
export type Requests = z.infer<typeof Requests>

export const Playback = z.object({
  id: z.string(),
  who: Person,
  title: TitleRef,
  label: z.string().nullable(),
  unit_title: z.string().nullable(),
  at_ms: z.number(),
  length_ms: z.number(),
  paused: z.boolean(),
  video: Delivery,
  sound: Delivery,
  why: z.string().nullable(),
  kbps: z.number(),
  player: z.string(),
  address: z.string(),
  away: z.boolean(),
  captions: z.string().nullable(),
  server: z.number(),
})
export type Playback = z.infer<typeof Playback>

export const Now = z.object({ playbacks: z.array(Playback) })
export type Now = z.infer<typeof Now>

export const Play = z.object({
  id: z.number(),
  who: Person,
  title: TitleRef,
  label: z.string().nullable(),
  unit_title: z.string().nullable(),
  began: z.number(),
  ended: z.number().nullable(),
  watched_ms: z.number(),
  length_ms: z.number(),
  percent: z.number().nullable(),
  finished: z.boolean(),
  video: Delivery.nullable(),
  sound: Delivery.nullable(),
  why: z.string().nullable(),
  kbps: z.number(),
  player: z.string(),
  address: z.string(),
  away: z.boolean(),
  captions: z.string().nullable(),
  server: z.number(),
})
export type Play = z.infer<typeof Play>

export const Plays = z.object({ plays: z.array(Play), next: z.string().nullable() })
export type Plays = z.infer<typeof Plays>

export const Viewer = z.object({
  id: z.number(),
  name: z.string(),
  plays: z.number(),
  minutes: z.number(),
  last: z.number(),
})
export type Viewer = z.infer<typeof Viewer>

export const People = z.object({ people: z.array(Viewer) })
export type People = z.infer<typeof People>

export const Day = z.object({ day: z.string(), minutes: z.number(), plays: z.number() })
export type Day = z.infer<typeof Day>

export const PersonTotal = z.object({ who: Person, minutes: z.number(), plays: z.number() })
export type PersonTotal = z.infer<typeof PersonTotal>

export const TitleTotal = z.object({ title: TitleRef, minutes: z.number(), plays: z.number() })
export type TitleTotal = z.infer<typeof TitleTotal>

export const PlayTotals = z.object({
  days: z.array(Day),
  minutes: z.number(),
  plays: z.number(),
  people: z.array(PersonTotal),
  titles: z.array(TitleTotal),
})
export type PlayTotals = z.infer<typeof PlayTotals>

export const Films = z.object({ count: z.number(), bytes: z.number() })
export type Films = z.infer<typeof Films>

export const Shows = z.object({ count: z.number(), episodes: z.number(), bytes: z.number() })
export type Shows = z.infer<typeof Shows>

export const Fresh = z.object({
  title: TitleRef,
  label: z.string().nullable(),
  at: z.number(),
  found: z.boolean(),
  recent: z.boolean(),
})
export type Fresh = z.infer<typeof Fresh>

export const Soon = z.object({
  title: TitleRef,
  label: z.string().nullable(),
  day: z.string(),
  at: z.number().nullable(),
})
export type Soon = z.infer<typeof Soon>

export const Overview = z.object({
  films: Films,
  shows: Shows,
  free_bytes: z.number().nullable(),
  days: z.array(Day),
  fresh: z.array(Fresh),
  soon: z.array(Soon),
})
export type Overview = z.infer<typeof Overview>

export const Item = z.object({
  id: z.number(),
  at: z.number(),
  kind: z.string(),
  said: z.string(),
  title: z.number().nullable(),
})
export type Item = z.infer<typeof Item>

export const HistoryEvent = z.object({
  v: z.literal(1),
  id: z.number(),
  at: z.number(),
  action: z.string(),
  outcome: z.enum(['started', 'success', 'failure', 'pending', 'cancelled', 'info']),
  source: z.string(),
  said: z.string(),
  title: z.number().nullable(),
  job: z.string(),
  trace: z.string(),
  duration_ms: z.number().nullable(),
  historical: z.boolean(),
})
export type HistoryEvent = z.infer<typeof HistoryEvent>
export const History = z.object({ events: z.array(HistoryEvent), next: z.string().nullable() })
export type History = z.infer<typeof History>

export const News = z.object({ news: z.array(Item), next: z.string().nullable() })
export type News = z.infer<typeof News>

export const Episodes = z.object({ title: TitleRef, season: z.number().nullable(), videos: z.number() })
export type Episodes = z.infer<typeof Episodes>

export const Found = z.object({
  kind: Kind,
  ids: z.array(Pair),
  title: z.string(),
  year: z.number().nullable(),
  poster: z.string().nullable(),
  about: z.string(),
  out: z.string().nullable(),
  id: z.number().nullable(),
  status: Status.nullable(),
})
export type Found = z.infer<typeof Found>

export const Unclear = z.object({
  id: z.number(),
  kind: Kind,
  name: z.string(),
  path: z.string(),
  videos: z.number(),
  files: z.array(z.string()),
  folder: z.string().nullable(),
  said: z.string(),
  guesses: z.array(Found),
})
export type Unclear = z.infer<typeof Unclear>

export const Recognition = z.object({
  first: z.boolean(),
  busy: z.boolean(),
  known: z.number(),
  of: z.number(),
  by_root: z.array(
    z.object({
      root: z.string(),
      linked: z.number(),
      waiting: z.number(),
      unresolved: z.number(),
      ignored: z.number(),
    }),
  ),
  pending_titles: z.number(),
  left_s: z.number().nullable(),
  fresh: z.array(TitleRef),
  unclear: z.array(Unclear),
  more: z.number(),
  episodes: z.array(Episodes),
  titles: z.number(),
  odd: z.array(z.string()),
  problem: Problem.nullable(),
})
export type Recognition = z.infer<typeof Recognition>

export const Finds = z.object({ looking: z.boolean(), found: z.array(Found), problem: Problem.nullable() })
export type Finds = z.infer<typeof Finds>

export const FoundSeason = z.object({ number: z.number(), units: z.number(), from: z.string().nullable() })
export type FoundSeason = z.infer<typeof FoundSeason>

export const FoundWhole = z.object({
  ...Found.shape,
  minutes: z.number(),
  ended: z.boolean(),
  seasons: z.array(FoundSeason),
})
export type FoundWhole = z.infer<typeof FoundWhole>

export const Asked = z.object({ id: z.number() })
export type Asked = z.infer<typeof Asked>

export const Blocklist = z.object({
  blocks: z.array(
    z.object({
      id: z.number(),
      title: z.number(),
      name: z.string(),
      release: z.string(),
      origin: z.string(),
      reason: z.string(),
      at: z.number().nullable(),
      site: z.string(),
      way: z.string(),
    }),
  ),
  next: z.string().nullable(),
})

export const Offer = z.object({
  block: z.number().nullable(),
  id: z.string(),
  name: z.string(),
  resolution: Resolution.nullable(),
  bytes: z.number(),
  posted: z.number().nullable(),
  source: z.string(),
  way: z.string().nullable(),
  seeders: z.number().nullable(),
  media: z.object({
    format: z.string(),
    video: z.string(),
    audio: z.string(),
    languages: z.array(z.string()),
    group: z.string(),
    pack: z.boolean(),
  }),
  verdict: Verdict.or(z.literal('blocked')),
  said: z.string(),
})
export type Offer = z.infer<typeof Offer>

export const Offers = z.object({
  unit: z.number(),
  looking: z.boolean(),
  at: z.number().nullable(),
  offers: z.array(Offer),
  problem: Problem.nullable(),
})
export type Offers = z.infer<typeof Offers>

export const Requester = z.object({
  id: z.number(),
  name: z.string(),
  through: z.string(),
  approve: Approve,
  asked: z.number(),
})
export type Requester = z.infer<typeof Requester>

export const Requesters = z.object({ requesters: z.array(Requester) })
export type Requesters = z.infer<typeof Requesters>

export const ApiKey = z.object({
  id: z.number(),
  name: z.string(),
  made: z.number(),
  used: z.number().nullable(),
  read_only: z.boolean(),
  music_only: z.boolean(),
})
export type ApiKey = z.infer<typeof ApiKey>

export const Keys = z.object({ keys: z.array(ApiKey) })
export type Keys = z.infer<typeof Keys>

export const NewKey = z.object({ id: z.number(), name: z.string(), key: z.string() })
export type NewKey = z.infer<typeof NewKey>

export const RemovedMedia = z.object({
  title: z.number(),
  videos: z.array(z.number()),
  subtitles: z.array(z.string()),
  removed_title: z.boolean(),
})
export const ApiError = z.object({
  details: RemovedMedia.optional(),
  code: z.string(),
  said: z.string(),
  field: z.string().nullable().optional(),
})
export type ApiError = z.infer<typeof ApiError>

export const Wrong = z.object({ error: ApiError })
export type Wrong = z.infer<typeof Wrong>

export const Changed = z.object({ what: z.array(z.string()) })
export type Changed = z.infer<typeof Changed>

export const ImportSeason = z.object({
  number: z.number(),
  monitored: z.boolean(),
  episodes: z.number(),
  exceptions: z.number(),
})
export type ImportSeason = z.infer<typeof ImportSeason>

export const ImportSummary = z.object({
  id: z.number(),
  name: z.string(),
  root: z.string(),
  monitored: z.boolean(),
  future: z.boolean(),
  seasons: z.array(ImportSeason),
  present: z.number(),
  missing: z.number(),
  upcoming: z.number(),
  unknown: z.number(),
  bytes: z.number(),
  profile_id: z.number(),
  profile: z.string(),
  resolution: z.string(),
  allowed: z.array(z.string()),
  excluded_format: z.string(),
  upgrade_until: z.string(),
  warnings: z.array(z.string()),
  tagged: z.boolean(),
  skipped_tags: z.boolean(),
})
export type ImportSummary = z.infer<typeof ImportSummary>

export const ImportProfile = z.object({ id: z.number(), details: z.array(z.string()) })
export type ImportProfile = z.infer<typeof ImportProfile>

export const ImportLink = z.object({
  part: z.string(),
  address: z.string(),
  name: z.string(),
  user: z.string(),
  needs_key: z.boolean(),
  category: z.string(),
})
export type ImportLink = z.infer<typeof ImportLink>

export const ImportNotification = z.object({
  name: z.string(),
  service: z.string(),
  origin: z.string(),
  events: z.array(z.string()),
  needs_key: z.boolean(),
  skipped: z.array(z.string()),
})
export type ImportNotification = z.infer<typeof ImportNotification>

export const ImportOmission = z.object({ kind: z.string(), reason: z.string(), names: z.array(z.string()) })
export type ImportOmission = z.infer<typeof ImportOmission>

export const ImportPreview = z.object({
  retention: z.object({ days: z.number().int().min(1).max(3650).nullable(), note: z.string() }).nullable(),
  ticket: z.string(),
  state: z.string(),
  message: z.string(),
  addresses: z.array(z.string()),
  roots: z.array(z.string()),
  titles: z.array(ImportSummary),
  profiles: z.array(ImportProfile),
  naming: z
    .object({
      films: FilmNames.nullable(),
      series: SeriesNames.nullable(),
      included: z.array(z.string()),
      notes: z.array(z.string()),
    })
    .nullable(),
  links: z.array(ImportLink),
  notifications: z.array(ImportNotification),
  omissions: z.array(ImportOmission),
  history: z
    .object({
      total: z.number(),
      ready: z.number(),
      skipped: z.number(),
      duplicates: z.number(),
      older: z.number(),
      first: z.number(),
      last: z.number(),
      failures: z.number(),
      message: z.string(),
    })
    .nullable(),
  blocks: z.array(
    z.object({
      title: z.number(),
      release: z.string(),
      reason: z.string(),
      at: z.number().nullable(),
      way: z.string(),
      site: z.string(),
    }),
  ),
  block_notice: z.string(),
  conflicts: z.number(),
  conflict_details: z.array(
    z.object({
      app: z.enum(['sonarr', 'radarr', 'prowlarr', 'lidarr']),
      kind: z.enum(['title', 'artist', 'album', 'connection', 'notification', 'naming', 'retention']),
      reason: z.enum([
        'missing_identifiers',
        'identifier_mismatch',
        'local_changes',
        'local_settings',
        'already_configured',
      ]),
      source_id: z.number().nullable(),
      index: z.number().nullable(),
      local_id: z.number().nullable(),
      fields: z.array(z.string()),
    }),
  ),
})
export type ImportPreview = z.infer<typeof ImportPreview>

const TimedCall = z.object({
  offset_ms: z.number(),
  duration_ms: z.number(),
  method: z.string(),
  status: z.number().nullable(),
  cause: z.string(),
})
export const TraceAnswer = z.object({
  trace: z
    .object({
      id: z.string(),
      connection: z.number(),
      attempt: z.number(),
      previous: z.string(),
      cause: z.string(),
      retry_at: z.number().nullable(),
      calls: z.array(TimedCall),
      omitted: z.number(),
    })
    .nullable(),
})
