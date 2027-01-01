// The command vocabulary. Build time only. generate.ts compiles this and the web
// response schemas into the executable. A client never needs Node or these files.
import type { Read, Write } from '../app/api/contract.ts'
import { Role, Resolution, Size, Status, Kind, Sdh } from '../app/api/schema.ts'

type Route =
  `GET ${Read}` | Write | 'GET events' | 'GET posters/:id' | 'GET licences.txt' | 'local' | 'client'
type Mode =
  'text' | 'id' | 'integer' | 'number' | 'boolean' | 'switch' | 'fd' | 'binding' | 'object' | 'field' | 'pair'
export type Field = {
  name: string
  kind: Mode
  help: string
  choices?: readonly string[]
  key?: string
  required?: boolean
  many?: boolean
  private?: boolean
  control?: boolean
  min?: number
  max?: number
  value?: string
}
type Options = {
  args?: readonly Field[]
  options?: readonly Field[]
  only?: string[] // mutually exclusive flags
  one?: string[] // exactly one of each group
  review?: string
  effect?: string
  access?: 'owner' | 'open'
  check?: string
  read?: Read
  wait?: string
  // Literal choices in a shared HTTP operation.
  action?: string
  example?: string
  notes?: string
  related?: readonly string[]
  terms?: string
  input?: 'matches' | 'imports'
  schema?: string
}
export type Entry = { path: string; route: Route; summary: string } & Options
export const commands: Entry[] = []
function command(path: string, route: Route, summary: string, options: Options = {}) {
  commands.push({ path, route, summary, ...options })
}
const field = (name: string, kind: Mode, help: string, opts: Partial<Field> = {}): Field => ({
  name,
  kind,
  help,
  ...opts,
})
const text = (name: string, help: string, opts: Partial<Field> = {}) => field(name, 'text', help, opts)
const pick = (name: string, choices: readonly string[], help: string, opts: Partial<Field> = {}) =>
  text(name, help, { choices, ...opts })
const flag = (name: string, help: string) => field(name, 'switch', help)
const bool = (name: string, help: string, key?: string) => field(name, 'boolean', help, { key })
const id = (name: string, help: string, many = false) => field(name, 'id', help, { many, min: 1 })
const arg = (f: Field) => ({ ...f, required: true })
const repeat = (f: Field) => ({ ...f, many: true })
const control = (f: Field) => ({ ...f, control: true })
const secret = (name: string, help: string) => control(field(name, 'fd', help, { private: true }))
const file = control(text('out', 'Write a new file without overwriting an existing one', { value: 'file' }))
const binding = control(
  field('secret-fd', 'binding', 'Supply a private field on FIELD=N', { many: true, private: true }),
)
const password = secret('password-fd', 'Read one password line from descriptor N, 0 for stdin')
const name = arg(text('name', 'Name'))
const ref = arg(text('ref', 'Local reference from the previous step'))
const words = text('words', 'Match words in the name')
const cursor = text('after', 'Use data.next from the last page with the same filters. Stop at null.')
const kind = pick('kind', Kind.options, 'Kind of title')
const role = pick('role', Role.options, 'Only this role')
const roots = ['films', 'tv']
const macFolderAccess =
  'When arrtery first opens a network share, macOS may ask for access to network volumes even if Terminal can read the folder. Ask the user at the Mac running arrtery to watch for the prompt and allow access to the intended share.'
const languages = [
  repeat(text('subtitle', 'Subtitle language code in order, such as en or pt-br')),
  flag('no-subtitles', 'Use an empty list'),
]
const resolution = pick('resolution', Resolution.options, 'Picture resolution')
const size = pick('size', Size.options, 'Size preset')
const monitor = ['all', 'new', 'none', 'season', 'unit']
const season = field('season', 'integer', 'Season number, including 0 for specials', {
  min: 0,
  max: 4294967295,
})
const early = flag('early', 'Look for a copy before the local release date')
const identity = [arg(kind), arg(repeat(field('ids', 'pair', 'Catalogue identity KEY:VALUE for this title')))]
const title = [arg(id('id', 'Library title ID'))]
const unit = [arg(id('unit', 'Film or episode ID'))]
const language = text('language', 'Language code')
const foreign = flag('foreign-only', 'Foreign dialogue only. Requires a language.')
const units = id('unit', 'Episode ID', true)
const root = text('root', 'Stage service files under this directory without starting anything')
const home = text('home', 'Data directory. Defaults to ARRTERY_HOME or ~/.arrtery.')
const port = field('port', 'integer', 'Listen port. Defaults to ARRTERY_PORT or 4747.', {
  min: 1,
  max: 65535,
})
const host = [
  home,
  port,
  text('address', 'Listen address, default all interfaces'),
  text('media', 'Initial folder for the folder picker'),
  flag('only-look', 'Lock dry run on from startup'),
]
const service = [...host, text('user', 'Linux service account'), root]
const access = ['read-only', 'full']
const app = arg(pick('app', ['sonarr', 'radarr', 'prowlarr', 'lidarr'], 'Application to import from'))
const machine = (path: string, summary: string, options: Options = {}) =>
  command(path, 'local', summary, options)
const key = [
  secret('key-fd', 'Read the API key from descriptor N'),
  control(text('key-file', 'Read the API key from a private file', { private: true })),
]
export const common = {
  output: [
    control(flag('json', 'Emit one JSON result and never prompt')),
    control(flag('no-input', 'Never ask a question')),
  ],
  http: [
    control(text('server', 'Override ARRTERY_SERVER or the local default')),
    control(
      field('timeout', 'integer', 'Deadline, default 30 for finite calls', {
        min: 1,
        max: 86400,
      }),
    ),
  ],
  key,
  input: [control(text('input', 'Read public inputs as JSON from FILE or - for stdin'))],
  preview: [control(flag('preview', 'Show effects without applying them'))],
  review: [control(text('confirm', 'Accept this exact preview using its review ID'))],
  wait: [control(flag('wait', 'Wait for completion until the deadline'))],
  revision: [control(text('if-revision', 'Require the revision returned by the previous read'))],
}

command('status', 'GET state', 'Check sign-in, server version, setup and dry run', {
  access: 'open',
  terms: 'about account version',
})
command('login', 'POST session', 'Sign in and keep a private session for this server', {
  args: [name],
  options: [password],
  access: 'open',
  example: 'Robin --password-fd 0',
  check: 'status',
})
command('logout', 'DELETE session', 'End this session and clear pending actions', {
  access: 'owner',
  check: 'status',
})
command('owner show', 'GET owner', 'Show the owner name')
command('owner password', 'PUT owner', 'Change the password and end other sessions', {
  access: 'owner',
  options: [
    password,
    secret('new-password-fd', 'Read the new password from another descriptor'),
    flag('end-keys', 'Also revoke all API keys'),
  ],
  review: 'Ends other sessions and optionally revokes keys.',
  example: '--password-fd 3 --new-password-fd 4 --preview',
  check: 'keys list',
})
command('keys list', 'GET keys', 'List names, access and last use of API keys')
command('keys create', 'POST keys', 'Create a key and deliver it privately', {
  args: [name],
  options: [
    arg(pick('access', access, 'Choose read-only or full access')),
    file,
    control(field('out-fd', 'fd', 'Write the new key to an inherited descriptor', { private: true })),
  ],
  one: ['out out-fd'],
  review: 'Full access allows changes and file deletion.',
  example: 'Wall --access read-only --out wall.key',
  check: 'keys list',
})
command('keys revoke', 'DELETE keys/:id', 'Permanently revoke an API key', {
  args: [arg(id('id', 'Key ID'))],
  review: 'Apps using this key lose access.',
  check: 'keys list',
})
command('setup owner', 'POST setup/owner', 'Claim an unowned server within an hour of startup', {
  args: [name],
  options: [password],
  access: 'open',
  check: 'status',
  example: 'Robin --password-fd 0',
})
command('setup step', 'POST setup/step', 'Choose the next setup page', {
  args: [
    arg(
      pick(
        'step',
        ['folders', 'media_server', 'source', 'downloader', 'quality', 'subtitles'],
        'Step to resume',
      ),
    ),
  ],
  action: 'at',
  check: 'status',
})
command('setup finish', 'POST setup/step', 'Finish setup and close video and connection imports', {
  action: 'done',
  review: 'Only music libraries can be imported after setup.',
  check: 'status',
  related: ['setup import list', 'recognition show', 'questions list', 'health'],
})
const duringSetup = {
  access: 'owner',
  effect: 'Contacts another app and replaces its pending preview.',
  wait: 'Discovery or reading finishes.',
  check: 'setup import list',
} as const
command(
  'setup import find',
  'POST setup/import',
  'Find an app to import from. After setup only Lidarr is available',
  {
    ...duringSetup,
    args: [app],
    options: [text('address', 'Host to check')],
    action: 'find',
    notes: 'Discovery finds addresses only. Use setup import read with the app API key before drafting.',
    related: ['setup import read'],
  },
)
command('setup import read', 'POST setup/import', 'Read a private import preview', {
  ...duringSetup,
  args: [app],
  options: [
    arg(text('address', 'App URL with any base path')),
    flag('history', 'Preview activity history'),
    flag('blocklist', 'Preview blocked releases'),
    arg({ ...binding, help: 'Read the app key from key=N. Use key=0 for stdin.' }),
  ],
  action: 'read',
  notes:
    'Use the API key from the app’s general settings. For Sonarr and Radarr, ask for history and blocks on this read. For Lidarr, enable music first. For a large library, omit --wait and run setup import show REF --section summary --wait. Each read or discovery replaces this app’s previous preview.',
  related: ['setup import show', 'setup import draft'],
  example: 'sonarr --address http://localhost:8989 --secret-fd key=0',
})
command('setup import show', 'POST setup/import', 'Check progress and inspect a preview', {
  args: [ref],
  action: 'poll',
  access: 'owner',
  effect: 'Read pending import',
  wait: 'The preview is ready or failed.',
  options: [
    pick('section', ['summary', 'titles', 'blocks', 'quality', 'links', 'omissions'], 'Inspect one section'),
    words,
    flag('missing-only', 'Only titles with missing releases'),
    field('page', 'id', 'Titles or blocks, starting at 1, 25 per page', { min: 1 }),
    text('root', 'Filter titles, quality or blocks by original folder'),
  ],
  notes:
    'Summary shows counts, roots, history and block_notice. Check the notice even when the block count is zero. For blocks, copy each one-based position into choices[].blocks. Filtering and paging keep the original positions.',
  example: 'im4 --section summary --wait',
})
command('setup import list', 'client', 'List import references for this session', {
  access: 'owner',
  effect:
    'Inspect local references. Verification reads cached previews from arrtery and forgets expired references.',
  options: [
    control(flag('verify', 'Check each reference against this server without contacting the source apps')),
  ],
  notes:
    'Use --verify before drafting. Only ready references with action read can be drafted. A find result contains addresses only. Gone means read the app again. Closed means the app is unavailable after setup. Local expiry times are Unix seconds.',
  example: '--verify',
  related: ['setup import show', 'setup import read'],
})
command('setup import draft', 'POST setup/import', 'Write an editable document for selected imports', {
  args: [repeat(ref)],
  options: [arg(file)],
  action: 'poll',
  access: 'owner',
  effect: 'Write public choices to a new file',
  example: 'im4 --out choices.json',
  schema: 'draft',
  notes:
    'Edit the file to select links, notifications, missing titles, naming, history or blocks. Link and notification indices start at 0. Block positions start at 1. A source with no root needs an explicit selection.',
  related: ['setup import show', 'setup import apply'],
})
command('setup import discard', 'POST setup/import', 'Forget one preview or explicitly discard them all', {
  args: [{ ...ref, required: false }],
  options: [flag('all', 'Forget all pending imports for this session')],
  one: ['ref all'],
  action: 'discard',
  access: 'owner',
  example: 'im4',
  check: 'setup import list',
})
command('setup import apply', 'POST setup/import', 'Apply reviewed imports while dry run is on', {
  options: [binding],
  action: 'apply',
  access: 'owner',
  review:
    'Consumes all pending previews for this session, including unselected apps. Saves the selected settings and titles.',
  input: 'imports',
  example: '--input choices.json --preview',
  notes:
    'Preview without credentials. For each non-null data.effects[].links[].secret_field, pass --secret-fd links.CHOICE.INDEX.key=N on confirmation. Both indices start at 0. On Prowlarr links, set search_mode to requests (default), feed, all or paused. Set hourly_limit and daily_limit to leave room for other apps. Inspect data.conflict_details after applying.',
  check: 'status',
  related: ['setup import draft', 'connections test', 'activity list', 'blocklist list', 'recognition show'],
})

command(
  'settings music show',
  'GET music/settings',
  'Show whether music tracking is on and where music is filed',
)
command('settings music set', 'PUT music/settings', 'Enable or pause music tracking and choose a folder', {
  options: [
    bool('enabled', 'Enable the Music section'),
    text('folder', 'Absolute path to the music library'),
    flag('clear-folder', 'Track music without downloading'),
  ],
  only: ['folder clear-folder'],
  read: 'music/settings',
  check: 'settings music show',
  example: '--enabled true --folder /media/music',
})
command('settings folders show', 'GET folders', 'Inspect library folders, disks, space and unreadable files')
command('settings folders set', 'PUT folders', 'Change library locations or accept a replaced disk', {
  options: [
    text('films', 'Films folder'),
    text('tv', 'TV shows folder'),
    repeat(pick('clear', roots, 'Forget a root')),
    flag('swap', 'Exchange the two roots'),
    repeat(pick('replaced', roots, 'Accept the current contents of a replacement disk')),
    repeat(pick('trust-type', roots, 'Override the detected media type')),
  ],
  only: ['swap films', 'swap tv', 'swap clear'],
  review: 'Changing an existing root, accepting a disk or overriding detection can forget files.',
  read: 'folders',
  check: 'settings folders show',
  terms: 'replace disk location NAS permission consent',
  notes: macFolderAccess + ' After a timeout, run arrtery settings folders show --json before retrying.',
  example: '--films /media/films --tv /media/tv --preview',
})
command('settings folders browse', 'GET browse', 'Browse folders on the server', {
  args: [text('path', 'Directory, default the configured media location')],
  notes: macFolderAccess,
})
command('settings folders create', 'POST browse', 'Create subfolders on the server', {
  args: [arg(text('path', 'Parent folder')), arg(repeat(text('names', 'Subfolder names')))],
  notes: macFolderAccess,
  example: '/media films tv',
  check: 'settings folders show',
})
command('settings naming show', 'GET naming', 'Show naming rules for new downloads')
command('settings naming set', 'PUT naming', 'Change file and folder names for future downloads', {
  read: 'naming',
  check: 'settings naming show',
  options: [
    pick('film-folder', ['title', 'year', 'imdb', 'tmdb'], 'Film folder format', { key: 'films.folder' }),
    bool('film-year', 'Include the film year', 'films.year'),
    bool('film-resolution', 'Include film resolution', 'films.resolution'),
    pick('film-separator', ['dash', 'dot', 'space'], 'Film name separator', { key: 'films.separator' }),
    pick('series-folder', ['title', 'year', 'imdb', 'tvdb'], 'Show folder format', { key: 'series.folder' }),
    pick('season', ['padded', 'plain', 'short', 'number', 'none'], 'Season folder format', {
      key: 'series.season',
    }),
    bool('specials', 'Give specials their own folder', 'series.specials'),
    pick('prefix', ['year', 'title', 'none'], 'Episode name prefix', { key: 'series.prefix' }),
    bool('episode-title', 'Include episode titles', 'series.episode_title'),
    bool('episode-resolution', 'Include episode resolution', 'series.resolution'),
    pick('episode-separator', ['dash', 'dot', 'space'], 'Episode name separator', {
      key: 'series.separator',
    }),
    pick('multi', ['range', 'repeat'], 'Episode numbers in a multi-episode file', { key: 'series.multi' }),
  ],
  example: '--season short',
})
command('settings cleanup show', 'GET cleanup', 'Show the bin and retention policy for each library')
command('settings cleanup set', 'PUT cleanup', 'Change how replaced videos are kept in one library', {
  read: 'cleanup',
  check: 'settings cleanup show',
  review: 'Moving replaced videos and permanently deleting future bin entries require review.',
  args: [arg(pick('root', roots, 'Library'))],
  options: [
    bool('recycle', 'Move replaced videos to the bin'),
    bool('purge', 'Delete new bin entries permanently when due'),
    field('days', 'integer', 'Days to keep new bin entries', { min: 1, max: 3650 }),
  ],
  example: 'tv --days 30 --recycle true --preview',
})
command('settings quality show', 'GET quality', 'Show quality choices, size estimates and holds')
command('settings quality set', 'PUT quality', 'Change only the quality fields you name', {
  read: 'quality',
  check: 'settings quality show',
  review: 'Resuming score holds is permanent.',
  options: [
    ...roots.flatMap((r) => [
      { ...resolution, name: r + '-resolution', key: r + '.resolution' },
      { ...size, name: r + '-size', key: r + '.size' },
    ]),
    bool('exclude-full-disc', 'Exclude full disc releases', 'exclude.full_disc'),
    bool('exclude-remux', 'Exclude all remuxes', 'exclude.remux'),
    bool(
      'exclude-tv-1080p-remux',
      'Exclude 1080p TV remuxes without an imported profile',
      'exclude.tv_1080p_remux',
    ),
    bool('exclude-3d', 'Exclude 3D releases', 'exclude.three_d'),
    field('resume-scores', 'integer', 'Resume exactly N titles on score holds', { min: 1 }),
  ],
  example: '--films-resolution 4k',
})
command('settings languages show', 'GET languages', 'Inspect preferred audio and subtitles')
command('settings languages outlook', 'GET languages/outlook', 'Estimate subtitle work and quota', {
  options: [languages[0]!, bool('foreign', 'Include foreign dialogue')],
  example: '--subtitle en --subtitle nl',
  notes:
    'Uses saved languages unless you supply --subtitle. linked_files counts matched videos. unseen counts those still awaiting inspection. Check recognition show before interpreting a zero estimate.',
  related: ['recognition show', 'settings languages show'],
})
command('settings languages set', 'PUT languages', 'Choose audio and subtitles', {
  terms: 'Bazarr import profiles',
  notes:
    'For Bazarr, compare profiles and set the languages and subtitle preferences here. Configure subtitle providers separately in connections. There is no direct Bazarr import.',
  related: ['settings languages show', 'settings languages outlook', 'connections types'],
  options: [
    ...languages,
    text('sound', 'Preferred audio code'),
    flag('clear-sound', 'Remove the preferred audio language'),
    pick('sdh', Sdh.options, 'Treatment of accessibility subtitles'),
    bool('foreign', 'Include foreign dialogue'),
    bool('only-new', 'Only fetch subtitles for new videos'),
  ],
  only: ['subtitle no-subtitles', 'sound clear-sound'],
  read: 'languages',
  example: '--subtitle en --subtitle nl --only-new true',
  check: 'settings languages show',
})
command('settings advanced show', 'GET advanced', 'Inspect release filters and automatic replacement')
command('settings advanced set', 'PUT advanced', 'Set filters, a size cap or automatic replacement', {
  read: 'advanced',
  options: [
    repeat(text('avoid', 'Avoid releases containing this word')),
    repeat(text('prefer', 'Prefer releases containing this word')),
    flag('clear-avoid', 'Empty the avoid list'),
    flag('clear-prefer', 'Empty the prefer list'),
    field('max-gb-per-hour', 'number', 'Limit GB per hour', { min: 0.1, max: 1000 }),
    flag('no-limit', 'Remove the size limit'),
    bool('auto-replace', 'Automatically replace lower quality copies'),
  ],
  only: ['avoid clear-avoid', 'prefer clear-prefer', 'max-gb-per-hour no-limit'],
  review: 'Automatic replacement may delete files.',
  check: 'settings advanced show',
  example: '--prefer dual --no-limit',
})
command('settings address show', 'GET address', 'Show public and observed notification addresses')
command('settings address set', 'PUT address', 'Choose the address for links in notifications', {
  options: [
    text('url', 'Public URL'),
    flag('auto', 'Use the observed address'),
    flag('no-links', 'Omit links'),
  ],
  one: ['url auto no-links'],
  read: 'address',
  check: 'settings address show',
  example: '--auto',
})
command('settings dry-run show', 'GET dry-run', 'Show locks and work that would start')
command('settings dry-run on', 'PUT dry-run', 'Pause downloads and file changes across the server', {
  action: 'on',
  read: 'dry-run',
  check: 'settings dry-run show',
})
command('settings dry-run off', 'PUT dry-run', 'Resume downloads and file changes', {
  action: 'off',
  options: [flag('only-new', 'Skip subtitle backfill')],
  review: 'Downloads, replacements and file changes may start immediately.',
  read: 'dry-run',
  check: 'settings dry-run show',
})
command('settings backups show', 'GET backups', 'List server backups and retention')
command('settings backups set', 'PUT backups', 'Choose a backup folder or retention', {
  options: [
    text('folder', 'Backup location'),
    flag('default-folder', 'Use the server default'),
    field('keep', 'id', 'Daily backups to retain', { min: 1, max: 365 }),
  ],
  only: ['folder default-folder'],
  read: 'backups',
  review: 'Reducing retention can remove older backups.',
  check: 'settings backups show',
  example: '--keep 14',
})
command('settings backups create', 'POST backups', 'Make a server-side backup', {
  check: 'settings backups show',
})
command('settings updates show', 'GET updates', 'Inspect releases, progress and installation instructions', {
  wait: 'The active update finishes or fails.',
})
command('settings updates set', 'PUT updates', 'Choose whether to check daily for new versions', {
  options: [arg(bool('check-daily', 'Check daily for new versions'))],
  read: 'updates',
  check: 'settings updates show',
})
command('settings updates install', 'POST updates', 'Install an offered version and restart', {
  args: [arg(text('version', 'Exact offered version'))],
  access: 'owner',
  wait: 'This version is running or installation failed.',
  review: 'The server will restart.',
  check: 'settings updates show',
  example: '0.1.1 --preview',
})

command('settings theme show', 'GET theme', 'Show the default theme and known browsers')
command('settings theme set', 'PUT theme', 'Choose a default or change one browser', {
  args: [arg(pick('theme', ['system', 'light', 'dark', 'inherit'], 'Use inherit only for a browser'))],
  options: [text('browser', 'Browser ID shown under Settings')],
  read: 'theme',
  example: 'dark',
  check: 'settings theme show',
  terms: 'appearance colour mode',
})

const part = text('part', 'Part identifier from connections types')
const connection = id('id', 'Saved connection ID')
const tested = [
  arg(text('tested', 'Successful test reference, valid for five minutes')),
  text('name', 'Display name. Defaults to the current or suggested name.'),
  pick(
    'begin',
    ['usual', 'all', 'new', 'none'],
    'Watchlists only. Choose usual for automatic limits, all for existing items, new for future items or none to ignore your own.',
  ),
]
const connect = {
  options: tested,
  read: 'connections',
  review: 'May enable queued work, change server trust or import watchlist items.',
  check: 'connections list',
  related: ['connections test'],
} as const
command('connections types', 'GET parts', 'List available parts, credits and restrictions', {
  options: [role],
  terms: 'extensions integrations providers',
})
command('connections fields', 'GET parts', 'Show this part’s current fields, choices and requirements', {
  args: [arg(part)],
  terms: 'SABnzbd downloader import Plex watchlist Pulsarr',
  example: 'sabnzbd',
  notes:
    'Use sabnzbd for the downloader or plex.watchlist for Plex requests. A Sonarr or Radarr import can also offer a downloader. Check the selected link and any required credential before applying.',
  related: ['connections types', 'connections test', 'setup import show'],
})
command('connections list', 'GET connections', 'Show saved connections in priority order', {
  options: [role],
})
command('connections show', 'GET connections', 'Inspect one connection and its detected settings', {
  args: [arg(connection)],
})
command('connections test', 'POST connections/try', 'Check a form before saving it', {
  args: [
    repeat(field('fields', 'field', 'Public setting as FIELD=VALUE. Use .2 to .9 for repeated groups.')),
  ],
  options: [
    part,
    connection,
    binding,
    repeat(text('clear', 'Remove a public override')),
    repeat(field('remove-server', 'integer', 'Remove repeated group N', { min: 1, max: 9 })),
    text('sign-in', 'Reference from connections sign-in'),
    text('choice', 'Server ID from connections poll'),
  ],
  one: ['part id'],
  effect:
    'Contacts the provider unless pausing a search site or changing only its search controls. A notifier sends a test message. Saves nothing.',
  read: 'connections',
  related: ['connections fields', 'connections show', 'connections add', 'connections set'],
  example: '--id 3 category=evenings',
  notes:
    'Use connections fields PART --json for live choices. Keep a stored secret by omitting it. For a shared indexer, check available quota first. Use search_mode=paused to stop requests, feed for new releases only, requests to also search approved requests and manual picks, or all to search imported gaps too. Set hourly_limit and daily_limit to leave room for other apps.',
})
command('connections add', 'POST connections', 'Save a tested new connection', {
  ...connect,
  args: [arg(part)],
  example: 'sabnzbd --tested cx7',
})
command('connections set', 'PUT connections/:id', 'Save a tested edit', {
  ...connect,
  args: [arg(connection)],
  example: '3 --tested cx7',
})
command('connections order', 'POST connections/order', 'Set priority using all IDs of a role exactly once', {
  args: [arg(id('ids', 'Connection IDs in priority order', true))],
  read: 'connections',
  check: 'connections list',
  example: '12 4 7',
})
command('connections remove', 'DELETE connections/:id', 'Disconnect or reset a catalogue', {
  args: [arg(connection)],
  review: 'Forgets saved credentials. A catalogue stays connected with reset settings.',
  read: 'connections',
  check: 'connections list',
})
command(
  'connections sign-in',
  'POST connections/door',
  'Start provider sign-in and hand off the private link',
  {
    args: [arg(part)],
    options: [
      control(text('url-out', 'Write the link to a new private file')),
      control(flag('open', 'Open the private link at this terminal')),
    ],
    one: ['url-out open'],
    effect: 'Starts a sign-in at the provider.',
    example: 'plex --url-out approval.txt',
    related: ['connections poll'],
  },
)
command(
  'connections poll',
  'POST connections/door/:ticket',
  'Check provider sign-in and show available servers',
  {
    args: [ref],
    wait: 'Sign-in passes or expires.',
    effect: 'Checks with the provider.',
    example: 'si7 --wait',
    related: ['connections test'],
  },
)

const looking = 'The search finishes (looking is false).'
const override = [resolution, size]
const inherit = flag('inherit', 'Use library defaults')
const monitorHelp = 'Use --season with season, --unit with unit. With none, choose at most one selector.'
const item = [arg(id('id', 'Item ID'))]
const byTitle = { args: title, read: 'titles/:id', check: 'titles show' } as const
const details = ['summary', 'seasons', 'files', 'matches', 'quality', 'languages', 'tags']
command('overview', 'GET overview', 'Check activity, counts and upcoming dates', {
  terms: 'dashboard calendar',
})
command('search', 'GET find', 'Search catalogues and show identities and local matches', {
  args: [arg(words)],
  options: [kind],
  wait: looking,
  effect: 'Contacts external catalogues.',
  example: '"Grandmother Versus the Moon" --kind film --wait',
  related: ['titles lookup', 'titles add'],
})
command('titles lookup', 'GET find/:kind/:key', 'Inspect a catalogue identity and seasons', {
  args: [arg(kind), arg(field('key', 'pair', 'One catalogue KEY:VALUE'))],
  effect: 'Contacts an external catalogue.',
  example: 'film tmdb:9000041',
})
command('music list', 'GET music', 'List artists, songs, albums and active downloads', {
  options: [
    text('q', 'Filter by artist, album or song name'),
    pick('show', ['all', 'songs', 'wanted', 'upcoming', 'here'], 'Which music to show'),
    id('artist', 'Show just this artist'),
    field('page', 'integer', 'Page number, starting at zero', { min: 0, max: 1000000 }),
  ],
  example: '--show wanted',
})
command('music find', 'GET music/find', 'Find an artist, album or song on MusicBrainz', {
  args: [arg(text('q', 'Name to look up'))],
  options: [pick('kind', ['artist', 'album', 'song'], 'What to find, default artist')],
  effect: 'Contacts MusicBrainz.',
  example: '"Summer Parade"',
})
command('music artist add', 'POST music/artists', 'Add an artist by MusicBrainz ID', {
  args: [arg(text('mbid', 'Artist ID from music find'))],
  options: [flag('follow', 'Request new studio albums and EPs from today')],
  check: 'music list',
  example: '59a82d01-4d8a-4d79-90c8-ac4bd5712ed8 --follow',
})
command(
  'music artist follow',
  'POST music/artists/:id',
  'Choose whether to request new studio albums and EPs',
  {
    args: [arg(id('id', 'Artist number in Music')), arg(bool('follow', 'Follow new releases'))],
    example: '7 true',
    check: 'music list',
  },
)
command(
  'music artist forget',
  'DELETE music/artists/:id',
  'Forget an artist and their requests, keeping the files',
  {
    args: [arg(id('id', 'Artist number in Music'))],
    review: 'Forgets tracking, album and song choices for this artist.',
    check: 'music list',
    example: '7 --preview',
  },
)
command('music album add', 'POST music/albums', 'Request one album by MusicBrainz release group ID', {
  args: [arg(text('mbid', 'Album ID from music find --kind album'))],
  check: 'music list',
  example: 'fc81d1ab-bb1e-4e22-be09-58d5c1290668',
})
command(
  'music album request',
  'POST music/albums/:id',
  'Request an album or skip it, including when following the artist',
  {
    args: [arg(id('id', 'Album number in Music')), arg(bool('wanted', 'Request this album'))],
    example: '9 true',
    check: 'music list',
  },
)
command('music album tracks', 'GET music/tracks', 'Show the songs on an official edition of an album', {
  args: [arg(text('mbid', 'Release group ID from music list or music find --kind album'))],
  effect: 'Contacts MusicBrainz.',
  example: 'fc81d1ab-bb1e-4e22-be09-58d5c1290668',
})
command(
  'music song add',
  'POST music/songs',
  'Request songs without following the artist or requesting a whole album',
  {
    args: [arg(repeat(text('recordings', 'Recording ID from music find --kind song or music album tracks')))],
    options: [text('album', 'Release group ID from music album tracks, required for multiple songs')],
    effect: 'Looks for a single first. An album download files only requested songs.',
    check: 'music list',
    example: '7c560b48-464c-4043-bba4-f614ed804b4f',
  },
)
command(
  'music song request',
  'POST music/songs/:id',
  'Request a song or stop tracking it, keeping any files',
  {
    args: [arg(id('id', 'Song number in Music')), arg(bool('wanted', 'Track this song'))],
    example: '11 false',
    check: 'music list',
  },
)
command('music scan', 'POST music/scan', 'Check the music folder for local albums and songs', {
  check: 'music list',
})
command('titles list', 'GET titles', 'Browse films and shows, one page at a time', {
  options: [
    kind,
    words,
    id('tag', 'Filter by tag ID'),
    pick('status', ['missing', ...Status.options], 'Filter by unit state'),
    pick('sort', ['name', 'added', 'year'], 'Sort order, default name'),
    cursor,
  ],
  terms: 'library missing movies television',
  example: '--status missing',
})
command('titles show', 'GET titles/:id', 'Show a library title or one section', {
  args: title,
  options: [pick('section', details, 'Show only this section')],
  example: '31 --section files',
})
command('titles poster', 'GET posters/:id', 'Save a poster from its local image path', {
  args: [arg(text('poster', 'Last part of a poster path, including x for catalogue images'))],
  options: [arg(file)],
  example: '1 --out poster.webp',
})
command('titles add', 'POST titles', 'Add a title by catalogue identity', {
  args: identity,
  options: [arg(pick('monitor', monitor.slice(0, 4), 'What to monitor')), season, early, ...override],
  notes: 'Pair --resolution with --size. Use --season for season monitoring.',
  review: 'Changing an existing title may replace monitoring, restrictions or holds.',
  check: 'titles show',
  example: 'film tmdb:9000041 --monitor all',
})
command('titles monitor', 'POST titles/:id/monitor', 'Choose what to monitor', {
  ...byTitle,
  args: [...title, arg(pick('monitor', monitor, 'What to monitor'))],
  options: [season, id('unit', 'Episode ID'), early],
  only: ['season unit'],
  notes: monitorHelp,
  review: 'May stop wanted items, decline requests or replace imported choices.',
  example: '31 season --season 2 --preview',
})
command('titles quality', 'PUT titles/:id/quality', 'Replace or clear a quality override', {
  ...byTitle,
  options: [...override, inherit],
  one: ['resolution inherit', 'size inherit'],
  review: 'Replacing imported restrictions can release a hold.',
  example: '31 --inherit --preview',
})
command('titles languages', 'PUT titles/:id/languages', 'Replace or clear preferred subtitles', {
  ...byTitle,
  options: [...languages, inherit],
  one: ['subtitle no-subtitles inherit'],
  example: '31 --subtitle en',
})
command('titles tags', 'PUT titles/:id/tags', 'Replace tags, creating any new names', {
  ...byTitle,
  options: [
    id('tag', 'Tag ID', true),
    repeat(text('create', 'New tag name')),
    flag('clear', 'Remove every tag'),
  ],
  only: ['tag clear', 'create clear'],
  notes: 'Choose at least one tag or name, or clear all. Limit 256.',
  check: 'titles show',
  example: '31 --create Short',
})
command('titles match', 'POST titles/:id/match', 'Identify, ignore or mark an unlisted video', {
  ...byTitle,
  options: [
    arg(text('name', 'Exact video name or current path')),
    units,
    flag('ignore', 'Ignore permanently'),
    flag('unlisted', 'Keep as an unlisted episode'),
  ],
  one: ['unit ignore unlisted'],
  review: 'Rematches and permanent ignores need review.',
  input: 'matches',
  example: '31 --name short.mkv --unit 9 --preview',
})
command('titles unmatch', 'POST titles/:id/not-it', 'Send a folder back to recognition', {
  ...byTitle,
  options: [arg(text('folder', 'Exact folder path'))],
  review: 'Removes this folder from the title and opens a question.',
  check: 'questions list',
  example: '31 --folder /media/films/Moon --preview',
})
command('titles remove', 'DELETE titles/:id', 'Remove a title from the library', {
  ...byTitle,
  options: [
    arg(pick('files', ['keep', 'bin', 'delete'], 'Keep videos, move to the bin or delete permanently')),
    field('revision', 'integer', 'Cleanup revision from settings cleanup show, required for bin', { min: 0 }),
  ],
  review: 'Removes the title. Bin moves videos to the library bin. Delete permanently removes them.',
  check: 'titles list',
  example: '14 --files keep --preview',
})
command('activity list', 'GET history', 'Search the timeline of operations and imported events', {
  access: 'owner',
  terms: 'history logs archive imported Sonarr Radarr',
  example: '--source sonarr --limit 100',
  related: ['activity trace', 'blocklist list'],
  options: [
    text('action', 'Action code'),
    text('outcome', 'Outcome'),
    text('source', 'Event source'),
    id('title', 'Title ID'),
    text('job', 'Job ID'),
    text('trace', 'Trace ID'),
    id('id', 'Event ID'),
    text('q', 'Search text'),
    ...['since', 'until'].map((k) => field(k, 'integer', 'Unix time', { min: 0 })),
    text('before', 'Use data.next from the last page with the same filters. Stop at null.'),
    field('limit', 'integer', 'Page size', { min: 1, max: 200 }),
  ],
})
command('activity trace', 'GET traces/:id', 'Show timings of calls in a trace', {
  access: 'owner',
  args: [arg(text('id', 'Trace ID'))],
  example: 'run:1',
})
command('blocklist list', 'GET blocklist', 'Search blocked releases by name or reason', {
  options: [words, cursor],
})
command('blocklist add', 'POST blocklist', 'Block a release for one title', {
  args: [...unit, arg(text('offer', 'Release offer ID'))],
  options: [text('reason', 'Why this release should be skipped')],
  check: 'blocklist list',
})
command('blocklist remove', 'DELETE blocklist/:id', 'Allow a blocked release again', {
  args: item,
  check: 'blocklist list',
})
command('tags list', 'GET tags', 'Show tag IDs and title counts')
command('tags create', 'POST tags', 'Create a tag', { args: [name], check: 'tags list' })
command('tags rename', 'PUT tags/:id', 'Rename a tag everywhere', {
  args: [...item, name],
  read: 'tags',
  check: 'tags list',
})
command('tags remove', 'DELETE tags/:id', 'Remove a tag and its assignments', {
  args: item,
  read: 'tags',
  review: 'All assignments go away. Titles and files stay.',
  check: 'tags list',
})
command('recognition show', 'GET recognition', 'Inspect scanning progress, unresolved videos and blockers', {
  wait: 'Recognition is idle or blocked.',
  terms: 'scan match unidentified',
  notes:
    'Compare known with of, pending_titles, unclear and problem. by_root splits linked, waiting, unresolved and ignored videos by library. --wait also returns when work is blocked.',
  related: ['questions list', 'health'],
})
command('recognition pause', 'POST recognition', 'Pause recognition', {
  action: 'stop',
  check: 'recognition show',
})
command('recognition resume', 'POST recognition', 'Resume recognition and scan now', {
  action: 'go',
  check: 'recognition show',
})
command('recognition identify', 'POST recognition/:id', 'Identify an item using a catalogue identity', {
  args: [...item, ...identity],
  action: 'identify',
  check: 'recognition show',
  example: '7 film tmdb:9000041',
})
command('recognition ignore', 'POST recognition/:id', 'Ignore an item or a whole folder', {
  args: item,
  options: [flag('folder', 'Include the whole folder and future contents')],
  action: 'never',
  review: 'Ignoring a folder affects future contents too.',
  check: 'recognition show',
})

const download = [arg(text('id', 'Download ID'))]
const offer = text('offer', 'Offer ID from the matching search')
command('downloads list', 'GET downloads', 'Show downloads, progress, blockers and upcoming work', {
  terms: 'queue speed',
})
command('downloads offers', 'GET units/:id/offers', 'Inspect offers and reasons for one film or episode', {
  args: unit,
  wait: looking,
  effect: 'May trigger a search at a provider.',
})
command('downloads start', 'POST downloads', 'Choose a particular offer', {
  args: unit,
  options: [arg(offer)],
  review: 'Can override a verdict, displace a download or replace a file.',
  check: 'downloads list',
  example: '21 --offer abc --preview',
})
command('downloads another', 'POST units/:id/another', 'Seek a replacement for this copy', {
  args: unit,
  review: 'Sets aside the copy until a replacement arrives.',
  check: 'downloads list',
})
command('downloads cancel', 'DELETE downloads/:id', 'Cancel a download', {
  args: download,
  options: [arg(pick('then', ['next', 'stop'], 'Try another release or stop looking'))],
  review: 'May also stop the search.',
  check: 'downloads list',
  example: 'abc --then next --preview',
})
command(
  'downloads untracked',
  'GET untracked-downloads',
  'Show downloads available for filing and possible matches',
)
command('downloads file', 'POST untracked-downloads/:id', 'Copy an untracked download into the library', {
  args: download,
  options: [units],
  action: 'file',
  check: 'downloads untracked',
})
command('downloads forget', 'POST untracked-downloads/:id', 'Forget an untracked download', {
  args: download,
  action: 'forget',
  review: 'The source stays in place.',
  check: 'downloads untracked',
})
command('suggestions list', 'GET suggestions', 'Show proposed replacements and affected files')
command('suggestions accept', 'POST suggestions/:id', 'Accept a replacement', {
  args: item,
  action: 'yes',
  review: 'Replaces the current copy.',
  check: 'suggestions list',
})
command('suggestions decline', 'POST suggestions/:id', 'Keep the current copy', {
  args: item,
  action: 'no',
  check: 'suggestions list',
})
command('subtitles list', 'GET units/:id/subtitles', 'Find subtitles for a missing or named language', {
  args: unit,
  options: [language, foreign],
  wait: looking,
  effect: 'Search may use provider quota.',
})
command('subtitles search', 'POST units/:id/subtitles', 'Force a new subtitle search', {
  args: unit,
  options: [language, foreign],
  action: 'search',
  effect: 'Uses provider quota.',
  check: 'subtitles list',
})
command('subtitles take', 'POST units/:id/subtitles', 'Choose an offer for this file and language', {
  args: [...unit, arg(offer)],
  options: [arg(language), foreign],
  action: 'take',
  review: 'May replace existing subtitles.',
  check: 'subtitles list',
  example: '21 abc --language en --preview',
})
command('subtitles reject', 'POST tracks/:id', 'Remove a wrong managed subtitle and try again', {
  args: [arg(id('track', 'Managed subtitle track ID'))],
  action: 'wrong',
  review: 'Removes the managed track.',
  check: 'downloads list',
})

command('requests list', 'GET requests', 'Browse requests and likely storage needs', {
  options: [pick('state', ['asked', 'approved', 'declined', 'all'], 'Defaults to asked')],
  notes:
    'The state filter applies to requests. watchlist counts unmatched items across states. waiting is awaiting a first lookup, unclear is awaiting another, absent was missing from the latest list. next_lookup_at is the earliest eligible lookup in Unix seconds.',
  related: ['news', 'people requesters'],
  terms: 'Plex watchlist approvals unresolved',
})
command('requests show', 'GET requests', 'Inspect one request in any state', { args: item })
command('requests approve', 'POST requests/:id', 'Approve a request and any shared scope', {
  args: item,
  options: [pick('only', ['new', 'latest'], 'Narrow a whole-show request'), ...override],
  action: 'approve',
  check: 'requests show',
  example: '69 --only latest',
})
command('requests decline', 'POST requests/:id', 'Decline a request', {
  args: item,
  action: 'decline',
  check: 'requests show',
})
command('people requesters', 'GET requesters', 'List requesters, origins and approval preferences', {
  terms: 'Pulsarr import Plex watchlist',
  notes:
    'For Pulsarr, connect plex.watchlist and compare each requester’s approval policy here. Existing Pulsarr decisions and policies are separate from arrtery.',
  related: ['connections fields', 'people approval', 'requests list'],
})
command('people approval', 'PUT requesters/:id', 'Change a requester’s approval policy', {
  args: [...item, arg(pick('approve', ['ask', 'always'], 'Ask each time or approve automatically'))],
  read: 'requesters',
  action: 'approve',
  review: 'Always also approves pending requests.',
  check: 'people requesters',
})
command('people merge', 'PUT requesters/:id', 'Combine two people’s viewing and request histories', {
  args: item,
  options: [arg(id('into', 'Person to keep'))],
  read: 'requesters',
  action: 'same_as',
  review: 'Removes the first entry. Keep the owner if either entry is the owner.',
  notes: 'Use IDs from people list, people requesters or watching now.',
  related: ['people list', 'watching now'],
  check: 'people requesters',
  example: '7 --into 9 --preview',
})
const question = [arg(text('id', 'Question ID, including bfilms and btv'))]
command('questions list', 'GET questions', 'List unresolved questions and valid answers', {
  terms: 'inbox attention issues',
})
command('questions show', 'GET questions', 'Inspect one question and its possible answers', {
  args: question,
})
command('questions answer', 'POST questions/:id', 'Resolve a question', {
  args: [
    ...question,
    arg(
      pick(
        'choice',
        ['retry', 'removed', 'unlock', 'match', 'ignore', 'continue', 'stop'],
        'Choose an answer offered by this question',
      ),
    ),
  ],
  options: [password, units],
  review: 'Accepting loss, ignoring, matching a pattern or continuing despite risk needs review.',
  notes: 'Use --password-fd only with unlock and --unit only with match.',
  check: 'questions list',
  example: 'bfilms stop',
})

const who = id('who', 'Person ID')
command('watching now', 'GET now', 'Show live sessions, playback and conversion reasons')
command('watching list', 'GET plays', 'Browse viewing history', {
  options: [
    who,
    id('title', 'Title ID'),
    kind,
    id('media-server', 'Media server ID'),
    ...['from', 'until'].map((k) => field(k, 'integer', 'Unix time in seconds', { min: 0 })),
    cursor,
  ],
  terms: 'history plays',
})
command('watching totals', 'GET plays/totals', 'Show daily viewing and leading people and titles', {
  options: [field('days', 'integer', 'Number of days, default 28', { min: 1, max: 366 }), who],
})
command('people list', 'GET people', 'Show playback counts and minutes')
command('news', 'GET news', 'Read recent activity, newest first', {
  options: [cursor],
  terms: 'history activity',
})
command('health', 'GET health', 'Inspect connection, storage and backup problems', {
  options: [control(flag('check', 'Exit 1 on any problem'))],
  notes:
    'For each search site, traffic shows the mode, requests reserved by this server in the last hour and 24 hours, effective limits and any retry time. Other apps can use more of the account. Reading health never spends quota.',
  terms: 'search indexer quota rate limits traffic cooldown',
  related: ['connections list', 'connections test'],
})
command('events', 'GET events', 'Follow changes and live sessions until interrupted', {
  options: [
    control(flag('jsonl', 'Write one JSON object per event')),
    control(id('count', 'Stop after this many events')),
  ],
  effect: 'Streams changed, playing and gap. Refresh after a gap.',
  example: '--jsonl --count 2 --timeout 10',
})
command('licences', 'GET licences.txt', 'Read notices and credits from this server', {
  options: [file],
  terms: 'licenses about credits',
})

machine('start', 'Start arrtery in the background and at login', {
  options: [home, port, flag('only-look', 'Lock dry run on from startup')],
  effect:
    'Registers a systemd user service or macOS LaunchAgent that listens on localhost. Run without sudo.',
  notes: macFolderAccess,
  check: 'service status',
  related: ['service remove'],
})
machine('serve', 'Start the server in the foreground', {
  options: [...host, text('web', 'Directory containing the web app')],
  example: '--only-look',
})
machine('version', 'Show this executable’s version and build information')
machine('completion', 'Print a shell completion script or list possible next words', {
  args: [
    control(arg(pick('shell', ['bash', 'zsh', 'fish', 'suggest'], 'Shell name, or suggest for a list'))),
    control(repeat(text('word', 'For suggest, supply previous words after --'))),
  ],
  example: 'bash',
  notes: 'Load this script in your shell. Suggestions use offline help and never query your server.',
})
machine('check', 'Inspect the local installation', {
  options: [home, port, flag('alive', 'Only check that the server responds')],
  notes:
    'A passing check does not establish library coverage. Inspect recognition show and questions list before declaring setup complete.',
  related: ['health', 'recognition show', 'questions list'],
})
machine('backup', 'Make a local backup', {
  args: [text('dest', 'File or directory, default the configured backup folder')],
  options: [home],
  effect: 'Creates a private database backup.',
})
machine('restore', 'Restore a backup while the server is stopped', {
  args: [arg(text('file', 'Backup file'))],
  options: [arg(home)],
  review: 'Replacing existing data requires a review.',
  example: 'saved.db --home /data --preview',
})
machine('owner reset', 'Reset the owner password on this machine', {
  options: [home, password, file, flag('end-keys', 'Also revoke all API keys')],
  one: ['password-fd out'],
  review: 'Signs out everyone and optionally revokes API keys.',
  example: '--out password.txt --preview',
})
machine('service install', 'Install and start the background service', {
  options: service,
  review: 'Writes service files and enables automatic startup.',
  notes: macFolderAccess,
})
machine('service remove', 'Stop and remove the background service', {
  options: service,
  review: 'Disables automatic startup. Keeps data and media.',
})
machine('service status', 'Check whether the background service runs', {
  options: service,
  notes:
    'Exit 1 with check_failed includes the service state in error.details. A server started with serve runs separately from the login service.',
  related: ['status', 'check'],
})
