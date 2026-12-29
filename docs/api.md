# HTTP API

The web app and the [arrtery command line](cli.md) share this API. Use the CLI for typed commands, discovery and credential handling. The wire format may change before 1.0.

- Everything is under `/api`. Bodies are JSON. Times are seconds since 1970 (UTC); days are `"2026-12-24"`.
- Sign in with a cookie (`POST /api/session`) or a key (`Authorization: Bearer …`).
- Every request that changes something needs the header `X-Arrtery: 1`. One that a page of another site made is refused.
- A page from elsewhere may not even ask: a request with a cookie that the browser says came from another site, or another port, is a 403.
- An address that is planned and not there yet is a 404 `not_built`.
- Without signing in there are only `GET /api/state`, `POST /api/setup/owner` and `POST /api/session`. Everything else is a 401, whether it exists or not.
- A failure is `{"error": {"code": "snake_case", "said": "words for a person", "field": "optional"}}` with a fitting status: 400 bad input, 401 not signed in (code `signed_out`, which is how the app tells it from a wrong password), 403 not allowed, 404, 409 in the way, 422 refused by a rule, 429 too often (`Retry-After` says for how many seconds), 503 a connection is in trouble.
- `contract/` holds one example of every answer, and `contract/index.json` says which request gets it and what body goes with it. The server's tests prove it writes them; the app's tests prove it reads them. Change them together. The shapes are there and not repeated here.
- `/plain` is a page and no part of this API: sign-in and health in plain HTML, for when the app cannot load.

## Editing and reviewing

All writes require `X-Arrtery: 1`. Sign in with the same session or key for inspection, review and submission. The [operation table](../ui/app/api/operations.ts) specifies the form to read for each conditional write, and the operations that support preview. A reviewed action may also need a revision.

1. **Read the form.** Keep `X-Arrtery-Revision` from the GET response. Send that opaque value as `X-Arrtery-Revision` on both preview and submission when the operation has a form. For example, read `GET /api/connections` before testing, saving, reordering or deleting a connection. A missing or stale revision returns `409 changed`. Re-read the form and reconsider the edit. Never reuse a stamp from another form.
2. **Inspect the impact.** For a previewable operation, `POST /api/reviews` accepts `{operation, target, choice, input}`. Use the exact operation template with no `/api/` prefix. The target is the resource ID as a string or an empty string. Use the `files` choice for title removal, the `then` choice for cancellation and an empty string otherwise. The input is the proposed body or null for a bodyless action.
3. **Decide.** The response contains `changes`, `effects`, `deferred` and `review`. A null review needs no confirmation. Otherwise inspect the effects and pass `review.id` as `X-Arrtery-Review` on the ordinary mutation. The server checks the caller, operation, target, choices and impact again. The receipt is private, single-use and expires in five minutes. `409 review_required` asks for consent. `409 stale_review` requires a new preview.
4. **Verify.** A successful edit returns the current revision where a form remains. Re-read the resource for its resulting state. The UI and CLI both use this protocol. HTTP receipts and the CLI’s local references are different values.

If title removal stops partway through, HTTP 409 `partial` includes `error.details` with the title ID, deleted `videos` (IDs), deleted `subtitles` (relative paths) and the `removed_title` flag. Use the [example](../contract/partial.json) to handle this separately from a refused edit.

For example, the preview for `DELETE /api/titles/14?files=keep` uses the revision from `GET /api/titles/14`.

```json
{"operation":"DELETE titles/:id","target":"14","choice":"keep","input":null}
```

Keep passwords and link credentials out of previews. For a password change, send just `{end_keys}`. For an archive password, send `{"password":true}`. Replace each import link’s `key` with a boolean indicating whether a new credential will be provided. Send the actual secret only on submission. A connection save references its successful test as described under [Settings](#settings).

## Starting out

| | | |
|---|---|---|
| `GET` | `/api/state` | `{version, setup, signed_in, access, dry_run, build}`. `access` is `anonymous`, `read_only`, `full` or `owner`. Pass `?observe=true` to avoid changing the inferred notification address. `dry_run` says whether dry run is on (see `/api/dry-run`), and is null for strangers. Open to anyone, but for `build`: what this arrtery was made from (`commit`, `made`), what it runs on and which libraries it uses, for a report when something is wrong. It is null for strangers and for read-only keys, and its `commit` and `made` are when somebody built it by hand. `setup` is `"owner"`, `"folders"`, `"media_server"`, `"source"`, `"downloader"`, `"quality"`, `"subtitles"` or `"done"`, in that order. |
| `POST` | `/api/setup/owner` | `{name, password}`. Only before there is an owner, and only in the first hour after a start: later it is a 403 `too_late` that says to restart arrtery. Signs in. |
| `POST` | `/api/setup/import` | Signed-in owner during setup. See [Import during setup](#import-during-setup). |
| `POST` | `/api/setup/step` | `{at}`. Remembers how far setup got. `"done"` ends it, and nothing begins it again. |
| `POST` | `/api/session` | `{name, password}`. After a few wrong tries it is a 429 `slow_down`, for a minute at most. |
| `DELETE` | `/api/session` | Signs out. |
| `GET PUT` | `/api/owner` | Who the owner is: `{name}`. `PUT {password, new}` changes the password and signs out everywhere but here; its answer is `{name, keys}`, because API keys stay. With `end_keys: true` they end too. |
| `GET POST` | `/api/keys` | API keys. `POST {name, read_only?}` makes one, and its answer is the only time the key itself is said. `DELETE …/{id}` ends one. One that is `read_only` opens the addresses under [Looking from outside](#looking-from-outside); everything else is a 403 `read_only`. |

## Import during setup

`POST /api/setup/import` accepts one action. The [response example](../contract/import.json) shows a preview with an opaque ticket. A ticket belongs to this signed-in session for one hour. No credentials are returned.

- `find` accepts `app` (sonarr, radarr or prowlarr) and optionally a host in `address`. `read` accepts `app`, an `address` including any base path, and `key`. Set `blocklist: true` on a Sonarr or Radarr read to include blocked releases. Both return `state: reading`.
- `poll` accepts `ticket`. Wait for `ready` or `failed`. `discard` forgets a ticket, or all of this session’s previews when no ticket is provided.
- `apply` requires dry run and a `choices` array with one entry per selected app. Each entry contains `ticket`, `root` (empty to omit the library), `local`, booleans `tracking`, `quality`, `naming` and `upcoming`, title ID arrays `missing`, `paused`, `stop_future` and `relaxed`, a `blocks` array of **one-based** positions in this preview’s full list (empty to skip), and `links` with zero-based `index`, `address`, `key` and `folder` (empty strings for unchanged settings). It returns `state: applied` and `conflicts`, the number of items skipped because of conflicting identities or local choices. Applying consumes the session’s previews.

A ready preview includes `blocks` and a `block_notice` with duplicate and omission counts or a read error. A row contains the preview title ID, release name, download method, site label, reason category and optional Unix time in seconds. Select only rows from the chosen folder. Repeated or out-of-range positions fail the whole request. See [Blocked releases](import.md#blocked-releases) for matching and limits.

A Sonarr or Radarr preview also has `naming`, with `films` or `series` from [file names](file-names.md), a list of `included` components and `notes` about differences. Unavailable choices are null. Other responses have `naming: null`. Send `naming: true` only to accept an available proposal from that ticket. This works with an empty `root`. A different saved choice for that library wins and counts as one conflict. Source formats are never accepted in an apply request.

A ready preview groups `omissions` by `kind` (`title`, `site`, `downloader` or `notification`) and the first blocking `reason`, with a `names` array of display labels for each group. The number of labels is the group count. A missing or unsafe label falls back to a source ID or an unnamed item. Each title reports `tagged` when at least one label will transfer, `skipped_tags` when any labels could not be resolved safely, its assigned `profile_id` and `profile`, and all detected `warnings`. The `profiles` list carries unmatched rule details once per assigned profile ID. Search site links have direct API addresses in priority order. A selected link with `needs_key` requires the site’s own key at apply time. Tag values and rejected connection settings stay out of the response. The app groups titles outside the selected root as the folder choice changes.

Sonarr and Radarr previews include `notifications` with `name`, `service`, `events` (display labels), `origin` (empty when the address needs replacing), `needs_key` and `skipped` labels. Apply with `notifications` set to an array of selected zero-based indices on that app's choice. Omitting the array selects none. The server resolves the original reviewed settings from the ticket. Imported destinations stay paused.

For Sonarr and Radarr, set `history: true` on `read` to request an activity preview and separately on the corresponding `apply` choice to include it. Both default to false. This reads [Sonarr](https://sonarr.tv/docs/api/) or [Radarr](https://radarr.video/docs/api/) v3 `GET /history` sorted by date descending. The limit is 25 pages of 200 records, 8 MiB per page, 15 seconds per request and 60 seconds overall for history. The preview’s `history` is null unless requested. It reports `total`, `ready`, `skipped`, `duplicates` within the preview, `older` beyond the limit, `failures` among eligible rows and `first` and `last` in Unix seconds (zero when empty). A nonempty `message` means history is unavailable. The server accepts only the reviewed snapshot, including events outside the chosen library folder. See [Activity history](import.md#activity-history).

A Sonarr or Radarr preview can include `retention: {days, note}`. A null period has no importable value. On a selected library, send optional `retention_days` matching the preview exactly to save only that number. Both automatic actions stay off on a new library. A local policy wins and counts as a conflict. The server checks the selected local folder. See [removed videos](import.md#removed-videos).

Title details show `monitor: selected` for a show following imported choices, including between seasons. Quality includes an `allowed` list of resolution labels and a `hold` reason, both empty without restrictions. Saving a new quality replaces those rules. The resolution inputs for quality are `sd`, `720p`, `1080p` and `4k`.

## Call timing

In **Activity**, choose **Failed** and expand an operation. Follow **Job** to see what happened to a download, **Title activity** to include other searches and requests, or **Previous attempt** to inspect an earlier failure. **Show new activity** refreshes the list without interrupting an open investigation. An event link such as `/activity?event=46` opens that event directly. The page also accepts `title`, `job`, `trace` and `action` references. Playback has its own **Watch history** page.

`GET /api/traces/{id}` requires a signed-in owner session. Pass the event’s `run:` trace ID as a single URL-encoded path segment. The [response](../contract/trace.json) contains `trace` or null when unavailable. The parent is the operation in Activity. Each call’s position starting at 1 is its span number within the trace. Offsets and durations use the same monotonic clock in milliseconds. HTTP status is null for a transport failure. `cause` is a category, `retry_at` is the earliest retry time reported by the connection (Unix seconds or null), and `previous` identifies a prior failed attempt when known.

This covers search site queries, feeds and release fetches, plus downloader submissions, file listings, removals and failing or recovering polls. Calls show the method, status or failure category and timing. Addresses, headers, query strings, bodies and raw error messages are excluded. An operation may finish without any HTTP calls.

Only the latest 256 completed operations with diagnostics and up to 32 calls per operation are kept in memory. `omitted` counts additional calls. Restarting clears call details. Repeated failures of a downloader poll with the same cause are summarized at most every 15 minutes until recovery. The event history retains the operation, duration, outcome and local references. Requests to Activity never trace themselves.

## Settings

Only a signed-in owner can create, change, test or delete a notifier. The `events` input from `GET /api/parts` supplies the available IDs and labels. Send a nonempty comma-separated list of distinct IDs, for example `{"part":"webhook","settings":{"kind":"other","address":"https://notify.example/messages","events":"request.pending,import.failed"}}`. On creation, omitting `events` uses the [default subscriptions](notifications.md). Set `paused` to `"true"` or explicitly resume with `"false"`. Omit a secret to keep it, or send null to remove an optional secret. Test calls with a saved connection include its `id`.

`request.pending` selects `request.created` with outcome `pending`. Selecting both delivers one event. Matching uses the settings at commit. Settings changes cancel unsent work for that destination. See [Custom HTTP](notifications.md#custom-http) for payloads, headers, templates and retries.

| | | |
|---|---|---|
| `GET PUT` | `/api/theme` | The shared `theme` is `light`, `dark` or `system`. `browsers` lists random browser IDs and overrides. Set the default with `{theme}` or one browser with `{theme, browser}`. Use `inherit` with a browser ID to clear an override. |
| `GET PUT` | `/api/folders` | `{tv, films}`: a path each, or null, and always both. Both answer with what was found in each: writable, free space, how many videos. While `counting`, that number still grows, and `changed` with `folders` says when. `unread` is what is in it and cannot be read, or null: the first of those `folders`, how many (`count`), what that means (`said`), and `go_on`, what the owner answered to the question about them, or null. A folder that cannot be used is a 422 with its `field`, and nothing is changed. The same path again leaves a folder that is away alone; `anew: ["films"]` says that its disk was replaced and what is there now is right, and `sure: ["films"]` that there are films in it, whatever it looks like. Both can change places in one request. What was known of a folder is forgotten when another one takes its place and does not have it, or when it becomes null. |
| `GET PUT` | `/api/dry-run` | Dry run, in which arrtery changes nothing: `{only, fixed, begins, subtitles, shut}`. `PUT {only}`. When it was started that way it is `fixed`, and `PUT {only: false}` a 409 `fixed`. `begins` says, while it is on, all that begins by itself as soon as it may: how much is fetched, how many videos that are here already get subtitles and how long that takes, and that copies are traded. With `subtitles` some of it is subtitles for what is here already, and `PUT {only: false, only_new: true}` leaves those alone (see `/api/languages`). `shut` names the folders that arrtery may look in and not put anything into, or is null. Until it is to do more that is no trouble, so it is said here and nowhere else. While it is on, whatever would change a file, a download or a program is a 409 `dry_run`; what people ask for is kept. |
| `GET` | `/api/browse?path=` | Folders on the server, for picking one. Without a `path` it begins where whoever installed arrtery said (`ARRTERY_MEDIA`), or at the top. Hidden ones, and what systems leave lying around, are left out. |
| `POST` | `/api/browse` | `{path, names: ["films", "tv"]}`: makes these folders inside `path`, and answers what is there then. One that is there already is as good. A 422 with its `field` says why not. |
| `GET` | `/api/parts` | Everything that can be connected, with its settings form. A `choice` has `options` of `{id, label}`: the `id` is what is stored and sent. `not_yet` says why one is of no use with this version. `several` names what one connection may have more than one of, such as `News server`: the settings that are `each` are asked of every one. That of the first is called by its `key`, that of the second `key.2`, and so on up to nine. |
| `GET POST` | `/api/connections` | What is connected. `POST {test, name?, begin?}` uses the private ID from a successful `/api/connections/try`. The tested settings are text, including numbers and `"true"`. Secrets read back as `{"set": true}`, and a password inside an address as `…`, which may be sent back the same way. `found` is what arrtery found out by itself about settings that were left empty, by their keys: what a media server calls your folders. It is there to be shown. A `PUT` with it in `settings` makes it something that somebody typed in, which arrtery never changes. `hints` are sentences about what stops nothing and is worth knowing, such as a setting over there that will get in the way, or files that a downloader left and that cannot be deleted. They are for whoever looks at that connection, and `/api/health` does not have them. Catalogues are there from the start. The same thing twice is the same connection. For a watchlist `begin` says what to do with what is on it already: `all`, `new` (only what is added from now on), `none` (nothing of the owner's own, now or later) or `usual`, which is `all` up to ten titles of the owner's and `new` above that. Left out, it is also `new` when they come to more than about 50 GB, as far as anybody can tell, or when there is a show among them of which some is here. Its `list` reads back `{begin, passed}`: `passed` is how many were passed over. For anything else `list` is null. |
| `PUT DELETE` | `/api/connections/{id}` | `PUT {test, name?, begin?}` uses a test for this exact connection. When testing an edit, a secret left out stays as it was, unless the address now leads to another machine or another certificate is to be trusted: then it is a 400 `say_again`. Where a connection has several of one thing each keeps its own secret, also when they change places. Anything else left out is taken away, except `begin`, which stays as it was. With `begin: "all"` what was passed over is taken up now. A catalogue cannot be deleted; it forgets what was filled in. |
| `POST` | `/api/connections/order` | `{ids}`: which of several of one kind goes first. The list above has them in that order. |
| `POST` | `/api/connections/try` | Send `{part, settings, id?, ticket?}`. The response is `{ok, said, hints, field, list, waits, name, test}`. A successful `test` has `id` and `expires_in_s`. The server keeps the tested form in memory for five minutes, scoped to this caller, target and revision. Saving consumes the test. Test again if the fields change. A failed test has no usable receipt. `field` is the setting that is wrong, when it is one. `list` is `{count, yours, films, episodes, about_bytes, ask}` for a watchlist: how many are on it, how many of them are the owner's, which need no yes, and how much of those is not here yet. With `ask` that is more than somebody expects to be fetched tonight, so ask them for a `begin`. It is null for anything else. `waits` says, for a first downloader, how much begins to come in as soon as it is connected, when that is much. `name` is what a site calls itself, or its address when it does not say: send it along as the `name`, unless somebody typed another. With `id`, a secret left out is the one that connection has. |
| `POST` | `/api/connections/door` | `{part}` → `{url, ticket}` to sign in elsewhere; `POST …/door/{ticket}` → `{passed, settings, choices}`. `choices`, `{name, settings}` each, when there is something to pick, such as which of their servers: send the `address` of one along with the ticket. With multiple choices, `settings` is null until you choose. Supply the selected address and the private `ticket` to `/api/connections/try`. Credentials stay on the server and read back as `{"set":true}`. |
| `GET PUT` | `/api/naming` | [File names](file-names.md) for new arrivals. Send both `films` and `series` as in the [default response](../contract/naming.json). Both take `folder` (title, year, imdb, or tmdb for films and tvdb for shows), `separator` (dash, space or dot) and boolean `resolution`. Films also take boolean `year`. Series take `season` (padded, plain, short, number or none), `prefix` (year, title or none), `multi` (range or repeat) and booleans `specials` and `episode_title`. Missing fields or invalid choices return 400 and save nothing. |
| `GET PUT` | `/api/quality` | `{tv: {resolution, size}, films: {resolution, size}, choices, exclude: {full_disc, remux, three_d}, holds: {shows, films, other}}`. `choices` gives GB an hour for each. `PUT` takes `tv`, `films` and optional `exclude` flags for all titles. To resume titles paused solely for custom format scores, include `resume_scores` equal to the current sum of `holds.shows` and `holds.films`. Zero or omission keeps all pauses. A different positive count returns 409 and saves nothing. Other holds always stay. |
| `GET PUT` | `/api/languages` | `{subtitles: ["en"], sound: null, sdh, foreign, only_new}`. `sdh` is about subtitles that also say what can be heard: `either`, `rather` or `never`. With `foreign` also those only for what is said in another language, where the rest is spoken in one of these. With `only_new` what is here already is left alone until somebody asks. In a `PUT` each of these three may be left out, and stays. |
| `GET` | `/api/languages/outlook?subtitles=en,nl&foreign=` | What it would mean to want these: how many `files` lack one, how many `texts` they lack altogether, since each language of a video is one, how many were not looked into yet (`unseen`), how many may be fetched in a day, and `said`, how long that takes. |
| `GET PUT` | `/api/cleanup` | [Per-library settings](../contract/cleanup.json) and counts of recorded, pending and scheduled videos. Send `{root, path, revision, recycle, purge, days, reviewed}` for one library. Use the current path and revision. `recycle` moves eligible replaced videos, `purge` permanently deletes newly binned videos after 1–3650 whole days. Both start off. Enabling either or changing an active period requires `reviewed: true`, a writable marked disk and dry run off. Any change cancels pending moves and existing deadlines. Reload on 409. |
| `GET PUT` | `/api/advanced` | `{avoid, prefer, most_gb_per_hour, replace_by_itself}` |
| `GET PUT` | `/api/address` | Where links in messages lead: `{address, seen, links}`. `seen` is the address somebody signed in has come by, or null, and it is used unless `PUT {address}` says another. `{address: null}` goes back to that, and `{links: false}` leaves links out. |
| `GET PUT` | `/api/backups` | Copies of everything arrtery knows, one a day. `PUT {folder, keep}`: a folder that is there, or null for arrtery's own, and how many of the daily ones to keep. `named` says whether the owner chose the folder. `backups` are those in it, newest first. A folder that will not do is a 422 with its `field`. |
| `POST` | `/api/backups` | Makes one now, which stays until somebody deletes it. A 422 `no_backup` says why it could not be. There is no way to read one through this API, because it has every key in it. |
| `GET PUT POST` | `/api/updates` | `PUT {tell: true}` has arrtery ask GitHub once a day whether there is a newer version. Until then nobody is asked. `newest` is there only when it is newer than this one. `POST {version}` installs that version and restarts arrtery, where `can_update` is true; elsewhere `how` says what to do. `progress.step` is `downloading` (with `percent`), `checking`, `waiting` (for so many `files` that are being moved) or `restarting`. `failed` is why the last attempt did not work. Only the owner's session can `POST`, no key. |

## The library

| | | |
|---|---|---|
| `GET` | `/api/recognition` | What is in the folders and how much of it is known, counted in videos. During the first scan, `pending_titles` counts initial catalogue lookups ahead of file matching. While those are pending, `left_s` is null. `first` until everything was gone through once; then the front page is about something else. `fresh` is what was recognised last, newest first; `unclear` is what only the owner can say, with the names of its first videos (`files`) and guesses, and `more` how many of those there are beyond these. `episodes` are videos of which nobody can say which episode they are, one entry for each season of a show with how many `videos` it is, the most first: `unsure` in the title has them. `titles` is how many titles need a word from somebody, folders without a name included. `odd` are folders that look as if they held the other kind (`tv`, `films`): nothing in them is looked up or asked about until `PUT /api/folders` changes that or says `sure`. `problem` says why it does not go on, and is there only when nothing does. |
| `POST` | `/api/recognition` | `{do: "stop" \| "go"}`. Stopped, it rests until somebody says go, over any number of restarts, and `problem` says so with the cause `paused`. `go` also looks through the folders now. |
| `POST` | `/api/recognition/{id}` | What an unclear one is: `{kind, ids}`, or `{never: true}` to leave it alone. With `folder: true` nothing else in the same folder is asked about either, now or later. `folder` in an unclear one is the name of that folder, when there are more questions about what is in it. |
| `GET` | `/api/find?words=&kind=` | Films and shows that exist. One we have carries our `id` and its `status`. `looking` while somebody outside is still being asked: `changed` with `find` says when there is more. |
| `GET` | `/api/find/{kind}/{key}:{value}` | One of them, by an id from its `ids`, with its seasons. |
| `GET` | `/api/tags` | `{tags: [{id, name, titles}]}` in name order. The title count includes both films and shows. |
| `POST` | `/api/tags` | Create a tag with `{name}`. Names are trimmed, single-line, unique ignoring case and at most 160 bytes. |
| `PUT DELETE` | `/api/tags/{id}` | `PUT {name}` renames a tag everywhere. Deleting it removes its assignments and leaves titles and files alone. |
| `PUT` | `/api/titles/{id}/tags` | Replace the title’s tags with `{tags: [id], create: [name]}` in one operation. New names reuse matching tags. Send two empty lists to clear the title. Up to 256 entries. |
| `GET` | `/api/titles?kind=&words=&tag=&status=&sort=&after=` | Cards for the grid, 60 at a time. `tag` is a local tag ID. It filters before counting and paging. Unrecognised videos have no tags. `sort` is `name`, `added` or `year`. `status` is one of those below, or `missing` for whatever is asked for and not here yet, however far it is. `total` counts them all, and `here` those of which anything is here. `words` are looked for at the beginning of the words of every name a title has. `after` is the `next` of the page before. `unknown` counts the videos of that kind that have no name yet, and `unnamed` says what those of them are called that the `words` fit. |
| `POST` | `/api/titles` | `{kind, ids, monitor, season?, quality?, early?}` → `{id}`. Asks for it. `monitor` as below, without `unit`; `quality` is `{resolution, size}` when it is to be other than usual. With `early: true` it is looked for at once, though it is not out at home yet. |
| `GET DELETE` | `/api/titles/{id}` | Everything about one, with seasons, units and `tags` as a list of `{id, name}`. A unit that is not `listed` is a video that no list of the episodes has, such as a reunion: it is shown under the season and the name it has on the disk, and never looked for. `unsure` is what only the owner can say about its episodes, together where it hangs together: `{season, said, alike, videos}`. Each of the `videos` has a `name`, what is unclear about it (`said`), what it would be if one had to say (`likely`, empty when nobody could) and what else it `could_be`. Where `alike` is true, what is said of one is true of all of them. `folders` are those in which arrtery found videos and took them for this title, each with its `path` and how many `videos` it is. Where they lie among others, `path` is the first of those that go together there; what arrtery fetched as just this does not count. `DELETE ?files=keep` (default) leaves the files. `?files=bin&revision=N` moves the title’s videos into the library bin under the policy revision returned by `/api/cleanup`. `?files=delete` permanently deletes those videos immediately. Both include scanned videos, leave subtitles and folders alone, and require dry run off. A 409 can follow partial success. Check the disk and retry or keep the remaining files. See [recovery](folders.md#removed-videos). |
| `POST` | `/api/titles/{id}/not-it` | `{path}`, one of its `folders`: that is something else, with all its `videos`. → `{id}` of the unclear one in `/api/recognition` that it is from then on, with whatever else has that name as guesses. When a folder with other shows in it has several seasons of this one, each season is one. arrtery never decides by itself what it is after that, unless somebody writes a number into the name of the folder. The title goes when nothing else is known of it and nobody asked for it. A 409 `gone` when there is no such folder any more. |
| `PUT` | `/api/titles/{id}/quality` | `{own: {resolution, size}}`, or `{own: null}` for the usual again. |
| `POST` | `/api/titles/{id}/monitor` | `{monitor: "all" \| "new" \| "none" \| "season" \| "unit", season?, unit?, early?}`. With `early: true` it is looked for at once, though it is not out yet. `none` with a `unit` or a `season` stops looking for that alone: what is on its way for it is stopped too, and the rest stays wanted. `none` also calls off another copy of what is here. |
| `GET` | `/api/posters/{id}` | An image, about 480 by 720: any type a browser reads. A title we do not have can have one too; its `poster` is an address of this server like any other. |
| `GET` | `/api/units/{id}/offers` | Everything found for it, best first, with a `verdict` and why in words: `best`, `fine`, `no` (nearest first), `here` (the copy we have), `coming` (the one on its way) or `blocked` with the reason in `said`. The nullable `block` field gives the local block ID. One that only has to wait for something better is `fine` and says so. `way` is `Usenet` or `torrent` when both kinds of site are connected, and otherwise null. Asking looks again when the last look is ten minutes old; `looking` and `changed` with `offers:<unit>` as for `find`. |
| `GET` | `/api/blocklist?words=&after=` | [Blocked releases](../contract/blocklist.json) in reverse insertion order. Search title, release, site, origin or reason. Pass `next` as `after` for the next 50. |
| `POST` | `/api/blocklist` | Send `{unit, offer, reason}` for a current offer and a short reason (up to 160 bytes). Blocks this upload for the title across downloaders. An unknown offer returns 409 `gone`. |
| `DELETE` | `/api/blocklist/{id}` | Unblock the release and all its known aliases. A missing block returns 404. Existing retry limits still apply. |
| `POST` | `/api/units/{id}/another` | Not this copy. Arrtery blocks the current upload when it knows the source and looks for the next one. A file stays until the new one is there, and only one that is no less sharp takes its place. 409 `nothing_yet` when there is none, and `unlisted` when no list has it. |
| `POST` | `/api/downloads` | Send `{unit, offer}` to fetch this release. A blocked release returns 409 `blocked` until unblocked. It takes the place of what is on its way for the unit, and of the file that is here once it has come. Of several files only the sharpest that is no sharper than the new one goes. 409 `gone` when arrtery does not remember the offer any more: ask for them again. 422 `no_room` when the disk it would go to cannot take it. When its source cannot hand it over just now it waits, and the title says for what; when it never will, the news say so. |
| `POST` | `/api/titles/{id}/match` | Which episode something is: `{name, units}`, `{name, never: true}` or, for a video in a folder that no list has, `{name, unlisted: true}`, or up to a thousand of these at once as `{all: […]}`, of which all are kept or none. `unsure` in a title has the names, and one with a `/` in it is a video in a folder. Also for a video that was put to an episode already: the `path` of its `file` will do as a name. What the owner says is never looked at again. Each of `likely` and `could_be` has the episode's `label` and `title`, and says whether it is `here`. |

A unit's `file` says where it is (`path`, as arrtery sees it) and what is in it: `tracks`, inside the file or beside it. `pictures` are subtitles that are drawn, and `ours` those that arrtery put there. `lacks` are the subtitles it should have and has not, with why (`said`) and `next_try`. It is empty while nobody has looked into the file.

Each unit reports whether it is `monitored`, even when it already has a file or has yet to air. For a `suspect` unit, `folder_unavailable` distinguishes an inaccessible library folder from a file missing on the last scan. Stopping a season turns off monitoring for its current episodes and keeps existing files.

A title's `monitor` reads back as `all`, `new`, `none`, or `some` when only seasons or episodes were asked for. A copy whose sharpness nobody knows has the resolution `unknown`.

A unit's `status` is one of `unwanted`, `not_out`, `wanted`, `ordered`, `fetching`, `filing`, `here`, `suspect`. With it come `said` (why, in words) and `next_try`. A title's `status` is that of its most pressing unit: `filing`, `fetching`, `ordered`, `suspect`, `wanted`, `here`, `not_out`, `unwanted`, in that order.

## Subtitles

| | | |
|---|---|---|
| `PUT` | `/api/titles/{id}/languages` | `{own: ["en"]}`: subtitles for this title alone, or `{own: null}` for the usual ones again. None at all is `[]`. `languages` in a title says which it has. |
| `GET` | `/api/units/{id}/subtitles?language=` | All there are in one language for the copy that its page shows, best first, with a `verdict` and why, as for `offers`: `here`, `best`, `fine`, `no`. Without a `language` it is the first that is missing. Asking looks again when the last look is ten minutes old; `looking` and `changed` with `subtitles:<unit>` as for `find`. 409 `no_file` when there is no copy yet, and `no_site` when nothing is connected that has subtitles. |
| `POST` | `/api/units/{id}/subtitles` | `{do: "search", language?}`: look now for all that is missing, also for what somebody threw away. `{do: "take", id, language}`: these, whatever their verdict. They take the place of arrtery's own in that language. 409 `gone` when arrtery does not remember them any more. |
| `POST` | `/api/tracks/{id}` | `{do: "wrong"}`: these are taken away, never fetched again for this file, and the next ones are tried. 422 `not_ours` for those that arrtery did not put there, or that somebody has changed since. |

## What is going on

| | | |
|---|---|---|
| `GET` | `/api/downloads` | What is being fetched (`now`, in the order their downloaders get to them), and what is still looked for (`next`, what is due first at the top; episodes of one season of which the same is true are one line, no title has more than three, every title has one, 40 at most, and `more` says how many titles there are beyond these). Each with its reason. `left_s` is how long it will take to come in, and `rate` how many bytes do so in a second; both are null while nothing comes in. `question` is the `id` of one of `/api/questions`, for a download that waits for the owner. |
| `DELETE` | `/api/downloads/{id}` | `?then=next\|stop`. The release stays blocked until unblocked. `stop` gives up what it was for as well, until somebody asks again. |
| `GET` | `/api/untracked-downloads` | Finished downloads nobody ordered here, with the title each is when that is certain. `can_file` says whether it can go into the library as it is. `guess` is what to look for when nobody knows what it is: the name without what is about the copy. |
| `POST` | `/api/untracked-downloads/{id}` | `{do: "file" \| "forget", units?}`. Filing copies it and leaves the download to its owner. With `units` the owner says what it is, whatever its name says. A 422 `unclear` wants them, and a 409 `here` says that there is a copy already. |
| `GET` | `/api/requests?state=asked` | What people asked for, the last to ask first: `asked` (waiting for a yes), `approved`, `declined`, or all of them. The owner is not among them. `part` is `all`, `new`, `season` or `unit`, and `label` names the season or episode. `about_bytes` is about how much room it would take, or null when nobody can tell. `much` says how long a show is, or when a film is out at home, or is null. |
| `POST` | `/api/requests/{id}` | `{do: "approve" \| "decline", resolution?, size?, only?}`. A yes is for everybody who waits for the same. `only` is `new` or `latest`, for a yes to the new episodes or the latest season of a show somebody asked all of. With `resolution` or `size` it is to be other than usual. A no holds for as long as it is the same watchlist item; it can still become a yes. |
| `GET` | `/api/requesters` | People who ask, through what, and how often they did. `PUT …/{id}` `{approve: "always" \| "ask"}`: with `always` nobody is asked about their requests, and those that wait are answered too. `{same_as: <id>}` combines viewing and request histories. The ID in the body stays. The person in the URL is removed. Either ID can come from the people, now or requesters response. If the owner is one of them, keep the owner. |
| `GET` | `/api/now` | Who is watching what. `video` and `sound` are `direct`, `remuxed` (packed anew, nothing is lost) or `converted`, and `why` says why. A title that arrtery does not have has the `id` 0. |
| `GET` | `/api/plays?who=&title=&kind=&server=&from=&until=&after=` | What was watched, the last to begin first, 50 at a time. `who` is a person, `server` a connection, `from` and `until` are times. `watched_ms` is time spent watching, without pauses and what was skipped. `ended` is null while it goes on. Of what only the media server remembers, from before arrtery came, nobody knows how it was played: `percent`, `video` and `sound` are null, and it counts as long as the thing is. |
| `GET` | `/api/people` | Everybody who has watched something, with how many plays and minutes. Their numbers are those of `requesters`: it is one list of people. The owner is 1. |
| `GET` | `/api/plays/totals?days=&who=` | The same added up, for the last so many days: `days`, one for each, also those without a play; `people` and `titles`, most watched first. |
| `GET` | `/api/overview` | For the front page: totals, a daily series (`days`, the last fourteen, by the clocks on the walls here), what is new (`fresh`, newest first, `found` when it was in the folders before arrtery came, and `recent` when it came out in the last two weeks) and what comes out soon (`soon`: `day` is the one where it is shown, and `at` the moment, when that is known). A `label` is "Season 2, episode 5", or a day where a show goes by its days. |
| `GET` | `/api/questions` | What only the owner can say. `kind` is `downloads` or `files` (`count` of them vanished at once, the first are in `files`), `password` (a locked download), `episode` (a finished video that does not say which one it is) `name` (an upload that could be two things), `unread` (`count` folders cannot be read, the first are in `files`, and something that was asked for may be in them) or `spoilt` (`count` copies came and were no good; without a `title` it is about everything together, and nothing more is fetched). `episode` and `name` have `could_be`. `name` is what it is about: a video, an upload, a downloader or a folder. `download` is the download that waits for the answer. One is gone when it is answered, or when nobody waits for it any more. |
| `POST` | `/api/questions/{id}` | `{removed: true \| false}` for the first two (`false` fetches the downloads again), `{password}` for the third, `{go_on: true \| false}` for `spoilt` (`false` stops looking) and for `unread` (`true` fetches it all the same, and so whatever else is asked for until the folders can be read; to `bfilms` and `btv` the other answer may be given at any time, also when nothing is asked any more), and `{units}` or `{never: true}` for the others. An answer about a name counts for all that the same people write that way, and when it was about how a show is counted, for the whole season. |
| `GET` | `/api/suggestions` | Better copies of what is here, with what there is `now`, what there would be `then`, and which copies it would supersede (`goes`). Better is only what is sharper, up to what was chosen, or a repair of the very same copy. |
| `POST` | `/api/suggestions/{id}` | `{do: "yes" \| "no"}`. After a no only something sharper is suggested. |
| `GET` | `/api/history` | Activity for the signed-in owner. Returns `{events, next}` in descending time and ID order. Pass `next` as `before` until null. Choose `limit` from 1 to 200 (default 50). Filter by `since` inclusive, `until` exclusive (Unix seconds), exact `action`, `outcome`, `source`, `title` ID, `job`, `trace` or `id`, and literal text `q`. String filters allow 128 bytes. See [the event example](../contract/history.json). `historical` entries retain their source and time and never send alerts. |
| `GET` | `/api/news?after=` | What happened, newest first. |
| `GET` | `/api/health` | Every connection and root, and its problem if it has one. `backups` says when the last one was made that is whole, and why there is none since. |
| `GET` | `/api/events` | Server-sent events. `changed` with `{what: ["downloads", "title:12"]}`: fetch those again. The words are `downloads`, `requests`, `news`, `overview`, `titles`, `tags`, `blocklist`, `title:<id>`, `offers:<unit>`, `subtitles:<unit>`, `questions`, `untracked_downloads`, `suggestions`, `plays`, `find`, `recognition`, `health`, `connections`, `folders`, `naming`, `quality`, `languages`, `requesters`, `keys`, `backups`, `updates` and `state`. `playing` carries `/api/now`, every few seconds while somebody watches and once more when nobody does. A comment at least every half minute keeps the line open. |

## Looking from outside

For a screen on the wall, or a home that dims the lights when a film begins. Make a read-only key in Settings, or with `POST /api/keys {name, read_only: true}`. It opens these with `GET`, and nothing else:

| | |
|---|---|
| `/api/now` | who is watching what |
| `/api/plays` `/api/people` `/api/overview` | what was watched |
| `/api/titles` `/api/titles/{id}` `/api/posters/{id}` | the library |
| `/api/downloads` `/api/news` | what is on its way, and what happened |
| `/api/health` | whether everything works |
| `/api/events` `/api/state` | |

Where a file or a folder is, it does not hear: a `path` in these answers is only the last name of it, and so is any that is mentioned in a sentence. Only what is said of a folder in the library that cannot be read names it from the top of that library on.

**`/api/now`, `/api/health` and `/api/events` are kept stable from now on**: what is in their answers stays there and means the same. More may be added, so pass over what you do not know.

Asking now and then, every ten seconds or so:

```sh
curl -s -H "Authorization: Bearer $KEY" http://arrtery.example:4747/api/now
```

```yaml
# Home Assistant, configuration.yaml
rest:
  - resource: http://arrtery.example:4747/api/now
    headers:
      Authorization: !secret arrtery_key        # "Bearer arrtery-3-…"
    scan_interval: 10
    binary_sensor:
      - name: Somebody is watching
        value_template: "{{ value_json.playbacks | rejectattr('paused') | list | count > 0 }}"
    sensor:
      - name: On the living room TV
        value_template: >-
          {% set s = value_json.playbacks | selectattr('player', 'search', 'Living room') | list %}
          {{ s[0].title.title if s else 'nothing' }}
```

Hearing of it as it happens. The line stays open, and each `playing` is a whole `/api/now`:

```sh
curl -sN -H "Authorization: Bearer $KEY" http://arrtery.example:4747/api/events
```

```
event: playing
data: {"playbacks": [{"id": "s-91", "who": {"id": 2, "name": "Sam"}, "title": {…}, "paused": false, "player": "Living room (Apple TV)", …}]}
```

When the line breaks, open it again and ask `/api/now` once: what happened in between is not repeated. A playback keeps its `id` through pauses, another device, and restarts of arrtery and of the media server.
