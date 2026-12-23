# Architecture

arrtery is one server process and one app. The server is a small core that knows about titles, wants, orders, files and plays, surrounded by extensions that know about the outside world. The words are defined in the [glossary](../GLOSSARY.md); decisions that are hard to undo are in [adr/](adr/).

```
 browser / Mac app (Rune)
        │  JSON + server-sent events            docs/api.md
┌───────┴───────────────────────────────────────────────────┐
│ app      wiring, HTTP, sign-in, tasks, extension registry  │
│ ┌───────────────────────────────────────────────────────┐ │
│ │ core   titles · wants · deciding · orders · filing ·   │ │
│ │        plays · news          (no I/O, no protocols)    │ │
│ └───────────┬───────────────────────────────┬───────────┘ │
│             │ Store, Disk                    │ arrtery     │
│ native  SQLite, libcurl, disk calls   extensions           │
│                                        newznab · sabnzbd · │
│                                        plex · jellyfin · … │
└────────────────────────────────────────────────────────────┘
```

## Packages (`server/`)

| Package | Knows | May use |
|---|---|---|
| `arrtery` | The public interface. The only package an extension imports. | nothing |
| `parse` | Release names. Pure text in, facts out. | nothing |
| `core` | Titles, wants, deciding, orders, filing, plays. Rules are pure functions; effects go through services. | `arrtery`, `parse` |
| `native` | SQLite and libcurl through C. Gives `Db` and `arrtery.Web`. | C |
| `store` | The schema, migrations and every SQL statement. | `core`, `native` |
| `trial` | The laws each kind of part must keep, as shared tests. | `arrtery` |
| `extensions/*` | One outside service each. | `arrtery` |
| `app` | Wiring. The one package that names extensions. | all |

Dependencies point down the table's "may use" column and nowhere else. `./dev check` enforces it.

`tools/` holds programs for us, not for people who run arrtery. `tools/replay` runs a private collection of real release names through `parse` and prints totals. It never runs in CI.

## Rules that hold everywhere

1. **Store facts, derive status.** Wants, orders, files, tracks and plays are facts. "Downloading" or "missing" is a question asked of them, in one function (`core.status`), and never a column.
2. **Written down before asked.** An order is saved, then the grabber is told. The order's id travels inside the grabber's own job, so a crash between the two is repaired by looking.
3. **Not seen is not gone.** A file that cannot be seen is suspect. If a root is away, or many files vanish at once, nothing is deleted, nothing is downloaded again, and the owner is told.
4. **Trouble on our side never counts against a post.** `Fault` is about the post. `Snag` is about us.
5. **The core keeps the queue.** A grabber is given a few orders at a time, most urgent first.
6. **Sure, or ask.** A release name that could mean two things is never grabbed. The owner is asked once and the answer is kept.
7. **Nothing waits without a reason.** Anything not moving can say why, in words a person understands.
8. **Every outside call ends.** Timeouts everywhere, and none of them on an HTTP worker.
9. **Secrets go in and do not come out.** The API never returns one; logs and `said` text never carry one.
10. **Protocol words stay outside.** `core` and `arrtery` contain no `usenet`, `nzb`, `torrent`, `plex` or `sabnzbd`. `./dev check` greps for them.

## How a want becomes something to watch

```
Want ──approved──▶ wanted Units ──seek──▶ Offers ──decide──▶ Order ──put──▶ Job
                        ▲                                      │             │
                        │  Fault: set the post aside, try next │             ▼
                        └──────────────────────────────────────┘          Files
                                                                             │ file
      Play ◀── Media Server ◀── "changed" ◀── File at a Place ◀──────────────┘
```

- **Seek** runs for wanted units: at once when something is asked for or airs, then with growing gaps (minutes, hours, a day, a week). It never stops by itself and always shows when it will next try.
- **Newest** polls each source once for everybody and matches what is new against wanted units.
- **Decide** is pure: offers, wants, history in; a ranked list with a reason for every rejection out. The same list is shown to the owner on "choose for me / let me choose".
- **Tend** is one loop per grabber: look, reconcile, take finished files, put the next orders.
- **File** checks what arrived (does it play for about the right time, does it hold what the order was for), places it, and only then lets the job go. Copy, check, rename: a half-copied file is never visible under its final name.

## What decides between offers

In order: is it certainly the unit; is the look allowed; is the size within the choice for its running time; is the post not set aside; then, best first: exact look, how likely it is to be complete (age, source's own hint, how its neighbours did), closeness to the wanted size, repack over original, source preference. No scores for people to tune.

Neighbour memory: outcomes are kept per title and season. After two failures in a row from the same uploader group in a season, others go first. Nothing is ever banned by name; only the exact post is set aside.

## Look and Size

| | Small | Standard | Best |
|---|---|---|---|
| 720p | 0.7 GB/h | 1.3 GB/h | 2.5 GB/h |
| 1080p | 1.3 GB/h | 3 GB/h | 14 GB/h |
| 4K | 5 GB/h | 9 GB/h | 28 GB/h |

These are targets. A copy may be a third under to a half over; Best has no upper limit. The numbers live in one table in `core` and are shown to people as "about N GB an hour".

## Numbering

A unit has an internal id. Numberings map onto it: `aired`, `absolute`, `scene`, and more when sources disagree. Changing where metadata comes from adds a numbering; it never renumbers a file. Release names are tried against every numbering a title has, and the answer is only certain when they agree or air date or episode name settles it. An episode's name even outweighs its number when it is long and clearly another episode's: shows get renumbered, and names stay.

A title that shares its name with another real title is flagged when added. For those, a name alone is never enough: the release must carry the year, the country or the episode's name, or the air date must fit. An air date fits when it is in the name, or when the release was posted within three days of it.

Every word between a title and its episode has to be explained: a year, a country, a season, another name of the same title. One word that is not makes it another title. Words such as "web" or "German" are no exception.

## Processes, tasks and failure

One process, supervised by launchd, systemd or Docker. Tasks: one `tend` per grabber, one `newest` per source, `seek`, `refresh` (metadata), `sweep` (roots and strays), `watching` (one per media server), `wishes` (one per request source). Each task catches its own failures, turns them into a `Snag` on its connection, and carries on. A trap ends the process; the supervisor restarts it, and rule 2 makes that safe.

## Storage

SQLite in WAL mode, one writer connection and one reader, all SQL in `store`. The file is private to its user (0600) because it holds keys. Migrations only go forward, run inside a transaction, and copy the database file aside first.

## Security

Sign-in is always on. First-run setup only answers private addresses. Passwords are Argon2id; session and API tokens are random and stored only as hashes. Cookies are HttpOnly and SameSite=Strict, and every changing request needs the `X-Arrtery` header. Outgoing requests go through one service, `arrtery.Web`, which checks certificates, limits size and time, and strips secrets from anything it reports.

TLS for people connecting to arrtery is done in front of it (Tailscale, Caddy, nginx, HAProxy). Phones need it: without HTTPS a browser gives Rune no GPU.

## Development without the outside world

`dev/world.py` is a pretend world: an indexer, a SABnzbd, a Plex, a Jellyfin, a TMDB, a TVmaze and a subtitle site, all in one process with a control API to make things go wrong. `./dev run` and every end-to-end test use it. A development build refuses to talk to anything but this machine unless `ARRTERY_ALLOW_REAL=1` is set.
