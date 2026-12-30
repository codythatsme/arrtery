import * as paths from 'node:path'
import { randomBytes } from 'node:crypto'
import {
  present,
  countOf,
  take,
  methodOf,
  contains,
  compare,
  zip,
  enumerate,
  numeric,
  integer,
  roundTo,
  partition,
  parseUrl,
} from './fixtures.ts'
import { Reply, as_json } from './serve.ts'
import { Client } from './swarm.ts'

// A mock qBittorrent, after https://github.com/qbittorrent/qBittorrent/wiki/WebUI-API-(qBittorrent-5.0), the same page for 4.1, the
// page about API keys, and WebAPI_Changelog.md.
//
// It is 5.2 unless told otherwise (`version`), and its habits change with that:
//
// * Signing in: "Fails." with a 200 before 5.2, a 401 since. Five wrong tries, and an address is locked out for an hour (403).
// * Whoever is not signed in gets a 403 everywhere. A page of another site, going by its Referer, gets a 401.
// * An API key, since 5.2, goes into every request and needs no signing in.
// * What was "paused" is "stopped" since 5.0, in the states and in the names of the questions.
// * What is added answers "Ok." or "Fails." before 5.2, and counts since. The same torrent twice is a failure.
// * `sync/maindata` tells everything once, and then only what is different from the last answer to the same session.
// * A torrent that reaches its limit is stopped, or taken out, whichever its owner has chosen for all of them.
// * What it cannot write puts a torrent into the state "error", where it stays until somebody starts it again.
// * An unfinished file has the name of the finished one, and its size.
export const [USER, PASSWORD, KEY] = [
  'admin',
  'mock-qbittorrent-password',
  'qbt_MockMockMockMockMockMockMoc0',
]
export const APIS = {
  '4.2.5': '2.5.1',
  '4.6.7': '2.9.3',
  '5.0.4': '2.11.4',
  '5.2.0': '2.15.1',
  '5.3.0': '2.17.0',
}
export const POSTS = new Set([
  'add',
  'delete',
  'stop',
  'start',
  'pause',
  'resume',
  'addTags',
  'removeTags',
  'deleteTags',
  'createTags',
  'createCategory',
  'editCategory',
  'filePrio',
  'setShareLimits',
  'recheck',
  'login',
  'logout',
])
export const ADDS = new Set([
  'urls',
  'torrents',
  'savepath',
  'downloadPath',
  'useDownloadPath',
  'category',
  'tags',
  'skip_checking',
  'stopped',
  'paused',
  'stopCondition',
  'contentLayout',
  'rename',
  'ratioLimit',
  'seedingTimeLimit',
  'inactiveSeedingTimeLimit',
  'shareLimitsMode',
  'shareLimitAction',
  'autoTMM',
  'forced',
  'addToTopOfQueue',
])
export function number(version) {
  return [...version.split('.').map((x) => integer(x))]
}
export class Qbittorrent extends Client {
  declare version: string
  declare open: boolean
  declare sessions: Set<any>
  declare told: Record<string, any>
  declare wrong: number
  declare banned: number
  declare categories: Record<string, any>
  declare tags: any[]
  declare prefs: Record<string, any>
  declare temp

  constructor(mock) {
    super(mock, 'qbittorrent')
    this.version = '5.2.0'
    this.open = false
    ;[this.sessions, this.told] = [new Set(), {}]
    ;[this.wrong, this.banned] = [0, 0.0]
    ;[this.categories, this.tags] = [{}, []]
    this.prefs = {
      queueing_enabled: false,
      max_active_downloads: 3,
      max_active_torrents: 5,
      max_active_uploads: 3,
      dont_count_slow_torrents: false,
      max_ratio_enabled: false,
      max_ratio: -1,
      max_seeding_time_enabled: false,
      max_seeding_time: -1,
      max_ratio_act: 0,
      temp_path_enabled: false,
      incomplete_files_ext: false,
      auto_tmm_enabled: false,
      excluded_file_names_enabled: false,
      excluded_file_names: '',
      web_ui_max_auth_fail_count: 5,
      web_ui_ban_duration: 3600,
      dht: true,
      torrent_stop_condition: 'None',
      start_paused_enabled: false,
    }
    this.temp = paths.join(mock.home, 'torrents', 'qbittorrent-temp')
  }
  api() {
    return number(APIS[this.version])
  }
  queued(s) {
    if (!present(this.prefs.queueing_enabled) || (s.forced ?? false)) {
      return false
    }
    let before = [...this.shares]
      .reverse()
      .filter((x) => !present(x.done()) && !present(x.stopped) && !present(x.trouble))
    if (present(this.prefs.dont_count_slow_torrents)) {
      before = before.filter((x) => x === s || x.torrent == null || x.torrent.seeds())
    }
    return contains(before, s) && before.indexOf(s) >= this.prefs.max_active_downloads
  }
  limits(s) {
    let ratio = [null, -2].includes(s.ratio_limit) ? this.prefs.max_ratio : s.ratio_limit
    let minutes = [null, -2].includes(s.time_limit) ? this.prefs.max_seeding_time : s.time_limit
    if ([null, -2].includes(s.ratio_limit) && !present(this.prefs.max_ratio_enabled)) {
      ratio = -1
    }
    if ([null, -2].includes(s.time_limit) && !present(this.prefs.max_seeding_time_enabled)) {
      minutes = -1
    }
    return [ratio >= 0 ? ratio : null, minutes >= 0 ? minutes * 60 : null, s.both]
  }
  over(s) {
    let action = s.action ?? 'Default'
    if (action === 'Default') {
      action = { 1: 'Remove', 3: 'RemoveWithContent' }[this.prefs.max_ratio_act] ?? 'Stop'
    }
    if (action.startsWith('Remove')) {
      return this.remove(s, action === 'RemoveWithContent')
    }
    super.over(s)
  }
  answer(r, refuse) {
    if (!r.path.startsWith('/api/v2/')) {
      return r.path === '/'
        ? new Reply(
            200,
            '<!DOCTYPE html><html><head><title>qBittorrent WebUI</title></head></html>',
            'text/html',
          )
        : null
    }
    const [group, , name] = partition(r.path.slice('/api/v2/'.length), '/')
    for (const h of ['Referer', 'Origin']) {
      if (r.header(h) && parseUrl(r.header(h)).netloc !== r.header('Host')) {
        return new Reply(401, 'Unauthorized')
      }
    }
    const now = this.mock.now()
    if (group === 'auth' && name === 'login') {
      return this.sign_in(r, now, refuse)
    }
    const who = this.who(r, refuse)
    if (who instanceof Reply) {
      return who
    }
    if ((r.method === 'POST') !== contains(POSTS, name) && compare(this.api(), [2, 8, 5]) >= 0) {
      return new Reply(405, 'Method Not Allowed')
    }
    const handler = methodOf(this, `${group}_${name}`)
    if (
      handler == null ||
      (['stop', 'start'].includes(name) && compare(this.api(), [2, 11]) < 0) ||
      (['pause', 'resume'].includes(name) && compare(this.api(), [2, 11]) >= 0)
    ) {
      return new Reply(404, compare(this.api(), [2, 14]) >= 0 ? 'Endpoint does not exist' : 'Not Found')
    }
    const out = handler(r, who)
    return out == null ? new Reply(compare(this.api(), [2, 11, 8]) >= 0 ? 204 : 200, '') : out
  }
  sign_in(r, now, refuse) {
    const fresh = compare(this.api(), [2, 14]) >= 0
    if (now < this.banned) {
      return new Reply(403, 'Your IP address has been banned after too many failed authentication attempts.')
    }
    if (
      !present(this.open) &&
      (refuse || compare([r.arg('username'), r.arg('password')], [USER, PASSWORD]) !== 0)
    ) {
      this.wrong += 1
      if (this.wrong >= this.prefs.web_ui_max_auth_fail_count) {
        ;[this.wrong, this.banned] = [0, now + this.prefs.web_ui_ban_duration]
      }
      return present(fresh) ? new Reply(401, 'Unauthorized') : new Reply(200, 'Fails.')
    }
    this.wrong = 0
    const session = randomBytes(24).toString('base64url')
    this.sessions.add(session)
    const cookie = `${this.cookie()}=${session}; HttpOnly; path=/`
    return new Reply(present(fresh) ? 204 : 200, present(fresh) ? '' : 'Ok.', undefined, [
      ['Set-Cookie', cookie],
    ])
  }
  cookie() {
    return compare(this.api(), [2, 14]) >= 0 ? 'QBT_SID_8080' : 'SID'
  }
  who(r, refuse) {
    // The name of a session, or the answer for somebody who has none.
    const bearer = r.header('Authorization')
    if (bearer.startsWith('Bearer ') && compare(this.api(), [2, 14, 1]) >= 0) {
      if (bearer.slice(7) === KEY && !present(refuse)) {
        return `by key ${randomBytes(4).toString('hex')}`
      }
      return new Reply(compare(this.api(), [2, 17]) >= 0 ? 401 : 403, 'Forbidden')
    }
    if (present(this.open)) {
      return 'open'
    }
    for (const pair of r.header('Cookie').split(';')) {
      const [k, , v] = partition(pair.trim(), '=')
      if (k === this.cookie() && contains(this.sessions, v) && !present(refuse)) {
        return v
      }
    }
    return new Reply(403, 'Forbidden')
  }
  app_version(r, who) {
    return new Reply(200, 'v' + this.version)
  }
  app_webapiVersion(r, who) {
    return new Reply(200, APIS[this.version])
  }
  app_preferences(r, who) {
    return as_json({
      ...this.prefs,
      save_path: this.theirs(this.folder),
      temp_path: this.theirs(this.temp),
      locale: 'en',
    })
  }
  torrents_categories(r, who) {
    return as_json(
      Object.fromEntries(Object.entries(this.categories).map(([n, p]) => [n, { name: n, savePath: p }])),
    )
  }
  torrents_createCategory(r, who) {
    const name = r.arg('category', '')
    if (!present(name) || contains(this.categories, name)) {
      return new Reply(present(name) ? 409 : 400, `Category name is ${present(name) ? 'invalid' : 'empty'}`)
    }
    this.categories[name] = r.arg('savePath', '')
  }
  chosen(r) {
    const wanted = (r.arg('hashes') || r.arg('hash') || '').toLowerCase()
    return this.shares.filter((s) => wanted === 'all' || contains(wanted.split('|'), s.v1))
  }
  torrents_info(r, who) {
    let found = present(r.arg('hashes')) ? this.chosen(r) : this.listed()
    for (const k of ['category', 'tag']) {
      if (r.arg(k) != null) {
        found = found.filter((s) =>
          present(k === 'category' ? s.category === r.arg(k) : contains(s.tags, r.arg(k))),
        )
      }
    }
    return as_json(found.map((s) => ({ ...this.show(s), hash: s.v1 })))
  }
  torrents_files(r, who) {
    const found = this.chosen(r)
    if (!present(found)) {
      return new Reply(404, 'Not Found')
    }
    const s = found[0]
    if (!present(s.torrent)) {
      return as_json([])
    }
    return as_json(
      enumerate(zip(s.torrent.files, s.torrent.sizes)).map(([i, [n, size]]) => ({
        index: i,
        name: n,
        size,
        progress: present(size) ? s.have[i] / size : 1,
        priority: present(s.wanted[i]) ? 1 : 0,
        is_seed: s.done(),
        piece_range: [0, 1],
        availability: present(s.torrent.seeds()) ? 1 : 0,
      })),
    )
  }
  torrents_add(r, who) {
    const [fields, files] = r.form()
    const strange = [...new Set([...fields.map(([k]) => k), ...Object.keys(files)])]
      .filter((k) => k !== 'torrents' && !ADDS.has(k))
      .sort()
    if (present(strange)) {
      return new Reply(400, `not implemented in this mock server: ${strange.join(', ')}`)
    }
    const [body, magnet] = [
      (files.torrents ?? ['', Buffer.from('', 'latin1')])[1],
      (r.arg('urls') || '').trim(),
    ]
    const category = r.arg('category') || ''
    if (r.arg('autoTMM') === 'true' || !present(r.arg('savepath'))) {
      var folder = this.place_for(category)
    } else {
      folder = this.ours(r.arg('savepath'))
    }
    if (!present(folder)) {
      return new Reply(400, `that folder is not in this mock server: ${r.arg('savepath')}`)
    }
    const made = this.add(body, magnet, folder)
    const fresh = compare(this.api(), [2, 14]) >= 0
    if (made == null && !present(magnet)) {
      return new Reply(415, `“${(files.torrents ?? [''])[0]}” is not a valid torrent file.`)
    }
    if (made == null || !present(made[1])) {
      return present(fresh)
        ? as_json({ success_count: 0, pending_count: 0, failure_count: 1, added_torrent_ids: [] }, 409)
        : new Reply(200, 'Fails.')
    }
    const s = made[0]
    if (this.prefs.temp_path_enabled && r.arg('useDownloadPath') !== 'false') {
      s.folder = paths.join(this.temp, paths.basename(folder))
    }
    if (present(category)) {
      this.categories[category] ??= ''
      s.category = category
    }
    if (compare(this.api(), [2, 6, 2]) >= 0) {
      this.tag(s, r.arg('tags') || '')
    }
    const said = r.arg(compare(this.api(), [2, 11]) >= 0 ? 'stopped' : 'paused')
    s.stopped = said != null ? said === 'true' : this.prefs.start_paused_enabled
    if ((r.arg('stopCondition') || this.prefs.torrent_stop_condition) !== 'None') {
      s.stopped = true
    }
    if (compare(this.api(), [2, 8, 1]) >= 0) {
      ;[s.ratio_limit, s.time_limit] = [
        numeric(r.arg('ratioLimit', -2)),
        integer(r.arg('seedingTimeLimit', -2)),
      ]
    }
    if (compare(this.api(), [2, 12]) >= 0) {
      s.action = r.arg('shareLimitAction', 'Default')
    }
    s.both = compare(this.api(), [2, 16, 2]) >= 0 && r.arg('shareLimitsMode') === 'MatchAll'
    return present(fresh)
      ? as_json({ success_count: 1, pending_count: 0, failure_count: 0, added_torrent_ids: [s.v1] })
      : new Reply(200, 'Ok.')
  }
  place_for(category) {
    const path = this.categories[category] ?? ''
    return path.startsWith('/') ? this.ours(path) : paths.join(this.folder, path || category)
  }
  torrents_delete(r, who) {
    for (const s of this.chosen(r)) {
      this.remove(s, r.arg('deleteFiles') === 'true')
    }
  }
  torrents_stop(r, who) {
    for (const s of this.chosen(r)) {
      s.stopped = true
    }
  }
  torrents_start(r, who) {
    for (const s of this.chosen(r)) {
      ;[s.stopped, s.trouble] = [false, '']
    }
  }
  torrents_pause = this.torrents_stop
  torrents_resume = this.torrents_start
  torrents_recheck(r, who) {
    for (const s of this.chosen(r)) {
      if (present(s.torrent)) {
        s.checking = 4.0
        if (present(s.lost)) {
          ;[s.lost, s.have, s.done_at] = [
            false,
            Array.from({ length: Number(s.have.length) }, () => [0.0]).flat(),
            null,
          ]
        }
      }
    }
  }
  tag(s, tags) {
    for (const t of tags.split(',').map((t) => t.trim())) {
      if (t && !contains(s.tags, t)) {
        s.tags.push(t)
      }
      if (t && !contains(this.tags, t)) {
        this.tags.push(t)
      }
    }
  }
  torrents_addTags(r, who) {
    for (const s of this.chosen(r)) {
      this.tag(s, r.arg('tags') || '')
    }
  }
  torrents_removeTags(r, who) {
    const gone = (r.arg('tags') || '')
      .split(',')
      .filter((t) => present(t.trim()))
      .map((t) => t.trim())
    for (const s of this.chosen(r)) {
      s.tags = s.tags.filter((t) => gone && !contains(gone, t))
    }
  }
  torrents_deleteTags(r, who) {
    const gone = (r.arg('tags') || '').split(',').map((t) => t.trim())
    this.tags = Object.keys(this.tags).filter((t) => !contains(gone, t))
    for (const s of this.shares) {
      s.tags = s.tags.filter((t) => !contains(gone, t))
    }
  }
  torrents_filePrio(r, who) {
    const found = this.chosen(r)
    if (!present(found)) {
      return new Reply(404, 'Not Found')
    }
    if (!present(found[0].torrent)) {
      return new Reply(409, "Torrent's metadata has not yet downloaded")
    }
    for (const i of (r.arg('id') || '').split('|')) {
      if (!/^\d+$/.test(i) || integer(i) >= found[0].wanted.length) {
        return new Reply(
          /^\d+$/.test(i) ? 409 : 400,
          !/^\d+$/.test(i) ? 'File IDs must be integers' : 'File ID is not valid',
        )
      }
      found[0].wanted[integer(i)] = r.arg('priority') !== '0'
      if (r.arg('priority') !== '0' && !present(found[0].done())) {
        found[0].done_at = null
      }
    }
  }
  torrents_setShareLimits(r, who) {
    const needs = [
      ...[
        ...['hashes', 'ratioLimit', 'seedingTimeLimit', 'inactiveSeedingTimeLimit'],
        ...Array.from({ length: Number(compare(this.api(), [2, 12]) >= 0) }, () => [
          'shareLimitAction',
        ]).flat(),
      ],
      ...Array.from({ length: Number(compare(this.api(), [2, 15, 3]) >= 0) }, () => [
        'shareLimitsMode',
      ]).flat(),
    ]
    if (needs.map((n) => r.arg(n) == null).some(Boolean)) {
      return new Reply(400, 'Missing required parameters')
    }
    for (const s of this.chosen(r)) {
      ;[s.ratio_limit, s.time_limit, s.action, s.both] = [
        numeric(r.arg('ratioLimit')),
        integer(r.arg('seedingTimeLimit')),
        r.arg('shareLimitAction', 'Default'),
        r.arg('shareLimitsMode') === 'MatchAll',
      ]
    }
  }
  sync_maindata(r, who) {
    const torrents = Object.fromEntries(this.listed().map((s) => [s.v1, this.show(s)]))
    const categories = Object.fromEntries(
      Object.entries(this.categories).map(([n, p]) => [n, { name: n, savePath: p }]),
    )
    const [rid, last] = this.told[who] ?? [0, null]
    const state = {
      connection_status: 'connected',
      dht_nodes: 321,
      dl_info_speed: 0,
      up_info_speed: 0,
      free_space_on_disk: present(this.full) ? 3 * 1048576 : 431 * 10 ** 9,
      queueing: this.prefs.queueing_enabled,
      use_alt_speed_limits: false,
      refresh_interval: 1500,
    }
    this.told[who] = [rid + 1, JSON.parse(JSON.stringify([torrents, categories, this.tags]).toString())]
    if (countOf(this.told) > 50) {
      take(this.told, Object.keys(this.told)[Symbol.iterator]().next().value ?? null)
    }
    if (last == null || r.number('rid') !== rid || rid === 0) {
      return as_json({
        rid: rid + 1,
        full_update: true,
        torrents,
        categories,
        tags: this.tags,
        server_state: state,
      })
    }
    const out: Record<string, any> = {
      rid: rid + 1,
      server_state: state.free_space_on_disk > 10 ** 9 && !present(this.full) ? { dl_info_speed: 0 } : state,
    }
    out.server_state.free_space_on_disk = state.free_space_on_disk
    const changed = Object.fromEntries(
      Object.entries(torrents).map(([h, t]) => [
        h,
        Object.fromEntries(
          Object.entries(t).filter(([k, v]) => !contains(last[0], h) || (last[0][h][k] ?? null) !== v),
        ),
      ]),
    )
    for (const [key, value] of [
      ['torrents', Object.fromEntries(Object.entries(changed).filter(([h, t]) => present(t)))],
      ['torrents_removed', Object.keys(last[0]).filter((h) => !contains(torrents, h))],
      [
        'categories',
        Object.fromEntries(Object.entries(categories).filter(([n, c]) => (last[1][n] ?? null) !== c)),
      ],
      ['categories_removed', Object.keys(last[1]).filter((n) => !contains(categories, n))],
      ['tags', Object.keys(this.tags).filter((t) => !contains(last[2], t))],
      ['tags_removed', last[2].filter((t) => !contains(this.tags, t))],
    ]) {
      if (present(value)) {
        out[key] = value
      }
    }
    return as_json(out)
  }
  state(s) {
    const end = present(s.done()) ? 'UP' : 'DL'
    if (present(s.lost)) {
      return 'missingFiles'
    }
    if (present(s.trouble)) {
      return 'error'
    }
    if (present(s.stopped)) {
      return (compare(this.api(), [2, 11]) >= 0 ? 'stopped' : 'paused') + end
    }
    if (s.checking > 0) {
      return 'checking' + end
    }
    if (s.moving > 0) {
      return 'moving'
    }
    if (s.torrent == null) {
      return 'metaDL'
    }
    if (present(s.done())) {
      return s.v1 < '8' ? 'stalledUP' : 'uploading'
    }
    if (present(this.queued(s))) {
      return 'queuedDL'
    }
    return present(s.torrent.seeds()) ? 'downloading' : 'stalledDL'
  }
  show(s) {
    const wanted = present(s.torrent)
      ? zip(s.torrent.sizes, s.wanted)
          .filter(([n, w]) => present(w))
          .map(([n, w]) => n)
          .reduce((total, item) => total + Number(item), 0)
      : 0
    const have = zip(s.have, s.wanted)
      .filter(([h, w]) => present(w))
      .map(([h, w]) => h)
      .reduce((total, item) => total + Number(item), 0)
    const [ratio, seconds] = this.limits(s)
    const seeds = present(s.torrent) ? s.torrent.seeds() : 0
    const out: Record<string, any> = {
      name: s.name,
      state: this.state(s),
      category: s.category,
      tags: s.tags.join(', '),
      save_path: this.theirs(s.final),
      content_path: present(s.torrent)
        ? this.theirs(paths.join(s.folder, s.torrent.files[0].split('/')[0]))
        : '',
      size: wanted,
      total_size: present(s.torrent) ? s.torrent.size : -1,
      amount_left: integer(wanted - have),
      completed: integer(have),
      progress: present(wanted) ? have / wanted : 0,
      ratio: roundTo(s.ratio(), 4),
      ratio_limit: s.ratio_limit != null ? s.ratio_limit : -2,
      seeding_time_limit: s.time_limit != null ? s.time_limit : -2,
      max_ratio: ratio == null ? -1 : ratio,
      max_seeding_time: seconds == null ? -1 : Math.floor(seconds / 60),
      seeding_time: integer(s.seconds),
      num_seeds: Math.min(seeds, 40),
      num_complete: seeds,
      num_leechs: 0,
      num_incomplete: 2,
      added_on: integer(s.added),
      completion_on: present(s.done_at) ? integer(s.done_at) : -1,
      auto_tmm: false,
      dlspeed: 0,
      upspeed: 0,
      eta: 8640000,
      magnet_uri: 'magnet:?xt=urn:btih:' + s.v1,
      tracker: '',
    }
    if (compare(this.api(), [2, 8, 4]) >= 0) {
      Object.assign(out, {
        infohash_v1: s.v1,
        infohash_v2: present(s.torrent) ? s.torrent.v2 : '',
        download_path: s.folder !== s.final ? this.theirs(s.folder) : '',
      })
    }
    if (compare(this.api(), [2, 8, 1]) < 0) {
      delete out.seeding_time
    }
    if (compare(this.api(), [2, 6, 1]) < 0) {
      delete out.content_path
    }
    if (compare(this.api(), [2, 17]) >= 0) {
      out.error = s.trouble
    }
    return out
  }
  set(change) {
    super.set(change)
    if (contains(change, 'version')) {
      if (!contains(APIS, change.version)) {
        throw new Error(`there are ${Object.keys(APIS).join(', ')}`)
      }
      this.version = change.version
      ;[this.sessions, this.told] = [new Set(), {}]
    }
    if (contains(change, 'open')) {
      this.open = ['1', 'true'].includes(String(change.open).toLowerCase())
    }
    if (['1', 'true'].includes(String(change.signed_out ?? '').toLowerCase()) || this.starting) {
      this.sessions = new Set()
    }
    for (const k of Object.keys(this.prefs)) {
      if (contains(change, k)) {
        this.prefs[k] = change[k]
      }
    }
    for (const [name, folder] of Object.entries(change.categories ?? {})) {
      this.categories[name] = folder
    }
  }
  about() {
    return {
      ...super.about(),
      version: this.version,
      open: this.open,
      settings: this.prefs,
      categories: this.categories,
      tags: this.tags,
    }
  }
}
