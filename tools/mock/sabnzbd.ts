import * as fs from 'node:fs'
import * as paths from 'node:path'
import {
  isRecord,
  present,
  countOf,
  take,
  removeItem,
  contains,
  range,
  enumerate,
  numeric,
  integer,
  trimChars,
  isDir,
  removeTree,
  Random,
} from './fixtures.ts'
import * as video from './video.ts'
import { Reply, as_json, as_xml, element } from './serve.ts'

// A mock SABnzbd 5, after https://sabnzbd.org/wiki/configuration/5.3/api.
//
// It really does keep a queue, take its time by the mock server's clock and leave files in a folder. Its habits:
//
// * Numbers in the queue are strings ("mb": "1277.65"); in the history `bytes` is a number.
// * When the last byte is in, a job leaves the queue. It turns up in the history a moment later (`gap`), and in
//   between it is in neither.
// * In the history it is Queued, then Verifying, Repairing, Extracting, Moving, and only then Completed or Failed.
// * While unpacking, the folder is called _UNPACK_<name>; a failed one is called _FAILED_<name>.
// * A second job of the same name gets a folder with ".1" on the end.
// * Deleting a finished job from the history leaves its files. Deleting really means "to the archive".
// * A wrong key is 403 with a line of plain text, not JSON.
// * When the disk is full it pauses itself, and stays paused when there is room again unless "Auto resume" is on.
// * It tries every password it was given: beside the NZB, and in as many <meta type="password"> as its head has.
// * A category whose folder ends in * gives its jobs no folder of their own.
// * A script may call a finished job a failure. Its files are in their place all the same.
export const [KEY, NZB_KEY] = ['mock-sabnzbd-key', 'mock-sabnzbd-nzb-key']
export const VERSION = '5.2.0'
export const MB = 1048576
export const PRIORITIES = { 2: 'Force', 1: 'High', 0: 'Normal', [-1]: 'Low', [-2]: 'Paused' }
export const PHASES: [string, number][] = [
  ['Queued', 0.5],
  ['Verifying', 1.0],
  ['Extracting', 1.5],
  ['Moving', 0.5],
]
export const ALWAYS = new Set(['mode', 'name', 'value', 'apikey', 'output'])
export const LISTS = new Set(['start', 'limit', 'search', 'cat', 'category', 'nzo_ids'])
export const ADDS = new Set(['nzbname', 'password', 'cat', 'priority', 'pp', 'script'])
export const UNDERSTOOD = {
  'queue,': LISTS,
  'queue,delete': new Set(['del_files']),
  'queue,purge': new Set(['search', 'del_files']),
  'queue,priority': new Set(['value2']),
  'queue,rename': new Set(['value2', 'value3']),
  'history,': new Set([...LISTS, ...new Set(['failed_only', 'status', 'archive', 'last_history_update'])]),
  'history,delete': new Set(['search', 'archive', 'del_files']),
  addfile: ADDS,
  addurl: ADDS,
  switch: new Set(['value2']),
  change_cat: new Set(['value2']),
  retry: new Set(['password']),
  fullstatus: new Set([...LISTS, ...new Set(['skip_dashboard'])]),
  status: new Set([...LISTS, ...new Set(['skip_dashboard'])]),
  get_config: new Set(['section', 'keyword']),
  set_config: new Set(['section', 'keyword', 'dir', 'pp', 'script', 'priority', 'newzbin', 'order']),
  translate: new Set(),
  cancel_pp: new Set(),
}
export class Job {
  declare id
  declare name
  declare nzb_name
  declare post
  declare cat
  declare priority
  declare password
  declare pp
  declare script
  declare added
  declare bytes
  declare left
  declare paused
  declare labels: any[]
  declare grabbing
  declare status: string
  declare left_queue
  declare phase
  declare failed: string
  declare storage: string
  declare completed
  declare archived: boolean
  declare took: number
  declare words: any[]

  constructor(ident, name, nzb_name, post, cat, priority, password, pp, script, added) {
    ;[this.id, this.name, this.nzb_name, this.post, this.cat] = [ident, name, nzb_name, post, cat]
    ;[this.priority, this.password, this.pp, this.script, this.added] = [
      priority,
      password,
      pp,
      script,
      added,
    ]
    this.bytes = this.left = present(post) ? post.bytes : 0
    ;[this.paused, this.labels, this.grabbing] = [priority === -2, [], null]
    this.status = 'Queued'
    this.left_queue = null
    ;[this.phase, this.failed, this.storage, this.completed] = [null, '', '', null]
    ;[this.archived, this.took] = [false, 0]
    this.words = []
  }
}
export class Sabnzbd {
  declare mock
  declare queue: any[]
  declare history: any[]
  declare paused: boolean
  declare full: boolean
  declare seconds: number
  declare gap: number
  declare at
  declare changed: number
  declare warnings: any[]
  declare luck: Random
  declare complete
  declare incomplete
  declare complete_as
  declare categories: Record<string, any>
  declare sorters: any[]
  declare script_fails
  declare locked: boolean
  declare sentences: Record<string, any>
  declare misc: Record<string, any>

  constructor(mock) {
    this.mock = mock
    ;[this.queue, this.history] = [[], []]
    ;[this.paused, this.full] = [false, false]
    this.seconds = 20.0
    this.gap = 1.5
    this.at = mock.now()
    this.changed = 1
    this.warnings = []
    this.luck = new Random('sabnzbd')
    this.complete = paths.join(mock.home, 'downloads', 'complete')
    this.incomplete = paths.join(mock.home, 'downloads', 'incomplete')
    this.complete_as = null
    this.categories = { '*': '', movies: 'movies', tv: 'tv' }
    this.sorters = []
    this.script_fails = this.locked = false
    this.sentences = {}
    this.misc = {
      language: 'en',
      fulldisk_autoresume: 0,
      history_retention_option: 'all',
      history_retention_number: 1,
      pause_on_pwrar: 1,
      no_dupes: 0,
      no_smart_dupes: 0,
      enable_tv_sorting: 0,
      auto_sort: '',
      pre_check: 0,
      fail_hopeless_jobs: 1,
      action_on_unwanted_extensions: 0,
      deobfuscate_final_filenames: 1,
      propagation_delay: 0,
      top_only: 0,
      direct_unpack: 0,
      bandwidth_max: '',
    }
    for (const d of [this.complete, this.incomplete]) {
      fs.mkdirSync(d, { recursive: true })
    }
  }
  tick() {
    const now = this.mock.now()
    if (now < this.at) {
      this.at = now
    }
    for (const j of this.queue) {
      if (j.grabbing != null && now >= j.grabbing) {
        j.grabbing = null
      }
    }
    while (this.at < now) {
      const job = this.queue.filter((j) => present(this.runs(j)))[0] ?? null
      if (job == null) {
        this.at = now
        break
      }
      const [stop, why] = this.obstacle(job)
      const speed = job.bytes / (this.seconds * (job.post.trouble === 'slow' ? 30 : 1))
      const need = Math.max(0.0, (job.left - stop) / speed)
      if (this.at + need > now) {
        job.left -= (now - this.at) * speed
        job.took += now - this.at
        this.at = now
        break
      }
      this.at += need
      job.took += need
      job.left = stop
      if (why === 'locked') {
        ;[job.paused, job.labels] = [true, ['ENCRYPTED']]
      } else {
        this.leave(job, this.at, why)
      }
    }
    for (const job of this.history) {
      if (job.completed == null) {
        this.process(job, now)
      }
    }
  }
  clock_set(by) {
    // Somebody set the clock, and no time has passed.
    this.at += by
    for (const j of this.history) {
      j.left_queue += by
    }
  }
  runs(j) {
    if (j.paused || j.grabbing != null || this.full) {
      return false
    }
    return j.priority === 2 || !present(this.paused)
  }
  obstacle(job): [number, string] {
    // How many bytes will be left when something happens to this job, and what.
    const trouble = job.post.trouble
    if (trouble === 'dead') {
      return [integer(job.bytes * 0.65), 'Aborted, cannot be completed - https://sabnzbd.org/not-complete']
    }
    if ((trouble === 'locked' || job.post.password) && !present(this.opens(job))) {
      if (this.misc.pause_on_pwrar === 1 && !present(job.labels)) {
        return [integer(job.bytes * 0.95), 'locked']
      }
      if (this.misc.pause_on_pwrar === 2) {
        return [integer(job.bytes * 0.95), 'Aborted, encryption detected']
      }
    }
    return [0, '']
  }
  opens(job) {
    return present(job.post.password) && contains([...[job.password], ...job.words], job.post.password)
  }
  leave(job, at, failed = '') {
    removeItem(this.queue, job)
    ;[job.left_queue, job.failed, job.labels] = [at, failed, []]
    this.history.splice(0, 0, job)
    this.changed += 1
  }
  process(job, now) {
    let since = now - job.left_queue - this.gap
    if (since < 0) {
      return null
    }
    if (job.failed && job.phase == null) {
      return this.end(job, job.left_queue + this.gap, '_FAILED_')
    }
    if (present(this.full)) {
      job.left_queue += Math.max(
        0,
        since -
          PHASES.slice(0, 2)
            .map(([, t]) => t)
            .reduce((total, item) => total + Number(item), 0),
      )
      job.phase = 'Verifying'
      return null
    }
    let phases = [...PHASES]
    if (job.post.trouble === 'damaged') {
      phases = [
        ['Queued', 0.5],
        ['Verifying', 1.0],
        ['Repairing', 4.0],
      ]
    }
    for (const [name, t] of phases) {
      if (since < t) {
        if (name !== job.phase) {
          ;[job.phase, this.changed] = [name, this.changed + 1]
        }
        if (['Extracting', 'Moving'].includes(name)) {
          this.unpack(job)
        }
        return null
      }
      since -= t
    }
    const at =
      job.left_queue + this.gap + phases.map(([, t]) => t).reduce((total, item) => total + Number(item), 0)
    if (job.post.trouble === 'damaged') {
      job.failed = 'Repair failed, not enough repair blocks (212 short)'
    } else if ((job.post.trouble === 'locked' || job.post.password) && !present(this.opens(job))) {
      job.failed = 'Unpacking failed, archive requires a password'
    }
    if (present(job.failed)) {
      return this.end(job, at, '_FAILED_')
    }
    this.unpack(job)
    this.end(job, at, '')
    if (present(this.script_fails)) {
      ;[job.phase, job.failed] = ['Failed', 'Script exit code is 1']
    }
  }
  folder(job, prefix = '') {
    return paths.join(this.complete, trimChars(this.categories[job.cat] ?? '', '*', 'r'), prefix + job.name)
  }
  unpack(job) {
    const there = this.folder(job, '_UNPACK_')
    if (isDir(there)) {
      return null
    }
    const sizes = job.post.sizes()
    for (const [name, data] of job.post.files()) {
      const at = paths.join(there, name)
      fs.mkdirSync(paths.dirname(at), { recursive: true })
      {
        const f = at
        {
          fs.writeFileSync(f, data)
        }
      }
      video.grow(at, sizes[name] ?? 0)
    }
  }
  end(job, at, prefix) {
    let [there, final] = [this.folder(job, '_UNPACK_'), this.folder(job, prefix)]
    let [n, plain] = [1, final]
    while (fs.existsSync(final)) {
      ;[final, n] = [`${plain}.${n}`, n + 1]
    }
    if (present(job.failed)) {
      fs.mkdirSync(final, { recursive: true })
      {
        const f = paths.join(final, 'leftover.part01.rar')
        {
          fs.writeFileSync(f, Buffer.from('not much of a file\n', 'latin1'))
        }
      }
    } else {
      fs.renameSync(there, final)
      if (present(this.misc.deobfuscate_final_filenames)) {
        const videos = fs
          .readdirSync(final)
          .filter((f) => present(new RegExp('^(?:' + '[0-9a-f]{32}\\.mkv' + ')$', '').exec(f)))
        if (videos.length === 1) {
          fs.renameSync(paths.join(final, videos[0]), paths.join(final, job.name + '.mkv'))
        }
      }
      if ((this.categories[job.cat] ?? '').endsWith('*')) {
        const shared = paths.dirname(final)
        for (const f of fs.readdirSync(final)) {
          fs.renameSync(paths.join(final, f), paths.join(shared, f))
        }
        fs.rmdirSync(final)
        final = shared
      }
    }
    ;[job.storage, job.completed, job.phase] = [final, at, present(job.failed) ? 'Failed' : 'Completed']
    this.changed += 1
  }
  answer(r, refuse) {
    if (!['/api', '/sabnzbd/api'].includes(trimChars(r.path, '/', 'r'))) {
      return null
    }
    const mode = r.arg('mode', '')
    const out = this.reply(r, mode, refuse)
    if (isRecord(out) && r.arg('output') === 'xml') {
      const [key, value] = Object.entries(out)[Symbol.iterator]().next().value ?? null
      return as_xml(element(key, isRecord(value) ? value : { value }))
    }
    return isRecord(out) ? as_json(out) : out
  }
  reply(r, mode, refuse) {
    if (mode === 'version') {
      return { version: VERSION }
    }
    if (mode === 'auth') {
      return { auth: 'apikey' }
    }
    const key = r.arg('apikey')
    if (!present(key)) {
      return new Reply(403, 'API Key Required')
    }
    if (
      refuse ||
      (key !== KEY && !(key === NZB_KEY && ['addurl', 'addfile', 'addlocalfile'].includes(mode)))
    ) {
      return new Reply(403, 'API Key Incorrect')
    }
    const [name, value] = [r.arg('name', ''), r.arg('value', '')]
    const allowed = UNDERSTOOD[mode + ',' + name] ?? UNDERSTOOD[mode] ?? new Set()
    const strange = [...new Set([...r.query, ...r.form()[0]].map(([k]) => k))]
      .filter((k) => !ALWAYS.has(k) && !allowed.has(k))
      .sort()
    if (present(strange)) {
      return { status: false, error: `not implemented in this mock server: ${strange.join(', ')}` }
    }
    const words = (r.arg('search') || '').toLowerCase()
    const which = value.split(',').filter((v) => present(v))
    if (mode === 'queue') {
      if (name === 'delete') {
        var gone = this.queue.filter((j) => value === 'all' || contains(which, j.id))
        this.queue = this.queue.filter((j) => !contains(gone, j))
        return { status: present(gone), nzo_ids: gone.map((j) => j.id) }
      }
      if (name === 'purge') {
        gone = this.queue.filter((j) => contains(j.name.toLowerCase(), words))
        this.queue = this.queue.filter((j) => !contains(gone, j))
        return { status: true, nzo_ids: gone.map((j) => j.id) }
      }
      if (['pause', 'resume'].includes(name)) {
        var hit = this.queue.filter((j) => contains(which, j.id))
        for (const j of hit) {
          j.paused = name === 'pause'
        }
        return { status: present(hit), nzo_ids: hit.map((j) => j.id) }
      }
      if (name === 'priority') {
        hit = this.queue.filter((j) => contains(which, j.id))
        for (const j of hit) {
          j.priority = this.priority(r.arg('value2'))
          removeItem(this.queue, j)
          this.place(j)
        }
        return { position: present(hit) ? this.queue.indexOf(hit[0]) : -1 }
      }
      if (name === 'rename') {
        hit = this.queue.filter((j) => j.id === value)
        for (const j of hit) {
          ;[j.name, j.password] = this.named(r.arg('value2') || j.name, r.arg('value3') || j.password)
        }
        return { status: present(hit) }
      }
      if (present(name)) {
        return { status: false, error: 'not implemented' }
      }
      return { queue: this.show_queue(r) }
    }
    if (mode === 'history') {
      if (name === 'delete') {
        const goes = (j) => {
          const kind =
            value === 'all' ||
            (value === 'failed' && j.failed) ||
            (value === 'completed' && !present(j.failed))
          return (
            j.completed != null && (contains(which, j.id) || (kind && contains(j.name.toLowerCase(), words)))
          )
        }
        gone = this.history.filter((j) => present(goes(j)))
        for (const j of gone) {
          if (j.failed && r.arg('del_files') === '1') {
            removeTree(j.storage)
          }
          j.archived = true
        }
        if (r.arg('archive', '1') === '0') {
          this.history = this.history.filter((j) => !contains(gone, j))
        }
        this.changed += 1
        return { status: true }
      }
      if (present(name)) {
        return { status: false, error: 'not implemented' }
      }
      return this.show_history(r)
    }
    if (['addfile', 'addurl'].includes(mode)) {
      return mode === 'addfile' ? this.add_file(r) : this.add_url(r)
    }
    if (['pause', 'resume'].includes(mode)) {
      this.paused = mode === 'pause'
      if (mode === 'resume' && this.full) {
        this.paused = true
      }
      return { status: true }
    }
    if (mode === 'switch') {
      const a = this.queue.filter((j) => j.id === value)[0] ?? null
      const to = r.arg('value2', '0')
      if (!present(a)) {
        return { result: { position: -1, priority: 0 } }
      }
      const rest = this.queue.filter((j) => j !== a)
      const at = /^\d+$/.test(to)
        ? integer(to)
        : (enumerate(rest)
            .filter(([i, j]) => j.id === to)
            .map(([i, j]) => i)[0] ?? 0)
      rest.splice(at, 0, a)
      this.queue = rest
      return { result: { position: rest.indexOf(a), priority: a.priority } }
    }
    if (mode === 'change_cat') {
      hit = this.queue.filter((j) => contains(which, j.id))
      for (const j of hit) {
        j.cat = contains(this.categories, r.arg('value2')) ? r.arg('value2') : '*'
      }
      return { status: present(hit) }
    }
    if (mode === 'retry') {
      var job = this.history.filter((j) => j.id === value && j.failed)[0] ?? null
      if (!present(job)) {
        return { status: false }
      }
      removeItem(this.history, job)
      removeTree(job.storage)
      job.password = r.arg('password') || job.password
      ;[job.left, job.left_queue, job.phase, job.failed, job.storage, job.completed] = [
        job.bytes,
        null,
        null,
        '',
        '',
        null,
      ]
      job.archived = false
      this.place(job)
      return { status: true, nzo_id: job.id }
    }
    if (['fullstatus', 'status'].includes(mode)) {
      return { status: this.show_status(r) }
    }
    if (mode === 'get_cats') {
      return { categories: [...Object.keys(this.categories)] }
    }
    if (mode === 'get_scripts') {
      return { scripts: ['None'] }
    }
    if (mode === 'get_config') {
      return { config: this.show_config(r) }
    }
    if (mode === 'set_config') {
      if (present(this.locked)) {
        return { status: false, error: 'Configuration locked' }
      }
      if (r.arg('section') === 'categories' && name) {
        this.categories[name] = r.arg('dir', this.categories[name] ?? '')
        return { config: { categories: this.show_config(r).categories.filter((c) => c.name === name) } }
      }
      if (r.arg('section') === 'misc' && contains(this.misc, r.arg('keyword'))) {
        this.misc[r.arg('keyword')] = value
        return { config: { misc: { [r.arg('keyword')]: value } } }
      }
      return { status: false, error: 'not implemented' }
    }
    if (mode === 'translate') {
      return { value: this.sentences[value] ?? value }
    }
    if (mode === 'cancel_pp') {
      hit = this.history.filter((j) => contains(which, j.id) && j.completed == null)
      for (const j of hit) {
        ;[j.failed, j.left_queue] = [
          'Post-processing was aborted',
          Math.min(j.left_queue, this.mock.now() - this.gap),
        ]
        this.end(j, this.mock.now(), '_FAILED_')
      }
      return present(hit) ? { status: true, nzo_ids: which } : { status: false, error: 'item does not exist' }
    }
    if (mode === 'warnings') {
      if (name === 'clear') {
        this.warnings = []
        return { status: true }
      }
      return { warnings: this.warnings }
    }
    if (mode === 'get_files') {
      job = this.queue.filter((j) => j.id === value)[0] ?? null
      return {
        files: !present(job)
          ? []
          : [
              {
                status: job.left === 0 ? 'finished' : 'active',
                mbleft: mb(job.left),
                mb: mb(job.bytes),
                age: '1d',
                bytes: `${job.bytes.toFixed(2)}`,
                filename: job.nzb_name + '.part01.rar',
                nzf_id: 'SABnzbd_nzf_' + job.id.slice(-8),
              },
            ],
      }
    }
    if (mode === 'server_stats') {
      const done = this.history.map((j) => j.bytes).reduce((total, item) => total + Number(item), 0)
      return { day: done, week: done, month: done, total: done, servers: {} }
    }
    return { status: false, error: 'not implemented' }
  }
  priority(text) {
    try {
      var n = integer(text)
    } catch (e) {
      n = -100
    }
    return contains(PRIORITIES, n) ? n : 0
  }
  named(name, password = '') {
    // "Name{{secret}}" carries a password. Characters no file system likes are replaced.
    const m = new RegExp('^(?:' + '(.*?)\\{\\{(.*)\\}\\}' + ')$', '').exec(name)
    if (present(m)) {
      ;[name, password] = [m[1], password || m[2]]
    }
    name = name.replace(new RegExp('\\.nzb$', 'gi'), '')
    return [
      trimChars(name.replace(new RegExp('[\\\\/<>?*|":\\x00-\\x1f]', 'g'), '_'), ' .', 's') || 'unknown',
      password,
    ]
  }
  place(job) {
    // Behind everything as urgent, before everything less so.
    const at =
      enumerate(this.queue)
        .filter(([i, j]) => j.priority < job.priority)
        .map(([i, j]) => i)[0] ?? this.queue.length
    this.queue.splice(at, 0, job)
  }
  fresh(r, nzb_name, post, password) {
    const ident =
      'SABnzbd_nzo_' +
      range(8)
        .map((_) => this.luck.choice('abcdefghijklmnopqrstuvwxyz0123456789_'))
        .join('')
    const [name, secret] = this.named(r.arg('nzbname') || nzb_name, r.arg('password') || '')
    const cat = r.arg('cat') || '*'
    const job = new Job(
      ident,
      name,
      nzb_name,
      post,
      contains(this.categories, cat) ? cat : '*',
      this.priority(r.arg('priority')),
      secret || password,
      r.arg('pp') || '-1',
      'None',
      this.mock.now(),
    )
    if (
      post &&
      [...this.queue, ...this.history]
        .filter((j) => !present(j.failed))
        .map((j) => j.post === post)
        .some(Boolean)
    ) {
      if (this.misc.no_dupes === 1) {
        return null
      }
      if (this.misc.no_dupes === 2) {
        ;[job.paused, job.labels] = [true, ['DUPLICATE']]
      }
    }
    this.place(job)
    return job
  }
  add_file(r) {
    const files = r.form()[1]
    const got = (files.name ?? null) || (files.nzbfile ?? null)
    if (!present(got)) {
      return { status: false, error: 'expects one parameter' }
    }
    const [post, words] = this.read(got[1])
    if (!present(post)) {
      return { status: false, nzo_ids: [] }
    }
    const job = this.fresh(
      r,
      paths.basename(got[0]).replace(new RegExp('\\.nzb$', 'gi'), ''),
      post,
      present(words) ? words[0] : '',
    )
    if (present(job)) {
      job.words = words
    }
    return { status: present(job), nzo_ids: present(job) ? [job.id] : [] }
  }
  add_url(r) {
    // It answers at once and fetches afterwards, so a bad address only shows up later, as a failed job.
    const url = r.arg('name', '')
    if (!url.startsWith('http')) {
      return { status: false, nzo_ids: [] }
    }
    const post = this.mock.post_at(url)
    const job = this.fresh(r, present(post) ? post.name : url, post, '')
    if (!present(job)) {
      return { status: true, nzo_ids: [] }
    }
    job.grabbing = this.mock.now() + 1.0
    if (!present(post)) {
      job.failed = 'URL Fetching failed; Server name does not resolve'
      removeItem(this.queue, job)
      job.left_queue = this.mock.now()
      this.history.splice(0, 0, job)
    }
    return { status: true, nzo_ids: [job.id] }
  }
  read(nzb) {
    // Which post an NZB describes: the message ids say so.
    const text = nzb.toString()
    const m = new RegExp('>([0-9a-f]{20})\\.01\\.1@mock\\.example<', '').exec(text)
    const words = Array.from(
      text.matchAll(new RegExp('<meta type="password">([^<]*)</meta>', 'g')),
      (m) => m[1] ?? m[0],
    ).map((w) =>
      w
        .replaceAll('&lt;', '<')
        .replaceAll('&gt;', '>')
        .replaceAll('&quot;', String.fromCharCode(34))
        .replaceAll('&amp;', '&'),
    )
    return [present(m) ? this.mock.post(m[1]) : null, words]
  }
  rate() {
    const job = this.queue.filter((j) => present(this.runs(j)))[0] ?? null
    return present(job) ? job.bytes / (this.seconds * (job.post.trouble === 'slow' ? 30 : 1)) : 0.0
  }
  show_queue(r) {
    const [now, speed] = [this.mock.now(), this.rate()]
    let jobs = [...this.queue]
    if (present(r.arg('search'))) {
      jobs = jobs.filter((j) => contains(j.name.toLowerCase(), r.arg('search').toLowerCase()))
    }
    for (const name of ['cat', 'category']) {
      if (present(r.arg(name))) {
        jobs = jobs.filter((j) => contains(r.arg(name).split(','), j.cat))
      }
    }
    if (present(r.arg('nzo_ids'))) {
      jobs = jobs.filter((j) => contains(r.arg('nzo_ids').split(','), j.id))
    }
    const [start, limit] = [r.number('start'), r.number('limit')]
    const shown = present(limit) ? jobs.slice(start, start + limit) : jobs.slice(start)
    let [slots, before, running] = [[], 0, this.queue.filter((j) => present(this.runs(j)))[0] ?? null]
    for (const j of this.queue) {
      before += j.left
      if (!contains(shown, j)) {
        continue
      }
      const status =
        j.grabbing != null
          ? 'Grabbing'
          : present(j.paused)
            ? 'Paused'
            : j === running
              ? 'Downloading'
              : 'Queued'
      slots.push({
        status,
        index: this.queue.indexOf(j),
        password: j.password,
        avg_age: present(j.post) ? age(now - j.post.posted) : '-',
        time_added: integer(j.added),
        script: j.script,
        direct_unpack: null,
        mb: mb(j.bytes),
        mbleft: mb(j.left),
        mbmissing: j.post && j.post.trouble === 'dead' && j.left < j.bytes ? mb(j.bytes * 0.3) : '0.0',
        size: size(j.bytes),
        sizeleft: size(j.left),
        filename: j.grabbing == null ? j.name : `Trying to fetch NZB from ${j.nzb_name}`,
        labels: j.labels,
        priority: PRIORITIES[j.priority],
        cat: j.cat,
        timeleft: speed && !present(j.paused) ? clock(before / speed) : '0:00:00',
        percentage: present(j.bytes) ? String(integer((100 * (j.bytes - j.left)) / j.bytes + 1e-6)) : '0',
        nzo_id: j.id,
        unpackopts: '3',
      })
    }
    const [total, left] = [
      this.queue.map((j) => j.bytes).reduce((total, item) => total + Number(item), 0),
      this.queue.map((j) => j.left).reduce((total, item) => total + Number(item), 0),
    ]
    const free = present(this.full) ? 0.0 : 431.77
    return {
      version: VERSION,
      paused: this.paused,
      pause_int: '0',
      paused_all: false,
      diskspace1: `${free.toFixed(2)}`,
      diskspace2: `${free.toFixed(2)}`,
      diskspace1_norm: `${free.toFixed(1)} G`,
      diskspace2_norm: `${free.toFixed(1)} G`,
      diskspacetotal1: '931.51',
      diskspacetotal2: '931.51',
      speedlimit: '100',
      speedlimit_abs: '',
      have_warnings: String(this.warnings.length),
      finishaction: null,
      quota: '0 ',
      have_quota: false,
      left_quota: '0 ',
      cache_art: '0',
      cache_size: '0 B',
      kbpersec: `${(speed / 1024).toFixed(2)}`,
      speed: present(speed) ? size(speed).replaceAll('B', '').trim() : '0 ',
      mbleft: mb(left),
      mb: mb(total),
      sizeleft: size(left),
      size: size(total),
      noofslots_total: this.queue.length,
      noofslots: countOf(jobs),
      start,
      limit,
      finish: shown.length,
      status: present(this.paused) ? 'Paused' : present(running) ? 'Downloading' : 'Idle',
      timeleft: present(speed) ? clock(left / speed) : '0:00:00',
      slots,
    }
  }
  show_history(r) {
    const now = this.mock.now()
    if (r.arg('last_history_update') === String(this.changed)) {
      return { history: false }
    }
    let seen = this.history.filter(
      (j) =>
        now >= j.left_queue + this.gap &&
        j.archived === (r.arg('archive') === '1' && !present(r.arg('name'))),
    )
    if (present(r.arg('search'))) {
      seen = seen.filter((j) => contains(j.name.toLowerCase(), r.arg('search').toLowerCase()))
    }
    for (const name of ['cat', 'category']) {
      if (present(r.arg(name))) {
        seen = seen.filter((j) => contains(r.arg(name).split(','), j.cat))
      }
    }
    if (present(r.arg('nzo_ids'))) {
      seen = seen.filter((j) => contains(r.arg('nzo_ids').split(','), j.id))
    }
    if (r.arg('failed_only') === '1') {
      seen = seen.filter((j) => j.phase === 'Failed')
    }
    if (present(r.arg('status'))) {
      seen = seen.filter((j) => contains(r.arg('status').split(','), j.phase))
    }
    const [start, limit] = [r.number('start'), r.number('limit')]
    const shown = present(limit) ? seen.slice(start, start + limit) : seen.slice(start)
    const slots = shown.map((j) => ({
      action_line: j.phase === 'Extracting' ? `Unpacking: ${j.name}` : '',
      duplicate_key: '',
      fail_message: j.phase === 'Failed' ? j.failed : '',
      loaded: j.completed == null,
      size: size(j.bytes),
      category: j.cat,
      pp: 'D',
      retry: present(j.failed && j.completed),
      script: 'None',
      nzb_name: j.nzb_name + '.nzb',
      download_time: integer(j.took),
      storage: j.storage && !(j.failed && j.completed == null) ? this.theirs(j.storage) : '',
      status: j.phase || 'Queued',
      script_line: '',
      completed: integer(j.completed || now),
      time_added: integer(j.added),
      nzo_id: j.id,
      downloaded: integer(j.bytes - j.left),
      report: '',
      password: j.password,
      path: this.theirs(paths.join(this.incomplete, j.name)),
      postproc_time: present(j.completed) ? integer(j.completed - j.left_queue) : 0,
      name: j.name,
      url: j.nzb_name + '.nzb',
      md5sum: present(j.post) ? j.post.id : '',
      archive: j.archived,
      bytes: j.bytes,
      url_info: '',
      stage_log: [
        ...[{ name: 'Source', actions: [j.nzb_name + '.nzb'] }],
        ...(j.completed && j.post
          ? [
              {
                name: 'Unpack',
                actions: [j.failed || `Unpacked ${j.post.files().length} files/folders in 1 second`],
              },
            ]
          : []),
      ],
    }))
    const done = this.history
      .filter((j) => present(j.completed))
      .map((j) => j.bytes)
      .reduce((total, item) => total + Number(item), 0)
    return {
      history: {
        noofslots: countOf(seen),
        ppslots: this.history
          .map((j) => j.completed == null)
          .reduce((total, item) => total + Number(item), 0),
        day_size: size(done),
        week_size: size(done),
        month_size: size(done),
        total_size: size(done),
        last_history_update: this.changed,
        version: VERSION,
        slots,
      },
    }
  }
  show_status(r) {
    const out = this.show_queue(r)
    Object.assign(out, {
      localipv4: '192.0.2.10',
      publicipv4: r.arg('skip_dashboard') === '1' ? null : '198.51.100.10',
      ipv6: null,
      dnslookup: 'OK',
      folders: [],
      pystone: 90000,
      loadavg: '0.42 | 0.40 | 0.38',
      downloaddir: this.theirs(this.incomplete),
      downloaddirspeed: 0,
      completedir: this.theirs(this.complete),
      completedirspeed: 0,
      loglevel: '1',
      logfile: '/config/logs/sabnzbd.log',
      configfn: '/config/sabnzbd.ini',
      windows: false,
      macos: false,
      uptime: '3h',
      color_scheme: 'Auto',
      webdir: '',
      active_lang: 'en',
      power_options: false,
      pp_pause_event: false,
      pid: 1,
      weblogfile: null,
      new_release: false,
      new_rel_url: null,
      warnings: this.warnings,
      servers: [
        {
          servername: 'News One',
          servertotalconn: 20,
          serverssl: 1,
          serveractiveconn: present(this.rate()) ? 20 : 0,
          serveroptional: 0,
          serveractive: true,
          servererror: '',
          serverpriority: 0,
          serverbps: size(this.rate()),
          serverconnections: [],
        },
      ],
    })
    return out
  }
  show_config(r): Record<string, any> {
    const misc = {
      ...this.misc,
      download_dir: this.theirs(this.incomplete),
      complete_dir: this.theirs(this.complete),
      api_key: '*'.repeat(10),
      nzb_key: '*'.repeat(10),
      host: '127.0.0.1',
      port: '8080',
    }
    const cats = enumerate(Object.entries(this.categories)).map(([i, [n, d]]) => ({
      name: n,
      order: i,
      pp: n === '*' ? '3' : '',
      script: n === '*' ? 'None' : 'Default',
      dir: d,
      newzbin: '',
      priority: n === '*' ? 0 : -100,
    }))
    const everything = {
      misc,
      categories: cats,
      sorters: this.sorters,
      servers: [
        {
          name: 'News One',
          displayname: 'News One',
          host: 'news.example',
          port: 563,
          connections: 20,
          ssl: 1,
          enable: 1,
          username: 'someone',
          password: '*'.repeat(10),
          retention: 0,
          priority: 0,
        },
      ],
    }
    const [section, keyword] = [r.arg('section'), r.arg('keyword')]
    if (!present(section)) {
      return everything
    }
    let part = everything[section] ?? {}
    if (present(keyword)) {
      part = isRecord(part) ? { [keyword]: part[keyword] ?? null } : part.filter((x) => x.name === keyword)
    }
    return { [section]: part }
  }
  theirs(path) {
    // The path as it sees it from inside its container.
    const top = paths.join(this.mock.home, 'downloads')
    return this.complete_as && path.startsWith(top)
      ? trimChars(this.complete_as, '/', 'r') + path.slice(top.length)
      : path
  }
  set(change) {
    if (contains(change, 'full')) {
      this.full = present(change.full)
      if (!present(this.full) && this.misc.fulldisk_autoresume) {
        this.paused = false
      }
      if (present(this.full)) {
        this.paused = true
        this.warnings.push({
          type: 'ERROR',
          text: 'Disk full! Forcing Pause',
          time: integer(this.mock.now()),
          origin: 'sabnzbd',
        })
      }
    }
    if (contains(change, 'paused')) {
      this.paused = present(change.paused)
    }
    if (present(change.forget ?? null)) {
      ;[this.queue, this.history] = [[], []]
      this.changed += 1
    }
    for (const k of ['seconds', 'gap']) {
      if (contains(change, k)) {
        this[k] = numeric(change[k])
      }
    }
    for (const k of ['script_fails', 'locked']) {
      if (contains(change, k)) {
        this[k] = ['1', 'true'].includes(String(change[k]).toLowerCase())
      }
    }
    for (const k of ['sorters', 'sentences']) {
      if (contains(change, k)) {
        this[k] = change[k]
      }
    }
    if (contains(change, 'downloads_as')) {
      this.complete_as = change.downloads_as
    }
    for (const k of Object.keys(this.misc)) {
      if (contains(change, k)) {
        this.misc[k] = change[k]
      }
    }
    for (const name of change.remove_categories ?? []) {
      take(this.categories, name)
    }
    for (const [name, folder] of Object.entries(change.categories ?? {})) {
      this.categories[name] = folder
    }
  }
  about() {
    return {
      paused: this.paused,
      full: this.full,
      seconds: this.seconds,
      gap: this.gap,
      folder: this.complete,
      downloads_as: this.complete_as,
      queue: this.queue.map((j) => ({
        id: j.id,
        name: j.name,
        left: integer(j.left),
        bytes: j.bytes,
        paused: j.paused,
        post: present(j.post) ? j.post.id : null,
      })),
      history: this.history.map((j) => ({
        id: j.id,
        name: j.name,
        status: j.phase,
        said: j.failed,
        folder: j.storage,
        post: present(j.post) ? j.post.id : null,
      })),
      settings: this.misc,
    }
  }
}
export function mb(n) {
  return `${(n / MB).toFixed(2)}`
}
export function size(n) {
  for (const unit of ['B', 'KB', 'MB', 'GB', 'TB']) {
    if (n < 1024 || unit === 'TB') {
      return unit !== 'B' ? `${n.toFixed(1)} ${unit}` : `${integer(n)} B`
    }
    n /= 1024
  }
}
export function clock(seconds) {
  const s = integer(seconds)
  return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}
export function age(seconds) {
  return seconds >= 86400
    ? `${integer(Math.floor(seconds / 86400))}d`
    : seconds >= 3600
      ? `${integer(Math.floor(seconds / 3600))}h`
      : `${Math.max(1, integer(Math.floor(seconds / 60)))}m`
}
