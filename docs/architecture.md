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
| `arrtery` | The public interface, and all that an extension ever sees of arrtery. | nothing |
| `parse` | Release names. Pure text in, facts out. | nothing |
| `media` | What is in a video file: length, picture, languages. It asks for a few pieces of it. Bytes in, facts out. | nothing |
| `captions` | What is in a file of subtitles: words and their times, whichever way they were written and saved. It cleans them, says which language they are in as far as words can, and writes them. Bytes in, text out. | nothing |
| `core` | Titles, wants, deciding, orders, filing, plays. Rules are pure functions; effects go through services. | `arrtery`, `parse` |
| `native` | SQLite, libcurl and the disk and network calls Blood lacks, through C. Gives `Db`, `Disk`, `arrtery.Web`, and `arrtery.Line` and `arrtery.Bench` for engines ([below](#usenet-without-another-program)). | `arrtery`, C, Blood's `sql` |
| `store` | The schema and every SQL statement. | `arrtery`, `core`, `native`, Blood's `sql` |
| `trial` | The laws each kind of part must keep, as shared tests. | `arrtery` |
| `trial/*` | Pretend services, for tests only. Three grabbers: one hands files over, one lends them, one only has links. `reel`: videos that say whatever a test wants. `theatre`: a media server, watchlists, subtitles and a letter box. And `world`, which starts the [pretend world](world.md) for one test and lets it play the stage for the laws. | `arrtery`, `trial` |
| `shared/*` | What several extensions would otherwise each write for themselves: `sites`, how search sites are asked and their lists read; `torrents`, what is in a torrent and how long it is shared; `nzb`, what a post on Usenet is made of; `yenc`, how its articles carry files; `par2`, which tells whether files came whole and mends them; `unpack`, which takes archives apart (see [Taking archives apart](#taking-archives-apart)). They have no more access than an extension has. | `arrtery` |
| `extensions/*` | One outside service each. | `arrtery`, `sites`, `torrents`, `nzb`, `yenc`, `par2`, `unpack` |
| `app` | Wiring. The one package that names extensions. | all |

Dependencies point down the table's "may use" column and nowhere else. `./dev check` reads this table and enforces it. Blood's own packages may be used by any package that may use something, and tests may also use `trial` and `trial/*`. An extension's tests may use `native` too: they meet the pretend world over the real `Curl`.

`tools/` holds programs for us, not for people who run arrtery. `tools/replay` runs a private collection of real release names through `parse` and prints totals. It never runs in CI. `tools/apart` takes archives apart with `server/shared/unpack`, to hold what comes out against other programs, and says how fast it is.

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
10. **Protocol words stay outside.** `core` and `arrtery` contain no `usenet`, `nzb`, `torrent`, `plex` or `sabnzbd`. `./dev check` looks for them. A comment may name one as an example; code may not.

## How a want becomes something to watch

```
Want ──approved──▶ wanted Units ──seek──▶ Offers ──decide──▶ Order ──put──▶ Job
                        ▲                                      │             │
                        │  Fault: set the post aside, try next │             ▼
                        └──────────────────────────────────────┘          Files
                                                                             │ file
      Play ◀── Media Server ◀── "changed" ◀── File at a Place ◀──────────────┘
```

- **Seek** runs for wanted units: at once when something is asked for or airs, then with growing gaps (minutes, hours, a day, a week). It never stops by itself and always shows when it will next try. A lesser look that may be taken after a while is remembered with that moment, and looked at again then.
- **Newest** polls each source once for everybody and matches what is new against wanted units.
- **Decide** is pure: offers, wants, history in; a ranked list with a reason for every rejection out. The same list is shown to the owner on "choose for me / let me choose".
- **Tend** is one loop per grabber: look, reconcile, take finished files, put the next orders.
- **File** checks what arrived (does it play for about the right time, does it hold what the order was for), places it, and only then lets the job go. Copy, check, rename: a half-copied file is never visible under its final name.

## What decides between offers

In order: is it certainly the unit; is the look allowed; is the size anywhere near the choice for its running time; is the post not set aside; then, best first: exact look, a size that is what was chosen before one that is only near it, how likely it is to be complete (its age, or how many have it where that is known, and how its neighbours did), whose turn it is, closeness to the wanted size, repack over original, source preference. No scores for people to tune.

The order of the downloaders in Settings says whose turn it is. Where one is for Usenet and another for torrents, that order says which of the two goes first, and the second takes over when nothing at the first is any good, when what it had came to nothing, and when the first one cannot work. In the first seconds after a start nobody gets what is the turn of a downloader that was not looked at yet. What will not do is listed after them, nearest first: what was tried before, then what misses the size by least. The status of a unit says how far off that one is, and whether another size would do.

A lesser look is taken only when there has been time for the right one: two days after something came out for one step down, two weeks for more. 1080p may stand in for 720p if it fits the same room. 4K never stands in for anything. A size that is only near waits as well, for three hours after something came out: not everybody who posts it is equally fast, and it is still the same evening.

A season pack is judged by how much of it is needed. Half or more: it goes before single episodes. A quarter or more: only when nothing else will do, and never when its size is only near. Less: never. Anything posted before the thing itself came out is something else.

Neighbour memory: outcomes are kept per title and season. After two failures in a row from the same uploader group in a season, others go first. Nothing is ever banned by name; only the exact post is set aside.

## Look and Size

| | Small | Standard | Best |
|---|---|---|---|
| 720p | 0.7 GB/h | 1.3 GB/h | 2.5 GB/h |
| 1080p | 1.3 GB/h | 3 GB/h | 14 GB/h |
| 4K | 5 GB/h | 9 GB/h | 28 GB/h |

SD (0.4, 0.8 and 1.5 GB/h) cannot be chosen and may stand in for old things that exist in nothing better.

These are targets. A copy may be a third under to a half over; Best has no upper limit. The numbers live in one table in `core` and are shown to people as "about N GB an hour".

**Sharpness goes before size.** What is further off, down to half of that and up to twice as much, is still taken when nothing in that look fits, the nearest first and before anything less sharp (`core.window`, `Window.weigh`). Beside it stands "It is a bit bigger than you like". Beyond that it is refused: a hundred megabytes are no episode in 1080p, and forty gigabytes are a disc. Two things are never stretched: the owner's own limit in Settings, and the room on the disk. When one that is only near does not fit there, the next is tried.

**How long it runs** is known for certain only when it is here (`core.Unit.likely`). A film runs as long as the lists say. Lists of episodes count the advertisements, so the lower end goes by three quarters of what they say, and the upper end by all of it. Better than any list are the show's own videos that are here: how long those of the same season run for each minute of the list, or those of the whole show. Three of them are enough: the one in the middle counts, and of more the half in the middle. One or two may be a long first episode. So nothing gets more room because of them, and all that is believed of them is that the others may be shorter. That a list now and then has one episode where there are two is what twice as much makes room for.

**x265 and AV1** need about half the room for the same picture, so for a post that has one of them in its name the lower end is half as high. What is aimed at stays the same, and nothing is taken under half of the least that Small asks for.

**What is here is not traded for a guess.** One that would take the place of a less sharp file, and that nobody asked for, has to be the size that was chosen, going by the list and whatever it is made with. A repair of the very same copy may be as far off as that one was. Nor does a search end at a copy that is only near, as long as a site has more pages.

Measured with 17,000 episodes in 1080p that were in one library, at Standard:

| | what was chosen | taken as well, being near | refused |
|---|---|---|---|
| x264, by the list | 79% | 21% | 0.2% |
| x264, by the show's other videos | 62% | 38% | 0.3% |
| x265, by the list | 76% | 24% | 0.5% |
| x265, by the show's other videos | 67% | 32% | 1.4% |

With the minutes of the list as they are and one lower end for everything it would have been 65% and 14%, and the rest refused. What is refused now is mostly x265 of less than half a gigabyte an hour, and a little x264 of more than nine.

## Orders

`core.tend` takes one look at one grabber. Everything it knows is in the `Ledger`, and everything it decides is written there first, so it can be killed between any two steps. `book_model_tests` runs the real code through every state a small world can reach, killed at every step.

- A post is out for good when it is damaged, locked, not what it said, or thrown out by a person. Missing or unclear, it is out at that grabber only, for four weeks. Stalled, it is out there for a week. When parts of it are missing and not everybody who may have them could be asked (`Flaw.Unasked`), for a day.
- **A bad day is not a bad post** (`core.spell_in`). When the last six downloads at a grabber, of three titles or more, failed one after the other for want of their parts, the trouble is more likely where they come from. The grabber then has a snag, and one more is tried after half an hour, an hour and so on up to six. The first that comes through ends it, and those that failed meanwhile are excused (`End.Excused`) and tried again, each of them once.
- **What is no good costs its whole size** (`core.rest_of`). After three copies of a unit that came whole and were refused, nothing more is fetched for it for twelve hours, then a day, up to a week, and the owner is asked whether to go on. When a hundred gigabytes and at least four copies went that way in one day, whatever they were of, everything waits, because the mistake may be ours.
- **An order names the files it may replace** (`Order.instead`), as they were when it was made, and filing removes no others: not a second version, not another episode in the same download, and none that turns out to be sharper than what came, unless the owner saw how sharp it is and named it all the same. Each of them is opened once more before it goes, because the books may be about a file that lay there before. And right before that the books are asked whether it is still one of this title (`still_its`, `store.gives_way`): the owner may have said in the meantime that it is something else, and then it stays and the new one gets another name. The news name what was deleted.
- What waits for a person, such as a locked download, takes nobody's place. That is a law for every grabber (`trial.first`). Of several locked copies of one thing the owner is asked about one, and the word is tried on all. But each of them came whole. So they count for the day like what was thrown away, and after three for one unit the next is fetched twelve hours later, then a day, up to a week (`needs_more`).
- A grabber that is disconnected ends its orders without blame. What arrtery's own downloader leaves is written down in the same step (`store.left_behind`) and stays so until it is cleared away, because arrtery may only look just then, or end, or the disk may be away. When it is connected again and still has their jobs, they go on (`Ledger.take_up`), unless the owner has let go of what they were for.
- After a start, nothing is ordered from a grabber before it has been looked at once. Should our database have been put back to an older day, jobs of ours are still there under numbers that would be given out again.
- One job gone for three looks was removed by hand. If every job we had there is gone at once, only the owner can say what happened, and nothing is fetched in their place until then.
- **One single job that is gone** says less, because whoever removes the only download there is leaves an empty list too, and does that more often than any client loses one. But a client loses its list only by ending. So when it went while arrtery was looking all the time, a person did that. When nobody was looking since it was last seen, and nothing at all is there now, of anybody, the owner is asked (`vanished_together`). Nobody was looking until the client answers again, and for two minutes after that, because some show for a while what they last had. A client that ends and comes back between two looks is still taken for a person.
- Nothing that moves is hurried. After ten minutes, two hours or twelve hours without movement (tonight's, recent, back catalogue) another post is tried beside it. After six hours, a day or three days it is given up. The second clock stands still while something on our side is in the way.
- Whole files are taken before a job is let go, however it ended.
- **A large copy holds up nothing** (`server/app/porter.blood`). Each grabber has a second task that brings its files to their places, one after the other, because two copies at once only make a disk slower. The look waits three seconds for it, which is enough for every move within one disk, and is told `Haul.busy` after that. Until the file is there nothing is decided about its order: it does not count as standing still, its job is neither let go nor missed, and an order that the owner stopped waits for the end of the copy, which is thrown away then. The other orders go on.
- One video for one ordered unit needs no name. In any other case a video that does not say which episode it is stays where it is for a week, and the owner is asked. Meanwhile another post is tried beside it. Whatever is thrown away in the end is named in the news.
- A post counts as failed from the moment its order is settled, not only when its grabber has let it go. The ledger refuses it in the same step in which it would open an order.
- What a client does not list just now, because it is starting or takes a job from one list to another, its extension shows for a minute at most and says so (`Job.listed`). Nothing is judged by such a job, and as long as there is one, no other is missed either. Looks less than five seconds apart count as one when a job is missing. Somebody may press something at any moment, and clients take a job from one list to another in their own time. Of several jobs that are missed one after the other, and nothing is left, none is taken for removed by hand.
- What the owner picks is ordered whatever deciding thinks of it, also when it failed before (`Order.chosen`). What was on its way for the same unit gives way, and its post is not blamed. When it is being brought to its place at that very moment, it does not stay, and what one still brings that had more to bring makes way for the pick (`Order.rivals`): the last word counts, whatever comes first.
- A finished job that somebody else began becomes an order when the owner wants it filed (`Order.goes_by`). Its files are copied, and its grabber is asked for nothing else.

What the core needs from others is a handful of services: `Ledger` and `Library` (`store`), and `Disk`, `Names` and `Sources` (`app`, over `native`, `parse` and the extensions). `app.Disk.Rooted` is the disk, and wants to be told where grabbers put things: `app.Overheard` around each of them does that. `core.ledger_laws` says what a ledger must keep; run it against every one.

## Torrents

Three extensions, and nothing in `core` knows what a torrent is: `torznab` finds them, `qbittorrent` and `transmission` fetch them. What both programs have in common is in `server/shared/torrents`, as pure rules over plain structs, so another program needs only the words for it.

- **One torrent is there once, however many want it.** An order travels as a tag, `[k3-17]`, and in the name of the folder its torrent gets for itself. The tag goes when the order is over; the folder's name stays and says for good that arrtery began this and may end it. So nothing about sharing has to be remembered here, and a restart, or weeks without arrtery, change nothing.
- **What a person added is theirs**, also when an order asks for the same torrent: it gets a tag, which goes again, and nothing else is touched. When they switched some of its files off, another copy is looked for.
- **Lent while it is shared, yours after that.** The library gets a second name for the file, or a copy on another disk, as soon as that file is whole. When sharing is over the program is told to stop, and what nobody has taken yet is moved. What was let go is deleted with its files once it was shared for long enough.
- **For how long** is one choice with a default that needs no question: until as much is given back as was taken, and two weeks at most. What a site asks for comes with the parcel (`Parcel.extras`) and goes first. In qBittorrent both are the torrent's own limits, where a person sees and may change them. Transmission knows no limit of days, so there a label says what was meant and arrtery counts.
- **One that nobody has** waits with `Supply`, whatever its site said about how many share it. Somebody who promises and sends nothing does not make it look alive (`Notes.gets_nowhere`). After ten minutes another is tried beside it, and after six hours it is given up, a day or three for what matters less.
- **A source looks into what it hands over.** A `.torrent` has to hold a video of about the size that was promised. A magnet link says nothing, so the same is asked as soon as somebody has told the program what is in it.
- **A folder that was one order's own stays behind empty**, weeks after arrtery let go of what was in it. Once a day `app.clear_husks` removes those whose order has been over for a day. No grabber has to know of it.

## Usenet, without another program

`server/extensions/usenet` is a Grabber that fetches by itself. An extension like that is an **engine**, and gets three things that others do not need. All three know nothing of Usenet:

| | |
|---|---|
| `arrtery.Line` | A connection to a host and a port that stays open, with or without TLS. It checks certificates, always ends, and has the same words for trouble as `Web`. |
| `arrtery.Bench` | Two folders and nothing else of the disk: `Home`, small and safe, for what the engine has to remember, and `Work`, where files grow. It opens, writes at a place, settles, renames in one step, and follows no link. |
| `Grabber.work` | Runs beside `look` and `put` for as long as the connection is there. When it is over its task is cancelled. |

`native.Lines` and `native.Benches` are the real ones, and `Line.Canned` and `Bench.Pretend` those for tests. A call to C that waits keeps a processor from everybody else in arrtery, and two of those stop a small server. So neither of them waits in C.

```
put ─▶ drawer: list, order ─ look ─▶ fetch ───▶ check ─▶ mend ─▶ unpack ─▶ leave out ─▶ "Title.[k3-17]"
                              STAT    ▲  │ BODY    │ par2: so many blocks more
                                      │  ▼         │
                                      └──log       └──▶ fetch just those
```

- **Nothing is running while nothing is ordered.** With the first order a shift begins: somebody for each connection (`hands.blood`), somebody who mends and unpacks (`mending.blood`), and one who keeps watch and writes (`shop.blood`). What is next, and for whom, is decided by rules over plain structs under one lock (`post.blood`, `board.blood`). Ten seconds after the last order they all go home. Idle connections are closed after fifteen seconds, with a word, and nobody dials before there is something to ask that very server for (`Board.has_work`): whoever signs in again and again for nothing loses the account.
- **The first look costs next to nothing.** A server is asked whether it has 64 articles from all over a post, and 600 more when some are missing. When there is no doubt that more is gone than is there for repairs, three of the missing ones are asked for themselves, because some servers say that they lack what they have. If those are gone too it is said at once, and nothing was fetched. A server that does not know the question, or gave a wrong answer to it, is not asked it again during that shift, and the articles are fetched without a first look. What seems to be missing in the others is asked for first. While fetching, holes are counted in blocks as soon as it is known how large those are. Until three hours after it was posted nothing is gone for good: it waits with `Supply`.
- **One article, straight to its place.** It is decoded while it comes, 256 KB at a time, and written where it says it belongs. Before that it has to say something that can be: within its file, the same size of file as the others said, and nowhere that another piece is. Afterwards its length and its sum have to be right. If not, it counts as missing at that server and the next one is asked. A connection needs half a megabyte of memory, whatever is fetched.
- **Several servers are asked in order.** Those that are switched to *Only for what the others lack* are never asked for anything else, not even while the others are away. When they are away, what they have waits for them, and only what they said they lack goes to the others. What is bought by the gigabyte is counted, also what broke off in the middle, and written down as soon as it is used up.
- **Nobody is given up for one no** (`Desk.is_hopeless`). Whoever waits for a server says so. It is not waited for any more when another one can be asked and it said no once more, five minutes after the first time or later; a quarter of an hour later where it was the name, the password or the account, because one such no may be a mistake; an hour later where somebody else has all connections. That is said right after a try and never by the clock alone, and only until its next try is due. When all of them were away it was our own line, and as soon as one is back the time of the others begins anew. A post that lacks something which such a server may have is not called gone (`Flaw.Unasked`). When none can be asked, nothing is said about any post.
- **An article is to blame only when others come.** What a server says of itself or of an account ("502 quota", "400 unavailable") says nothing about the article that was asked for. So after a no the next question decides: when that is answered it was about the one article, and when it is refused as well the server is left alone. An article that is refused, or that breaks the connection before anything else came over it, is asked for again after all others, five, ten and twenty seconds later. Only when the server has handed out something else each time in between does the fourth no count as "lacks it". When nothing else is left to ask for, one that came before is fetched once more to find out (`Errand.Prove`).
- **One refused post alone is no word on the server** (`Board.in_doubt`). A server that lets us in and refuses all it was asked for may be in trouble, or it may be the post. Only another one shows which. So the engine says that it is stuck and takes one more order all the same (`View.doubt`), which is asked for at once and before the others. When that is refused as well the next one has ten minutes to wait, then half an hour, then an hour each, because every one has a price at its site.
- **A post that a server refuses holds up no other** (`Sour`). After the first no all others go first there. Then it is asked for one more article each time the server has shown that it is well, by what it hands out of others or by one that came before. When five were refused like that and nothing of it ever came from there, the next server is asked for all of it.
- **A refusal never says that something is gone** (`Post.denied`). Servers have trouble for minutes that only some posts notice. So when all that is left to blame are refusals the post is put aside (`Stage.Refused`), where it takes nobody's place, and is asked for again after a minute, two, five and so on for an hour. Then nobody knows (`Flaw.Unasked`), and it is out for a day and not for four weeks.
- **How much of a file there is, is known from the articles.** Each says how long the whole file is. When all that is listed has come and does not fill that, something is missing, whatever the subject counts, and when it does fill it nothing is. A subject alone never condemns a post.
- **How a server says no decides how long it is left alone** (`talk.blood`): a wrong password for a quarter of an hour and then longer, up to six, too many connections for half a minute, whatever else it says beside that, as long as it is these it counts and not the tries, trouble of its own for seconds. As long as nobody is let in one goes first, and the others wait to hear. To be let in does not end it: only an article does, or that it is not there. So a server that takes every password and then refuses is called as seldom as one that is away. What it says to a question after it let us in is never taken for a wrong password. An answer has a minute, and an article as much longer as it takes at 2 KB/s, so that nobody who sends a byte now and then keeps it from the next server. No more dial at a time than are in. When a server lets in some of us and not another, that is how many there are, whatever it says about it: each has words of its own for that, and some only hang up. After ten minutes one more tries. And whatever comes of it, a server is dialed as often as it takes to open every connection twice, and after that once in four seconds or about as often in a minute as there are connections (`Desk.is_rested`), because whoever signs in hundreds of times a minute loses the account.
- **As many questions ahead as the way is long.** While one goes there and back others can come in, so a hand asks for so many that the line is never empty: two for a server nearby, up to twelve far away.
- **Killed at any moment.** Of each order there is a small file that says how it stands, its list, and a log with a line for each article, written some 30 ms after it. What a kill costs is what was on its way. A power cut could take back more: so everything is settled now and then, the log says so, and what stands behind that is read again and held against its sum before anybody believes it. Before a file gets another name, which is when mending begins, all of it is settled. `newsroom_tests.blood` ends the engine after any change of its disk, with and without the power.
- **What has a hole is right only when a set says so** (`check`). A film with noughts in the middle opens, and says how long it is. So for each file with a hole in it, by the log, there has to be a set in order that describes it, or that it went into. Otherwise more volumes are fetched, those that go by its name first, and when there are none the post is missing a part. Every set is looked at before that is said, because a small one may stand beside one that has enough. Only subtitles with a hole are left out and the rest is taken.
- **Only a whole thing is ever handed over**, by one rename, as the last step. Samples, words about the post, `.par2` files and programs stay out. What has a riddle for a name gets its real one from the set for repairs, or its ending from how it begins, and a film that is alone the title that was ordered.
- **The disk may go away and come back.** A folder that the owner named has the same small file in it as those of the library ("Folders that come and go"), because the empty folder that a disk leaves behind would look like an upload with nothing in it, and fill the wrong disk. So the bench is asked again before a file is made, and before it is believed that something is not there. Meanwhile every order waits with `Storage`. When the disk is back, whatever was being fetched begins again from its log, as after a crash.
- **Whoever is at an order says so first.** One that ended arrtery eight times in a row, without a hundredth of it coming in between or a minute passing, is left alone, because what is in a post is made by strangers. After three times nobody knows which of several it was. Then each is opened by itself, and those that get somewhere are cleared (`Board.to_open`).
- **There is an end to mending.** A post may take half an hour and a second for each megabyte, and so many rounds for the keys of its locks. What is refused five times although the disk is well and has room is the post's own fault, and not the disk's. A disk that takes nothing more although it says that it has room is tried with a megabyte before anything is fetched again, and less and less often.
- **What an order leaves behind goes, sooner or later** (`sweeping.blood`). A network share does not delete a file that somebody has open, whoever that is, and not at once when it is closed. So nobody mends before those who fetched have closed all they had open, also files for repairs of which only the first piece was needed. One file that cannot go keeps no others, which is what the bench promises (`Bench.remove`), and what is left is tried again after two seconds, four and so on, up to some ten minutes, for as long as it is there. A task of its own does that, and no download waits for it. The drawer of the order stays for as long, without the order in it, so a restart changes nothing about it. Only folders of this arrtery ever go, by the number of an order or because it has written them down, and that is so as well when its connection is taken away: another one may work beside it. None goes that an order still needs, and none while the disk is away. After an hour it is one of the `hints` of the connection: a sentence on its page, and no trouble. What is finished has its place a moment before anybody can say so. When the order is over in that moment nobody else knows of the folder, so it goes before the order does (`clear_untold`).
- **What nobody needs holds nothing up.** A set for repairs may describe a sample that was never posted, or the film inside of the archives. When all that is listed came whole it goes on to unpacking, whose checksums decide. Folders in names stay.
- **By hand.** A list that somebody puts into the folder `add`, beside what comes in, is fetched as well. It is theirs: copied, and forgotten when they take it away. A list that cannot be deleted, because somebody still has it open, holds nothing up, and is not fetched again for as long as it lies there.

**How fast.** `server/extensions/usenet/weigh` measures it, on a fast desktop processor. Decoding and summing take 4,700 MB/s of one processor, and with writing 1,800. From a server on the same machine over four connections with TLS 520 MB/s came in, and of a gigabyte that took 3.3 seconds of a processor: nearly all of that is TLS. A gigabit is 120 MB/s. So what limits it is the line, then TLS on processors that cannot do AES by themselves, then a disk that turns, which has to write everything twice when it was packed. An engine with nothing to do needs a thousandth of a percent.

## Files that came damaged

What is posted on Usenet loses pieces, so most posts bring `.par2` files: a few more blocks than there are, from which any that are missing can be worked out, whichever they are. `server/shared/par2` reads and uses them, by the [specification](https://parchive.github.io/doc/Parity%20Volume%20Set%20Specification%20v2.0.html) and without any other program's source. It touches no disk: whoever uses it hands it `Bytes`, a `Folder` to change, and a `Watch` that hears how far it is and may say stop.

```
read_sets(there) ─▶ Set ─ look(set, there) ─▶ Look ─ mend(set, look) ─▶ Mended
                                                │                        │
                 enough(volumes, look.missing())┘      Lacking { missing, spare }: fetch more, and go on from there
```

- **What is known is not read again.** Whoever fetched a file knows the checksum of each piece. Put together (`There.pieces`) they are the checksum of the file, and what did not come says which blocks are missing. So of a download without a flaw only the first 16 KB of each file are read, to know which is which, and of one with a hole in it everything is read once, while it is mended.
- **Names mean little.** A file is known by its beginning, then by its name, then by its blocks. One whose beginning is damaged and whose name says nothing is known by its length and by the blocks that are where they should be. Files under other names, pieces of one that somebody cut up (`.001`, `.002`) and blocks that moved because bytes are missing or too many are found. That last one goes over every byte, so it is done only while there are not enough recovery blocks for what is missing.
- **Proven, then placed.** Every block that is read is held against its CRC-32, and every block that was worked out against its MD5. As all the others went into it, that proves those too. Until then it is in memory or in a file of its own. Then it is written over what was damaged, which was of no use, and nothing else in the file is touched. A file that has to be put together is written beside and gets its name when it is whole. So it can be ended at any moment, and whoever looks again goes on from what is there.
- **As much memory as it may have** (`How.memory`, 256 MB). When what is missing does not fit, the first stretch of every block is worked on, then the second. Nothing is read twice for that. And as many processors as it may have (`How.hands`, half of them), in portions of some milliseconds, so that everything else in arrtery gets its turn.
- **Nothing in a set is believed because it says so.** A packet has to lie within its file and have its checksum, numbers are held against what can be before memory is asked for, a name cannot lead out of the folder, be longer than a disk takes or lie where another file is, checksums that are never right are looked into only so often, and of thousands of blocks that claim one CRC-32 only a few are compared.
- **It says what may go.** Pieces and copies that a file was put together from are no longer needed (`Mended.left`). Others that it took blocks out of may be more than that, such as archives with the file in them (`Mended.drawn`), and whoever asked decides.

The work itself is counting in a field of 65,536 elements, and is done without special instructions: `planes.blood` says how. Measured with a film of 20 GB in blocks of 4 MB that was made up in memory (`server/shared/par2/weigh`, on a fast desktop processor):

| blocks that are missing | with five processors | with one |
|---|---|---|
| 1 | 17,400 MB/s | 5,100 MB/s |
| 10 | 8,000 MB/s | 2,000 MB/s |
| 100 | 1,100 MB/s | 280 MB/s |
| not known, so everything is read and checked | 3,300 MB/s | 860 MB/s |
| bytes missing in the middle, for what lies behind until the next block is found | | 470 MB/s |

`tools/world/par2.py` writes such sets for tests. It shares nothing with the code above, and its packets are the same, byte for byte, as those of a program that everybody uses.

## Looking and fetching

`server/app/fetching.blood` starts a task for each connected source and grabber, and three more.

- **A layer lives as long as its connection's settings.** The task that looks after a connection holds the layer of its part, because parts remember things between two looks. When the settings change it begins again, and a grabber counts as not met.
- **One line in front of each source** (`Lines`). Everybody who wants to know something from a site stands in it, and gets an answer from the task that holds the layer. So a site is never asked two things at once, and what is asked for tonight goes before a back catalogue. That task asks what is new as well: every quarter of an hour while somebody waits for something, every three hours otherwise, and never with more than a third of what the site allows in a day.
- **Two tasks seek**, by the same rules. One is for tonight: what was just asked for, and what has just come out. The other is for the rest. They wake when something around a title changes (whatever open pages are told, they hear), and otherwise sleep until something is due.
- **A site that says "no more today" is asked nothing until then.** Whoever stands in its line gets the snag it gave, and of one round all its other offers are left out.
- **Only the opened parcel says how large something is.** When that is more than a tenth off what was offered, size and room are judged again, and an offer that lied is set aside.
- **What was offered is kept for six hours** (`Finds`), by title and only in memory. So the next upload follows a dead one without asking anybody, an answer about a name is used at once, and the page with all copies fills as the sources answer. What the names mean is read anew each time.
- **The line in arrtery is short too.** Of one title no more than four orders wait for a grabber, and four of everything that is not for tonight. Each grabber has a line of its own: what waits for one that is paused keeps nobody from ordering at another, and what is looked for next is for the first that can work (`core.whose_turn`). The rest is known to be there ("Found") and is ordered when there is room: a parcel that is fetched today for next week grows old, and every one is counted by its site.
- **Nothing is looked for that could go nowhere**: without a source or a grabber, without a folder for its kind, or while the disk of that folder is away. Its status says which.
- **Nothing is fetched that is there already.** While a folder was never gone through to the end, nothing of its kind is looked for. Nor is a title while something lies in the folder that nobody knows yet and that is called the same. Its status names that folder, and it is looked for within seconds once the owner has said what it is. The same goes for single episodes that a video in the title's own folder could be, as long as only the owner can say which it is. What somebody has just asked for is looked up before the folders are gone through further, so that its own videos find it.
- **Others put things there as well.** Between two looks at a root there are six hours. So before anything is ordered the task of that root looks into the folders of the title, and into those that are called like it, at the top and in the drawers that it knows from what is in them (`server/app/peeks.blood`). When a video is there that is not on the books, all of the root is gone through first. The very same look is taken once more before a file gets its place, because a download takes long enough for another program to be faster (`core.beside_nobody`): what is finished waits until it is known what that video is, or until only the owner can say. What was written down and never moved is planned anew after every pause (`core.think_again`). While nothing of a show is here, any episode of it that somebody files is looked at first, because it says which folder is the show's own; after that only one that ours may be. Nobody waits for a look that does not come: when the owner stopped recognising, or a list wants a key, the sentence says so, and only the very same thing waits. A folder of the title that is not where it was is looked for before it is made anew (`core.stay_at_home`). A second way to a video, as somebody has who sorts with links, is no news.
- **What cannot be read may be what is wanted.** Nothing is fetched that may be in a folder that cannot be read, going by its name, the title's own folder and the season it says (`core.may_hide`). The status names the folder. What is finished waits for the same, and for no other folder: the rest of a show goes on. A folder whose name says nothing about what is in it, such as "Kids", or a link to another disk, may hold anything (`core.may_be_drawer`). So whatever is asked for and has nothing here yet waits, and the owner is asked once for all such folders of a root whether to go on. The answer is about the folders and not the title. It can be changed where the folders are in Settings, and is forgotten when they can be read again.
- **What the owner picked is written down** (`pick`) before anybody is asked for it, and so is every yes to a suggestion. When its source has trouble, any other that lists the same upload is asked, and otherwise it waits, asks again after a minute, five and so on up to six hours, and the page of its title says for what. Nothing else is fetched in its place. Only a `Fault` ends it, or a month.
- **A show that counts by the year** is asked for by its day, because that is what its posts are called.
- **A film that is only in cinemas** waits until it can be watched at home, and an episode until it airs. `early` on a want lifts that, and then what was posted before it was out may be the thing itself.

**Names that could mean two things.** When nothing certain is there for a unit and something unsure is, the owner is asked about one name. `core.Lexicon` knows what that answer says about others: whoever writes a namesake's title without a year means the same one next week (`habit`), and whoever counts episodes one way does so for the whole show. An answer to any other doubt is about that one name. About how a show is counted there is one question for a season and not one for each episode: see "Numbering". A question goes away by itself when nobody waits for its units any more, or when what others wrote has answered it meanwhile.

**Better copies.** Whatever turns up for a title may be better than what is here. While the only copy there is cannot be seen, no other one is fetched, whoever asked for it. Better is only what is sharper than the sharpest copy there is, up to the look that was chosen, or a repair of the very same one. What is sharper than was chosen stays. It becomes a suggestion that names the files it would replace, once, and is only ordered when the owner says yes, or has said for good that arrtery may replace copies by itself. A copy that does not say how sharp it is is never replaced on a guess. The old file goes when the new one is in its place.

**While nothing happens** all of arrtery takes a tenth of a percent of one core, on a fast desktop processor with 75 titles, one source and one grabber, and asks the grabber once in fifty seconds.

### Taking archives apart

An engine that fetches posts by itself needs what is in them, and posts are archives: mostly a video that lies in fifty volumes of a RAR as it is, now and then one that is packed, locked, or an archive in an archive. `server/shared/unpack` does that, and touches nothing itself: it asks a `Folder` for pieces of what came and says which bytes go into which new file. `plan` puts files together by their names, or by what is in them where names were scrambled, and `Work.run` does the rest.

| | |
|---|---|
| RAR 5, and RAR 4 since version 2.9 | in volumes with either kind of name, as it is or packed in any way RAR has, solid, with files or names locked |
| 7z | as it is, LZMA, LZMA2, PPMd, Deflate, with the filters for x86 programs and for sound, files or names locked |
| zip | as it is, Deflate, LZMA, with WinZip's lock and the one from 1990, cut by a zip program or not |
| `name.001` | a file, or any of the above, cut in pieces |
| archives inside | three deep. One that cannot be opened stays as it is, and what lies beside it is not lost |
| a small one that does not open | such as subtitles behind a lock: left closed when a film came that is ten times as large. Without a film, or when it is as large as the others, the post fails |

Whatever else there is ends as `Foreign`, with what it was packed with: a RAR from before 2002 or in the new way of RAR 7, and in 7z and zip BZip2, Zstandard, Deflate64 and what is only done to programs. None of that is met in posts of videos. So there is no runner for `7zz` or `unrar`: an extension may not start programs, and handing files of strangers to one more program is a risk that nothing here is worth.

- **Nothing an archive says is believed.** Names lose their way out of the folder, what hides or turns letters, and what Windows keeps for devices, and get a number when a disk could take two for one. Links and devices stay inside and are listed (`Work.left`). Files that lie on top of each other, counts and sizes larger than what holds them, and locks that would take hours are refused, before much is done. So are ten thousand locks that take a second each: whoever hands over the `Folder` counts them (`toil`).
- **There is an end to it** (`Terms`): so many bytes altogether, which is the less of what the order promised and what the disk has room for, so many files, so deep, and so much memory. Archives that are opened in turn do not count, but what is in them does, so for a while the disk holds both.
- **Programs are told apart** (`Made.sort`), by their names and by how they begin. Nobody but the caller decides what that means, and nothing is ever made executable.
- **A checksum is compared wherever there is one**, for each volume and for each file, and what is wrong or not there is named. A wrong password is not taken for damage: RAR 5 and zip can tell, and where a format cannot, it is seen by how the file begins, or by a checksum that is wrong although every volume is right. Each file may have a password of its own.
- **It can be stopped at any piece**, and goes on from the last `Work` that was kept. A file that lies there as it is goes on in the middle. One that is packed begins anew, and so does all that was packed as one with it, but nothing is written twice.
- **Volumes are opened one after the other**, only when they are needed. So it can begin while the last ones are still on their way, when `Folder.piece` waits for them.

From memory, on a fast desktop processor, by what comes out: 3,400 MB in a second as it is; 330 behind a lock; 390 to 480 for RAR's packing, 450 for Deflate, 80 for LZMA2 and 10 for a RAR that was packed as text.

## Files

```
Paper Lanterns (2024)/Paper Lanterns (2024) - 1080p.mkv
Harbour Lights (2021)/Season 01/Harbour Lights (2021) - S01E02 - Low Water.mkv
```

A title's folder is chosen when it first needs one, and kept, whatever the title is called later. When something of it is here already it is the folder with most of that, and it moves for nothing less than another folder with more than half of all there is, or when nothing is left in it (`core.home_among`). So a show that another program looks after as well does not lie in two folders. What lies in a drawer among others is no folder of its own: what comes for it gets one inside that drawer. The folder of a show is the one that is called like it, whatever that could mean besides ("The Four Seasons (2025)") and whatever the folders in it are called (`core.home_by`). An episode goes to the others of its season, also where that is "Season 1 (2021)", "01" or "Book 1 - Water", or no folder at all (`core.season_folder`).

Names are composed Unicode (NFC) without anything a filesystem refuses. A path read from a disk is kept exactly as the disk spells it, and compared whatever the spelling.

A single file missing from a healthy root for three looks and two days is gone. Two or more, or all there is, are asked about.

### Believing a file

A finished file is opened before it moves. What is on the screen is the truth, and a name is only a promise (`core.doubt`):

| | |
|---|---|
| **Damaged**: it is broken | it does not open, has no picture, does not say how long it is, or more than a hundredth of it should come behind its end and does not |
| **Unfit**: it is whole, and something else than it said | it runs for less than half or more than two and a half times what the lists say, is less sharp than its name (a "1080p" that is 720p inside), is much smaller than its post, has no sound although it was made in 1930 or later, is locked by whoever sold it, or is of a kind nobody can look into. Or it would take the place of something better: see below |

Either way that post is not tried again anywhere. A file that is sharper than it said is welcome, and is called what it is.

**When the lists are wrong** about how long something runs, every copy would be as wrong as the next and it would never come. So a second opinion counts (`core.agrees`): a copy that is refused for its length alone is remembered (`measured`), and when another upload runs equally long, or an episode of the same season that is here does, the copies are right and the list is not. It costs one download. But fakes are often all the same clip, padded to the size of a film. So something of less than ten minutes is never believed, nor a film of less than two thirds of its length or an episode of less than one third, nor anything that would take the place of a copy that is here, which is the better witness. A witness for an episode is of the same season, and never a clip of less than ten minutes. The owner has the last word: whoever picks the very same upload again, knowing how long it runs, gets it.

**What is here is not traded for something worse** (`core.loses`). Lists count advertisements and may be wrong by half, but the copy that is here has been opened. So one that would take its place is refused when it runs for clearly less, by more than a twentieth and two minutes: that is half of the film, or another cut. It is refused as well when it is spoken in none of the languages people here want to hear and the old one is. A copy that says no language counts as one that does. Whoever asked for another copy because this one is something else and longer is believed when the lists are nearer to the new one. Somebody who picked it is told why, and gets it by picking it again.

### Looking into a video

`media` reads the headers of Matroska, MP4, AVI, MPEG-TS and DVD files itself. It goes by what is in a file and never by its name. It is given a service that hands out pieces of 128 KB and mostly needs one of them, two when the facts stand at the end, and never more than 64 pieces or 25 MB, whatever a file claims about itself. A language is always "en", also when the file says "eng" or "en-US". It also says how many pictures there are in a second, and which subtitles are drawn instead of written. A Matroska track without a language is English, because that is what the format says and what programs do.

**The library that was there before** is opened too, by `open_videos`: one file at a time, a pause of at least a second and three times as long as the file took, and nothing at all while somebody is watching. What it finds fills in looks, lengths and the languages of sound and subtitles, and outweighs what the name said. `inside` has a row for each file that was opened, so it goes on after a restart where it was, and a file is opened again only when its size changes. The row is written before the file is opened: one that ends arrtery gets two chances and no more. One that does not open is looked at once more a day later, because somebody may just have been copying it, and only then is the owner told.

### Moving files

`app.Disk.Rooted` is `core.Disk` over the two roots and the folders of the grabbers. It promises this:

- **At any moment a name in the library is what it was before, or all of the new file.** On one disk a file is renamed, or gets a second name when its grabber still uses it. Everywhere else it is copied to a hidden name beside its place, flushed, compared in size, given the rights of its new folder, and then renamed. The original goes last.
- **Nothing is written over**, except the file an order was meant to replace, and that one only while it is still the file arrtery knows. The new one is proven and in its place before the old one goes. Hours can pass between choosing a place and using it, so the disk refuses in the same step as the move, and another place is chosen.
- **What a crash leaves half written** is called `.arrtery-<which arrtery>-<hash>.part`. It is hidden and its ending is no video's, so neither our own walks nor media servers take it for one. Whoever does the same copy again finds it by its name and begins anew. Any other goes when the root is gone through; that of another arrtery only after two days, because it may be writing.
- **A lot can be said in the hour that a copy takes.** Before it begins, when it is done and when it is written down, it is asked whether anybody still wants it: when the title was taken out, the order stopped or another copy picked, nothing of it stays. Only where it had to be written over the old file, or that one is deleted already, it stays and the books say so, because the owner would be left with nothing. When they took the title out with its files, that is what they want. When another folder was chosen, the copy is given up before it gets its name, the original is still where it was, and goes to the new one.
- **"Nothing is there" is only believed of a disk that is there.** What is at a place is believed at once, but before a "no" and before anything is written, our file at the top of the root is read again. In a grabber's folder it is enough that the folder is there and nothing should be mounted on it.
- **A grabber is trusted in its own folder only**: the one it names itself (`View.puts`), as `app.Overheard` hears it, and any folder with the number of one of our orders in its name. `arrtery.MACHINE` is not a root for anything else. No link that leads out of there is followed, and none is moved or copied. In the library links are the owner's, who may have spread it over several disks, and they lead where they led when it was gone through; only the link goes when one is taken away.
- **Folders and files get the rights of the folder around them**, so whoever looks after the library can look after what is new in it. A file never loses a right it had.

`server/app/kill/kill.py` proves it: it ends arrtery with `SIGKILL` before and after each step of eight downloads, twice in a row, and looks at every file each time.

**Over a network** the same steps should hold. This was reasoned through and not tried on a real share:

| | |
|---|---|
| SMB has no hard links | a copy is made. The space is needed twice for as long as the grabber keeps its own |
| Not every disk can refuse a taken name in the same step as a rename: NFS, exFAT and some SMB servers | a second name is made and the first one removed, which can. Where there are no second names either, somebody looks right before. The gap is a moment, and only somebody using exactly that name in it would lose a file |
| Times come in steps of a second or two | they are never compared between disks. Whether a file changed during a copy is asked of the same disk twice |
| A file that is being played cannot be replaced or deleted | the disk says so, or says "not allowed" in a folder where arrtery may write. Both are taken for "in use", and it is tried again at every look |
| Nor can one that arrtery has open itself, or closed a moment ago | it closes what it is about to delete. What a file was copied from need not go before the copy counts: it lies in its order's own folder, and that is cleared at every look until it is gone |
| Asking what a file is takes milliseconds | no list is made of a library to file something: a filing asks about its own few places |
| The other machine goes away in the middle | a copy fails and is begun again. A rename has happened or not, and the next look sees which |
| It hangs | only what comes from that grabber waits, and the grabber is looked at all the same. After half a minute the root counts as away, and nothing new is begun there |

What cannot be had there: a power cut on the *other* machine may lose what it said it had written. And two things are different there. Whoever may only read a file may not settle it, so arrtery opens it to write to it even when somebody else wrote it. And the line may go away for a second and take along everything that was open: then a download begins anew from its log, as after a crash (`OnAShare` in `tests/e2e/test_usenet.py`, with a share that does both, and does not delete what is open).

### Room on the disk

A disk that is full stops everything else on it. So a fiftieth of it is left alone, at least 5 GB and at most 50, and a fifth of a very small one (`core.Space`). It is asked twice, and refused in words each time: before something is ordered, with all that is on its way to the same disk counted in (`Board.space`, which `app.space_for` fills), and before a copy is begun. A disk that has no more to give is a notice in Settings and in `/api/health`. What does not fit is a `Snag`, and no smaller copy is taken in its place, because nobody chose that. A disk that is full on the way leaves what was there and removes what it had of the copy.

## Folders that come and go

There are two roots, `tv` and `films`. The names are their ids and never change, whatever path they are at, so a library can move to a bigger disk and every `Place` stays true.

A disk that is not there leaves the folder it was mounted on, and that looks exactly like an empty library. So arrtery leaves a small file, `.arrtery-folder`, at the top of each root it may write to, with a random name in it, and remembers the name.

| The folder | is |
|---|---|
| has our file, with the right name | the one we know, even if nothing else is in it |
| has our file with another name | another disk. Away |
| has no such file and nothing else | what a disk leaves behind. Away |
| has no such file, and at least half as many videos as last time | the one we know, and somebody tidied up. The file is put back |
| has no such file, and fewer | another disk, as far as anybody can tell. Away |

Away means: nothing is deleted, nothing is ordered in its place, the owner is told, and it comes back by itself. Should the table be wrong, rule 3 still holds, because many files that vanish at once are asked about.

- **The file is written only when the owner chooses a folder**, and never into one that looks as if something should be mounted on it. A folder that could not be marked then is marked later, once it can be written to and has something in it. An empty one is never marked by itself: it could be the wrong one.
- **A folder that has such a file already keeps it.** It is how a library is recognised that moved, or that another arrtery looked after.
- **Choosing the same path again changes nothing**, because the app always sends both and one may be away. Whoever replaced the disk says so with `anew`.
- **Another folder forgets the old one**, unless it is the same library in a new place. That is so when it has the same mark, or when half of what we knew is in it, whatever way it is sorted now. It is known when the new one was gone through once, and until then nothing changes on screen. Titles that were here only because of a video go with it; what somebody asked for stays. During setup nobody waits for that: whoever looks into a folder and takes another has nothing to lose.
- **A folder without our file can be away too.** arrtery may only look in some, as with a `:ro` mount. One of those that is empty and was not is what a disk leaves behind.
- **Shows where films belong.** When most of the videos in the folder with films say which episode they are, or hardly any in the folder with shows do, somebody chose the two the wrong way round (`core.looks_swapped`). It is asked once, in place of what each of the things in it is, and nothing is looked up until then. `sure` says that they are right all the same.
- **Whether something should be mounted there**: it is certain when `/etc/fstab` names the folder, or one above it, and it is on the same disk as what is around it; also for an empty folder right under `/Volumes`. An empty folder on the system's own disk under `/mnt`, `/media` or `/run/media` is only suspicious. The certain ones are refused or away; the suspicious ones get a warning. Neither is guessed for a folder that is a disk by itself, as in a container.
- **One root inside the other is never harmless**, nor is one that holds arrtery's own folder, or lies in it: every film below the shows would be taken for a show and moved as one, and whoever clears away arrtery's folder would clear away the library. They are compared by what the disk says they are, not by how they are written, so links and capitals fool nobody.
- **A task looks at each root** once a minute, every ten seconds while it is away, and sooner while somebody is looking at the page (`Roots.watched`). Everybody else gets what it saw last (`Roots.seen`), and no matter how often they ask, nobody looks for them. A disk that hangs, as a network share does when the other machine is off, stops only its own task; after half a minute without a sign of life it counts as away. Looking writes nothing, so sleeping disks stay asleep.
- **Counting the videos** takes minutes on a big network share. It happens in the same task, after choosing, after coming back and once a day, and the number grows on the page meanwhile.

## What is in the folders

A task for each root goes through all of it: at the start, every six hours, when its disk comes back, and when somebody says so. It reads names and sizes and nothing else. **No video is opened, renamed or moved for recognising it.** What is inside is looked at later: see "Looking into a video". Only a small `.nfo` that another program left beside one is read, when nothing else says what it is. Links are followed when they lead out of the root, and once. A folder that cannot be read is not empty, a link that leads nowhere may lead to a disk that is away, and some shares list a name and do not know it when they are asked for it: whatever we have in it stays as it is. All of them are written down (`blind`), whether or not we ever had something there, because on a first day nobody has. Settings, the front page and `/api/health` name them, and they are tried again after a minute, ten minutes and an hour (`BLIND_AGAIN`).

`core.compare_root` says what a look means, and `store.take_stock` writes it down in one step. Only a file that is still as it was when the look began is judged by it, because hours can lie between, and filing goes on meanwhile. A file of another size in the same place is another copy, so everything that was known of the old one is forgotten, how sharp it is as well, until somebody has looked into it. A file that moved stays the same file, and its title's folder may be another from then on (see "Files"). A file that is missing while the very same look saw another copy of all its units was traded for that one: its record ends, nobody is asked, and one line a day says how many there were. Other programs trade copies all the time, and a question about each season they do hides the one that matters.

Videos that no File explains are **Newcomers**. They get the same care as files: one that cannot be seen is laid aside with what is known of it, and forgotten after three looks and two days, but never when the owner said something about it. A disk that was away for a week is not asked about again.

Another task takes one after the other:

1. **What belongs together.** `core.bands_of` finds the folder that is about a title: not `Season 1` or `CD2`, but what is around it. A folder with several titles is a drawer, and each of them is looked at by itself. So is another edition of a show in the folder of the first, "Larder USA" among "Larder", when both have the same episodes (`editions_in`). One or two that are there twice, or a season written in the one way and the next in the other, are one show. Samples, trailers and what lies in folders such as `Extras` are left alone and do not count (`server/core/extras.blood`). A word alone makes no episode a trailer: one that has a number, and "Trailer" somewhere in the name behind it, is an episode unless it is much smaller than those beside it.
2. **Which title.** A number in a name, as in `{tmdb-123}` or `[tvdbid-456]`, settles it. Then a title we have, then the catalogue. A name alone settles little, so everything else that is there is weighed: see [Which title it is](#which-title-it-is).
3. **Which episode.** All videos of a show are looked at together: see below.
4. **Or ask.** What is not certain waits as one question for the folder, with the best guesses. The answer is kept. What arrtery took for the wrong title the owner puts right on the page of that title: "It is something else" makes the folder a question again (`store.something_else`), with everything else of its name as guesses, and from then on nobody but them says what it is (`newcomer.isnt`). Where something else is in the folder too, that is said of the season or the video and not of the folder (`name_apart`), and one press is about all that goes together there. The word goes with a video whose folder gets another name (`keep_word`), and subtitles that arrtery had put beside it go. An answer that comes while the list is still being asked counts more than what comes of that (`Heard`). A number that somebody writes into the name of a folder later counts as well: when it is that of another title, the folder is looked at again. No title that is here is taken for a folder with the number of another one, however alike they are called. Videos that only do not say which episode they are, are one question for each season. The app shows all of these and what `/api/questions` has in one place, one at a time.

It asks for one title at a time with a pause in between, two to four questions for each and more only where several could be meant, so 2,000 titles take the better part of an hour. A catalogue that does not answer is left in peace for longer and longer, and no folder is blamed: the others go first. When one folder fails for the third time, the catalogue is asked about a title it knew before. If that is answered, the trouble is with this one: it becomes a question with the reason in it, the first day ends without it, and it is tried again once a day. While films have to wait for a key, shows go on. All of it is in the database, so it goes on after a restart where it was. The first look at a root hands over what it has seen every 200 videos, so that nobody waits for the end of it.

**What counts most** is the same for both, and in this order. The owner's word. A number that stands in the name of the folder. What the episodes are called, all of them together. The year, the country and the numbers of the episodes. What a media server says, or a small file beside the videos. And last, how many people know a film. What comes later settles only what those before it leave open, and never speaks against them. For titles that order is in `core.pick` and for episodes in `core.lay_out`, and nowhere else. Whose the videos are is settled first, and which episodes they are only after that.

### Which title it is

A folder says a name, and mostly no more. Two films have that name, or six shows, or the only one that has it is something else: of a folder "The Attic" with the first season of "The Attic of Fernside House" in it the list knows one show that is called just that, and it is another. A wrong match is much worse than a question, and a question that the files answer themselves is one too many. So `core.pick` weighs what there is, `server/app/finding_out.blood` fetches it piece by piece and only as long as it may settle anything, and these are the rules, the strongest first.

**The owner's word** and a number in a name of the folder. Neither is weighed. Once they have said which film it is, the year in its name is no question any more. Where two shows lie in one folder, the others of its season say more about a new video than a word about all of the folder.

**A show:**

1. **What its episodes are called** (`core.liken`). When half of the videos, those without a name counted in, are called as episodes of one show are, it is that one. One or two names are alike by accident, so it takes three, or for one or two that each has its very number too. When none is and at least two are called otherwise, it is not, and be it the only one of the name, unless most have no name but "Episode 3", here and there. In between they say nothing. What most of the videos beside each other say, such as "Dubbed", is no name of an episode. Nor is a counting word in front of one: "Chapter 3 - Salt" is "Salt" when the third episode is meant, or when the numbers run along with those of the episodes (`uncounted`). Any other number may belong to the name.
   A show whose own name only begins or ends alike, or that the list found by a name it has elsewhere, always needs three. As long as one is called just as the folder is, it also has to be plain that it is not that one (`Likeness.displaces`): either the list calls these very episodes otherwise there, or a whole season here is one of the other show from end to end, by name and by number. A list that says "Episode 6" or "TBA", or that does not have the number, is silent and not against it: new shows get their names later, and contests have a "Dessert Week" each. Only when a show is over and its list has no names, and those here have, somebody is asked.
   Names in another language say nothing against each other: a list has "Low Water" and somebody's files "Niedrigwasser". That is seen by the small words names are full of. Where the list in charge does not have a single one of the names, the second list is asked before it counts against the show.
2. **The country and the year** that stand in the folder. "Larder USA" is looked for whole first, because a foreign edition may be called just that, and then it is no other one (`core.is_edition`). Else it is "Larder" from there. When the list does not say where the only one is from, somebody is asked, and of two of which one is from elsewhere it is the other. A title that arrtery has already is never taken for a folder that says a country without asking the list. The year may be that of any season, or off by one.
3. **Which seasons and episodes there are.** Lists cut seasons in their own ways, so the right one may lack a few of the numbers. Those that lack a quarter of all more than it are out, unless they have as many episodes in all: 26 in one season are twice 13 elsewhere.
4. **The very name** before the one with an article: "Lamp" and "The Lamp".
5. **What a media server says**, or an `.nfo` beside the videos. It settles what is still open, as long as neither the episodes' names nor the year nor the country speak against it. Under another name something has to speak for it: the list knows the title by the folder's name too, or the year or the names of episodes agree, or most of the name is there. That its first episodes are numbered alike is true of nearly every show, and media servers guess as well. A name of its own is worth as much as one that the list knows: a server that calls it just as the folder is called, and has a number that leads to one title on the list, says what that title is called too (`called_there`), and all else is weighed as before. That is so for films as well. But when the list has another one that is called just so by itself, one of the two is a guess, and the owner is asked (`is_outnamed`). Without any of it, it is the first guess of the question, which says who said so. When it says something else than the only one of a name, the owner is asked. It never outweighs 1.

**A film** has a name and a year. One year off is the same film when there is none of that very year and only one is near, unless a media server or an `.nfo` says that it is another: then somebody is asked. Before any film is taken the list is asked how long it is, which it has to say anyway, and one that is far too short for the video is not it, however plain its name (`core.lasts`). Of several from one year it is the one that

1. has a length that the video can have, where only one does: ten minutes do not fill eight gigabytes;
2. a media server or an `.nfo` says that it is;
3. thirty times as many people know as any other (`votes`): a household has a film about as often as people know it. Below that somebody is asked;
4. is called just so, and not with an article, unless more people know the other.

A film without a year is never sure by its name alone, but it is when one of those two knows it. Where a name is only part of the other one, an `.nfo` is enough, and a media server has to share three words with it that say something. A film whose name differs by a number is another one, whoever says otherwise.

**How it is asked.** Names from a disk are composed (NFC) before anything is made of them, and keep their signs: "K.T. Moss" is found, and "K T Moss" is not. A number in brackets in front may be part of the name or somebody's counter, and what looks like a year behind it may be part of it too, so both are tried. How a list wants to be asked is its extension's to know: TVmaze's tries what stands there, then without the country, the part before the stroke, the part behind it, and without the first word, four times at most and only until something comes. TMDB is asked for the year as well, because of a name that a hundred films have only one page comes. And when all else leaves a show open and there is a key for TMDB, that is asked for the name too (`by_other_names`): it knows a show by the name it has in other countries, and the number by which TVmaze finds it.

**A season that is a show of its own.** When most of a season in a folder is called as nothing in the show is, it is looked up by itself (`part_off`), before anybody wonders which episodes these are, and is another show's only when it is called as the episodes of that one are, as plainly as above: a season that the list has no names for yet stays where it is. That is only done for a season of which nothing is here yet: other copies of one that is here may be called anything.
Where its videos have nothing but numbers, nobody can know. Then the show has the seasons that the list has of it, and the one that it does not have is a question by itself when the list has another show of that name which is no older and has as many episodes, or says that this one is over. Else it is late, or nobody has that season, and it is kept as what no list has. The question is looked at again once a week. The answer holds for that season alone, and for what comes to it later, and its videos are the episodes with these numbers there (`Lying.apart`).

**What media servers know.** When there are videos that nobody can name, each media server is asked once for all it has (`MediaServer.held`, `server/app/learning.blood`): 200 files at a time, with a pause in between. What it says is kept until the video is known (`held`), and whatever was asked about it is looked at once more, be it which title it is or which episode. New is what it had not said when it last came to the end, because it may fail on the way and then says the first half once more. So whoever connects one later gets the answers without doing anything. What was only the likeliest is listened for as well (`title.by_odds`): a film that thirty times as many people know, or that is a year off, and a show that only the numbers of its episodes decided. When a media server takes such a folder for something else, that is written down (`doubt`) and both are weighed (`weigh_doubt`). Mostly that comes to the same as before, and then nothing is done and nothing is said. Otherwise the news say what came of it. It is asked again for what came since, after an hour, three, seven and so on, for a day.

### Which episode each video is

One name says little. Whoever named a season had one list in front of them, and it need not be ours: it may count an episode that ours has as a special, cut a long one in two, or go on where ours begins a new season. So `core.lay_out` (`server/core/together.blood`) takes all videos of a show with their numbers and names, and lays them beside the list that the show goes by, in this order. First of all, a season of which everything is here and a few more that are called alike and as nothing in the list ("Second Helpings #1", "Second Helpings #2") has those left out when they are just as many as there are too much: then the others are its episodes in turn (`leave_out`).

1. **Number and name agree**: that is what it is. Names are compared by their words (`parse.Called`): dots, dashes, accents, "&" and an article make no difference, and "(2)", "Part Two" and "Pt. 2" are one. A name that only resembles counts when it resembles nothing else as much.
2. **The name is another episode's than the number.** One such name proves nothing, because it may be one that any episode could have ("Semi-Final"), or the list may have been corrected since. It is believed when those before or behind it are off by as much, when the list has no such number, or among the specials, which nobody gives the same numbers. A special that was shown within weeks after a season may be what that season calls its reunion.
3. **Parts.** "The Wedding" may be both parts of it or the first of two. Those behind it show which: if they are one short from there on, it was counted as one.
4. **What lies between** two that are known, as far from the one as from the other, is what lies between them in the list. Seasons that the list does not know are the same ones cut another way when all of them together are as many as the list has and none is missing. Where the list has a season and only begins it with another episode, 12 and 14 for the 13 and 13 here, nothing but the counts says so (`cuts_in`): then all of the later season is asked about, each with what it would be. Not while some of it is still to come, because then it is only not complete yet, and one more than the list has at the end of a season, such as a reunion, does not count when the others there or its own name say that it is just that (`is_one_more`).
5. **A number alone** is believed when nothing beside it says that it means something else, another name than in the list or none notwithstanding: names are translated and changed. It is not believed when its episode is taken, or is another video's by its own number, or when the names around it lean to one side (`lean`).
6. **What a media server calls it**, when nothing here says it: as long as its own name is no other episode's, no other video is that one, and the name is none that every season could have ("Reunion").

What is left is either **Unlisted** or asked. No list has a video whose number the list does not go up to and whose name nobody has, or that lies between two others where the list has nothing between them. It gets a unit of its own (`unit.unlisted`), which is shown, and never wanted. Once the list has it, that unit becomes the list's, with its file and its plays (`core.assign`). A question says what each video would be if one had to say (`likely`), but never where two answers are as good as each other, and never one episode for two videos: then suggesting one invites a wrong yes. The owner may also say that a video is in no list.

**It is done anew** (`store.next_to_lay`, `server/app/laying.blood`) whenever something may tell more: the list or the second one changed, a video came, the owner said something about one of them, or somebody was heard counting. `title.laid` is 0 until it was done since. What the owner settled and what was fetched as a certain episode is known, and never moved: the others go by it. When something did move, the news says so in one line for the show. No video is ever touched by this. Subtitles that arrtery put beside one for the episode it is not are taken away, and others are looked for.

## Facts about titles

What a catalogue says is kept with its name beside every single fact (`facts`, `ident`, `alias`, `unit_facts`, `unit_ident`, `number`, `poster`), apart from what the disk or a person said. One catalogue is in charge of each title. So all that one of them ever said goes in one step, `store.forget_catalogue`, as TMDB's terms want it; titles, files, wants and plays stay, under the names they have on the disk.

- **A unit is a number and nothing else.** A new list is laid beside the units there are by `core.assign`: first by the catalogue's own number for an episode, then by its place, and for a list from elsewhere by name and day. An episode the catalogue drops stays when it has a file, a want, an order or a play, or when the owner let it go: without that word it would be fetched again should it come back. Any other goes when three lists over two days did not have it, or another episode has its place. Until then the list is asked for every day.
- **Asked again in time.** A show that is on every day, one between seasons every week, a finished one after three months, an old film after two. Never later than after 150 days, and each title at its own moment.
- **An episode's day is the one on the wall where it was shown**, because daily shows are named by it.
- **What was there already is not new.** A file counts from when it was first seen, not from when somebody could say what it is, and the front page calls new only what came after its folder was gone through for the first time (`found` in `/api/overview`), however late that folder was chosen.
- **A second list for shows.** TVmaze is in charge of them. When there is a key for TMDB, it is asked as well how it counts each show, before anything that TVmaze said is used (`Catalogues.second`, `second_opinion`). What it says is kept beside the rest (`second`, `counted`), with all that it has and ours does not, and changes no unit until the show goes by it: see "Numbering". When it does not answer the show goes on without, and it is asked again later. `store.forget_catalogue` takes this away too.
- **Posters** are fetched once, made 480 wide, and kept in `posters/`. Another picture is another file with another name, so the name is its ETag. Those of titles that were only looked at go after a week.

## Lists

Rule 1 has a price: the status of every title has to be worked out. `store.Glances` remembers it for as long as nothing around the title has changed. Triggers move `title.changed` on, and a status also ends at the moment something comes out or is looked for again.

Measured with an invented library of 2,000 films and 500 shows with 40,000 episodes (`server/store/weigh`, on a fast desktop processor; the database is 21 MB):

| | |
|---|---|
| every title in order | 10 ms |
| the status of all of them, for the first time | 235 ms |
| the same again | less than 0.1 ms |
| a search | 2 ms |
| one show with 80 episodes | 0.4 ms |
| the totals of the front page | 9 ms |
| which titles have something that is wanted and not here | 2 ms |
| what is due in 200 of those | 28 ms |
| taking stock of 38,000 videos when nothing has changed | 220 ms |
| sorting 38,000 new videos by the folders they belong to | 300 ms |
| keeping 20,000 plays that a media server remembers | 300 ms |
| finding out which of our episodes they were | 420 ms |
| which of 42,000 files lack subtitles in one of two languages | 90 ms |
| whether that may have changed since | 1.5 ms |
| a page of plays, also of one person or title | 1 ms |
| how much everybody has watched | 40 ms |

## Numbering

A unit has an internal id. Numberings map onto it: `aired`, `absolute`, `scene`, and more when sources disagree. Changing where metadata comes from adds a numbering; it never renumbers a file.

**A show has one number for each episode, and that is the one its file has** (`core.numbers_here`, kept as `unit.season` and `unit.episode`). People know it by that, and so does every program that plays it. Lists count otherwise often enough, and none of them is right: one leaves out the weekly look back, one is a season ahead. So what is here keeps its number, whatever a list says. What is not here goes on from those beside it, by where the list has it: behind "S21E52" comes S21E53, also when the list calls that S20E53. A season of which nothing is here is called as those before it are. A new file gets that number, so it never lands beside the wrong ones. Where nothing is here the list has the word. No two episodes ever have the same number.

**Which list** (`core.go_by_second`). Where a show has two lists that differ, its videos were named by one of them. It is found out which: that of which fewer of the numbers, names and days cannot be. It takes three videos and twice as many to leave the list in charge, and a tie changes nothing. The show goes by the other one from then on (`title.goes_by`), and what only that one has, such as a look back, is an episode like any other: shown, wanted with the rest, and looked for. An episode is only taken for one that the other list lacks when nothing of that list was left over within a week of it (`Spotted.apart`). Names, days and pictures still come from the catalogue in charge where it has them. Release names are tried against every numbering a title has, and the answer is only certain when they agree or air date or episode name settles it. An episode's name even outweighs its number when it is long and clearly another episode's: shows get renumbered, and names stay.

### Shows that are counted more than one way

One list calls the pilot episode 1 and another a special, one cuts a season in two, one goes by the year and one by the number of all there ever were. Uploads follow whichever list their makers look at. Taken by the wrong one, a name is the wrong episode, and nothing in it says so.

**Joining** (`core.count_by`). A second list is laid beside our units by what the episodes are, never by their place alone, because the place is just what the two may disagree about. In this order: a number in common somewhere outside, where there is one; a name that only one has on either side; name and day; the day, when nothing else was shown on it; several of one day in turn, once a name among them has shown that both lists have them in the same order; a day or two apart, when both stand alone. A list of which less than half could be joined is about another show and is not believed. A number that the second list gives to something we do not have is remembered as that: a name with it may mean either. Of TMDB's other orders only the one that counts through is used, for absolute numbers.

**Reading.** A name is read by every count. Where all agree there is no question. Where they do not, one of these settles it, the first that can:

1. the day or the title of the episode in the name;
2. what the owner said about the same people, which is the uploader group that signed it;
3. how the same people counted before (`heard`): by names of theirs that said more than a number, and by posts of three different episodes or more that each came within a day and a half of what one list means and days after what the other does. Several copies of one episode are one;
4. what the owner said about the season, whoever wrote the name;
5. how the videos that are here are counted, when three of them or more show it (`title.telling`): they came from people like these. Not for shows that are drawn, which those who post them cut otherwise, and never for an episode that was not shown yet when the post was made.

Otherwise the owner is asked, once for a season of a show, and the answer counts for all names of that season. Half a season for one list is all of it for another, so a pack is taken only for what every count has in it, or for more when its people are known.

**When only one count is known** (no key for TMDB, or it does not have the show), nobody can see that a name is ambiguous. For most shows it is not, and a question about each would be worse than a mistake a year. So arrtery is as careful as the show is odd (`core.oddness`). There are four signs: it is drawn or from Japan; it has a hundred episodes or more; a season of it had a pause of two months, or two seasons began within 200 days; its first episode was shown three weeks or more before the second. One sign: a name with nothing but a number is taken, after all others that say more. Two signs or more, or a special: the owner is asked, once for the show. Names seen in the same season outweigh the signs, both ways: where their titles and numbers go together with our list, nobody is asked, and where they do not, somebody is, whatever the show looks like.

**Files** are read together, those of a download and those of a folder: they were named by the same hand, so what one of them says about how it counts holds for the others. Once the owner has said which episode one of them is, the rest of that season follow. For those in a folder there is more to go by, because all of a season lies there: see "Which episode each video is".

A title that shares its name with another real title is flagged when added. For those, a name alone is never enough: the release must carry the year, the country or the episode's name, or the air date must fit. An air date fits when it is in the name, or when the release was posted within three days of it.

Every word between a title and its episode has to be explained: a year, a country, a season, another name of the same title. One word that is not makes it another title. Words such as "web" or "German" are no exception. The same goes for what stands in front of a title, where only sites, groups, counters and the title's other names are expected, and for what stands behind a whole season: "Part 1", "First Half" or anything else that is not about the copy means that it may not be all of it.

## Media servers, wishes, subtitles and messages

- **Telling a media server.** Whoever puts, replaces or deletes a file of the library says so in the same write (`store.places_changed`, or `note_places` for whoever is not in the middle of one), so it is told even when arrtery ends in between. The loop of each server gathers for two seconds, tells it once (`changed`), and asks after three seconds, six, ten and so on whether people can play it (`shows`). After two and a half minutes it is told again, four times at most. A file that lay in the folder before arrtery came is not mentioned; one that somebody puts there by hand later is. Only the folder of the film or show that changed is looked into, never a library. A place that none of its libraries looks into is a `Setup` snag that names the folder. In a container, or on another machine, it has other names for our folders: see below. When it goes by another name than before, it is told anew of what it had not noticed. `shows` asks for the newest and then by name, so its "no" is quick and can be wrong for an old file under another title; nothing is deleted because of it.
- **What a media server calls our folders** arrtery finds out by itself. `MediaServer.held` says where every file lies there, in the server's own writing, and `core.Bearings` looks for the end of each path among the videos we have seen, the longest first. What stands in front of it is the same for all files of a folder: that is its name there. It has to be five files of three titles at least, nothing may speak for another place, and most of what lies there has to be ours, because a friend's library has some of the same films under the same names. For the name that arrtery goes by already any file will do. Then it is kept (`folder_there`) and everything goes by it: asking, telling and who watches what, on Windows too. All files are looked through once for that, when our own folders were gone through, and anew when our folders or what somebody typed changed, when it does not know a folder by that name any more, and else after an hour, three, twelve, a day and then once a week for as long as nothing was found. Two optional settings, which arrtery adds to the form of every media server, are for whoever knows better: what is typed there goes first (`with_found`), and what was found is shown in the form and never written into it. When a server has twenty files or more and none is one of ours, that is a `Setup` snag of the connection (`server_state.lost`), which leads to the form. No messenger tells it.
- **What a media server takes our files for** is evidence for what nobody can name: see [Which title it is](#which-title-it-is).
- **What a media server says of a play** comes without the names others know a title by. The extension asks for those once and keeps them for as long as its layer lives, so a layer belongs to a loop and not to one question.
- **Before arrtery was watching.** Plex remembers every play. Jellyfin remembers the last time each person saw each thing, and that is all there is to take over. It is read once, and later at each start and after each longer silence from four hours before arrtery last looked, because somebody may have finished something without us. Years of it take minutes to read, so a second task does that with a layer of its own (`server/app/recalling.blood`), and the first goes on asking who is watching. That one writes down what comes, five hundred plays at a time, because two who write about the same plays would undo each other's work. `core.from_past` says whether we have it: by person, title and time, never by the server's numbers.
- **One sitting is one Play**, through pauses, another device, and restarts of anybody. How long somebody watched comes from where they are and how much time has passed, so it is written down once a minute and nothing is lost by a power cut.
- **What a play was of** is found by its file, then by outside ids, then by a name that only one title has (`store.unit_on`). A play keeps what the server called it, so it outlives title, file and numbers. One that belongs to nothing we have is looked at again whenever the library has something new: on a first day the history comes before the titles do.
- **People** are one list (`requester`), whether they watch or ask, because they are the same people. Each connection has its own name for them (`requester_key`). Whoever comes by a new way and is called the same as somebody we know is that somebody, unless that connection knows both. The owner is whoever's account arrtery was given (`Person.own`); in a list of wishes a name alone makes nobody the owner, because the owner is never asked. The owner can say that two are one.
- **A wish** is remembered by the kind of list it is on and what that calls it (`wish`), and outlives the Want it became and the title, so that a no stays a no and what the owner took out does not come back by itself. `core.Asking.ruling` has the whole of it:

| | |
|---|---|
| the owner's own list | yes |
| the owner said no to this wish before | no, without asking |
| the owner took the title out, whoever had wished for it, or let some of it go | ask, also for somebody who may have anything |
| somebody who may have anything; somebody has a yes for it already; a film, or a show that has ended, that is here | yes |
| a show that goes on, and everything of it that is out is here | nobody is asked, and nothing new is fetched because of it |
| anything else | ask |

- **What the owner deleted comes back only on their word** (`Want.back`). Whatever they said before does not count any more: neither that they wanted another copy, nor which one they had picked. That a title was taken out is remembered by its numbers (`taken_out`), after the title and everybody's wish for it are gone, until they want it themselves. Its orders end without blame, so whoever took it out by mistake gets the same upload again. Their own list brings back a title of which nothing is left, but not within three days of a slip, and never the episodes that were deleted of a show that is still here. Asking for it in arrtery always does, and so does a yes.
- **A title that was taken out and is still on somebody's list** stays out, and the news say so once. It comes back when the owner asks for it in arrtery, or when it is taken off the list and put on it anew.
- **A wish that is gone is taken back**: it has to be missing in three looks and for two hours, or a day when the whole list is suddenly empty. What nobody else waits for is not looked for any more, and a title that was here only because of it goes. Once any of it is here it stays wanted, because lists drop what was watched by themselves. Should it be on the list again it is the same wish as long as what it became is still wanted, and nothing is asked for anew. One that is `fleeting` came from a list of only the newest, such as Plex's feed of what friends want, and is never taken back.
- **What is on a list when it is connected** (`core.Beginning`) is not what somebody wants tonight, and two hundred films at once fill a disk, as do ten shows. Trying the connection says how much there is, how much of it is the owner's, which needs no yes, and what of that is not here yet: so many films and episodes, and about how much room they take (`server/app/measuring.blood`; shows that are not in the library are looked up for it). Up to ten that come to no more than 50 GB, with no show among them of which some is here, are simply taken. Otherwise the form asks: all of it, only what is added from now on, or none of the owner's own at all. The second is what happens when nobody says anything. What was passed over is remembered as that (`wish.passed`), so the page of the connection can still take it up later. What others have on their lists is asked about as always.
- **A wish for a show of which some is here** is about what comes out from now on, unless the owner said that they want everything on the list. Most people keep only the last season of what they watch. The news say so, and the page of the show has the rest.
- **What has waited for a downloader** begins to come in the moment the first one is connected. When that is more than 50 GB the form says how much it is, and asks.
- **A wish without a number** waits ten minutes for the list to find it. Then the catalogue is asked by name, and only a certain answer counts.
- **What only waits for a yes is not in the library.** It has a page, and is under Requests.
- **Messages** (`Notifier`) are about three things: somebody waits for a yes, something that was asked for is ready, arrtery cannot go on without the owner. A film or an episode that has just come out is a message each time; of a back catalogue the first episode is, and that all of it is here. A site that is down calls nobody, because nobody at home can mend it: it is said after an hour when no other works, or after a day. A downloader that was paused on purpose is spoken of when something has waited for it for four hours. `store.add_notice` writes each down once, by what it is about. A messenger waits until nothing was added for a minute and a half, ten at most, and sends one message (`core.one_note`), quiet unless arrtery needs somebody. How far it got is written down before it sends: one message may get lost in a crash, and none comes twice. What to tell is a setting that arrtery adds to the form of every messenger.
- **Links in messages** lead to what the message is about. arrtery cannot know what it is called from outside, but whoever is signed in has just come by such an address, so it remembers that one (`server/app/address.blood`): the first, and later only a better one, because an address with https is what the owner put in front of arrtery, and a name of this very machine leads nowhere from a phone. The owner may say another, or that there should be no links.
- **The news** have one line a day for what was found of a show and one for what is ready, however many episodes it is, and a line of its own for whatever was deleted. A disk or a service that was away for an hour is said when it is back, with how long.
- **Which file it is, to a subtitle site**, is worked out by the site's own extension (`Subtitles.print`) from the size and the first and last 64 kB, which the core reads once and hands to all of them.
- **A key that belongs to arrtery** and not to a person, such as the one OpenSubtitles gives each application, is a constant in its extension. When a service forbids asking people for one, there is no setting for it. `app.Brought` hands them out, and in the pretend world they are there already, so that what is developed is what people will have. `ARRTERY_KEYLESS=1` shows how it is without.
- **Where a grabber leaves what it has fetched** need not be in the library, so a grabber gets one root more than the others: the whole machine (`arrtery.MACHINE`). It says which folder it uses (`View.puts`), and arrtery looks whether that is here while somebody still sits at the form. A program in a container or on another machine has another name for that folder, and a setting for what it is called here. That is the extension's to translate, because only it knows how its paths look.
- **A switch that nobody touched is off.** So its words ask for what is unusual.
- **A setting that `leads`** decides where secrets are sent, or whom to believe there: an address, a feed, a certificate. Every part says so of its own (`Setting.leads`), and a test holds them to it.
- **One connection may have several of one thing**, as a downloader has news servers (`Part.several`, `Setting.each`). They are one connection because they are one downloader: orders belong to it, whichever server an article comes from. In its settings those of the first are called by their key and those of the second `key.2`, so whoever keeps, sends or shows settings needs to know nothing about it. Each is tried by itself, as if it were the only one, so what is wrong is said under its own fields. A secret that is left out is looked for by where it goes and whose it is, and not by its number: two that change places keep theirs, and one that leads elsewhere has none.
- **Where arrtery's own downloader works** (`workplace.blood`) is a hidden folder at the top of the films, or of the shows when there are none, unless the owner names another. It is on the disk where most of it goes, so a finished film only gets another name, and nothing that looks after a library looks into it. A folder that is in the library or around it is refused, because everything in there would be taken for a film. Linux says whether a disk turns; when it does and the library is on it too, that is worth a word at the form, and so is one with room for less than two large films.
- **A part that is `not_yet`** of any use, because arrtery lacks something for it, says why. Setup does not offer it.
- **At the wrong door.** A program that is not the one we look for says no in its own way, and that looks like a wrong key. Where a service says who it is to anybody, as Plex and Jellyfin do, that is asked before the key is blamed.
- **Subtitles beside a video** are its own when what stands behind its name begins with a sign and is only about subtitles: a language, a number, "forced". Those go when it is deleted. "Upgrade.en.srt" is not about "Up", and a number may be the second film. What is less certain is shown at most, and never deleted.
- **Credit.** `Part.credit` is what a service wants to see, word for word and linked, wherever its things are searched or picked.

## Subtitles

What is wanted is a list of languages, for everything or for one title. A file that has one of them, inside or beside it, is left alone, whoever put them there and also when they are drawn as pictures: some players have to convert the video for those, and the page says so. Subtitles only for what is said in another language are a need of their own, and only where the rest is spoken in a language from the list.

`keep_subtitles` is a loop for each connected site, with its layer alive, as for media servers. It answers the pages that ask what there is, then fetches what the owner picked, and then goes through the files that lack something and that somebody has looked into:

- **Whose turn it is** (`core.in_turn`): what somebody pressed, what came in the last two weeks, the next ten episodes of what somebody watches, and then the rest. Of each title one goes before the second of any, so a show of years does not keep every film waiting.
- **What a day allows is shared.** A site says how much the account may still fetch (`Subtitles.allowance`). What is old leaves a quarter of it for tonight. When it is used up the page says until when, and pressing something does not get around it.
- **How often** (`core.look_again_at`): for what is new after an hour, three, six and so on up to four weeks, because people make subtitles in the first days. For what was there before arrtery after a week, four weeks and twelve.
- **A video that is not where it was**, because another program traded it, waits by itself until its root was gone through. A disk that is away stops the loop.
- **Several sites** are asked one after the other in the owner's order: the next one only when those before it had nothing, or cannot be asked.
- **Before somebody saves another language** Settings says how many files lack it and how long that takes. *Only for what is new* leaves the rest alone until somebody asks for it.

**Choosing** (`core.choose_captions`) is like deciding: every caption gets a verdict, and the page shows it. Best is what the site knows to be for this very file, then the same upload, another copy by the same people, the same kind of copy, one that does not say, and last another kind of copy, for which a new file waits five days. Never one that says it is for another episode, season, film or cut, or whose episode has the name of another one of ours, because lists do not all count alike. The same people do count alike: what they called by the number of this file's own upload is for it, whatever our list says, and what they called by another one is not. The same upload is only what has the same title and number too, because people make thousands of copies that are alike in all the rest. A file with two episodes takes only what says that it is for both.

**Believing** (`core.judge_script`). `captions` reads SRT, WebVTT and ASS, as UTF-8, UTF-16 or one of the old pages of 256 letters, which it chooses by the language they should be in. What came is refused when

| | |
|---|---|
| its words are surely in another language | the small words that no sentence does without decide, and it says when it is not sure. Languages that are nearly the same, such as Danish and Norwegian, are not told apart |
| it goes on after the video is over | by more than ten seconds |
| it stops long before | in the first three quarters |
| there is hardly anything in it | less than a line in five minutes, advertisements not counted |
| the times begin anew in the middle | two halves for two discs |

A caption that was refused is `spurned`: not fetched again for that file, unless the owner picks it. After three in one go there is a day's rest.

**The wrong speed.** Television in Europe shows a film a little faster, and subtitles made for one speed drift by four minutes in a hundred at the other. It is mended only when it is certain: when they go on after the end, would end where they should at the video's speed, and either their site says for which speed they are or the lists say that this copy is shorter by just that much. The other way round only the mark where the credits begin can settle it. When a site names another speed and nothing settles it, they are refused. Whether every line comes at the right moment cannot be known without listening, and arrtery does not say that it does.

**Cleaning.** Marks that not every player knows go; slanted, bold and underlined words stay. Advertisements go: a cue with one of a few phrases that nobody says in a film, or a web address with a word that sells something. Who made the subtitles may say so, and stays. So does what names the site itself: OpenSubtitles puts a word of its own into what people fetch who do not pay, and sells doing without it. It counts neither as a line nor as the last one. What is written is SRT, unless the words of an ASS file stand somewhere on the picture; then it stays ASS.

**Placing** (`server/app/beside.blood`). The name is the video's with `.nl.srt`, `.en.forced.srt` or `.en.sdh.srt` behind it, which Plex, Jellyfin and Emby all read. What has the name already stays, and a number goes in between. Before anything is fetched arrtery makes a small file beside the video and takes it away again, because every one that is fetched counts and a folder may be one that it may only read. Then the page says so, and it is tried again six hours later. The same when the disk is as full as arrtery lets it become. What goes wrong only while they are written is tried again five minutes later with what came already, and counts when it goes wrong twice. They are in the books (`placed`) before they are on the disk, with a print of what was written, are written under a hidden name first, which whoever clears away half-written copies leaves alone for as long as they are in the books that way, and media servers hear of the video in the same step in which it is noted that they are there.

**With their video.** `mind_texts` asks the database, and no disk, for those whose video is not where or what it was:

| | |
|---|---|
| the video has another name or folder | so have they |
| another copy took its place | they stay with it when both run equally long, to a second and a half. Otherwise they go, and others are looked for |
| the copy that came has subtitles in that language | they go |
| the video is gone for good | they go |
| the title was taken out and its files stay | they stay, and are the owner's |
| the video turns out to be something else, or another episode | they go, and others are looked for |
| they are gone themselves, and the video is there | somebody threw them away. That is an answer, and others come only when asked for |

A file of ours that somebody has changed since is not ours any more, and nothing here touches it. *These are wrong* takes them away, remembers them, and tries the next ones at once.

Subtitles beside a video whose name does not say their language are read once, and named when their words are clear about it.

## When somebody watches and the line is thin

Not built yet, and this is how. A download that takes the whole line makes a film stutter for whoever watches from outside; at home it does not, and nothing should slow down there. So `watch_server` adds up what goes out: `kbps` of every sitting that is `away`, runs and is not paused, times one and a half, because a stream comes in bursts. That number goes to the loop of each grabber through the same shared memory as `/api/now` (`Company`), as a `room` it should leave. The interface of a grabber gets one more function with a default, `ease(leave_kbps: Option<u64>) -> () fails { Snag }`: `.Some` asks it to leave that much of the line alone, `.None` that all is as before, and a grabber that cannot do that does nothing. What the whole line can carry is the owner's to say, in one number under Advanced; without it nothing is ever slowed, because arrtery cannot know it and a guess would slow everybody down for nothing. It is asked only when the number moves by more than a fifth, and taken back one minute after the last such sitting has ended. A limit that the owner set in the client itself is never raised: the extension remembers what it found, writes that down in its own folder before it changes anything (rule 2), and puts it back after a crash. Seeding counts as going out as well, so a torrent client is asked to leave room in both directions.

## Only looking

For whoever has a library and other programs that look after it, and wants to see first. One switch, in the first step of setup and in Settings, and off unless somebody turns it; or `--only-look`, and then no page can turn it off. While it is on arrtery reads folders, asks whoever it is connected to, and keeps what it learns and what people ask for. It changes no file, orders nothing, tells no media server and sends no message.

- **It is enforced at the bottom, and not where things are decided** (`server/app/looking.blood`). Every file call of Blood's and every disk call of our own goes by a layer that lets it change nothing but what is arrtery's own, which is named one by one (`OWN_THINGS`): somebody may have a library below the same folder. Every request says whether it `changes` something over there, and is taken for one that does unless it says no. No line to a news server is opened but to try whether it works. So a new part that knows nothing of all this is stopped all the same.
- **That arrtery holds itself back is nobody's trouble.** A look at a torrent program would also stop and clear away what was shared for long enough. That waits, and the look goes on without it: `/api/health` is what others watch. That it may not write into a folder is no trouble either while it only looks, and is said only where somebody is about to let it do more (`shut`).
- **Whatever stands above asks as well**, to spare itself the try and to find the words: nobody looks after a grabber but to see how it is, no subtitles are fetched, no messenger is written to, backups go into arrtery's own folder, and a button that would do something is a 409 `only_look`.
- **What it would do is worked out by the rules that do it** (`server/app/would.blood`). `order_best` runs with a book that keeps nothing and with sites that nobody asks to hand anything over. What comes of it is on the page of the title: "arrtery would have asked SABnzbd for this copy". The news have one line for each title, which says it for all of it and is changed when more is found (`store.tell_once`). What was worked out for an episode stands (`Hunt.would`), as an order would, until somebody likes something else, asks anew, or lets arrtery do more: looked for again and again, each at its own time, the episodes of a season that a pack is there for would end as single ones.
- **When it is over** everything that was looked for is looked for again at once, and the folders get the file by which arrtery knows them. Before that Settings says what begins (`what_begins`): how much is fetched, for how many old videos subtitles are looked for and for how long, and that copies are traded. Whoever adds something that arrtery does by itself to files that are here adds it there. Old videos can be left alone in the same step.

`tests/e2e/test_only_looking.py` records every change on disk, tried or done, by standing between arrtery and libc, and everything anybody was asked, and holds both against a list of what only asks.

## Processes, tasks and failure

One process, supervised by launchd, systemd or Docker. Tasks: `keep_grabber` (one per grabber: look, reconcile, take whole files, put the next orders; beside it a porter that brings the files to their places), `keep_source` (one per source: answer who stands in its line, and ask what is new), `seek` twice (for tonight, and for the rest), `fill_pages` (the copies somebody is looking at), `keep_stock` (one per root: what is in it), `read_library` (what new videos are, and facts that are due), `paint_library` (posters), `find_things` (what somebody is looking for), `open_videos` (what is in the videos), `mind_texts` (whether arrtery's subtitles are still with their videos), `watch` (one per root: is it there), `mind` (is every connection well, for those that have no loop of their own). `keep_company` begins a loop for each media server (`watch_server`: every five seconds while somebody watches, every fifteen when nobody does; beside it `recall`, which reads what was watched before, and `learn`, which asks what it takes our videos for and what it calls our folders), each list of wishes (`hear_wishes`: every five minutes; Plex's undocumented addresses are asked for the lists of friends in turn, and for who they are once a day), each messenger (`keep_told`) and each subtitle site (`keep_subtitles`), when it is connected, and that ends by itself when it is disconnected or changed. The layer of an extension lives as long as its loop (`stay_with`), because it remembers things between two looks. `look_after_itself` makes a backup each day, asks GitHub once a day for a newer version if the owner wants that, and cuts off pages whose session was ended from outside. Each task catches its own failures, turns them into a `Snag` on its connection, and carries on. A trap ends the process; the supervisor restarts it, and rule 2 makes that safe.

**Somebody whose answers end arrtery** would end it again at every start, because everybody is asked once then. So for a day after an end that nobody asked for, it writes down whom it asks, before it does (`store.asking`). Whoever was being asked at three ends in a row is left alone for an hour, and after each further one for a day, and Settings says so. When the owner saves it again or another version of arrtery comes, it is asked at once. It is never for good, because where arrtery ends for a reason of its own, whoever was being asked just then has done nothing. It counts for as long as the question takes and no longer: whoever is killed three times in the middle of copying a film has no trouble with a downloader. A download that is being opened is written down in the same way, and one that ended arrtery three times is set aside. Each question to a catalogue is counted by the title it is about (`store.asking_about`), and so is the history of a media server: three ends about the same one are the fault of that title, which is left alone for ten minutes, then an hour, then a day, while the catalogue goes on; three about different titles are the fault of the catalogue. On an ordinary day nothing is written for this, because every write wakes the disk.

The web server has one thread for the network and four workers for whatever touches the database. None of them ever waits for somebody outside: that is a task's work, and when it is done it tells the open pages what to fetch again. Two kinds of request do have to wait, and have workers of their own (`server/app/lanes.blood`) so that they hold up nobody else: four for what waits for a disk or for somebody outside, which ends after twenty seconds, pauses that a site asks for included, and one for passwords, which are slow on purpose. An answer may take fifteen minutes to leave, because the app is five megabytes and a phone can be far away. A connection may hold a quarter of a megabyte that is on its way: a Mac gives sixteen times that, all connections share one pool, and nobody else on the machine should notice that arrtery is busy.

On `SIGTERM` it takes no new requests, gives those under way five seconds, ends every request to the outside and stops. For a disk that hangs it does not wait. On anything worse it loses nothing that was said to be saved. Two servers never share a folder: the first holds a lock in it.

**A clock that is wrong.** Everything that is remembered has its time from the clock on the wall (`Now.seconds`), and that one can be set, or begin the day in 1970 on a board without a battery. What has happened cannot have happened tomorrow: when the clock goes back, and once after each start, moments that lie ahead become now (`store.nothing_from_tomorrow`), or what was asked for "in three weeks" would be looked for in three weeks. When it goes forward, or the machine was asleep, nobody has waited for all that time, so no order counts as standing still for it (`core.clock_moved`). Which of the two it was says the clock that only runs (`Now.running`).

**Killed at any moment.** `tests/e2e/test_dying.py` ends the real server at every place on the way that has a name (`server/app/strings.blood`), and at random ones, starts it again, and looks whether what it says is so. `tests/e2e/test_disasters.py` does the same to everything around it. An order is marked as `begun` before its grabber hears of it. When such an order is not found after a start, that is believed only at the second look, five seconds later: a finished job goes from one list of its client to another, and for a moment it is in neither.

What goes wrong is one line on standard error with the word `problem:` in it. Before it can start at all, the same line is the last one, and it ends with 1.

## Storage

SQLite in WAL mode, one connection that writes and two that only read, all SQL in `store`. A write has reached the disk when it returns (`synchronous = FULL`, `fullfsync`), so a power cut cannot take back an order that a grabber has heard of. Of Blood's `sql` package we use the text, `sql"…"`, and the reading of rows, `@derive(sql.Row)`; asking, transactions and errors are `native.Db`'s. The file is private to its user (0600) because it holds keys.

**One schema** (`server/store/schema.blood`), laid out in one step in an empty database. A database that is laid out otherwise, as `store.is_laid_out` sees by holding it against one laid out just now, is not touched: arrtery says so and does not start, and `check`, `restore` and `owner reset` say the same.

**Backups** (`backups.blood`) are copies of the database made by SQLite itself while work goes on: one file each, without the log that lies beside the original. Every one is read through before it gets its name, because one that nobody tried is none. The one of a day has only the day in its name, and only those are ever thrown away. Posters are not in there: whoever puts a backup back marks those that are missing, and they are fetched again. Putting one back happens with arrtery's lock held. It ends every session that was open when the backup was made, because one of them may be a phone that was shut out since, and names the keys that work again (`settle_restored`). When arrtery only looked until now it goes on to, whatever the backup says, and the other way round it is said: a backup is about what arrtery knew, and not about what it may do today. A database that is found damaged, at a start or by `check`, is answered with the command that puts the newest backup back (`way_back`). Everything is made ready and proven in a file beside the old database. That one gets a second name, and the last step is one rename, so at any moment there is a whole database in its place: the old one or the new one.

## What people install

`./dev build` makes one folder with everything: the program, `web/` with the app, `build.json` with what it was made from, and the licences of all that is inside, which `tools/licences.py` takes from Cargo's own list. The archive, the image and the release are that folder in different wrappings. The program finds `web/` and `build.json` beside itself, wherever a link to it may lie. The version is written in one place, `arrtery.VERSION`.

| | |
|---|---|
| Processors | On Linux it is built with `BLOOD_CPU=generic`: plain x86-64 and ARMv8.0. Blood's own choice would be AVX2 and ARMv8.2, which end with "illegal instruction" on many a small server. |
| glibc | A release is built on Debian 12, so it asks for nothing newer than that has. |
| libcurl | The system's own. Whoever keeps the system up to date keeps it up to date as well. |
| The image | Debian's slim one and three packages. `docker/arrtery.sh` becomes `PUID` and `PGID` before every arrtery in there, also for the health check and for whatever somebody runs beside it, so nothing is left behind that the server cannot read. |
| The service | `arrtery service install` writes a unit for systemd or an agent for launchd (`service.blood`). The unit takes away what arrtery does not need. The disks stay open to it, because a library can be anywhere. Folder, port, address and where choosing begins are written into it as they were said, by option or in the environment, and its first sentence says who will be able to reach it. |

The commands (`commands.blood`) do not go through the web server. They open arrtery's folder themselves, so they work when it does not start. `check` asks the questions Settings asks, in the same words.

What needs Docker, systemd, sudo or an emulator is in `tests/machine/`, and only runs on a machine that says it may (`./dev machine`). The build that people run does not know the pretend world. So its tests put a library between it and its libc that lets nothing leave the machine (`tests/e2e/stay_home.c`), and look at whom it wanted.

## Security

Sign-in is always on. Every address but three asks who you are: how things stand, making the owner, and signing in. The app's own files are no secret either. A new address is protected without doing anything for it (`Desk` in `server/app/serve.blood`).

**The first owner.** arrtery cannot see where a request comes from, so it cannot tell the sofa from the street. Instead an owner can be made only while there is none and only during the first hour after a start. Later the app says to restart arrtery, which only somebody at the machine can do. The hour is counted on a clock that setting the time does not change. What this does not keep out is somebody on the same network, or a hostile page open there, at just that time. Whoever finds an owner on the first day that is not them starts again with an empty folder.

**A forgotten password** is mended by somebody at the machine, with `arrtery owner reset` (`reset.blood`). It works on the database directly, also while arrtery runs: every session ends at once, and pages that are still listening are cut off within a minute (`still_in`). Whoever can do that could read the database anyway. The news say that it happened.

**Passwords** are Argon2id with 64 MB and four passes: a tenth of a second on a new Mac, about a second on a small board. At least eight characters, not the name, and not one of everybody's first guesses; nothing else is asked. When the cost goes up, whoever signs in brings their password along.

**Wrong tries** are counted by name and for everybody together. Five are free, then each doubles the wait, up to a minute. A stranger who never stops could keep the owner out that way, so a browser that was signed in before carries a cookie that says so and is counted by itself. It opens nothing.

**Sessions and keys** are 32 random bytes, stored only as SHA-256 and compared in constant time. A session ends 60 days after it was last used and after a year in any case; signing out ends it at once, also for pages that are listening. Another password ends all others. A key does what a browser does, except changing the password. One that may only look opens a handful of addresses with `GET` (`LOOKS_AT` in `server/app/serve.blood`, and docs/api.md): what a screen on the wall would show, and nothing about how arrtery is set up, where on the disk anything is, or what makes it ask somebody outside. It hears what a file or a folder is called, and never the whole path, also in the middle of what is said of trouble: every sentence goes through `veiled` on its way out, whoever wrote it. A new address is closed to it until it is named there. It was not made with one, so it outlives it: whoever changes the password is told how many keys there are, and can end them in the same step.

**The cookie** is HttpOnly and SameSite=Strict. It is called `arrtery-<which arrtery>`, because cookies do not know about ports, and two arrterys on one machine would sign each other out. When the browser came by https it is also Secure, and its name begins with `__Host-`. arrtery goes by `X-Forwarded-Proto`, `Forwarded`, or an `Origin` that begins with `https://`. Nobody has to be trusted for that: whoever lies about it only makes their own cookie stricter.

**Requests that change something** need the `X-Arrtery` header, which no other site can make a browser send. On top of that `Sec-Fetch-Site` has to say `same-origin`, or, where a browser does not send it, `Origin` has to name the host the request went to. A proxy without https in front of arrtery must pass on `Host` or `X-Forwarded-Host`.

**The plain page** (`/plain`, `plain.blood`) is the one exception. A form of plain HTML cannot send that header, so there the browser has to say itself that the form came from our own page, by `Sec-Fetch-Site` or by an `Origin` that names our host. One that says neither is refused. All it can do is sign in and out.

**Requests that only ask** are refused as well when a browser says that a page from elsewhere made them. To a cookie another port of the same machine is the same site, so SameSite does not keep a page of another program there from asking in the owner's name. Numbers from outside are read in one place (`number_from` and `body_of` in `server/app/words.blood`), which refuses those that no database holds.

**Secrets of others**, such as API keys and Plex's token, are kept in the database as they are, because arrtery has to use them. The file belongs to its user alone (0600, in a folder that is 0700). That keeps out other users of the machine, and the web: no answer, log line or error has one. It does not keep out whoever runs programs as the same user, root, or whoever gets hold of a backup or of the disk. Encrypting them would not change that, since the key would lie beside them. A secret that is left out of a change is used only where it was given for: at the same address, and with the same certificate. Otherwise whoever got hold of one session could have every key sent to a server of their own. A password inside an address, as people have it behind a proxy, reads back as `…`. What others say of trouble goes through `hushed`, in one place for all parts, which takes out every secret of theirs, however it is spelled there.

Outgoing requests go through one service, `arrtery.Web`, which checks certificates (or the one key of a server of the owner's own, when they named it), limits size and time, and strips secrets from anything it reports. Nobody outside sends it to something at home: a redirect from a public address to this machine or a private network is not followed, because a GET is enough to restart many a router. An address that the owner typed may be at home, and may lead to another there.

TLS for people connecting to arrtery is done in front of it (Tailscale, Caddy, nginx, HAProxy). It also makes the app lighter on a phone: without HTTPS a browser gives Rune no GPU.

## Development without the outside world

The [pretend world](world.md) plays two indexers, two news servers, a SABnzbd, a Plex, a Jellyfin, a TMDB, a TVmaze and a subtitle site in one process, with a control API to move time and make things go wrong. `./dev run` and every end-to-end test use it.

What fetches from Usenet has two shapes, a program such as SABnzbd and arrtery itself, and nearly everything that has to be true of one has to be true of the other. So the tests of asking, fetching, choosing, mishaps, disasters and dying are written once and run with either: `tests/e2e/clients.py` is what they say to it, and `./dev e2e --own` the switch. `./dev verify` runs all of them with SABnzbd, and with the engine those that are about fetching itself, about disks and servers that go away, and about being killed.

A development build is a program of its own, `app.dev.main`, so that no setting turns the real one into it. It listens to this machine only, and refuses to talk to anything but this machine unless `ARRTERY_ALLOW_REAL=1` is set. With `ARRTERY_WORLD` set it sends requests for public sites to the world instead, and with `ARRTERY_CLOCK_FILE` it takes the time from there. Both are described in [world.md](world.md), and the real build looks at neither. An extension that needs the time of day asks `std.sys.Clock`, and is given `app.InWorldTime`, which has the world's.
