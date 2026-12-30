import { randomBytes } from 'node:crypto'
import {
  isRecord,
  present,
  orElse,
  methodOf,
  contains,
  compare,
  range,
  zip,
  numeric,
  integer,
  roundTo,
  trimChars,
} from './fixtures.ts'
import { Reply, as_json } from './serve.ts'
import { Client } from './swarm.ts'

// A mock Transmission, after docs/rpc-spec.md of Transmission 4.1 and of 4.0.6.
//
// It is 4.1 unless told otherwise (`version`). That one takes both ways of asking: JSON-RPC 2.0 with names such as `torrent_get`
// and `download_dir`, and the older way with `torrent-get`, `downloadDir` and `download-dir` side by side. Older ones know
// only the older way. Its habits:
//
// * Whoever comes without the right X-Transmission-Session-Id gets a 409 with it, and asks again. 4.1 says there how old it is.
// * A question it cannot answer is a 200 all the same, and what went wrong is in it.
// * An empty list of files means all of them.
// * The same torrent twice is a success, and says that it was there.
// * Labels are there since 3.00, and can be given together with a torrent since 4.0.
// * It stops at a ratio, or when nobody has asked for anything for so long. It knows no limit of days.
export const [USER, PASSWORD] = ['transmission', 'mock-transmission-password']
export const VERSIONS = { '2.94': 15, '3.00': 16, '4.0.6': 17, '4.1.0': 18 }
export const CAMEL = new Set([
  'hash_string',
  'download_dir',
  'percent_done',
  'left_until_done',
  'size_when_done',
  'have_valid',
  'total_size',
  'error_string',
  'upload_ratio',
  'seconds_seeding',
  'is_finished',
  'is_stalled',
  'metadata_percent_complete',
  'peers_connected',
  'peers_sending_to_us',
  'file_stats',
  'bytes_completed',
  'seed_ratio_limit',
  'seed_ratio_mode',
  'seed_idle_limit',
  'seed_idle_mode',
  'added_date',
  'done_date',
  'queue_position',
  'uploaded_ever',
  'seed_ratio_limited',
])
export const SESSION = new Set([
  'version',
  'rpc_version',
  'rpc_version_semver',
  'rpc_version_minimum',
  'download_dir',
  'incomplete_dir',
  'incomplete_dir_enabled',
  'download_queue_enabled',
  'download_queue_size',
  'queue_stalled_enabled',
  'queue_stalled_minutes',
  'rename_partial_files',
  'start_added_torrents',
  'seed_ratio_limit',
  'seed_ratio_limited',
  'idle_seeding_limit',
  'idle_seeding_limit_enabled',
])
export function camel(name) {
  return name.replace(new RegExp('_(\\w)', 'g'), (...m) => m[1].toUpperCase())
}
export class Wrong extends Error {}
export class Transmission extends Client {
  declare version: string
  declare open: boolean
  declare session
  declare prefs: Record<string, any>
  declare numbers: number

  constructor(mock) {
    super(mock, 'transmission')
    ;[this.version, this.open, this.session] = ['4.1.0', false, randomBytes(24).toString('base64url')]
    this.prefs = {
      incomplete_dir_enabled: false,
      download_queue_enabled: true,
      download_queue_size: 5,
      queue_stalled_enabled: true,
      queue_stalled_minutes: 30,
      rename_partial_files: true,
      start_added_torrents: true,
      seed_ratio_limit: 2.0,
      seed_ratio_limited: false,
      idle_seeding_limit: 30,
      idle_seeding_limit_enabled: false,
    }
    this.numbers = 0
  }
  rpc() {
    return VERSIONS[this.version]
  }
  queued(s) {
    if (!present(this.prefs.download_queue_enabled)) {
      return false
    }
    const before = [...this.shares]
      .reverse()
      .filter((x) => !present(x.done()) && !present(x.stopped) && !present(x.trouble))
    return contains(before, s) && before.indexOf(s) >= this.prefs.download_queue_size
  }
  limits(s) {
    const mode = s.ratio_mode ?? 0
    if (mode === 1) {
      return [s.ratio_limit, null, false]
    }
    return [mode === 0 && this.prefs.seed_ratio_limited ? this.prefs.seed_ratio_limit : null, null, false]
  }
  over(s) {
    s.finished_by_itself = true
    super.over(s)
  }
  disk_full(s) {
    ;[s.trouble, s.stopped] = ['No space left on device (28)', true]
  }
  answer(r, refuse) {
    const path = r.path.startsWith('/transmission/') ? r.path.slice('/transmission'.length) : r.path
    if (trimChars(path, '/', 'r') !== '/rpc') {
      return path.startsWith('/web')
        ? new Reply(
            200,
            '<!DOCTYPE html><html><head><title>Transmission Web Interface</title></head></html>',
            'text/html',
          )
        : null
    }
    if (
      refuse ||
      (!present(this.open) &&
        r.header('Authorization') !==
          'Basic ' + Buffer.from(Buffer.from(`${USER}:${PASSWORD}`).toString('base64')).toString())
    ) {
      return new Reply(401, '<h1>401: Unauthorized</h1>', 'text/html', [
        ['WWW-Authenticate', 'Basic realm="Transmission"'],
      ])
    }
    if (r.header('X-Transmission-Session-Id') !== this.session) {
      return new Reply(409, '<h1>409: Conflict</h1>', 'text/html', [
        ...[['X-Transmission-Session-Id', this.session]],
        ...(this.rpc() >= 18 ? [['X-Transmission-Rpc-Version', '6.0.0']] : []),
      ] as [string, string][])
    }
    const ask = r.json()
    if (!isRecord(ask)) {
      return as_json({ result: 'no JSON' })
    }
    const fresh = contains(ask, 'jsonrpc')
    const method = String(ask.method ?? '')
    let given = orElse(ask[present(fresh) ? 'params' : 'arguments'] ?? null, {})
    if (
      (fresh && this.rpc() < 18) ||
      (fresh && contains(method, '-')) ||
      (!present(fresh) && contains(method, '_'))
    ) {
      return as_json(
        !present(fresh) || this.rpc() < 18
          ? { arguments: {}, result: 'method name not recognized' }
          : { jsonrpc: '2.0', id: ask.id ?? null, error: { code: -32601, message: 'Method not found' } },
      )
    }
    given = Object.fromEntries(Object.entries(given).map(([k, v]) => [this.plain(k), v]))
    if (contains(given, 'fields')) {
      given.fields = given.fields.map((f) => this.plain(f))
    }
    try {
      const handler = methodOf(this, 'do_' + method.replaceAll('-', '_'))
      if (handler == null) {
        throw new Wrong('method name not recognized')
      }
      var out = this.spell(
        orElse(handler(given), {}),
        fresh,
        method.startsWith('session') || method.startsWith('free'),
      )
    } catch (e) {
      return as_json(
        present(fresh)
          ? { jsonrpc: '2.0', id: ask.id ?? null, error: { code: -32602, message: String(e) } }
          : { arguments: {}, result: String(e) },
      )
    }
    return as_json(
      present(fresh)
        ? { jsonrpc: '2.0', id: ask.id ?? null, result: out }
        : { arguments: out, result: 'success', ...(contains(ask, 'tag') ? { tag: ask.tag } : {}) },
    )
  }
  plain(name) {
    return name.replace(new RegExp('([A-Z])', 'g'), (...m) => '_' + m[1].toLowerCase()).replaceAll('-', '_')
  }
  spell(x, fresh, session = false) {
    // Names the way whoever asked spells them.
    if (present(fresh)) {
      return x
    }
    if (Array.isArray(x)) {
      return x.map((i) => this.spell(i, fresh, session))
    }
    if (!isRecord(x)) {
      return x
    }
    return Object.fromEntries(
      Object.entries(x).map(([k, v]) => [
        session || ['torrent_added', 'torrent_duplicate'].includes(k)
          ? k.replaceAll('_', '-')
          : contains(CAMEL, k)
            ? camel(k)
            : k,
        this.spell(v, fresh, session),
      ]),
    )
  }
  chosen(given) {
    let ids = given.ids ?? null
    if (ids == null) {
      return [...this.listed()]
    }
    ids = (Array.isArray(ids) ? ids : [ids]).map((i) => String(i).toLowerCase())
    return this.shares.filter((s) => contains(ids, s.v1) || contains(ids, String(s.number)))
  }
  do_session_get(given) {
    const all: Record<string, any> = {
      ...this.prefs,
      version: this.version + ' (0123456789)',
      rpc_version: this.rpc(),
      rpc_version_minimum: 14,
      download_dir: this.theirs(this.folder),
      incomplete_dir: this.theirs(this.folder) + '/.incomplete',
    }
    if (this.rpc() >= 17) {
      all.rpc_version_semver = this.rpc() >= 18 ? '6.0.0' : '5.3.0'
    }
    return Object.fromEntries(
      Object.entries(all).filter(([k, v]) => !present(given.fields ?? null) || contains(given.fields, k)),
    )
  }
  do_free_space(given) {
    const inside = this.ours(given.path ?? '')
    return {
      path: given.path ?? null,
      size_bytes: !present(inside) ? -1 : present(this.full) ? 3 * 1048576 : 431 * 10 ** 9,
      total_size: 931 * 10 ** 9,
    }
  }
  do_torrent_get(given) {
    if (!present(given.fields ?? null)) {
      throw new Wrong('no fields specified')
    }
    return {
      torrents: this.chosen(given).map((s) =>
        Object.fromEntries(Object.entries(this.show(s)).filter(([k, v]) => contains(given.fields, k))),
      ),
    }
  }
  do_torrent_add(given) {
    const strange = [
      ...new Set(Object.keys(given)).difference(
        new Set([
          'download_dir',
          'filename',
          'metainfo',
          'paused',
          'labels',
          'files_wanted',
          'files_unwanted',
          'peer_limit',
          'bandwidth_priority',
        ]),
      ),
    ].sort(compare)
    if (present(strange)) {
      throw new Wrong('not implemented in this mock server: ' + strange.join(', '))
    }
    const folder = this.ours((given.download_dir ?? null) || this.theirs(this.folder))
    if (!present(folder)) {
      throw new Wrong('download directory path is not absolute')
    }
    const made = this.add(
      present(given.metainfo ?? null) ? Buffer.from(given.metainfo, 'base64') : Buffer.from('', 'latin1'),
      given.filename ?? '',
      folder,
    )
    if (made == null) {
      throw new Wrong('invalid or corrupt torrent file')
    }
    const [s, fresh] = made
    if (present(fresh)) {
      this.numbers += 1
      ;[s.number, s.stopped] = [this.numbers, present(given.paused ?? null)]
      if (this.rpc() >= 17) {
        s.tags = [...orElse(given.labels ?? null, [])]
      }
      if (present(this.prefs.incomplete_dir_enabled)) {
        s.folder = this.folder + '/.incomplete/' + s.v1.slice(0, 8)
      }
    }
    return {
      [present(fresh) ? 'torrent_added' : 'torrent_duplicate']: {
        id: s.number,
        name: s.name,
        hash_string: s.v1,
      },
    }
  }
  do_torrent_set(given) {
    for (const s of this.chosen(given)) {
      for (const [k, on] of [
        ['files_wanted', true],
        ['files_unwanted', false],
      ] as const) {
        if (contains(given, k) && s.torrent) {
          for (const i of given[k].length ? given[k] : range(s.wanted.length)) {
            s.wanted[i] = on
          }
          if (!present(s.done())) {
            s.done_at = null
          }
        }
      }
      if (contains(given, 'labels')) {
        if (this.rpc() < 16) {
          throw new Wrong('no such field')
        }
        if (given.labels.map((x) => contains(x, ',') || !present(x)).some(Boolean)) {
          throw new Wrong('labels cannot contain comma (,) character')
        }
        s.tags = [...given.labels]
      }
      if (contains(given, 'seed_ratio_limit')) {
        s.ratio_limit = numeric(given.seed_ratio_limit)
      }
      if (contains(given, 'seed_ratio_mode')) {
        s.ratio_mode = integer(given.seed_ratio_mode)
      }
    }
  }
  do_torrent_remove(given) {
    for (const s of this.chosen(given)) {
      this.remove(s, present(given.delete_local_data ?? null))
    }
  }
  do_torrent_start(given) {
    for (const s of this.chosen(given)) {
      ;[s.stopped, s.trouble, s.finished_by_itself] = [false, '', false]
      if (present(s.lost)) {
        s.stopped = true
      }
    }
  }
  do_torrent_start_now = this.do_torrent_start
  do_torrent_stop(given) {
    for (const s of this.chosen(given)) {
      s.stopped = true
    }
  }
  do_torrent_verify(given) {
    for (const s of this.chosen(given)) {
      s.checking = 4.0
    }
  }
  show(s) {
    const [t, wanted] = [
      s.torrent,
      present(s.torrent)
        ? zip(s.torrent.sizes, s.wanted)
            .filter(([n, w]) => present(w))
            .map(([n, w]) => n)
            .reduce((total, item) => total + Number(item), 0)
        : 0,
    ]
    const left = present(t) ? integer(s.left()) : 0
    const busy = t && !present(s.stopped) && !present(s.done()) && !present(this.queued(s)) && t.seeds()
    const status =
      s.checking > 0 ? 2 : s.stopped || s.lost ? 0 : present(s.done()) ? 6 : present(this.queued(s)) ? 3 : 4
    const out: Record<string, any> = {
      id: s.number,
      hash_string: s.v1,
      name: s.name,
      status,
      download_dir: this.theirs(s.final),
      total_size: present(t) ? t.size : 0,
      size_when_done: wanted,
      left_until_done: left,
      have_valid: integer(s.have.reduce((total, item) => total + Number(item), 0)),
      percent_done: present(wanted) ? (wanted - left) / wanted : 0,
      metadata_percent_complete: present(t) ? 1 : 0,
      error: s.trouble || s.lost ? 3 : 0,
      error_string:
        s.trouble ||
        (present(s.lost)
          ? 'No data found! Ensure your drives are connected or use "Set Location". To re-download, remove the torrent and re-add it.'
          : ''),
      upload_ratio: roundTo(s.ratio(), 4),
      seconds_seeding: integer(s.seconds),
      is_finished: present(s.finished_by_itself ?? false),
      is_stalled: false,
      peers_connected: present(t) ? Math.min(t.seeds(), 40) : 0,
      peers_sending_to_us: present(busy) ? 3 : 0,
      webseeds_sending_to_us: 0,
      seed_ratio_limit: s.ratio_limit || 0,
      seed_ratio_mode: s.ratio_mode ?? 0,
      added_date: integer(s.added),
      done_date: integer(s.done_at || 0),
      files: present(t)
        ? zip(t.files, t.sizes, s.have).map(([n, size, h]) => ({
            name: n,
            length: size,
            bytes_completed: integer(h),
          }))
        : [],
      file_stats: zip(s.wanted, s.have).map(([w, h]) => ({
        wanted: w,
        bytes_completed: integer(h),
        priority: 0,
      })),
    }
    if (this.rpc() >= 16) {
      out.labels = s.tags
    }
    return out
  }
  set(change) {
    super.set(change)
    if (contains(change, 'version')) {
      if (!contains(VERSIONS, change.version)) {
        throw new Error(`there are ${Object.keys(VERSIONS).join(', ')}`)
      }
      ;[this.version, this.session] = [change.version, randomBytes(24).toString('base64url')]
    }
    if (contains(change, 'open')) {
      this.open = ['1', 'true'].includes(String(change.open).toLowerCase())
    }
    if (['1', 'true'].includes(String(change.signed_out ?? '').toLowerCase())) {
      this.session = randomBytes(24).toString('base64url')
    }
    for (const k of Object.keys(this.prefs)) {
      if (contains(change, k)) {
        this.prefs[k] = change[k]
      }
    }
  }
  about() {
    return { ...super.about(), version: this.version, open: this.open, settings: this.prefs }
  }
}
