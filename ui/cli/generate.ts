// Run with node cli/generate.ts in ui. The published executable has no JS runtime.
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { z } from 'zod'
import { commands, common, type Entry, type Field } from './catalogue.ts'
import {
  pairing,
  reads,
  writes,
  importChoice,
  importSite,
  type Read,
  type Write,
} from '../app/api/contract.ts'
import * as s from '../app/api/schema.ts'
import assert from 'node:assert/strict'

const root = new URL('../../', import.meta.url)
const read = (file: string) => readFileSync(new URL(file, root), 'utf8')
function publish(file: string, body: string) {
  const target = new URL(file, root)
  if (process.argv.includes('--check')) {
    if (read(file) !== body) throw Error(file + ' is out of date. Run node ui/cli/generate.ts.')
  } else {
    mkdirSync(new URL('.', target), { recursive: true })
    writeFileSync(target, body)
  }
}

const paths = new Set(commands.map((c) => c.path))
const routeKey = (key: string) => key.replace(/:\w+|\{\w+\}/g, ':')
const server = readdirSync(new URL('server/app/', root))
  .filter((x) => x.endsWith('.blood') && !x.endsWith('_tests.blood'))
  .map((x) => read('server/app/' + x))
  .join('\n')
const registered = new Set(
  Array.from(server.matchAll(/\.add_with_plan\(\.(\w+), "\/api\/([^"*]+)"/g), ([, method, path]) =>
    routeKey(method!.toUpperCase() + ' ' + path),
  ),
)
const routes = [
  ...Object.keys(reads).map((k) => 'GET ' + k),
  ...Object.keys(writes),
  'GET events',
  'GET posters/:id',
]
const web = new Set(routes.map(routeKey))
const claimed = new Set(
  commands
    .filter((c) => !['client', 'local', 'GET licences.txt'].includes(c.route))
    .map((c) => routeKey(c.route)),
)
if ('POST reviews' in writes) claimed.add('POST reviews')
// Pairing is a browser and phone exchange. The CLI never handles its secrets.
for (const route of Object.keys(pairing)) claimed.add(route)
assert.deepEqual(registered, web, 'Server routes and web contract disagree')
assert.deepEqual(claimed, web, 'Add the missing CLI mapping')
assert.equal(paths.size, commands.length, 'Duplicate command')
const aliases: Record<string, string> = { about: 'status', password: 'owner password' }
const settings = Array.from(
  read('ui/app/features/settings.tsx').matchAll(/^[ \t]+\['([a-z-]+)', '([^']+)'/gm),
  ([, key, label]) => ({ key: key!, label: label! }),
)
assert(settings.length > 0, 'No settings sections found in the web app')
const related = settings.map(
  ({ key }) => aliases[key] ?? (paths.has('settings ' + key + ' show') ? 'settings ' + key : key),
)
for (const path of related)
  assert(
    commands.some((c) => c.path === path || c.path.startsWith(path + ' ')),
    'Missing settings command ' + path,
  )
for (const [route, op] of Object.entries(writes)) {
  const variants = 'options' in op.body && Array.isArray(op.body.options) ? op.body.options : [op.body]
  for (const body of variants) {
    if (!(body instanceof z.ZodObject)) continue
    const shape: z.ZodRawShape = body.shape
    const selector = shape.action ?? shape.do
    if (selector instanceof z.ZodLiteral || selector instanceof z.ZodEnum) {
      for (const action of selector instanceof z.ZodLiteral ? selector.values : selector.options) {
        assert(
          commands.some((c) => c.route === route && c.action === action),
          route + ' needs ' + action,
        )
      }
    }
  }
}
const allowed = server.match(/const LOOKS_AT:[^\n]*= (\[.*\])/)?.[1] ?? '[]'
const readable: string[] = JSON.parse(allowed)
function access(c: Entry) {
  if (c.route === 'local') return 'local'
  if (c.access) return c.access
  if (c.route === 'GET licences.txt') return 'open'
  return c.route.startsWith('GET ') && readable.includes(c.route.slice(4).split('/')[0]!)
    ? 'read_only'
    : 'full'
}
function controls(c: Entry): (keyof typeof common)[] {
  const groups: (keyof typeof common)[] = []
  if (c.path !== 'serve') groups.push('output')
  if (c.route !== 'local') {
    groups.push('http')
    if (access(c) !== 'owner' && !['login', 'setup owner', 'licences'].includes(c.path)) groups.push('key')
  }
  if ([...(c.args ?? []), ...(c.options ?? [])].some((f) => !f.control) || c.input) groups.push('input')
  if (c.review || (c.path.startsWith('settings ') && c.read)) groups.push('preview')
  if (c.review) groups.push('review')
  if (c.read) groups.push('revision')
  if (c.wait) groups.push('wait')
  return groups
}
function fields(c: Entry): Field[] {
  const list = [...(c.options ?? []), ...controls(c).flatMap((k) => common[k])]
  return c.path === 'events' ? list.filter((f) => f.name !== 'json') : list
}
const valueNames: Record<string, string> = {
  server: 'url',
  input: 'file',
  'key-file': 'file',
  'url-out': 'file',
  timeout: 'seconds',
  'if-revision': 'revision',
  confirm: 'review',
  tested: 'ref',
  'sign-in': 'ref',
  'films-resolution': 'res',
  'tv-resolution': 'res',
  'films-size': 'size',
  'tv-size': 'size',
  after: 'cursor',
  home: 'dir',
  root: 'dir',
  web: 'dir',
  media: 'dir',
}
function value(f: Field) {
  return (
    f.value ??
    valueNames[f.name] ??
    (f.kind === 'switch'
      ? ''
      : f.kind === 'boolean'
        ? 'bool'
        : f.kind === 'fd' || f.kind === 'integer' || f.kind === 'number'
          ? 'n'
          : f.kind === 'binding'
            ? 'field=n'
            : f.kind === 'field'
              ? 'field=value'
              : f.kind === 'pair'
                ? 'key:value'
                : f.name)
  )
    .toUpperCase()
    .replaceAll('-', '_')
}
function signature(f: Field, positional = false) {
  const name = positional ? '' : '--' + f.name + (f.kind === 'switch' ? '' : ' ')
  return name + value(f) + (f.many ? '…' : '')
}
function synopsis(c: Entry) {
  const operands = (c.args ?? []).map((f) =>
    f.required ? signature(f, true) : '[' + signature(f, true) + ']',
  )
  const options = fields(c)
    .filter((f) => f.required)
    .map((f) => signature(f))
  return [
    c.path,
    ...operands,
    ...options,
    ...(c.input === 'imports' ? ['--input FILE'] : []),
    '[options]',
  ].join(' ')
}
function example(c: Entry) {
  if (c.example)
    return Array.from(c.example.matchAll(/"([^"]+)"|(\S+)/g), ([, quoted, word]) => quoted ?? word!)
  const values: Record<string, string> = {
    name: 'Robin',
    ref: 'im4',
    path: '/media',
    words: 'Moon',
    id: '7',
    offer: 'of7',
    key: 'tmdb:9000041',
    ids: '2',
    dest: 'copy.db',
    file: 'copy.db',
    folder: '/media',
    part: 'sabnzbd',
  }
  const sample = (f: Field) =>
    f.choices?.[0] ??
    (f.kind === 'pair' ? 'tmdb:9000041' : (values[f.name] ?? (f.kind === 'boolean' ? 'true' : '1')))
  return [
    ...(c.args ?? []).filter((f) => f.required).map(sample),
    ...fields(c)
      .filter((f) => f.required)
      .flatMap((f) => ['--' + f.name, sample(f)]),
    ...(c.review ? ['--preview'] : []),
  ]
}
function normalize(f: Field) {
  return {
    name: f.name,
    kind: f.kind,
    help: f.help,
    choices: f.choices ?? [],
    key: f.key ?? f.name.replaceAll('-', '_'),
    required: !!f.required,
    many: !!f.many,
    sensitive: !!f.private,
    control: !!f.control,
    min: f.min ?? null,
    max: f.max ?? null,
    value: value(f),
  }
}
function schema(model: z.ZodType) {
  const doc = z.toJSONSchema(model, { unrepresentable: 'any' })
  delete doc.$schema
  return doc
}
const ids = z.array(z.number().int().positive())
const plain = z.string().min(1)
const matches = z.object({
  id: z.number().int().positive(),
  all: z
    .array(
      z.object({
        name: plain,
        units: ids.min(1).optional(),
        never: z.literal(true).optional(),
        unlisted: z.literal(true).optional(),
      }),
    )
    .min(1)
    .max(1000),
})
const choices = z.object({
  choices: z
    .array(
      importChoice.omit({ ticket: true }).extend({
        ref: plain,
        links: z.array(
          importSite.extend({
            index: z.number().int().nonnegative(),
            address: z.string().optional(),
            folder: z.string().optional(),
          }),
        ),
      }),
    )
    .min(1)
    .max(4),
})
type Schema = Record<string, unknown>
function record(): Schema {
  return { type: 'object', properties: {}, required: [], additionalProperties: false }
}
function input(c: Entry) {
  if (c.input === 'imports') return schema(choices)
  const doc = record()
  const options = [...(c.args ?? []), ...(c.options ?? [])].filter((f) => !f.control)
  const names = new Map<string, string>()
  for (const f of options) {
    const key = normalize(f).key
    names.set(f.name, key)
    const parts = key.split('.')
    const name = parts.pop()!
    let at = doc
    for (const prefix of parts) {
      const props = at.properties as Record<string, Schema>
      at = props[prefix] ??= record()
      at.minProperties = 1
    }
    const spec: Schema =
      f.kind === 'switch'
        ? { const: true }
        : f.kind === 'boolean'
          ? { type: 'boolean' }
          : ['integer', 'id', 'number'].includes(f.kind)
            ? { type: f.kind === 'number' ? 'number' : 'integer', minimum: f.min, maximum: f.max }
            : { type: 'string', minLength: 1 }
    if (f.choices) spec.enum = f.choices
    if (f.kind === 'pair') spec.pattern = '^[^:]+:.+$'
    if (f.kind === 'field') spec.pattern = '^[^=]+=.*$'
    const props = at.properties as Record<string, Schema>
    props[name] = { description: f.help, ...(f.many ? { type: 'array', items: spec, minItems: 1 } : spec) }
    if (f.required) (at.required as string[]).push(name)
  }
  const clauses: Schema[] = []
  for (const group of c.one ?? []) {
    const keys = group.split(' ').map((x) => names.get(x))
    if (keys.every(Boolean)) clauses.push({ oneOf: keys.map((k) => ({ required: [k] })) })
  }
  for (const group of c.only ?? []) {
    const keys = group.split(' ').map((x) => names.get(x))
    if (keys.every(Boolean)) clauses.push({ not: { required: keys } })
  }
  // Keep dependencies visible to agents before they supply an input. The
  // same rules also run on flags in console.validate.
  const needs = (key: string, other: string) =>
    clauses.push({ anyOf: [{ not: { required: [key] } }, { required: [other] }] })
  const when = (key: string, value: string) => ({ required: [key], properties: { [key]: { const: value } } })
  const requiresValue = (key: string, value: string, field: string) =>
    clauses.push({ anyOf: [{ not: when(key, value) }, { required: [field] }] })
  if (names.has('foreign-only')) needs('foreign_only', 'language')
  if (c.path === 'titles add' || c.path === 'titles monitor') {
    for (const key of c.path === 'titles add' ? ['season'] : ['season', 'unit']) {
      requiresValue('monitor', key, key)
      clauses.push({ anyOf: [{ not: { required: [key] } }, when('monitor', key), when('monitor', 'none')] })
    }
  }
  if (c.path === 'titles add') {
    needs('resolution', 'size')
    needs('size', 'resolution')
  }
  if (c.path === 'titles tags')
    clauses.push({ anyOf: ['tag', 'create', 'clear'].map((key) => ({ required: [key] })) })
  if (c.path === 'titles remove') requiresValue('files', 'bin', 'revision')
  if (c.path === 'settings theme set') requiresValue('theme', 'inherit', 'browser')
  if (c.path === 'questions answer') {
    requiresValue('choice', 'match', 'unit')
    clauses.push({ anyOf: [{ not: { required: ['unit'] } }, when('choice', 'match')] })
  }
  if (c.path === 'connections test') needs('choice', 'sign_in')
  if (c.path === 'setup import show') {
    for (const key of ['words', 'missing_only'])
      clauses.push({ anyOf: [{ not: { required: [key] } }, when('section', 'titles')] })
    const paged = [when('section', 'titles'), when('section', 'blocks')]
    clauses.push({ anyOf: [{ not: { required: ['page'] } }, ...paged] })
    clauses.push({
      anyOf: [{ not: { required: ['root'] } }, ...paged, when('section', 'quality')],
    })
  }
  if (clauses.length) doc.allOf = clauses
  if (c.path.startsWith('settings ') && c.path.endsWith(' set')) doc.minProperties = 1
  if (c.input === 'matches') {
    const batch = schema(matches)
    const items = (batch.properties!.all as Schema).items as Schema
    items.oneOf = ['units', 'never', 'unlisted'].map((name) => ({ required: [name] }))
    return { oneOf: [doc, batch] }
  }
  return doc
}

const handoff = z.object({ id: plain, expires_in_s: z.number() })
const fileResult = z.object({ path: plain, bytes: z.number() })
const question = s.Question.extend({ answers: z.array(plain) })
const summary = s.ImportPreview.omit({ ticket: true }).extend({ ref: z.string() })
const section = summary.pick({ ref: true, state: true })
const page = section.extend({ page: z.number(), total: z.number(), next: z.number().nullable() })
const titleCounts = z.object({
  titles: z.number(),
  outside: z.number(),
  partial: z.number(),
  paused: z.number(),
  held: z.number(),
})
const report = s.Impact.extend({ review: handoff.nullable() })
const serviceFile = z.object({ file: plain, installed: z.boolean(), staged: z.boolean() })
const outputs: Record<string, z.ZodType> = {
  'keys create': s.NewKey.omit({ key: true }).extend({ access: z.enum(['read-only', 'full']) }),
  'connections fields': s.Part,
  'connections show': s.Connection,
  'connections sign-in': z.object({ ref: plain }),
  'connections test': s.Tried.extend({ test: handoff }),
  'connections poll': s.Passed.extend({ ref: plain, choices: z.array(s.Earned.extend({ id: plain })) }),
  'setup import list': z.object({
    imports: z.array(
      z.object({
        ref: plain,
        app: plain,
        action: z.enum(['find', 'read']),
        local_expires_at: z.number(),
        state: z.enum(['unchecked', 'reading', 'ready', 'failed', 'gone', 'closed']),
      }),
    ),
  }),
  'setup import draft': fileResult.extend({
    sources: z.array(
      z.object({
        choice: z.number(),
        ref: plain,
        app: plain,
        selection_required: z.boolean(),
        links: z.array(
          s.ImportLink.pick({ name: true, part: true, needs_key: true }).extend({
            index: z.number(),
            secret_field: plain,
          }),
        ),
      }),
    ),
  }),
  'setup import show': z.union([
    summary,
    section.extend({
      section: z.literal('summary'),
      roots: summary.shape.roots,
      addresses: summary.shape.addresses,
      history: summary.shape.history,
      block_notice: z.string(),
      counts: z.object({
        titles: z.number(),
        blocks: z.number(),
        links: z.number(),
        notifications: z.number(),
        omission_groups: z.number(),
      }),
    }),
    section.extend({ section: z.literal('omissions'), omissions: summary.shape.omissions }),
    section.extend({
      section: z.literal('links'),
      links: z.array(s.ImportLink.extend({ index: z.number() })),
    }),
    section.extend({
      section: z.literal('quality'),
      counts: titleCounts,
      profiles: summary.shape.profiles,
      groups: z.array(
        s.ImportSummary.pick({ profile_id: true, profile: true, allowed: true, warnings: true }).extend({
          ids: z.array(z.number()),
        }),
      ),
    }),
    page.extend({ section: z.literal('titles'), counts: titleCounts, titles: summary.shape.titles }),
    page.extend({
      section: z.literal('blocks'),
      block_notice: z.string(),
      blocks: z.array(summary.shape.blocks.element.extend({ position: z.number().int().positive() })),
    }),
  ]),
  'titles show': z.union([s.TitleDetail, s.TitleDetail.partial().required({ id: true })]),
  'titles poster': fileResult.extend({ media_type: z.enum(['image/jpeg', 'image/png', 'image/webp']) }),
  'requests show': s.Request,
  'questions show': question,
  'questions list': z.object({ questions: z.array(question) }),
  licences: z.union([z.object({ text: z.string() }), fileResult]),
  events: z.discriminatedUnion('type', [
    z.object({ type: z.literal('changed'), data: s.Changed }),
    z.object({ type: z.literal('playing'), data: s.Now }),
    z.object({ type: z.literal('gap'), data: z.null() }),
  ]),
  version: z.object({
    version: plain,
    build: z
      .object({
        version: plain,
        commit: z.string(),
        made: z.number(),
        target: z.string(),
        processor: z.string(),
        blood: z.string(),
      })
      .nullable(),
    runtime: s.Build,
  }),
  completion: z.object({ lines: z.array(z.string()) }),
  check: z.object({
    home: plain,
    server: plain,
    responding: z.boolean(),
    alive_only: z.boolean(),
    problems: z.number(),
    findings: z.array(z.object({ level: z.enum(['ok', 'note', 'error']), said: z.string() })),
  }),
  backup: z.object({
    home: plain,
    path: plain,
    bytes: z.number().nullable(),
    contains_credentials: z.literal(true),
  }),
  restore: z.object({ home: plain, backup: plain, previous: plain.nullable() }),
  'owner reset': z.object({
    home: plain,
    owner: plain,
    revoke_keys: z.boolean(),
    password_file: plain.nullable(),
  }),
  start: z.object({ file: plain, url: plain, notice: plain.optional() }),
  'service status': z.object({ file: plain, installed: z.boolean(), running: z.boolean().nullable() }),
  'service install': serviceFile.extend({ notice: plain.optional() }),
  'service remove': serviceFile,
}
function output(c: Entry): z.ZodType {
  if (outputs[c.path]) return outputs[c.path]!
  if (c.path === 'serve') return z.never()
  if (c.route === 'local') throw Error(c.path + ' needs a local result schema')
  if (c.route === 'POST setup/import') return summary
  if (c.route.startsWith('GET ')) return reads[c.route.slice(4) as Read]
  return writes[c.route as Write].result
}
const error = z.object({
  code: plain,
  said: z.string(),
  field: plain.nullable(),
  status: z.number().nullable(),
  retry_after_s: z.number().nullable(),
  details: z.unknown().optional(),
})
const envelope = {
  meta: z.object({ server: plain.optional(), revision: plain.optional() }),
  next: z.array(z.array(z.string())),
}
const failure = schema(z.object({ ok: z.literal(false), error, ...envelope }))
const success = schema(z.object({ ok: z.literal(true), data: z.unknown(), ...envelope }))
const errors = [
  '1 failed',
  '2 usage',
  '3 signed_out',
  '4 forbidden',
  '5 gone',
  '6 changed or review_required',
  '7 invalid',
  '8 busy, rate_limit, unavailable or wait_timeout',
  '9 partial or outcome_unknown',
  '130 interrupted',
]
const rootText = `arrtery   Find, organise and manage films and shows

Usage     arrtery <command> [options]

Start     start                  Run in the background and at login
          serve                  Run in the foreground
          status                 Check sign-in, setup and dry run
          login, logout, setup   Connect or finish setup

Browse    overview, search, titles, tags, music, watching
Manage    downloads, subtitles, suggestions, requests, questions, recognition
Settings  settings, connections, people, owner, keys
Inspect   health, activity, blocklist, news, events, licences
Local     check, backup, restore, service, version, completion

Try       arrtery titles list --status missing
          arrtery help --search subtitles
More      arrtery <command> --help     arrtery --help-all
Agents    Add --json to a command or its help`
const settingsText = `arrtery settings <section> <action>

Library    folders, naming, quality, languages, cleanup, advanced, music
Server     address, dry-run, backups, updates
Appearance theme

Also in Settings
  Connections   arrtery connections      API keys   arrtery keys
  Tags          arrtery tags             Password   arrtery owner password
  Blocked       arrtery blocklist        History    arrtery activity list
  People        arrtery people           About      arrtery status

Try        arrtery settings quality --help`
const guides: Record<string, string[]> = {
  setup: [
    'Run arrtery status --json. Use setup owner on an unclaimed server or login for an existing owner. Pipe the password to --password-fd 0.',
    'Set library paths with settings folders set. On macOS, ask the user at the server Mac to watch for a network volume permission prompt before opening a share.',
    'Review setup import and connections before changing quality or languages.',
    'Check recognition show, questions list and health. Review pending imports before setup finish closes video and connection imports.',
  ],
  'setup import': [
    'Direct imports support Sonarr, Radarr, Prowlarr and Lidarr. For Lidarr, run settings music set --enabled true first. Only music libraries can be imported after setup. For other apps, try arrtery help --search APP to find the corresponding settings.',
    'Use read APP --address URL --secret-fd key=0 with the app’s API key on stdin. For Sonarr or Radarr, include --history and --blocklist on that read if needed.',
    'Use show REF --section summary --wait to check counts and block_notice. Use list --verify to find ready read references, then draft them together.',
    'Imported sites default to feeds and approved requests. Set search_mode, hourly_limit and daily_limit on each site link before applying. Arrtery shares account quota with Prowlarr even in dry run.',
    'Edit the choices file, run apply --input FILE --preview, then supply the listed --secret-fd bindings with --confirm. Applying consumes all pending previews.',
  ],
}
const descriptions: Record<string, string> = {
  setup: 'Claim the server, import another library or finish setup',
  'setup import': 'Inspect and transfer another library',
  owner: 'Inspect the owner or change a password',
  keys: 'Manage API keys',
  titles: 'Browse and manage films and shows',
  music: 'Track artists, albums and songs separately from films and shows',
  'music artist': 'Add, follow or forget an artist',
  'music album': 'Request or skip one album',
  'music song': 'Request a recording or choose tracks from an album',
  settings: 'Change library, server and appearance preferences',
  activity: 'Inspect the activity timeline and trace calls',
  blocklist: 'Manage blocked releases',
  tags: 'Organise titles with labels',
  people: 'Manage requesters and inspect viewing activity',
  watching: 'Inspect viewing activity and history',
  connections: 'Test and manage sources, downloaders and other services',
  recognition: 'Control scanning and identify unknown videos',
  suggestions: 'Decide on proposed replacements',
  downloads: 'Choose offers, inspect the queue and manage downloads',
  subtitles: 'Find and select subtitles',
  requests: 'Review requests for films and shows',
  questions: 'Answer questions about missing or unclear files',
  service: 'Manage background startup on this machine',
}
const permissions: Record<string, string> = {
  open: 'No sign-in required',
  owner: 'Owner session',
  read_only: 'Owner session or API key, including read-only',
  full: 'Owner session or full key',
  local: 'Local operating-system user',
}
function parts(path: string) {
  return path ? path.split(' ') : []
}
function words(c: Entry) {
  return ['arrtery', ...parts(c.path), ...example(c)]
}
function shell(words: string[]) {
  return words.map((x) => (/^[a-zA-Z0-9_./:=-]+$/.test(x) ? x : JSON.stringify(x))).join(' ')
}
const declarations = commands.map((c) => {
  const flags = fields(c)
  const all = [...(c.args ?? []), ...flags]
  const names = new Set(all.map((f) => f.name))
  assert.equal(names.size, all.length, c.path + ' repeated flag')
  for (const rule of [...(c.only ?? []), ...(c.one ?? [])])
    for (const name of rule.split(' ')) assert(names.has(name), c.path + ' missing ' + name)
  for (const path of [c.check, ...(c.related ?? [])])
    if (path) assert(paths.has(path), c.path + ' links to ' + path)
  const effects =
    c.effect ??
    (c.route.startsWith('GET ')
      ? 'Read only'
      : (c.review ?? (c.route === 'local' ? c.summary : 'Sends the change to the server.')))
  return {
    path: c.path,
    route: c.route,
    summary: c.summary,
    synopsis: synopsis(c),
    example: words(c),
    access: access(c),
    effects,
    review: c.review ?? '',
    read: c.read ?? '',
    check: c.check ?? '',
    notes: c.notes ?? '',
    action: c.action ?? '',
    wait: c.wait ?? '',
    related: c.related ?? [],
    args: (c.args ?? []).map(normalize),
    options: (c.options ?? []).map(normalize),
    common: controls(c),
    one: c.one ?? [],
    only: c.only ?? [],
    input_kind: c.input ?? '',
    input_schema: input(c),
  }
})
const short = commands.map((c) => ({
  path: c.path,
  summary: c.summary,
  synopsis: synopsis(c),
  terms: [
    c.terms,
    c.notes,
    ...(c.args ?? []).map((f) => [f.help, ...(f.choices ?? [])].join(' ')),
    ...(c.options ?? []).map((f) => ['--' + f.name, f.key, f.help, ...(f.choices ?? [])].join(' ')),
  ]
    .filter(Boolean)
    .join(' '),
}))
const groups = new Set([''])
for (const path of paths) {
  const prefix = parts(path)
  while (prefix.pop()) groups.add(prefix.join(' '))
}
const indexes: Record<string, unknown> = {}
const screens: Record<string, string> = {}
// Keep a full leaf readable in a standard terminal. Break example commands
// only between arguments and preserve the shell's continuation character.
function wrapped(prefix: string, words: string[], hanging: number, command = false) {
  const lines: string[] = []
  let line = prefix
  for (const word of words) {
    if (line.trim() && line.length + 1 + word.length > (command ? 78 : 80)) {
      lines.push(line + (command ? ' \\' : ''))
      line = ' '.repeat(hanging)
    }
    if (line && !line.endsWith(' ')) line += ' '
    line += word
  }
  return [...lines, line.trimEnd()].join('\n')
}
function row(key: string, info: string, width = 24) {
  const label = '  ' + key.padEnd(width) + '  '
  return wrapped(label, info.split(' '), label.length)
}
function note(label: string, info: string) {
  return wrapped(label.padEnd(10), info.split(' '), 10)
}
function checkUsage(path: string) {
  const check = commands.find((x) => x.path === path)!
  const args = (check.args ?? []).filter((f) => f.required).map((f) => signature(f, true))
  return ['arrtery', path, ...args].join(' ')
}
for (const path of groups) {
  const children = [...groups, ...paths]
    .filter((k) => k && parts(k).slice(0, -1).join(' ') === path)
    .map((p) => ({
      path: parts(p),
      summary:
        descriptions[p] ??
        commands.find((c) => c.path === p)?.summary ??
        commands.find((c) => c.path === p + ' show')?.summary ??
        p,
    }))
  indexes[path] = {
    path: parts(path),
    summary:
      descriptions[path] ??
      commands.find((c) => c.path === path + ' show')?.summary ??
      rootText.split('\n')[0],
    ...(path ? { children } : { groups: children }),
    related: path === 'settings' ? related.filter((p) => !p.startsWith('settings ')).map(parts) : [],
    ...(guides[path] ? { steps: guides[path] } : {}),
  }
  screens[path] = !path
    ? rootText
    : path === 'settings'
      ? settingsText
      : [
          'arrtery ' + path + ' <command>',
          '',
          'Choose a command',
          ...children.map((x) => row(x.path.at(-1)!, x.summary, 16)),
          ...(guides[path] ?? []).map((step, i) => '\n' + wrapped(`${i + 1}. `, step.split(' '), 3)),
          '',
          'Try  arrtery ' + children[0]!.path.join(' ') + ' --help',
        ].join('\n')
  if (!path || path === 'settings') {
    for (const child of children) {
      const word = child.path.at(-1)!
      assert(screens[path]!.split(/[\s,]+/).includes(word), `Missing ${word} from arrtery ${path} help`)
    }
  }
}
const compact: Record<string, unknown> = {}
const outputsByPath: Record<string, unknown> = {}
const escape = (v: unknown) =>
  JSON.stringify(typeof v === 'string' ? v : JSON.stringify(v)).replaceAll('$', () => '$$')
function lookup(name: string, table: Record<string, unknown>) {
  return `priv fn ${name}(path: str) -> str {\n    match path {\n${Object.entries(table)
    .map(([k, v]) => '        ' + escape(k) + ' => ' + escape(v))
    .join('\n')}\n        _ => ""\n    }\n}`
}
function describe(f: Field) {
  return [
    f.choices?.join(', ') ?? (f.kind === 'boolean' ? 'true or false' : ''),
    f.help,
    f.required ? 'Required' : '',
    f.min != null && f.max != null
      ? f.min + '–' + f.max
      : f.min != null && f.kind !== 'id'
        ? 'Minimum ' + f.min
        : f.max != null
          ? 'Maximum ' + f.max
          : '',
  ]
    .filter(Boolean)
    .join(' · ')
}
for (const [i, c] of commands.entries()) {
  const doc = declarations[i]!
  compact[c.path] = doc
  const own = [
    ...(c.options ?? []),
    ...controls(c)
      .filter((x) => ['preview', 'review', 'revision', 'wait'].includes(x))
      .flatMap((x) => common[x]),
  ]
  const extras = fields(c).filter((f) => !own.some((g) => f.name === g.name))
  const ruleFlags = (rule: string) =>
    rule.split(' ').map((k) => (c.args?.some((f) => f.name === k) ? k.toUpperCase() : '--' + k))
  screens[c.path] = [
    wrapped('', ('arrtery ' + doc.synopsis).split(' '), 4),
    ...(c.input === 'matches' ? ['    or  arrtery titles match --input FILE [options]'] : []),
    '',
    wrapped('', doc.summary.split(' '), 0),
    note('Access', permissions[doc.access]!),
    ...(c.effect ? [note('Effect', c.effect)] : []),
    ...(c.review ? [note('Review', c.review)] : []),
    ...(c.wait ? [note('Wait', c.wait)] : []),
    '',
    ...(c.args ?? []).map((f) => row(signature(f, true), describe(f))),
    ...own.map((f) => row(signature(f), describe(f))),
    ...doc.one.map((x) => wrapped('', ('Choose exactly one of ' + ruleFlags(x).join(', ')).split(' '), 2)),
    ...doc.only.map((x) => wrapped('', ('Do not combine ' + ruleFlags(x).join(' and ')).split(' '), 2)),
    ...(c.notes ? [wrapped('', c.notes.split(' '), 2)] : []),
    ...(c.input ? ['See --help --json for the full JSON input schema.'] : []),
    '',
    wrapped(
      'Example   ',
      doc.example.map((x) => shell([x])),
      12,
      true,
    ),
    ...(c.check ? [note('Check', checkUsage(c.check))] : []),
    ...(c.related?.length ? [note('Related', c.related.join(', '))] : []),
    ...(extras.length ? ['', 'Common options', ...extras.map((f) => row(signature(f), describe(f)))] : []),
  ].join('\n')
  outputsByPath[c.path] = schema(output(c))
}
for (const [path, screen] of Object.entries(screens))
  for (const line of screen.split('\n'))
    assert(line.length <= 80, path + ' has a help line wider than 80 columns: ' + line)
const contents =
  [
    '// Generated by ui/cli/generate.ts from the command catalogue and the web contract.',
    'namespace console',
    'priv fn command_index() -> str { ' + escape(short) + ' }',
    'priv fn errors_text() -> str { ' + escape(errors) + ' }',
    'priv fn success_text() -> str { ' + escape(success) + ' }',
    'priv fn failure_text() -> str { ' + escape(failure) + ' }',
    'priv fn report_text() -> str { ' + escape(schema(report)) + ' }',
    lookup('group_info', indexes),
    lookup('screen', screens),
    lookup('declaration', compact),
    lookup(
      'control_group',
      Object.fromEntries(Object.entries(common).map(([k, list]) => [k, list.map(normalize)])),
    ),
    lookup('result_schema', outputsByPath),
    lookup(
      'editable_schema',
      Object.fromEntries(
        Array.from(new Set(commands.flatMap((c) => (c.read ? [c.read] : []))), (k) => [k, schema(reads[k])]),
      ),
    ),
  ].join('\n\n') + '\n'
publish('server/console/manifest.blood', contents)
publish(
  'docs/cli-reference.md',
  [
    '# Command reference',
    '',
    'Generated from [the command catalogue](../ui/cli/catalogue.ts). Run \`arrtery help --search WORDS\` to find a task or add \`--help --json\` for its machine schema.',
    '',
    ...[...Object.keys(guides), ...paths].flatMap((path) => [
      '## ' + path,
      '',
      '```text',
      screens[path]!,
      '```',
      '',
    ]),
  ].join('\n'),
)

// Edits and previews are the same named operations in the web and terminal
// clients. The HTTP worker maps its numeric route IDs back to this closed set.
const forms = new Map(commands.filter((c) => c.read).map((c) => [c.route, c.read!]))
const reviewable = [
  ...new Set(
    commands.filter((c) => c.route !== 'local' && controls(c).includes('preview')).map((c) => c.route),
  ),
]
const selected = new Set<string>([
  // These actions can change other resources with an active edit.
  ...([
    'POST tags',
    'POST requests/:id',
    'POST music/artists',
    'POST music/artists/:id',
    'POST music/albums',
    'POST music/albums/:id',
    'POST music/songs',
    'POST music/songs/:id',
    'POST music/scan',
  ] satisfies Write[]),
  ...reviewable,
  ...forms.keys(),
  ...Array.from(forms.values(), (key) => 'GET ' + key),
])
const idsByRoute = new Map(
  Array.from(
    server.matchAll(/\.add_with_plan\(\.(\w+), "\/api\/([^"*]+)", (\w+)/g),
    ([, method, path, id]) => [routeKey(method!.toUpperCase() + ' ' + path), id!] as const,
  ),
)
const routeSwitch = Array.from(selected, (wire) => {
  const id = idsByRoute.get(routeKey(wire))
  assert(id, 'No server handler for ' + wire)
  return '        ' + id + ' => ' + escape(wire)
}).join('\n')
const byForm = [...forms, ...Array.from(new Set(forms.values()), (key) => ['GET ' + key, key] as const)]
const operations = `priv fn editable_form(operation: str) -> str {
    match operation {
${byForm.map(([k, v]) => '        ' + escape(k) + ' => ' + escape(v)).join('\n')}
        _ => ""
    }
}

priv fn can_preview(operation: str) -> bool {
    match operation {
${reviewable.map((k) => '        ' + escape(k) + ' => true').join('\n')}
        _ => false
    }
}
`
const origin = '// Generated by ui/cli/generate.ts.\n'
publish(
  'server/app/operations.blood',
  origin +
    `namespace app

priv fn operation_for(route: u32) -> str {
    match route {
${routeSwitch}
        _ => ""
    }
}

${operations}`,
)
publish(
  'tests/support/operations.blood',
  origin +
    `namespace tests

priv const OPERATIONS: [str; ${routes.length}] = [
${routes.map((k) => '    ' + escape(k) + ',').join('\n')}
]

${operations}`,
)
const prettier = await import('prettier')
const generated =
  origin +
  'export const forms = ' +
  JSON.stringify(Object.fromEntries(forms)) +
  ' as const\nexport const reviewable = ' +
  JSON.stringify(reviewable) +
  ' as const\n'
publish(
  'ui/app/api/operations.ts',
  await prettier.format(generated, {
    ...(await prettier.resolveConfig(new URL('ui/app/api/operations.ts', root).pathname)),
    parser: 'typescript',
  }),
)
