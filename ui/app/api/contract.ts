import { z } from 'zod'
import * as s from './schema.ts'
import { reviewable } from './operations.ts'

const id = z.number().int().positive()
const strings = z.array(z.string())
const ids = z.array(id)
const flag = z.boolean()
const text = z.string()
const login = z.object({ name: text, password: text })
const connection = z.object({
  part: text,
  settings: z.record(text, text.nullable()),
  ticket: text.optional(),
})
const testedConnection = z.strictObject({
  test: text.min(1),
  begin: z.enum(['usual', 'all', 'new', 'none']).optional(),
  name: text.optional(),
})
const limit = z.number().int().min(1).max(10000).optional()
export const importSite = z.object({
  search_mode: s.SiteTraffic.shape.search_mode.optional(),
  hourly_limit: limit,
  daily_limit: limit,
})
export const importChoice = z.object({
  ticket: text,
  root: text,
  local: text,
  history: flag.optional(),
  tracking: flag,
  quality: flag,
  naming: flag,
  upcoming: flag,
  missing: ids,
  paused: ids,
  stop_future: ids,
  relaxed: ids,
  notifications: z.array(z.number().int().nonnegative()).optional(),
  retention_days: z.number().int().min(1).max(3650).optional(),
  blocks: ids,
  links: z.array(importSite.extend({ index: z.number(), address: text, key: text, folder: text })),
})
export type ImportChoice = z.infer<typeof importChoice>
export const application = z.enum(['sonarr', 'radarr', 'prowlarr', 'lidarr'])
const preview = z.discriminatedUnion('action', [
  z.object({ action: z.literal('find'), app: application, address: text.optional() }),
  z.object({
    action: z.literal('read'),
    app: application,
    address: text,
    key: text,
    history: flag.optional(),
    blocklist: flag.optional(),
  }),
  z.object({ action: z.literal('poll'), ticket: text }),
  z.object({ action: z.literal('discard'), ticket: text.optional() }),
  z.object({ action: z.literal('apply'), choices: z.array(importChoice) }),
])
const root = z.enum(['tv', 'films'])
const identity = z.object({ kind: s.Kind, ids: z.array(s.Pair) })
const ignore = z.object({ never: z.literal(true) })
const monitor = z.object({
  monitor: z.enum(['all', 'new', 'none', 'season', 'unit']),
  unit: id.optional(),
  season: z.number().optional(),
  early: flag.optional(),
})
const match = z
  .object({ name: text })
  .and(z.union([z.object({ units: ids }), ignore, z.object({ unlisted: z.literal(true) })]))
const answer = z.union([
  ignore,
  z.object({ units: ids }),
  z.object({ password: text }),
  z.object({ removed: flag }),
  z.object({ go_on: flag }),
])
const subtitle = z.discriminatedUnion('do', [
  z.object({ do: z.literal('search'), language: text.optional(), foreign_only: flag.optional() }),
  z.object({ do: z.literal('take'), id: text, language: text, foreign_only: flag.optional() }),
])
const request = s.Choice.partial().extend({
  do: z.enum(['approve', 'decline']),
  only: z.enum(['new', 'latest']).optional(),
})
export const reads = {
  state: s.ServerState,
  theme: s.Theme,
  owner: s.Session,
  keys: s.Keys,
  music: s.Music,
  'music/find': s.MusicMatches,
  'music/tracks': s.TrackList,
  'music/settings': s.MusicSettings,
  folders: s.Folders,
  browse: s.Browse,
  parts: s.Parts,
  connections: s.Connections,
  naming: s.FileNaming,
  quality: s.Quality,
  languages: s.Languages,
  'languages/outlook': s.Outlook,
  advanced: s.Advanced,
  cleanup: s.Cleanup,
  address: s.Address,
  'dry-run': s.DryRun,
  backups: s.Backups,
  updates: s.Updates,
  health: s.Health,
  recognition: s.Recognition,
  find: s.Finds,
  'find/:kind/:key': s.FoundWhole,
  tags: s.Tags,
  titles: s.Titles,
  'titles/:id': s.TitleDetail,
  'units/:id/offers': s.Offers,
  'units/:id/subtitles': s.Subtitles,
  'traces/:id': s.TraceAnswer,
  blocklist: s.Blocklist,
  downloads: s.Downloads,
  'untracked-downloads': s.UntrackedDownloads,
  suggestions: s.Suggestions,
  questions: s.Questions,
  requests: s.Requests,
  requesters: s.Requesters,
  now: s.Now,
  plays: s.Plays,
  people: s.People,
  'plays/totals': s.PlayTotals,
  overview: s.Overview,
  history: s.History,
  news: s.News,
}
function action<B extends z.ZodType, R extends z.ZodType>(body: B, result: R) {
  return { body, result }
}
const empty = z.undefined()
// These one-time credentials travel directly between Settings and a scanning client.
const code = text.regex(/^[0-9a-f]{64}$/)
export const pairing = {
  'POST clients/code': action(empty, z.object({ code, ticket: text, expires_in_s: id })),
  'POST clients/check': action(
    z.object({ ticket: text, cancel: flag.optional() }),
    z.object({ key_id: id.nullable() }),
  ),
  'POST clients/pair': action(z.object({ code, name: text }), z.object({ key: text })),
}
export const writes = {
  ...pairing,
  'POST reviews': action(
    z.strictObject({ operation: z.enum(reviewable), target: text, choice: text, input: z.json() }),
    s.Impact,
  ),
  'POST setup/owner': action(login, s.Session),
  'POST setup/import': action(preview, s.ImportPreview),
  'POST setup/step': action(z.object({ at: s.Step }), s.Done),
  'POST session': action(login, s.Session),
  'DELETE session': action(empty, s.Done),
  'PUT owner': action(z.object({ password: text, new: text, end_keys: flag.optional() }), s.PasswordChanged),
  'POST keys': action(z.object({ name: text, read_only: flag.optional() }), s.NewKey),
  'DELETE keys/:id': action(empty, s.Done),
  'PUT music/settings': action(s.MusicSettings, s.MusicSettings),
  'POST music/artists': action(z.object({ mbid: text, follow: flag }), z.object({ artist: id })),
  'POST music/albums': action(z.object({ mbid: text }), z.object({ artist: id })),
  'POST music/artists/:id': action(z.object({ follow: flag }), s.Done),
  'POST music/albums/:id': action(z.object({ wanted: flag }), s.Done),
  'POST music/songs': action(
    z.object({ recordings: z.array(text), album: text.optional() }),
    z.object({ artist: id }),
  ),
  'POST music/songs/:id': action(z.object({ wanted: flag }), s.Done),
  'DELETE music/artists/:id': action(empty, s.Done),
  'POST music/scan': action(empty, s.Done),
  'PUT folders': action(
    z.object({
      tv: text.nullable(),
      films: text.nullable(),
      anew: z.array(root).optional(),
      sure: z.array(root).optional(),
    }),
    s.Folders,
  ),
  'POST browse': action(z.object({ path: text, names: strings }), s.Browse),
  'POST connections': action(testedConnection, s.Connection),
  'PUT connections/:id': action(testedConnection, s.Connection),
  'DELETE connections/:id': action(empty, s.Done),
  'POST connections/order': action(z.object({ ids }), s.Done),
  'POST connections/try': action(connection.extend({ id: id.optional() }), s.Tried),
  'POST connections/door': action(z.object({ part: text }), s.Door),
  'POST connections/door/:ticket': action(empty, s.Passed),
  'PUT naming': action(s.FileNaming, s.FileNaming),
  'PUT quality': action(
    s.Quality.pick({ tv: true, films: true, exclude: true }).extend({ resume_scores: z.number() }),
    s.Quality,
  ),
  'PUT languages': action(s.Languages, s.Languages),
  'PUT cleanup': action(
    s.CleanupPlan.omit({ pending: true, retained: true, scheduled: true, problem: true }).extend({
      reviewed: flag,
    }),
    s.Cleanup,
  ),
  'PUT advanced': action(s.Advanced, s.Advanced),
  'PUT theme': action(
    z.object({ theme: z.enum([...s.Mode.options, 'inherit']), browser: text.optional() }),
    s.Theme,
  ),
  'PUT address': action(s.Address.omit({ seen: true }), s.Address),
  'PUT dry-run': action(z.object({ only: flag, only_new: flag.optional() }), s.DryRun),
  'PUT backups': action(z.object({ folder: text.nullable(), keep: id }), s.Backups),
  'POST backups': action(empty, s.Backups),
  'PUT updates': action(z.object({ tell: flag }), s.Updates),
  'POST updates': action(z.object({ version: text }), s.Updates),
  'POST recognition': action(z.object({ do: z.enum(['stop', 'go']) }), s.Done),
  'POST recognition/:id': action(z.union([identity, ignore.extend({ folder: flag.optional() })]), s.Done),
  'POST titles': action(
    identity.extend({ ...monitor.omit({ unit: true }).shape, quality: s.Choice.optional() }),
    s.Asked,
  ),
  'POST blocklist': action(z.object({ unit: id, offer: text, reason: text }), s.Done),
  'DELETE blocklist/:id': action(empty, s.Done),
  'POST tags': action(z.object({ name: text }), s.Done),
  'PUT tags/:id': action(z.object({ name: text }), s.Done),
  'DELETE tags/:id': action(empty, s.Done),
  'PUT titles/:id/tags': action(z.object({ tags: ids, create: strings }), s.Done),
  'DELETE titles/:id': action(empty, s.Done),
  'POST titles/:id/not-it': action(z.object({ path: text }), s.Asked),
  'POST titles/:id/monitor': action(monitor, s.Done),
  'POST titles/:id/match': action(z.union([match, z.object({ all: z.array(match) })]), s.Done),
  'PUT titles/:id/quality': action(z.object({ own: s.Choice.nullable() }), s.Done),
  'PUT titles/:id/languages': action(z.object({ own: strings.nullable() }), s.Done),
  'POST units/:id/another': action(empty, s.Done),
  'POST units/:id/subtitles': action(subtitle, s.Done),
  'POST tracks/:id': action(z.object({ do: z.literal('wrong') }), s.Done),
  'POST downloads': action(z.object({ unit: id, offer: text }), s.Done),
  'DELETE downloads/:id': action(empty, s.Done),
  'POST untracked-downloads/:id': action(
    z.object({ do: z.enum(['file', 'forget']), units: ids.optional() }),
    s.Done,
  ),
  'POST questions/:id': action(answer, s.Done),
  'POST suggestions/:id': action(z.object({ do: z.enum(['yes', 'no']) }), s.Done),
  'POST requests/:id': action(request, s.Done),
  'PUT requesters/:id': action(
    z.union([z.object({ approve: s.Approve }), z.object({ same_as: id })]),
    s.Done,
  ),
}
export type Read = keyof typeof reads
export type Write = keyof typeof writes
export type Body<K extends Write> = z.input<(typeof writes)[K]['body']>
export type Result<K extends Write> = z.output<(typeof writes)[K]['result']>
export type ResponseOf<K extends Read> = z.output<(typeof reads)[K]>
export type ParametersByEndpoint = {
  state: { observe?: boolean }
  music: {
    q?: string
    artist?: number
    page?: number
    show?: 'all' | 'songs' | 'wanted' | 'upcoming' | 'here'
  }
  'music/find': { q: string; kind?: 'artist' | 'album' | 'song' }
  'music/tracks': { mbid: string }
  'languages/outlook': { subtitles: string; foreign: boolean }
  browse: { path: string }
  titles: { tag?: number; words?: string; kind?: string; sort?: string; status?: string; after?: string }
  find: { words: string; kind?: string }
  'find/:kind/:key': { kind: string; key: string }
  'units/:id/subtitles': { id: number; language?: string; foreign?: boolean }
  'plays/totals': { days?: string; who?: string }
  history: {
    action?: string
    outcome?: string
    source?: string
    title?: number
    job?: string
    trace?: string
    id?: number
    q?: string
    since?: number
    until?: number
    before?: string
    limit?: number
  }
  blocklist: { words?: string; after?: string }
  'traces/:id': { id: string }
  plays: {
    who?: string
    title?: number
    kind?: string
    server?: number
    from?: number
    until?: number
    after?: string
  }
  news: { after?: string }
  requests: { state: string }
  'POST connections/door/:ticket': { ticket: string }
  'DELETE titles/:id': { id: number; files: 'keep' | 'bin' | 'delete'; revision?: number }
  'DELETE downloads/:id': { id: string; then: 'next' | 'stop' }
  'POST questions/:id': { id: string }
  'POST untracked-downloads/:id': { id: string }
}
export type Params<K extends Read | Write> = K extends keyof ParametersByEndpoint
  ? ParametersByEndpoint[K]
  : K extends `${string}:id${string}`
    ? { id: number }
    : Record<string, never>
export type ArgumentsFor<K extends Read | Write> =
  {} extends Params<K> ? [params?: Params<K>] : [params: Params<K>]

type Values = Record<string, string | number | boolean | null | undefined>
export function url(template: string, params: Values = {}) {
  const query = { ...params }
  const path = template.replace(/:(\w+)/g, (_, key: string) => {
    const part = query[key]
    if (part == null || part === '' || part === '.' || part === '..') throw Error('Missing address parameter')
    delete query[key]
    return encodeURIComponent(String(part))
  })
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(query))
    if (value != null && value !== '') search.set(key, String(value))
  return '/api/' + path + (search.size ? '?' + search : '')
}
