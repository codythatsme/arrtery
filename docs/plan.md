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
- [x] A name that several titles have, or the wrong one, is settled by what the files say, by how many people know a film and by what a media server knows, also when that is connected later. What was asked or put to the wrong title before is looked at again, and never what the owner said (`tests/e2e/test_which_title.py`)
- [x] What was taken for the wrong title all the same is put right on its page (`SomethingElse` in `test_which_title.py`, and in a real browser in `test_in_a_browser.py`), also while another copy is on its way (`test_choosing.py`)
- [x] `./dev run` gives a newcomer the same, and says what to type

## 2. Ask, download, file
- [x] A way to ask in the app: a search that finds nothing in the library leads on to everything there is, and a title has what can be done with it: ask, stop, try another copy, choose one yourself (`tests/e2e/test_evening.py`, in a real browser)
- [x] Ask for a film: it is found, ordered, fetched, checked, filed, and shows as ready (this and all below: `test_fetching.py`, `test_choosing.py` and `test_mishaps.py` in `tests/e2e`)
- [x] The same for a show, a season pack and a new episode on the day it airs
- [x] A dead post is set aside and the next one is tried
- [x] Killing arrtery at any point loses nothing and downloads nothing twice (`test_dying.py`), and neither does anything that goes wrong around it (`test_disasters.py`)
- [x] A root that goes away stops work on that root only, and comes back by itself
- [x] An unsure match asks the owner once, and so does a finished video that does not say which episode it is
- [x] A show that two lists count differently gets the episodes its uploads mean, or the owner is asked once for a season (`test_counting.py`)

## 3. Media servers, requests, overview
- [x] Who is watching what, live, from Plex and Jellyfin (`tests/e2e/test_watching.py`)
- [x] A new file is visible in the media server within a minute, whether arrtery fetched it (`test_evening.py`) or somebody put it there by hand (`test_watching.py`)
- [x] What a media server calls our folders, in a container, on Windows or behind another mount, is found out by itself (`OtherNames` in `test_watching.py`)
- [x] One product: from a wish on a phone to a film that somebody watches, with a dead upload that a torrent stands in for, subtitles in two languages, a question, a friend's request, a show that is counted in two ways, and an episode that airs and arrives by itself (`tests/e2e/test_one_product.py`, in a real browser)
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
- [x] A Usenet engine passes the grabber laws (`laws_tests.blood` in `server/extensions/usenet`) and replaces SABnzbd without a change to `core`. The tests of fetching, disks and servers that go away, and being killed at any moment run with either of them (`tests/e2e/clients.py`); what only an engine can meet is in `tests/e2e/test_usenet.py`: articles that are missing, wrong, too young or taken down, two servers, passwords, allowances, encrypted lines, and moving over from SABnzbd, in a real browser too. `test_engine.py` ends it at any moment, stops it within five seconds whatever it is at, pulls the disk out that it works on, and holds what comes out of each kind of archive against what was posted. `wreck_tests.blood` ends it after every single change of its disk, with and without the power
- [x] Torrents come the same way: sites that speak Torznab, qBittorrent and Transmission are extensions, and pass the laws for sources and grabbers in every version they know (`laws_tests.blood` of each). Alone, after Usenet and beside it, shared for a week and cleaned up (`tests/e2e/test_torrents.py`). They fetch, share and clean up without a change to `core`. That the owner's order of downloaders also says which kind goes first needed one, in `decide`

## 6. Something a stranger can install
- [x] One folder and one archive with everything in it, everybody's licences, and what it was made from (`test_release.py`, `tests/tools/test_licences.py`)
- [x] A script that installs it, a newer one beside it, and nothing when anything is wrong (`tests/tools/test_install.py`)
- [x] At the machine: check, backup, restore, a new password, a service (`test_commands.py`)
- [x] A backup every day, in a folder of the owner's choice, and back into an empty one
- [x] The database of an old version comes along, with a way back (`test_updating.py`)
- [x] A plain page when the app cannot load (`test_plain.py`)
- [x] Beside other programs: told to only look, arrtery changes nothing anywhere and says what it would do, and every change on disk and every request is held against that (`test_only_looking.py`)
- [x] Nothing but the archive, and no compiler near it: a first run, a restart, a backup, another machine, a forgotten password, and a database from milestone 1 (`Unpacked` in `test_release.py`)
- [x] The image, the example for Docker with everything in it, the unit with a film fetched inside of it, processors from 2006 and of a Raspberry Pi 3, and the examples for Caddy, nginx and HAProxy, on Linux x86-64 and arm64 (`./dev machine`, in CI when something of theirs changed)
- [ ] A release from a tag: archives for three systems that run on other distributions, and a draft (`release.yml`). Written, and not run yet. Until it was, that an archive runs on Debian 12, Ubuntu 22.04, Fedora and Rocky Linux is what it is built for and nothing that was seen

## Later
Importing an existing Sonarr and Radarr setup; a Mac app; long-running anime with split seasons; music.

## Known gaps
Small, known, and nobody's milestone yet. The first would hurt people most.

**What people would notice**

- The names and posters of films need a free TMDB key, which everybody makes for themselves. Setup asks for it. That is a decision, not an oversight.
- A show is counted more than one way only when there is a key for TMDB. Without one, the four signs that a show is odd (docs/architecture.md, "Numbering") are a guess from what is known in public about such shows, and never met a real collection. An upload of a show without any of them is taken for the number in its name.
- A film in a language that nobody asked for is not refused when only the inside says so and there is no copy yet that somebody understands, though it is known then. Files that say nothing about their language count as English, so refusing by that would throw out good copies of anything that is not.
- A video in the library whose own headers say that its voices are in a language they are not is believed.
- Of two films with one name from one year the one is taken that thirty times as many people know. Whoever has the other one says so on its page. A media server that is connected later and knows better is heard, and how long the video really runs is not: only its size is held against the length of the film.
- What media servers say about shows that nothing but their name decided is not listened to later, only about those of which several could be meant.
- A show whose episodes the list has in another language than somebody's files, and that is the only one of its name, is taken by its name. Names in two languages are told apart by their small words, in eight languages.
- What the owner said a folder is, is remembered since this version. Of one that they had answered for before, and that has just the name of the show they chose, nobody knows any more that they did. It is only looked at again when none of its episodes is called as the show's are.
- Which episode a video in a folder is, is read from its name and those beside it, never from what is in it. A whole season without names that somebody counted from another list than ours is believed, unless the second list disagrees or the numbers do not go together. The same goes for a season whose names nobody has, or has in another language, and whose list counts one more in front: arrtery takes it by its numbers and does not say that it had nothing else.
- A run of three episodes or more that is in a show's folder twice, once with a country in the names and once without, is taken for two editions when the list has two. One that is there once is not, and then the country counts for all of it.
- Two seasons without names of which the first has one more here than in the list and the second one less look the same as a list that cuts them otherwise. Once all of it is out the second one is asked about, though it may only lack its last episode.
- That a run of failures is a bad day is a guess from their number alone. Whoever asks for many old things at once, most of which are gone, waits up to six hours between two tries until one comes through.
- A film whose list is wrong about its length by more than a third too much never comes by itself. Whoever knows better picks the same upload twice, or puts the file into the folder.
- A downloader that ends, loses its list and is back between two looks, a few seconds apart, still looks like somebody who removed the one download it had. With two or more the owner is asked.
- What a media server calls our folders is found out by the files that it has, and that takes five of three titles. With fewer, or where it has the same films in two places, somebody has to type it in. So does whoever has one folder here that is several there, and then only one of them can be named.
- arrtery's own way to Usenet has only ever met the pretend news servers, which were written from the RFCs as it was. What a real one does differently shows when somebody connects it, and so does how fast it is over a real line. How one words its no is taken from what providers document and people report; what is not understood counts as trouble of the server's own, and blames no upload. `STAT` that is unknown, refused or wrong was met there too.
- When the folder that the engine keeps its notes in is lost with downloads under way, the owner is asked whether they removed them, as with any downloader that forgot what it had.
- Whether the folder for downloads is on a slow disk is only known on Linux, which says which disks turn. On a Mac nobody is warned.
- While a large file is copied the page says that it is being checked, and not how far the copy is.
- OpenSubtitles puts a word of its own into what people fetch who do not pay for it. arrtery leaves that in, because doing without it is what they sell. Their terms do not speak of it as far as we could read them; whoever registers arrtery there should ask.
- Subtitles in Chinese, Japanese or Korean that were not saved as UTF-8 or UTF-16 are refused, and the next ones are tried: the tables for the old ways are large.
- Subtitles that are a few seconds too early or late throughout are not noticed. One would have to listen to the sound, or compare them with others known to be right.
- Subtitles that fit are never traded for ones that fit better, only when somebody says that they are wrong.
- Whether Plex tells `pt-BR` from `pt` in the name of a file is not in what we could read of its documentation. Emby's names `zh-CN` and `zh-TW`, and Jellyfin's `en_us`.
- Where the lists of OpenSubtitles and of arrtery count episodes differently, those of the wrong number are refused by the episode's name, but those of the right one are not looked for under their number there.
- Every video is looked into once more after this version arrives, because until now it was not written down how fast it runs and which subtitles in it are drawn. Until that is done nobody looks for its subtitles.
- Two people who are taken for one because they have one name cannot be told apart again, only the other way round, under Settings.
- qBittorrent and Transmission were only met as pretend ones, written from their documentation. What a real one does differently shows when somebody connects it.
- What a site says beside an offer, such as that a torrent is freeleech or which tracker it is from, is known (`Offer.notes`) and shown nowhere yet.
- On a Mac arrtery runs only while its owner is signed in, because it is an agent and not a daemon: only then may it ask for access to disks. Its log, `~/Library/Logs/arrtery.log`, is never cut short.
- Windows Media, Flash, Ogg and RealMedia videos cannot be looked into. In the library they keep the look their name gives them, and as a download they are refused.
- A film copied as a disc with `.vob` files is not seen at all.
- Of a show of which some is here already, the rest is looked for although it may lie in a folder such as "Kids" that cannot be read. Only for a title of which nothing is here the owner is asked first.
- What is finished and has to be copied to another disk is held against the folders before that. Another program that files the same thing under another folder name in those minutes is not noticed, and then both are there. The same is true when only the owner can say what the other video is: they are asked, and what arrtery fetched is filed.
- When arrtery and another program trade the same film for a sharper copy at the same time, both copies stay. arrtery looks for what is new in the folder before it files, and a known file that has another size since is not new.
- Subtitles that another program put beside a video since its folder was gone through are not seen before arrtery fetches its own, so for a while there may be two, and one of the day's allowance is gone.
- A show that is asked for in the app by a number that its list does not know others for yet, and is on a watchlist in the same seconds, becomes two titles, and nobody makes one of them.
- A finished download waits for as long as only the list could say whether a video that another program filed is the same, and the list wants a key. The page says so. A number in the name of the folder would tell without the list. The same goes for a video behind a link to a folder that nothing goes through.
- An upload that the only news server refuses, of a title without any other and while nothing else is ordered, waits for as long as that goes on. Nobody can tell then whether it is the server or the upload, and arrtery asks again every five minutes.
- A news server that refuses one article for good, and says neither "no such article" nor "taken down", costs a post without anything to repair it with an hour until it counts as failed. Another post is tried beside it meanwhile.

- One post is checked, repaired and unpacked at a time. A very large one makes a small one behind it wait, for an hour on a slow disk.
- It unpacks when all of a download is there, and not while it comes in. So a packed film needs its room twice, and a minute or two more on a disk that turns.
- There is one folder for films and one for shows. A library on several disks works with links or with something like mergerfs, and new titles always go to the disk of the folder itself: nobody can say which of several disks gets them (docs/folders.md). That a link leads to another disk is noticed for the folder of a title, and not for a season within it.
- Whoever names another folder for downloads loses what is on its way, which is fetched anew, and has to clear away what is left in the old one.

**What happens rarely**

- Uploads from before 2001 that are not written in yEnc are refused.
- arrtery opens sixty connections at most, however many an account allows. Somebody very far away from a news server might get more out of more.
- The oldest kind of recovery files (`.par`, `.p01`), and the packed kind that the specification of `.par2` allows and nobody seems to write, are not read.
- Archives that were packed in ways nobody uses for videos are not opened (docs/architecture.md, "Taking archives apart"), and neither is a RAR that wants more than 256 MB of memory for what it remembers.
- A locked RAR 4 of one volume cannot say whether its password is wrong or its data damaged. When what comes out does not begin like a video either, it counts as locked.
- Moving files over SMB and NFS was reasoned through (docs/architecture.md, "Moving files") and never tried on a real share.
- When a double episode was in the library as one file and both come anew in the same download, the old file stays beside them.
- A finished download with nothing in its folder is given up after a while and another is fetched, but it stays in its grabber's list until somebody removes it there: the folder may only be away.
- When the folder of a film is gone together with it, a media server is sent to a folder that is not there. Whether Plex then drops the film at once is not documented. If not, it does at its own next look.
- Watchlists come from addresses that Plex does not document, except the feed of what friends want. When they change, only the watchlists stop, and say so.
- Of the orders that TMDB has for a show beside its own only the one that counts through is used, not the one of the discs.
- While a client keeps unfinished downloads in a folder of their own, two torrents with files of the same name share it. Finished ones each have their own.
- A site that wants a ratio and a time, and not one of the two, gets it exactly only from qBittorrent 5.3 or Transmission. An older qBittorrent shares such a torrent until somebody stops it.
- Transmission does not know torrents that have only the newer kind of hash, so those are left to others.
- Two arrterys that put their backups into one folder write over each other's of the same day.
- A program built against Debian's libcurl says one line about "no version information" on systems that build theirs without it. It works all the same.
- What was thrown away in a day is counted by what the posts said they come to, not by what really came in.
- The offers a page shows are remembered in memory only. After a restart the page looks again, and what was pressed on an old one is a 409.
- While a name is being looked up, a request keeps to its time limit only with libcurl 7.87 or newer. Ubuntu 22.04 has 7.81.
- An order does not compare its title with the job it finds under its number, because clients rewrite titles. Nothing is ordered before every job of a grabber was seen, which settles the case it would help with.

**What only a stranger or a power cut would find**

- What a browser does not say cannot be refused: without https it does not tell where a request comes from, so a page of another program on the same machine can still make it ask (never change) something in the owner's name, and does not see the answer.
- A redirect into a network at home is refused only when it comes from outside. A site that stands at home itself, or behind a proxy there, may still send arrtery to its neighbours.
- Nothing makes sure yet that an archive is the one that GitHub built: the checksum beside it comes from the same place. macOS does not know who made it either, which only matters to whoever downloads it with a browser.
- That a finished copy is flushed to the disk (`ndk_copy_end`) has no test: only a power cut would show it.
- Plex signs us in the older of its two ways. The newer one wants an Ed25519 signature every week, and Blood calls its own not ready for that.

**What only we notice**

- Blood should tell ENOBUFS from a dead connection, and `server/app/modest.blood` can go when it does. It must not simply send again: `nwb_send_some` in `server/native/c/web.c` says why.
- Two checkouts that build the app in the very same moment can swap their `.wasm`: Cargo gives both one name in the folder they share.
- The picture beside setup is plain next to the rest of the app.
- Three shows of the pretend world (The Winter Timetable, The Great Marrow Contest, Captain Umbrella) have no poster, so in pictures they are drawn from their titles.
