# arrtery command map

Use the [CLI guide](cli.md) to sign in and the [generated reference](cli-reference.md) for exact syntax. Each row maps a server operation to one or more ways to complete a task. Prefix each command with `arrtery`.

The [catalogue generator](../ui/cli/generate.ts) compares registered server routes, the [web contract](../ui/app/api/contract.ts) and the CLI. The map includes shared actions, the [event stream](../ui/app/api/client.ts), [poster files](../contract/posters/) and server credits. See also the [HTTP examples](../contract/index.json).

- Uppercase words stand for inputs. Brackets mark optional arguments. A slash between choices means pick one word. Repeat a list option once per item. `ID` refers to the resource in the command. `REF` is an opaque client reference. Supply string IDs unchanged.
- **Review** means the [consent rule](cli.md#preview-and-consent) applies, with any condition stated in the row. `--preview` also works for ordinary settings edits. `--json` and the other [common rules](cli.md#arguments-and-input) apply throughout.
- Default access for app commands is an owner session or full key. **Read** also permits a read-only key. **Session** requires the signed-in owner. **Open** works before sign-in. Public status carries less information.

## Start and sign in

| Operation | Command | Behaviour |
|---|---|---|
| `GET /api/state` | `status` | **Open.** Show target, version, setup, access, dry run and available build details. When signed in, suggest the next setup inspection. |
| `POST /api/setup/owner` | `setup owner NAME --password-fd N` | **Open.** First hour only. Create the owner and save the new session. Handle `taken` and `too_late`. |
| `POST /api/session` | `login NAME --password-fd N` | **Open.** Store the session for this target. Respect login throttling. |
| `DELETE /api/session` | `logout` | **Session.** End this session and clear its pending references. Never treat logout as key revocation. |
| `GET /api/owner` | `owner show` | Read the owner’s name. |
| `PUT /api/owner` | `owner password --password-fd N --new-password-fd M [--end-keys]` | **Session. Review.** Sign out other sessions. Show how many keys remain or will be revoked. |
| `GET /api/keys` | `keys list` | Return IDs, names, access and use dates, never values. |
| `POST /api/keys` | `keys create NAME --access ACCESS --out FILE` | Require `read-only` or `full`. **Review** for full access. `--out-fd N` can replace `--out FILE`. |
| `DELETE /api/keys/{id}` | `keys revoke ID` | **Review.** Apps using the key lose access. |
| `POST /api/setup/step` | `setup step STEP` or `setup finish` | Move to `folders`, `media_server`, `source`, `downloader`, `quality` or `subtitles`. **Review** for `finish`, the only way to send `done`. Imports close permanently. |
| `POST /api/setup/import` | `setup import find`, `read`, `show`, `discard` or `apply` | **Session.** Only during setup. See the five actions below. **Review** for `apply`. |

Use the normal settings and connection commands during setup. `status` shows where the web app will resume. Navigating backward or skipping a step uses `setup step`. Saving a setting never silently finishes setup.

### Import from another app

| Command after `setup import` | Action and result |
|---|---|
| `find APP [--address HOST] [--wait]` | `find` starts discovery. Return a reference and any candidate addresses. |
| `read APP --address URL --secret-fd key=N [--history] [--blocklist] [--wait]` | `read` starts an import preview using the supplied connection. |
| `show REF [--wait]` | `poll` reports `reading`, `ready` or `failed`. Waiting stops at ready or failed. A failed import exits 1. Include roots, omissions, warnings, title IDs, profiles, links and required credentials. |
| `discard REF` or `discard --all` | `discard` forgets one preview or explicitly clears this session’s previews. |
| `apply --input FILE` | `apply` submits one to three choices, one per app. Require `settings dry-run on` first. Return the number of conflicts skipped and consume the previews on success. Dry run stays on. |

`APP` is `sonarr`, `radarr` or `prowlarr`. Both `find` and `read` contact other services and [replace the previous preview](../server/app/imports.blood) for that app in this session. The server’s tickets stay private to the session and expire after an hour. `setup import list` lists local references. `setup import show REF --section titles` supports `--words`, `--missing-only` and `--page N` with 25 rows per page. `--section quality` groups affected IDs by profile and warning. Show how many are outside the selected root, partially present, paused or on hold.

`setup import draft REF… --out FILE` produces an editable choices document. Use `--input -` on `apply` to avoid an intermediate file. The [choice shape](../ui/app/api/contract.ts) uses `ref` in place of `ticket`. Empty `root` skips the library. For example, this selects one TV root and no connections.

```json
{
  "choices": [{
    "ref":"im4", "root":"/media/tv", "local":"/media/tv",
    "tracking":true, "quality":true, "upcoming":true,
    "naming":false, "blocks":[], "history":false, "notifications":[],
    "missing":[], "paused":[], "stop_future":[], "relaxed":[], "links":[]
  }]
}
```

Choose at least one library, connection, notification destination, naming policy or activity history per app. For Sonarr and Radarr, request history and blocked releases when reading the preview, then choose what to apply. `history` includes all folders. `blocks` holds **one-based** positions in the preview for the selected folder. `notifications` holds **zero-based** destination indexes. Imported destinations start paused. Set `retention_days` to the offered period to save it with a verified library folder. Cleanup stays off.

A selected root needs a local path. Each link takes a zero-based `index`. Downloaders also allow `address` and `folder` overrides. Require a new key for `needs_key` or an address override. Supply it separately as `--secret-fd links.0.2.key=3` for choice 0, link index 2. No key in the document. The client sends empty strings for unchanged link fields. Keep only IDs and non-secret choices when resuming. Re-fetch the preview and re-enter connection overrides. Expired references need a fresh read.

Follow the [review rules](../ui/app/features/import-review.ts). Check selected IDs against the chosen root, monitoring and allowed resolutions. Let a caller include a whole profile group by using the IDs from `--section quality` in `relaxed`. The apply preview counts missing releases requested, titles with transferable or skipped tags and titles that will remain paused, with the affected IDs. Confirming accepts those holds. Changes to the root, profiles or exceptions invalidate the review.

## Settings

| Operation | Command | Behaviour |
|---|---|---|
| `GET /api/naming` | `settings naming show` | Film and episode naming choices. |
| `PUT /api/naming` | `settings naming set` | Update naming for new downloads. Existing files keep their paths. |
| `GET /api/cleanup` | `settings cleanup show` | Per-library bin policy, revision, retained videos and scheduled deletions. |
| `PUT /api/cleanup` | `settings cleanup set DIR` | Choose `films` or `tv`. **Review** before enabling moves or permanent deletion, or changing an active deletion period. |
| `GET /api/folders` | `settings folders show` | Both paths, space, counting, unavailable disks, unreadable folders and previous decisions. |
| `PUT /api/folders` | `settings folders set` | `--films PATH`, `--tv PATH`, `--clear ROOT`, `--swap`, `--replaced ROOT` (`anew`) and `--trust-type ROOT` (`sure`). Submit both roots together. **Review** before changing an existing root, accepting a disk or overriding detection. |
| `GET /api/browse` | `settings folders browse [PATH]` | Browse the server’s filesystem, starting at its configured media location. Return parent and children. |
| `POST /api/browse` | `settings folders create PATH NAME…` | Create named subfolders inside the given server path. Existing folders are allowed. |
| `GET /api/quality` | `settings quality show` | Film and TV choices, GB per hour, exclusions and hold counts. |
| `PUT /api/quality` | `settings quality set` | Use the [quality flags](cli-reference.md#settings-quality-set). **Review** for `--resume-scores N`. Require the current sum of film and show score holds. Preserve other holds. |
| `GET /api/languages` | `settings languages show` | Preferred audio, subtitles, accessibility and treatment of existing files. |
| `GET /api/languages/outlook` | `settings languages outlook --subtitle CODE [--foreign BOOL]` | Repeat `--subtitle`. Show missing files, texts, unknowns, quota and estimated time before saving. |
| `PUT /api/languages` | `settings languages set` | Repeat `--subtitle CODE` or use `--no-subtitles`. `--sound CODE` or `--clear-sound`, `--sdh either/rather/never`, `--foreign BOOL` and `--only-new BOOL`. |
| `GET /api/advanced` | `settings advanced show` | Release filters, size cap and automatic replacement. |
| `PUT /api/advanced` | `settings advanced set` | Repeat `--avoid WORD` and `--prefer WORD`. `--clear-avoid`, `--clear-prefer`, `--max-gb-per-hour N` (0.1 through 1000), `--no-limit` or `--auto-replace BOOL`. **Review** when enabling automatic replacement. |
| `GET /api/address` | `settings address show` | Distinguish an explicit address from the observed address. Show whether messages include links. |
| `PUT /api/address` | `settings address set` | Choose `--url URL`, `--auto` or `--no-links`. These select explicit, inferred or omitted links. |
| `GET /api/dry-run` | `settings dry-run show` | Surface `only`, `fixed`, `begins`, `subtitles` and `shut`. |
| `PUT /api/dry-run` | `settings dry-run on` or `settings dry-run off [--only-new]` | **Review** for `off`. Show impending work. `--only-new` skips subtitle backfill. Refuse when locked. |
| `GET /api/backups` | `settings backups show` | List server backups, destination, retention, schedule and last problem. |
| `PUT /api/backups` | `settings backups set` | `--folder PATH` or `--default-folder` and `--keep N` (1–365). **Review** when reducing retention. |
| `POST /api/backups` | `settings backups create` | Make a named server-side snapshot. Return metadata. There is no remote backup download. |
| `GET /api/updates` | `settings updates show [--wait]` | Report installed and available versions, link, check preference, progress, failure and installation instructions. Waiting observes active work until it ends. |
| `PUT /api/updates` | `settings updates set --check-daily BOOL` | Explicitly opt in or out of daily checks. |
| `POST /api/updates` | `settings updates install VERSION [--wait]` | **Session. Review.** Require `can_update`. Wait through restart for this version or a failure. Otherwise surface `how`. |

`ROOT` is `films` or `tv`. An unreadable-folder decision can be revisited through `questions answer bfilms` or `questions answer btv` even when it has left the inbox. For inherited settings, project only writable values. For instance, preserve a default backup folder by sending null when `named` is false.

## Connections

| Operation | Command | Behaviour |
|---|---|---|
| `GET /api/parts` | `connections types [--role ROLE]` and `connections fields PART` | Show available and unavailable parts, reasons, descriptions, credits, sign-in support, choices and field schema. |
| `GET /api/connections` | `connections list [--role ROLE]` and `connections show ID` | Preserve priority order. Separate entered values from discovered suggestions, stored-secret markers, problems, hints and watchlist history. |
| `POST /api/connections/try` | `connections test --part PART [FIELD=VALUE…]` or `connections test --id ID [FIELD=VALUE…]` | Test a new or edited form without saving. A notifier sends a test message unless dry run is on. Return warnings, estimated work, any suggested name and a short-lived test ID on success. |
| `POST /api/connections` | `connections add PART --tested REF` | Save a tested new connection. Return the saved ID. An identical connection may return the existing ID. **Review** for queued work or a watchlist decision as below. |
| `PUT /api/connections/{id}` | `connections set ID --tested REF` | Save the tested edit to that connection. **Review** for removal, a trust change, queued work or a watchlist decision as below. |
| `POST /api/connections/order` | `connections order ID…` | Require every ID of one role exactly once, in desired order. Submit the collection revision. |
| `DELETE /api/connections/{id}` | `connections remove ID` | **Review.** Disconnect and forget credentials. For a catalogue explicitly report that its settings are reset and it stays connected. |
| `POST /api/connections/door` | `connections sign-in PART --url-out FILE` | Hand the private URL to the person. Return a local reference. An explicit `--open` can replace the file handoff at a terminal. |
| `POST /api/connections/door/{ticket}` | `connections poll REF [--wait]` | Poll until passed or expired. Show choices and return non-secret choice IDs. Never pick the first of several. |

Use the live [part definitions](../server/app/connections.blood). Roles are `media_server`, `source`, `downloader`, `requests`, `subtitles`, `notifier` and `catalogue`. Support text, number, switch, choice IDs and secret fields. Each field carries its key, label, help, requirement, options and repeatability. A repeated field uses `address`, `address.2` through `address.9`. Do not hard-code the products.

`test` accepts repeated `--secret-fd FIELD=N`, `--sign-in REF` and `--choice ID`. Translate the selected choice to the address and ticket expected by the server. On edits merge the supplied values into the inspected writable settings, pass the existing ID and leave retained secrets out. `--clear FIELD` removes a non-secret override. `--remove-server N` removes one repeated group. Never copy `found` or a `{"set":true}` marker into the update. Keep a masked address intact only for the same destination. Honour `say_again` after an address or trust change. Reordering repeated servers must preserve the correct credentials by destination.

A successful `test` returns `data.test.id` and `data.test.expires_in_s`. `add` and `set` require that [test result](cli.md#connect-a-service) for the exact form. Allow `--name NAME` and, for watchlists, `--begin usual/all/new/none` at save time. Default to the suggested name for a new connection. Preserve the saved name and omit `begin` on edit unless explicitly supplied.

Surface `list.ask` and `waits` from the test. Require `--begin` when asked. Explain the [policies](api.md#settings), including the extra limits when `begin` is omitted on creation. **Review** additions and edits that release queued work, explicitly select `all` or `usual`, or take up previously skipped items. The server checks the local queue again on save. A preview never contacts a provider. Mark unknown remote counts as unknown.

## Browse and manage titles

| Operation | Command | Behaviour |
|---|---|---|
| `GET /api/overview` | `overview` | **Read.** Counts, daily activity, recent additions and upcoming dates. |
| `GET /api/find` | `search WORDS [--kind KIND] [--wait]` | Search external catalogues. Return identities, local matches and problems. Wait for `looking=false`. |
| `GET /api/find/{kind}/{id}` | `titles lookup KIND KEY:VALUE` | Retrieve one catalogue entry and its seasons. Encode the identity as a single path segment. |
| `GET /api/titles` | `titles list` | **Read.** `--kind`, `--words`, `--tag ID`, `--status`, `--sort name/added/year` and `--after CURSOR`. Include unknown videos, totals and the next cursor. |
| `GET /api/titles/{id}` | `titles show ID [--section SECTION]` | **Read.** Full detail or one of `summary`, `seasons`, `files`, `matches`, `quality`, `languages`, `tags`. Preserve unit, folder, file and track associations. |
| `GET /api/posters/{id}` | `titles poster POSTER --out FILE` | **Read.** Use the poster ID from the returned local image path, including catalogue results without a library ID. Never fetch an arbitrary URL. |
| `POST /api/titles` | `titles add KIND KEY:VALUE… --monitor MODE` | Add by catalogue identity. Support `--season N`, `--early` and a `--resolution RES --size SIZE` override. Return the local title ID. For an [existing title](../server/store/titles.blood), **Review** under the same rules as monitoring and quality changes. |
| `POST /api/titles/{id}/monitor` | `titles monitor ID MODE [--season N] [--unit ID] [--early]` | Monitor all, new, none, a season or a unit. **Review** when stopping wanted items, declining other requests or replacing imported choices. |
| `PUT /api/titles/{id}/quality` | `titles quality ID --resolution RES --size SIZE` or `titles quality ID --inherit` | Replace the override or send null. **Review** when replacing imported restrictions or a hold. |
| `PUT /api/titles/{id}/languages` | `titles languages ID` | Repeat `--subtitle CODE`, choose `--no-subtitles` for an empty list or `--inherit` for null. |
| `PUT /api/titles/{id}/tags` | `titles tags ID` | Replace the set with repeated `--tag ID` and `--create NAME` in one operation, or explicitly `--clear`. Limit 256. |
| `POST /api/titles/{id}/match` | `titles match ID --name NAME` | Choose repeated `--unit ID`, `--ignore` or `--unlisted`. Also accept a batch via `--input FILE`. **Review** permanent ignores and rematches. |
| `POST /api/titles/{id}/not-it` | `titles unmatch ID --folder PATH` | **Review.** Return the folder to recognition and report the new question ID. |
| `DELETE /api/titles/{id}` | `titles remove ID --files keep`, `--files bin --revision N` or `--files delete` | **Review** all three. Keep videos, move them to the bin using the current cleanup revision, or delete them permanently. Check the reported files after any partial failure. |
| `GET /api/tags` | `tags list` | Names, IDs and title counts. |
| `POST /api/tags` | `tags create NAME` | Apply the same case-insensitive uniqueness and length rules. |
| `PUT /api/tags/{id}` | `tags rename ID NAME` | Rename everywhere. |
| `DELETE /api/tags/{id}` | `tags remove ID` | **Review.** Remove assignments, keeping titles and files. |
| `GET /api/recognition` | `recognition show [--wait]` | Scan progress, outstanding catalogue work, recent matches, unclear videos, ambiguous episodes, unexpected folders and blockers. Wait until idle or blocked. |
| `POST /api/recognition` | `recognition pause` or `recognition resume` | Send `stop` or `go`. Resume also scans now. |
| `POST /api/recognition/{id}` | `recognition identify ID KIND KEY:VALUE…` or `recognition ignore ID [--folder]` | Match a catalogue identity or ignore the item. **Review** for ignore, especially the whole folder and future contents. |

`KIND` is `film` or `show`. Use 1–10 identity pairs for one title. Status filters include `missing` and the [unit states](api.md#the-library). A unit is a film or an episode. `MODE` is `all`, `new`, `none`, `season` or `unit`. Require the corresponding selector for the last two. `none` may target just one season or unit. Never combine the selectors. A new title cannot take a unit ID. `some` and `selected` describe results only.

Use the exact `name` from [unresolved videos](../contract/title.unsure.json) for `--unlisted`, including the folder. A video’s current path can be the name for a correction. A batch accepts 1–1000 videos with exactly one of `units`, `never` or `unlisted` per item. Submit it in one request within the [65,536-byte body limit](../server/app/sign_in.blood).

```json
{
  "id": 24,
  "all": [{
    "name": "Kitchen for Strangers/Season 02/Kitchen for Strangers - S02E01 - A Word Before Dinner.mkv",
    "unlisted": true
  }]
}
```

## Downloads and subtitles

| Operation | Command | Behaviour |
|---|---|---|
| `GET /api/downloads` | `downloads list` | **Read.** Active items, speed, estimates, blocked questions, upcoming work and overflow count. Here `next` is a list of upcoming items. |
| `GET /api/blocklist` | `blocklist list [--words WORDS] [--after CURSOR]` | Search blocked releases by title, release, site or reason. |
| `POST /api/blocklist` | `blocklist add UNIT OFFER [--reason REASON]` | Block a release for one title. |
| `DELETE /api/blocklist/{id}` | `blocklist remove ID` | Allow the release and its known aliases again. |
| `GET /api/units/{id}/offers` | `downloads offers UNIT [--wait]` | Show offers, verdicts and reasons. May trigger a search. Wait for `looking=false`. |
| `POST /api/downloads` | `downloads start UNIT --offer OFFER` | **Review.** Taking a particular offer can override the verdict, displace a download or replace an existing file. |
| `POST /api/units/{id}/another` | `downloads another UNIT` | **Review.** Block the known release and seek another. The existing file stays unless cleanup applies after replacement. |
| `DELETE /api/downloads/{id}` | `downloads cancel ID --then next` or `downloads cancel ID --then stop` | **Review.** Block the release and choose whether to try another or stop searching. |
| `GET /api/untracked-downloads` | `downloads untracked` | Show possible matches, suggested search text and whether filing is possible. |
| `POST /api/untracked-downloads/{id}` | `downloads file ID [--unit ID]` or `downloads forget ID` | Repeat unit IDs to resolve ambiguity. Filing copies the download. **Review** for forgetting it, which leaves the source alone. |
| `GET /api/suggestions` | `suggestions list` | Show current and proposed copies, reasons and files affected by cleanup. |
| `POST /api/suggestions/{id}` | `suggestions accept ID` or `suggestions decline ID` | Send `yes` or `no`. **Review** replacement before accepting. |
| `GET /api/units/{id}/subtitles` | `subtitles list UNIT [--language CODE] [--foreign-only] [--wait]` | Show candidates and verdicts. Default to a missing language. May use provider quota. Wait for `looking=false`. |
| `POST /api/units/{id}/subtitles` | `subtitles search UNIT [--language CODE]` or `subtitles take UNIT OFFER --language CODE` | Force a search or choose a specific result. **Review** for `take`. Show any subtitles it replaces. |
| `POST /api/tracks/{id}` | `subtitles reject TRACK` | **Review.** Send `wrong`. Remove only eligible arrtery-managed subtitles and try another. |

`--foreign-only` also applies to `search` and `take` with a language. Map it to `foreign` on the query and `foreign_only` on the write, as handled by the [server](../server/app/subtitles.blood). Pair each offer with the unit, file and language it belongs to. If it expires, show the command to list fresh choices. Never substitute a new offer.

## Requests, people and questions

| Operation | Command | Behaviour |
|---|---|---|
| `GET /api/requests` | `requests list [--state STATE]` or `requests show ID` | Default to `asked`. Accept `approved`, `declined` and `all`. Omit the wire filter for all or a lookup by ID. Show who asked, scope and likely bytes. |
| `POST /api/requests/{id}` | `requests approve ID [--only new/latest] [--resolution RES] [--size SIZE]` or `requests decline ID` | Only narrow a whole-show request. Explain which [other requests](../server/store/watchlist.blood) share the approval or changed scope. A declined request can still be approved. |
| `GET /api/requesters` | `people requesters` | Show IDs, origin, request counts and approval policy. |
| `PUT /api/requesters/{id}` | `people approval ID ask/always` or `people merge ID --into OTHER` | **Review** for `always`, which includes pending requests, and for merging histories, which removes the first entry. A merge accepts IDs from `people list`, `people requesters` and `watching now`. Use `--into` for the owner when involved. |
| `GET /api/questions` | `questions list` or `questions show ID` | Include kind, subject, impact, candidates and the valid answers for this question. |
| `POST /api/questions/{id}` | `questions answer ID CHOICE` | Require one answer valid for the current kind. See below. |

| Kind | Choice after the question ID | Request and consequences |
|---|---|---|
| `downloads`, `files` | `retry` or `removed` | Send `removed=false` to download again. **Review** `removed=true` to accept the loss. |
| `password` | `unlock --password-fd N` | Supply the archive password privately. |
| `episode`, `name` | `match --unit ID` or `ignore` | Repeat `--unit` for several. **Review** for `never=true` and decisions that apply to a whole naming pattern or season. |
| `spoilt` | `continue` or `stop` | Send `go_on=true` or `false`. **Review** before continuing. A global pause only accepts continue. Stop individual titles through monitoring. |
| `unread` | `continue` or `stop` | **Review** before continuing despite possible duplicates. Stop pauses affected downloads. The folder IDs are `bfilms` and `btv`. |

## Watching and system information

| Operation | Command | Behaviour |
|---|---|---|
| `GET /api/now` | `watching now` | **Read.** Current sessions, progress, playback mode, conversions and reasons. Title ID 0 has no library record. |
| `GET /api/plays` | `watching list` | **Read.** `--who ID`, `--title ID`, `--kind KIND`, `--media-server ID`, `--from SECONDS`, `--until SECONDS` and `--after CURSOR`. Map the media server ID to the `server` query. Use Unix time. |
| `GET /api/plays/totals` | `watching totals [--days N] [--who ID]` | **Read.** 1–366 days, default 28. Include days without plays, leading people and titles. |
| `GET /api/people` | `people list` | **Read.** Playback counts and minutes. Person IDs are shared with requesters. |
| `GET /api/history` | `activity list` | **Session.** Search by text, action, source, outcome, title, job, trace or time range. Use `--before` for older events. |
| `GET /api/traces/{id}` | `activity trace ID` | **Session.** Pass a trace ID from Activity to inspect call timings and retries while diagnostics are available. |
| `GET /api/news` | `news [--after CURSOR]` | **Read.** Activity history, newest first. |
| `GET /api/health` | `health [--check]` | **Read.** Connections, storage and backup problems. `--check` exits 1 on trouble and includes the health report. |
| `GET /api/events` | `events [--jsonl] [--count N] [--timeout SECONDS]` | **Read.** Stream changes, playback snapshots and reconnect gaps. No replay guarantee. |

## Beyond the JSON client

- **Theme.** `GET /api/theme` and `PUT /api/theme` share appearance settings. `settings theme show` returns the owner default, known browser IDs and overrides. `settings theme set light/dark/system` changes the default. Add `--browser ID` for a single browser and allow `inherit` to remove its override. The browser toggle writes its own override. Settings shows the current browser’s random ID. It is independent of login cookies.
- **Account and credits.** `status` returns the permitted build details. `licences [--out FILE]` reads the server’s static `/licences.txt`. Connection types expose provider credits and links. The updates command returns the release link. No automatic browsing.
- **Fallback and navigation.** The plain HTML page’s sign-in and health tasks use `login` and `health`. A page, chart, badge, search box, filter or dialog maps to its data and actions above. The CLI can obtain the same information and make the same choices. It need not simulate clicking, scrolling or resizing a window. Development fixtures and the component gallery are outside the product command surface.
- **Review support.** `--preview` on marked operations and ordinary settings edits uses [`POST /api/reviews`](api.md#editing-and-reviewing).

## Local machine

These commands run on the machine where the executable was invoked. They reject `--server`, `--key-file` and `--key-fd`. If a remote `ARRTERY_SERVER` is set, refuse a local maintenance mutation until the caller explicitly selects a local `--home`. Never switch a failed web operation to a local command.

| Command | Behaviour |
|---|---|
| `start` | Start on localhost and at login using the current account. Return the service file and URL when the server responds. Leave existing service settings intact. |
| `serve` | Start in the foreground. Keep `--home`, `--port`, `--address`, `--web`, `--media`, `--only-look` and their [environment settings](install.md#commands). |
| `version` | Show the local executable version and build information without connecting. |
| `completion bash/zsh/fish` | Print a [completion script](cli.md#shell-completion) for that shell. `completion suggest -- WORD…` lists possible next words offline. |
| `check [--home DIR] [--port N] [--alive]` | Inspect the local installation. The alive probe only checks that the configured server responds. |
| `backup [DEST] [--home DIR]` | Make a local copy at a file or directory, even if the server is unavailable. Protect it as credential-bearing data. |
| `restore FILE --home DIR` | Require a stopped instance and explicit destination. **Review** when replacing data. Restoring into an empty destination also serves the [update check](../server/app/installation.blood). |
| `owner reset [--home DIR] [--end-keys]` | **Review.** Local recovery only. Sign out all sessions. Read via `--password-fd N` or send the generated password to a private `--out FILE`. |
| `service install`, `service status`, `service remove` | Keep the [host options](../server/app/service.blood) `--home`, `--port`, `--address`, `--media`, `--only-look`, `--user` on Linux and `--root` for package staging. **Review** install and removal, including what starts at boot. |

Use `--preview` and `--confirm REVIEW` for local reviews against the local target and current plan, without an HTTP call. Keep recovery usable while stopped. The foreground server owns its logs. All finite local operations support the same noninteractive and structured result rules.
