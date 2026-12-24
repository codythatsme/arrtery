# Plan and progress

Each milestone is done when its checks pass in CI on Linux and macOS. The checks are the definition; the prose is a summary.

## 0. Foundation
- [x] `./dev setup`, `check`, `test`, `e2e`, `ui`, `run` and `verify` work from a clean clone on both systems
- [x] SQLite and libcurl services with tests, including kill -9 while writing
- [x] The pretend world, with a control API
- [x] CI green on macOS arm64, Linux x86-64 and Linux arm64

## 1. Core, sign-in, onboarding
- [x] The tests of `Owner`, now in `tests/e2e/test_signing_in.py`, pass
- [x] First run in a browser: sign-in, folders, media server, source, grabber, quality, subtitles
- [x] Every connection can be tested before it is saved, and says what is wrong in plain words
- [x] Films and shows already in the folders are recognised
- [x] Restarting halfway through setup carries on where it was
- [x] In Settings every connection, folder, quality and language can be changed, added and removed, with the forms of setup. Each amber notice leads to the thing it is about, and what setup lets people do later has a place there
- [x] The first day says how far it is: "412 of 1,596 recognised"
- [x] One product: from nothing to an evening on the sofa in a real browser, with an old and untidy library of 60 films and 12 shows, a restart in the middle of setup, and the questions only the owner can answer (`tests/e2e/test_first_run.py`). Every video is taken for what it is, or asked about (`tests/e2e/test_household.py`)
- [x] `./dev run` gives a newcomer the same, and says what to type

## 2. Ask, download, file
- [x] A way to ask in the app: a search that finds nothing in the library leads on to everything there is, and a title has what can be done with it: ask, stop, try another copy, choose one yourself (`tests/e2e/test_evening.py`, in a real browser)
- [x] Ask for a film: it is found, ordered, fetched, checked, filed, and shows as ready (this and all below: `test_fetching.py`, `test_choosing.py` and `test_mishaps.py` in `tests/e2e`)
- [x] The same for a show, a season pack and a new episode on the day it airs
- [x] A dead post is set aside and the next one is tried
- [x] Killing arrtery at any point loses nothing and downloads nothing twice (`test_dying.py`), and neither does anything that goes wrong around it (`test_disasters.py`)
- [x] A root that goes away stops work on that root only, and comes back by itself
- [x] An unsure match asks the owner once, and so does a finished video that does not say which episode it is

## 3. Media servers, requests, overview
- [x] Who is watching what, live, from Plex and Jellyfin (`tests/e2e/test_watching.py`)
- [x] A new file is visible in the media server within a minute, whether arrtery fetched it (`test_evening.py`) or somebody put it there by hand (`test_watching.py`)
- [x] One product: from a wish on a phone to a film that somebody watches, with a dead upload, a question, a friend's request and an episode that airs and arrives by itself (`tests/e2e/test_evening.py`, in a real browser)
- [x] Plex watchlists become wants; the owner approves from a phone (`tests/e2e/test_wishing.py`, and in a browser `test_in_a_browser.py`)
- [x] Plays are recorded once per sitting, with history that survives the media server renumbering things
- [x] A key that may only look, for a screen on the wall or a home that dims the lights
- [x] Messengers hear of the few things worth it, gathered, and never twice
- [x] A household lives with it for a simulated week, with services that go away and arrtery killed every day, and nothing grows that should not, and nothing gets stuck (`./dev week`, by hand)

## 4. Subtitles
- [x] Wanted languages are found, checked against the file and placed beside it (this and all below: `tests/e2e/test_subtitles.py`)
- [x] Languages already inside the file are left alone, and so is what somebody put beside it
- [x] What came is looked at before it is believed: another language, another film, two halves, nothing but advertisements
- [x] A day's allowance is shared: what comes tonight and what people watch before the rest, and Settings says beforehand what another language takes
- [x] They follow their video when it is moved, replaced or removed, and killing arrtery on the way leaves neither half a file nor two
- [x] On the page of a title: what is there, what is missing and why, look now, choose yourself, and "these are wrong" (in a real browser: `test_in_a_browser.py`)

## 5. Our own grabbers
- [ ] A Usenet engine passes the grabber laws and replaces SABnzbd without a change to `core`
- [ ] A torrent extension does the same

## Later
Importing an existing Sonarr and Radarr setup; a Mac app; long-running anime with split seasons; music.

## Known gaps
Small, known, and nobody's milestone yet.

- While a name is being looked up, a request keeps to its time limit only with libcurl 7.87 or newer. Ubuntu 22.04 has 7.81.
- That a finished copy is flushed to the disk (`ndk_copy_end`) has no test: only a power cut would show it.
- A downloader that comes back with nothing in its lists while one single download was on its way looks like somebody who removed that one. It is set aside for good, and another upload is fetched. With two or more the owner is asked.
- Blood should tell ENOBUFS from a dead connection, and `server/app/modest.blood` can go when it does. It must not simply send again: `nwb_send_some` in `server/native/c/web.c` says why.
- An order does not compare its title with the job it finds under its number, because clients rewrite titles. Nothing is ordered before every job of a grabber was seen, which settles the case it would help with.
- Two checkouts that build the app in the very same moment can swap their `.wasm`: Cargo gives both one name in the folder they share.
- The picture beside setup is plain next to the rest of the app.
- arrtery brings no key for TMDB yet (it goes into `OURS` in `server/extensions/tmdb/tmdb.blood`). Until then setup asks for one.
- What a browser does not say cannot be refused: without https it does not tell where a request comes from, so a page of another program on the same machine can still make it ask (never change) something in the owner's name, and does not see the answer.
- A redirect into a network at home is refused only when it comes from outside. A site that stands at home itself, or behind a proxy there, may still send arrtery to its neighbours.
- A crash in the middle of a question about one title is counted against the whole catalogue. After three in a row it is left alone, and with it all films or all shows.
- In Settings the browser's Back leaves a folder or form that was opened there at once, and does not go one level up as in setup.
- While the library is searched, what else there is comes only after the last title that matches is on screen.
- Shows are counted one way, because only TVmaze is asked about them. Where TMDB counts otherwise (a pilot, seasons cut elsewhere), an upload that follows TMDB and is not from the days after the episode is taken for the one TVmaze gives that number, and nobody is asked. `core` can tell the two apart as soon as a second list is there: `Numbering.Other`.
- The offers a page shows are remembered in memory only. After a restart the page looks again, and what was pressed on an old one is a 409.
- Windows Media, Flash, Ogg and RealMedia videos cannot be looked into. In the library they keep the look their name gives them, and as a download they are refused.
- A video in the library whose own headers say that its voices are in a language they are not is believed.
- Moving files over SMB and NFS was reasoned through (docs/architecture.md, "Moving files") and never tried on a real share.
- While a large file is copied to another disk its grabber is not looked at. Everything else goes on.
- A film in a language that nobody asked for is not refused when only the inside says so, though it is known then.
- A film copied as a disc with `.vob` files is not seen at all.
- A forgotten password can only be mended in the database. A way to make the owner anew, for somebody at the machine, is missing.
- What a media server in a container calls our folders has no setting yet: `Kit.roots` says our own paths. A grabber's folder has one.
- Whether arrtery may read and write in the folder of a grabber is not tried when that is connected, only whether it is there.
- A folder whose name a catalogue always answers with an error is tried again and again, further and further apart, and the first day does not end before it is settled.
- Two arrterys on one machine, at one host name, sign each other out: cookies do not know about ports.
- arrtery has no key at OpenSubtitles yet. Somebody has to register it at https://www.opensubtitles.com/consumers and put the key into `OURS` in `server/extensions/opensubtitles`. Until then the part says so. Their terms are in its package.blood.
- OpenSubtitles puts a word of its own into what people fetch who do not pay for it. arrtery leaves that in, because doing without it is what they sell. Their terms do not speak of it as far as we could read them; whoever registers arrtery there should ask.
- Subtitles in Chinese, Japanese or Korean that were not saved as UTF-8 or UTF-16 are refused, and the next ones are tried: the tables for the old ways are large.
- Subtitles that are a few seconds too early or late throughout are not noticed. One would have to listen to the sound, or compare them with others known to be right.
- Subtitles that fit are never traded for ones that fit better, only when somebody says that they are wrong.
- Whether Plex tells `pt-BR` from `pt` in the name of a file is not in what we could read of its documentation. Emby's names `zh-CN` and `zh-TW`, and Jellyfin's `en_us`.
- Where the lists of OpenSubtitles and of arrtery count episodes differently, those of the wrong number are refused by the episode's name, but those of the right one are not looked for under their number there.
- Every video is looked into once more after this version arrives, because until now it was not written down how fast it runs and which subtitles in it are drawn. Until that is done nobody looks for its subtitles.
- Plex signs us in the older of its two ways. The newer one wants an Ed25519 signature every week, and Blood calls its own not ready for that.
- Watchlists come from addresses that Plex does not document, except the feed of what friends want. When they change, only the watchlists stop, and say so.
- A download that arrtery cannot name can only be forgotten in the app. `POST /api/strays/{id}` takes `units` already, and what is missing is a way to choose them.
- Looking for one episode cannot be stopped by itself in the app, only for the whole show or by stopping its download.
- A watchlist of the owner with two hundred films asks for all of them the moment it is connected, because the owner's own wishes need no yes. Setup should say how many there are, and offer to begin with what is added from now on.
- Two people who are taken for one because they have one name cannot be told apart again, only the other way round, under Settings.
- When the folder of a film is gone together with it, a media server is sent to a folder that is not there. Whether Plex then drops the film at once is not documented. If not, it does at its own next look.
- While the history of years is read for the first time, which can take a minute, who is watching is not looked at.
- A message has no link, because arrtery does not know under which address the owner reaches it.
- A film whose list is wrong about its length by more than a third too much never comes by itself. Whoever knows better picks the same upload twice, or puts the file into the folder.
- A finished download with nothing in its folder is given up after a while and another is fetched, but it stays in its grabber's list until somebody removes it there: the folder may only be away.
- When a double episode was in the library as one file and both come anew in the same download, the old file stays beside them.
- What was thrown away in a day is counted by what the posts said they come to, not by what really came in.
- That a run of failures is a bad day is a guess from their number alone. Whoever asks for many old things at once, most of which are gone, waits up to six hours between two tries until one comes through.
- In `e2e-first_run` a press on "Sign out" landed once on "About" just above it, and the test failed. The same stretch, done 333 times under load, never did it again, so the cause is not known. Should it come back, look at what `press` in `ui/browser.mjs` measures against what is on the screen.
