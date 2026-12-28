# The mock server

One process that plays every outside service: two Newznab indexers, two news servers, two torrent sites, SABnzbd, qBittorrent, Transmission, Plex (server and plex.tv), Jellyfin, TMDB, TVmaze, OpenSubtitles, GitHub's releases and a webhook. Its seed data is 63 films and 18 shows that do not exist, about 1,600 posts and five people, and its clock can be moved. It is Python with nothing to install, in [`tools/mock/`](../tools/mock/).

## One minute

```sh
./dev run                                             # the mock server on 4748, arrtery on 4747
./dev mock                                           # every address and key
./dev mock titles/tidewater-office                   # a show: its next episode airs 15 minutes after the start
./dev mock posts title=copperwing trouble=dead       # its posts are gone for good
./dev mock clock advance=6h                          # an evening passes
./dev mock watching who=imke unit=slow-thunder       # somebody sits down to watch
./dev mock trouble service=sabnzbd how=away          # it stops answering
./dev mock trouble -X DELETE                         # all is well again
./dev mock requests -X GET service=sabnzbd           # what arrtery asked it
```

`./dev run` keeps its mock server in `.dev/`. Started again it is the same mock server a little later, with whatever somebody did to its folders. `--fresh` makes a new one. The two catalogues take a fifth of a second for each answer there, as the real ones do.

`./dev mock PATH` reads, `key=value` changes (`key:=…` for JSON), `-X DELETE` removes. It is plain HTTP and JSON: `curl -d '{"advance": "6h"}' localhost:4748/mock/clock` does the same. A mistake is answered with a 400 that says what was wrong. When `ARRTERY_MOCK_PORT` put the mock server of `./dev run` elsewhere, `./dev mock` goes by it too.

## Where things are

Each service is at `/<name>`, and each public site also at `/at/<its real host>`:

| | |
|---|---|
| `/newznab` `/newznab2` | Harbour Index searches by id and by words. Lantern Index knows only words, writes local time, and has some posts of its own. |
| `/sabnzbd` | Leaves small real files in `<home>/downloads/complete`. |
| `news` `news2` | No addresses but ports, two for each: a plain one and an encrypted one. `./dev mock news` says which, and they stay the same for as long as the mock server keeps its folder. Harbour News allows twenty connections, Lantern News ten, and it is the one to give an allowance. |
| `/torznab/1` `/torznab/2` `/torznab/all` | Tide Pool is private, knows ids, hands out `.torrent` files and asks for three days or as much as was taken. Open Quay is public, knows only words, and its links lead to magnet links. `all` is both in one list, as Jackett does it. |
| `/qbittorrent` | 5.2 unless told otherwise. Files land in `<home>/torrents/qbittorrent`. |
| `/transmission` | 4.1 unless told otherwise, in `<home>/torrents/transmission`. |
| `/plex` `/jellyfin` | Know what is in the folders they were given, once told to look. |
| `/at/api.themoviedb.org` `/at/image.tmdb.org` | |
| `/at/api.tvmaze.com` `/at/static.tvmaze.com` | |
| `/at/plex.tv` `/at/app.plex.tv` `/at/discover.provider.plex.tv` `/at/community.plex.tv` `/at/rss.plex.tv` | Sign-in, people, and watchlists three ways. Open `/at/app.plex.tv/auth` in a browser to say yes. |
| `/at/api.opensubtitles.com` `/at/www.opensubtitles.com` | |
| `/at/api.github.com` `/at/github.com` `/at/release-assets.githubusercontent.com` | The newest arrtery, and its files. There is none until somebody says so. |
| `/hook/…` | Takes anything. `/hook/discord/…`, `/hook/slack/…`, `/hook/ntfy` and `/hook/gotify/message` are as particular as the real ones. |

**A development build of the server sends `https://<host>/<path>` to `$ARRTERY_MOCK/at/<host>/<path>`** whenever `ARRTERY_MOCK` is set, in the one place where requests leave (`arrtery.Web`). Extensions keep the real addresses and never know. A host the mock server does not play is answered with 502 and written down, so a test can ask whether anything strange was contacted. The same goes for an address given to a person's browser, such as Plex's sign-in page.

## What the server is told

| | |
|---|---|
| `ARRTERY_HOME` `--home` | Its folder: database, keys, everything. |
| `ARRTERY_PORT` `--port` | Where to listen. |
| `ARRTERY_ADDRESS` `--address` | On which of this machine's addresses. Development builds listen on `127.0.0.1` unless told otherwise. |
| `ARRTERY_WEB` `--web` | The folder with the app. `web` beside the program unless told otherwise. |
| `ARRTERY_MEDIA` `--media` | Where choosing the folders for films and shows begins. `/` unless told otherwise. |
| `ARRTERY_IMAGE` | Set in the Docker image, so that Settings says how an image is updated and not how a program is. |
| `ARRTERY_MOCK` | The mock server's address. Development builds only. |
| `ARRTERY_KEYLESS` | `1`: the server has no keys at the mock TMDB and OpenSubtitles, to see how setup copes. Otherwise it has mock ones. The real key is never used there. Development builds only. |
| `ARRTERY_ROOM` | How many GB every disk has free, as far as arrtery is told: 2000 unless said otherwise, of 4000. What this machine really has says nothing about films that only claim to be large. `0` is what it really has. Development builds in a mock server only. |
| `ARRTERY_TEST_CERTIFICATE` | The certificate to believe on connections that are no web pages, as `./dev mock news paper=1` makes it: for the encrypted doors of the news servers. Development builds only. |
| `ARRTERY_FAULTS` | A file with what is to happen to arrtery itself: `die after download.held 2`, `apart`, `slow 3000`. [`fault_injection.blood`](../server/app/fault_injection.blood) says what each does, and which places in the code have a name. Development builds only. |
| `ARRTERY_CLOCK_FILE` | A file with one line, `+3600` (the system clock and an hour) or `=1798135200` (exactly then), perhaps with a fraction behind it. Development builds read it whenever they need the time. The mock server rewrites it when its clock is moved. A task that sleeps for an hour does not notice; wait in short steps and compare with the clock. |
| `ARRTERY_ALLOW_REAL` | `1` lets a development build talk to real services. A test always removes it. |

A development build also has `POST /dev/ask {"url": …}`, which makes a task ask that address and write the answer down, and `GET /dev/asked`, which shows it. They stand in for the first extension until there is one.

It must answer `GET /api/state` as soon as it is ready, end by itself on `TERM`, and lose nothing on `KILL`.

## Control endpoints

| `/mock/…` | |
|---|---|
| `clock` | `set` (a time), `advance` (seconds, `90m`, `6h`, `2d`), `pace` (`60`: a minute passes in each second), `jump` (somebody sets the clock, forward or back: nobody has waited for it), `stop`, `run`. |
| `titles` `titles/<key>` | Every title; one with its units, dates and ids. |
| `posts` | Find by `title`, `unit`, `resolution`, `group`, `words`. With `trouble`, change them: `dead` (articles missing), `damaged` (cannot be repaired), `locked` (needs a `password`, and its NZB does not say which), `slow` (thirty times), `fake` (a 90-second clip), `fine`. With `bytes` they are as large as you say. With `sites=` nobody lists them any more, and with `sites=newznab2` only Lantern does; the torrent sites are `tide` and `quay`. `seeds` is how many share it, as far as a site says: of a `dead` one nobody does, whatever that number is. `tells=site` has the site say the password and not the NZB. `box` is the kind of archive: `rar`, `rar-shut` (its names are locked too), `rar4`, `7z`, `7z-packed` (made smaller, too), `zip` (as well), or `plain` for none. Without it each group has its own way, and most of them `rar`. `posts/<id>` with `video=1` has the video itself, in base64, and what OpenSubtitles calls it, and with `nzb=1` its list and the MD5 of each file that is in it. |
| `articles` `articles/<id>` | What is wrong with single articles of a post, found as in `posts`: `lacks` (so many are missing, or `30%`; here and there, or one after the other with `row=1`), `spoil` (so many have wrong bytes in them; with `crc=wrong` their checksum says so, otherwise only repairing shows it), both at one `server` or at the two of them, `gone_after` (when so many were fetched, the rest is taken down), `young` (`20m`: so long after it was posted until all of it has arrived, and twice as long at `news2`), `refused` (`502 temporarily unavailable`: what a server says to whoever asks for one of them, though it hands out all others; `none`), `repair=1` (the articles that are there for repairing may be hit too), `fine=1`. Answers how much of each was handed out, how much of it again, and how often all of it was begun anew, what is there for repairing not counted. |
| `news` | `server` (`news`, `news2`, or both), `seconds` (how long a post takes, whatever its size, 20; `0`: as fast as it goes), `limit` (connections), `allowance` (bytes until it says that the block is used up), `cuts` (every connection breaks in the middle after so many articles), `body` and `stat` (what it answers to `BODY` and to `STAT` from now on once somebody is signed in, as in `body=502 Download limit reached`, or `stat=500 What?`; `none`: the usual), `name`, `password`, `hang_up=1`. `paper=1` makes the certificate, with `openssl`, and says where it is. |
| `posts/new` | A post of your own: `name`, `title`, and maybe `units`, `look`, `bytes`, `posted`, `password`, `files`, `seed`, `sites`, and `whole=1` for one that is really as large as it says. |
| `subtitles` `subtitles/<id>` | What OpenSubtitles has, by `title`, `unit` or `language`. With `trouble`, spoil them: `missing` (nobody has uploaded them yet), `gone` (listed, and not to be had), `tongue` (in another language than they say), `short`, `long`, `halves` (two discs in one), `empty` (only advertisements), `adverts`, `page` (a page of the site in their place), `old` (a code page of Windows), `fine`. |
| `sab` | `paused`, `full` (the disk), `seconds` (how long a download takes, 20), `gap` (between queue and history), `downloads_as` (what it calls the folder in its container), `categories`, `script_fails` (a script calls everything a failure), `forget=1` (it is started anew and knows of no download), `locked` (its settings cannot be changed), `sorters`, `sentences` (what it answers to `translate`), and SABnzbd's own switches such as `pause_on_pwrar`. |
| `qbittorrent` `transmission` | `seconds` (how long a torrent takes, 20), `days` (how long until as much was given back as was taken, 5), `full` (the disk: each torrent stops with an error), `version`, `folder_as` (what it calls the folder in its container), `open` (it asks nobody for a password), `forget=1`, `signed_out=1`, `starting` (it was started anew and does not list the last torrent yet), `lose`, `stop` and `check` (a piece of a torrent's name: its files are gone, somebody stops it, it looks at every byte), and their own settings such as `queueing_enabled` and `temp_path_enabled`, or `download_queue_size` and `incomplete_dir_enabled`. `POST qbittorrent/add` with `post`, and maybe `site` and `folder`, is a person who adds one by hand. |
| `trouble` | `service` (or `all`) and `how`: `slow` (with `seconds`), `error` (500), `busy` (429), `refuse` (the key), `away` (hangs up), `hang` (takes the question and says nothing), `fine`. For a news server `busy` is too many connections. `times=2` makes it pass by itself, `after=1` lets one question go well first, and `only=history` leaves everything alone that has no such thing in its address. |
| `limits` | `service=newznab searches=0 grabs=3`: what is allowed from now on. `service=opensubtitles downloads=0`, `anonymous=1` for a key that lets people download without signing in, and `vip=1` for an account that is sent to another host. |
| `library` | `films`, `tv`: folders for Plex and Jellyfin. `films_as`, `tv_as`: what they call them, such as `/data/films`, or `D:\Films` for one on Windows. `takes`: what their owner said there that a folder or a file is, as in `{"…/tv/The Ward": "riksby"}`, or which episode a file is, with a unit. `calls`: the name they have for a title themselves, as in `{"the-tin": "The Tin"}`. `renumber=1`: every ratingKey changes. `old_keys=1`: Jellyfin takes a key the old ways too, which since 12 it does only for owners who turned that on. |
| `shelve` | `folder`, `titles`: put a finished collection there, neatly named. |
| `files` | One title under any name: `folder`, `title`, and `as`, such as `"The Attic/Season {s}/{t} - S{s:02d}E{e:02d} - {q}.mkv"`. `{t}` is its name, `{y}` its year, `{s}` and `{e}` season and episode, `{q}` what the episode is called and `{day}` its date. `seasons`: only these. |
| `mess` | `films`, `tv`: put a collection there as people really have one: about 60 films and 12 shows, named in every way there is, with a few videos nobody but their owner can explain. Answers what each of them is. `./dev run` begins with it. |
| `watching` `watching/<id>` | Start with `who`, `unit`, and maybe `server`, `at`, `player`, `away`, `delivery` (`direct`, `remux`, `convert`), `paused`. Change with POST, stop with DELETE. |
| `watched` | What the media server remembers; add to it with `who`, `unit`, `at`, and for a long history `times` and `every`. The unit `all` is each there is. |
| `watchlist` | `who`, `title`. DELETE takes it off. With `nameless=1` Plex does not say what others call that title, until somebody says `nameless=0`. |
| `signin` | Say yes to a waiting Plex pin or Jellyfin code: `service`, `who`, `code`. |
| `requests` | Everything asked, with answers' status. `service`, `path`, `since`, `unknown=1`. |
| `releases` | `version=0.2.0`: there is a newer arrtery. With `kind=draft` or `kind=prerelease` it is not for everybody. `files` is a folder with what can be downloaded of it. DELETE: there is none. |
| `snare` | Kill the server when it asks for something: `pid`, `service`, `contains`, `when` (`before`, `after` or `sent`), `skip`. (`guard` is the test environment's own: which server to end, and which folder to keep or to clear away, when the test is over.) |

A unit is a film's key (`copperwing`) or a show's and an episode (`tidewater-office/s03e04`). The mock server writes and looks only inside its own folder.

## Titles worth knowing

| | |
|---|---|
| `tidewater-office` | An episode airs 15 minutes after the mock server begins, then weekly. The last two have no date. |
| `moth-department` | A whole season three days ago, on a web channel, so without an hour. |
| `late-with-odalys` | Five nights a week, known by its date. |
| `paper-comets` | Anime: two seasons on TVmaze, one of 24 on TMDB, 1 to 24 in most release names. |
| `orbital-janitors` | TVmaze counts the pilot, TMDB does not. Half the releases follow one, half the other. |
| `winter-timetable` | Season 2 has three months in the middle: 16 on TVmaze, two seasons of 8 on TMDB. |
| `marrow-contest` | Seasons 1 to 3 on TVmaze, 2022 to 2024 on TMDB. |
| `captain-umbrella` | Anime: 13, 13 and 12 on TVmaze, 20 and 18 on TMDB, 1 to 38 in an episode group there and in many release names. |
| `glass-parish-2008` `glass-parish-2021` | Two shows with one name. One group never says which. |
| `harbour-nine-2017` `harbour-nine-2025` | Two films with one name. |
| `quillfeather` | Two episodes to a file. |
| `beekeepers-route-9` | Has specials. |
| `sable-junction` | Between seasons. `nowhere-street` is renewed without dates. |
| `ice-factory` `whale-post-office` `two-moons` `o` `halvorsens-hage` `casa-del-reloj` | Not in English. One is a single letter. |
| `1987-kilometres` | Begins with what looks like a year. |
| `tomorrows-bread` | In cinemas; at home in nine days. Only a `CAM` post so far. |
| `paper-astronaut` | Not out at all, and has no poster. |

**Titles that only the lists know** are in [`namesakes.py`](../tools/mock/namesakes.py): nobody posts them and `titles` does not list them, but `titles/<key>` does. There are two films called The Glass Orchard from 2016, one that everybody has seen and one of nine minutes, 25 called Moss, four shows that are hard to look up, and The Attic, which is not what people have in a folder of that name. Larder and Cellar have an edition from elsewhere each, Harrow Lane and The Bake Marquee lack names that a show with a longer name has, and of the two Captain Gulls the old one has two seasons of 13 and the new one has one of 26. The Tin is only the beginning of what a list calls it, and what others call the second season of Quiet Boxer is a show of its own.

## Where it differs from the real thing

- What is downloaded is as large as the post says, and takes about 200 KB of the disk all the same: the rest of the file is a hole. It is valid Matroska with the right running time, picture size and languages. Moving it costs nothing, and so does copying where the disk can clone. Copied byte by byte all of it is written, so a test that has something copied calls `small_copies()` and posts something of 35 MB. Files in a finished collection (`shelve`, `mess`) are 200 KB long.
- What the news servers send is as small as what is in it, about 250 KB for a film in 34 articles, and ten more to repair it with, while the NZB and the sites say what the post claims. So what arrives that way is small as well, and a development build takes it all the same, because it says who made it. A post that is `whole` is as large as it says, in articles of 700 KB. With a `box` it lies in archives and has something to repair it with, and all of it is held in memory for that, so sixty megabytes are enough.
- The news servers send as fast as Python can: 300 MB a second over four plain connections, on a fast desktop processor. That is enough not to be what a test waits for, and too little to measure an engine with.
- TVmaze finds and does not find what the real one was seen to on 26 December 2026 (its page says only that it forgives typos): every word has to be in one name, a lone hyphen finds nothing, and so do initials with spaces between them. How it orders what it finds is a guess.
- Every poster size is the same picture. There are no backdrops.
- Of two films with one name and no year, Plex and Jellyfin take none here. A real one takes the better known.
- Plex's and Jellyfin's scans take a second or two. A real Jellyfin waits about a minute.
- `away` resets the connection. For a refused one, use a port where nobody listens.
- Newznab answers only in XML.
- What OpenSubtitles hands over says the same five sentences again and again, in the right language and for the right time, with a word of the site itself at the end.
- Nobody ever sends a byte of a torrent. The hashes of its pieces are made up, and its info hash is right. A file has its name and its size from the first moment on, with nothing in it, as with the real ones.
- OpenSubtitles sends whoever writes a space as `%20` on to the address with a `+`, as its page of advice says it may. Whether it really does can only be seen there.
- plex.tv, its watchlists and its feeds are mostly undocumented. They follow what other projects have seen.

## Writing an end-to-end test

```blood
namespace tests

test "a dead post is followed by another" { provide { TestEnv.Set } {
    fetching()                                              // a household with folders, one site and one client
    posts_of("copperwing", "{group: HARBR, trouble: dead}")
    let id = ask_for("copperwing")
    Server.die_when("sabnzbd", "addfile", "after", 0)       // the worst moment there is
    let _ = Server.wait_dead()
    Server.restart()
    let _ = ready(id, "")
    no_strangers()
} }
```

Put it in `tests/e2e/<what>_tests.blood`. `./dev e2e -k dead` runs those with "dead" in their name. The helpers are in [`tests/support/`](../tests/support/):

| | |
|---|---|
| [`test_env`](../tests/support/test_env.blood) | `eventually`, `never`, `settles`, `wrong` |
| [`mock`](../tests/support/mock.blood) | `start_mock([])`, `mock("clock")`, `mock_set("posts", "{…}")`, `advance_clock("6h")`, `trouble`, `asked`, `no_strangers` |
| [`server`](../tests/support/server.blood) | `Server.start`, `stop`, `kill`, `restart`, `die_when`, `inject`, `env`, `tail`, and `cli(["backup"], 0)` for a command beside it |
| [`client`](../tests/support/client.blood) | `arrtery()`, `owner()`, `get`, `post`, `put`, `delete`, `refused(404, "GET", …)`, `another_browser`, `with_key`, `open_page` |
| [`json`](../tests/support/json.blood) | `answer.text("titles/[title=Copperwing]/status")`, `num`, `is`, `all`, `rows("titles", "title \| year")` |
| [`files`](../tests/support/files.blood) [`database`](../tests/support/database.blood) [`browser`](../tests/support/browser.blood) | `on_disk(films())`, `db_texts(sql"…")`, `play(["evening"])` |
| [`library`](../tests/support/library.blood) [`fetching`](../tests/support/fetching.blood) [`usenet`](../tests/support/usenet.blood) [`playback`](../tests/support/playback.blood) [`watchlists`](../tests/support/watchlists.blood) [`usenet_engine`](../tests/support/usenet_engine.blood) [`crashes`](../tests/support/crashes.blood) | Households to begin with, each with what is often asked there. In `crashes` the server is killed over and over |
| [`offers`](../tests/support/offers.blood) [`numbering`](../tests/support/numbering.blood) [`text`](../tests/support/text.blood) [`contract`](../tests/support/contract.blood) | `offers_of(unit)`, `name_inside(path)`, `must_read(said, "about # GB*")`, `fits_example` |
| [`fake_server`](../tests/support/fake_server.blood) [`mock_api`](../tests/support/mock_api.blood) | A server of the test's own that arrtery connects to, and the mock server without arrtery |

JSON that a test writes needs no quotes around plain words: `"{monitor: season, season: 2}"`. A path that is not there ends the test, so a name typed wrong cannot pass for an empty answer.

Each test is a process with its own mock server, server and folder. When one fails, the logs, the database and every request are in `out/e2e/<test>/`. `ARRTERY_BIN=path ./dev e2e` tests another build.

`./dev e2e` splits whole files between two groups using Blood’s recent test times, or file sizes on a fresh checkout. It starts the installation tests separately once the update builds. Set `BLOOD_JOBS` to limit workers **per group** on a busy machine. Each group has its own log in `out/logs/`.

Some tests are for some occasions only, and say so with a `@tag`: `program` needs a downloader that somebody else can use as well, so it does not run with arrtery's own (`./dev e2e --own`); `app` needs the app and a browser; `release` what people download (`./dev release`); `week` half an hour (`./dev week`). What needs a Linux machine of its own is in [`tests/machine/`](../tests/machine/).

`play(["first-half"])` has somebody with a browser do something: the scenarios are in [`ui/scenarios.mjs`](../ui/scenarios.mjs), and their pictures in `out/ui/browser-*.png`. The whole first run, from the welcome to an evening on the sofa, is `out/ui/browser-first-run-*.png`. When a play waits in vain, `browser-failed.png` shows what was on the screen.

An extension's own tests, in Blood, start a mock server for themselves with [`server/trial/mock`](../server/trial/mock/mock.blood), and it can play the stage for the rules in [`server/trial`](../server/trial/stage.blood).

`./dev test blood "a noisy server"` runs the eight default examples independently. To replay a Usenet seed across the disk, restart and noisy server scenarios, run `./dev slot blood test server/extensions/usenet --tag sweep --seed 8`. Use `--seeds 8:40` for 40 consecutive seeds starting at 8.

Changing the mock server? Its shapes are pinned in [`tests/mock/`](../tests/mock/), from each service's public documentation. Correct the test only when the documentation says so. A new title may want a poster: see [`tools/mock/posters/make.py`](../tools/mock/posters/make.py).

Archives as posts have them, RAR in volumes, 7z and zip, locked or not, come from [`tools/mock/archives.py`](../tools/mock/archives.py). A mock film of 8 GB in 200 volumes takes no room there. What it writes was opened with the real programs, and `server/shared/unpack` is tested with it.
