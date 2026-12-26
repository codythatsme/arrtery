# arrtery

Keeps a household's films and shows present, playable and subtitled, and knows whether they were watched.

## What people want

**Title**:
A film or a show that arrtery knows about.
_Avoid_: series, item, media

**Unit**:
The smallest thing a person can watch: one film, or one episode.
_Avoid_: episode file, item

**Numbering**:
One way of counting a show's episodes, such as as-aired, absolute or scene. A show can have several at once. The one that people see is that of its files: what is here keeps its number, and what is not goes on from there.
_Avoid_: season map, order (an Order is something else)

**Unlisted**:
A video that belongs to a show and that no list of its episodes has, such as a reunion. It is a Unit of its own under the number and name it has on the disk, is never wanted, and is listed from the day a list has it.
_Avoid_: unknown, extra, unmatched

**Alias**:
Another name a Title goes by, sometimes only for one season.

**Want**:
Somebody asking for a Title or part of one. It is asked, approved or declined.
_Avoid_: request, monitored flag

**Wish**:
One thing on somebody's list elsewhere, such as a watchlist. It becomes a Want when it is known which Title it means, and is remembered after that.
_Avoid_: request, watchlist item

**Requester**:
Whoever a Want came from, or whoever watches something: one list of people. Not necessarily somebody who can sign in.
_Avoid_: user

**Owner**:
The person who signs in.
_Avoid_: admin, user

**Look**:
How sharp a copy should be: 720p, 1080p or 4K.
_Avoid_: quality profile, resolution profile

**Size**:
How much space a copy may take: Small, Standard or Best.
_Avoid_: cutoff, format score

## Finding and fetching

**Extension**:
A package that adds something at the edge of arrtery through the public interface. Bundled Extensions have no private access.
_Avoid_: plugin, addon

**Part**:
One thing an Extension adds, such as one Grabber. An Extension may have several.
_Avoid_: provider, module

**Connection**:
A Part set up with an address, a key and whatever else it needs.
_Avoid_: instance, client

**Source**:
A Part that knows which Posts exist.
_Avoid_: indexer (fine on screen for a Newznab site)

**Grabber**:
A Part that fetches a Post and hands over the files.
_Avoid_: download client, downloader

**Engine**:
A Grabber that fetches by itself, without another program.
_Avoid_: client, downloader

**Offer**:
What a Source says it has.
_Avoid_: result, release

**Post**:
One exact upload. Two Posts can carry the same name.
_Avoid_: release, title

**Print**:
A fingerprint of a Post. One Print in common means the same Post.
_Avoid_: hash, guid

**Parcel**:
What a Source hands over for a Grabber, unopened.
_Avoid_: payload, NZB, torrent file

**Order**:
arrtery asking one Grabber for one Post, written down before the Grabber hears of it.
_Avoid_: download, grab

**Job**:
What a Grabber holds, whoever started it.
_Avoid_: task, download

**Desk**:
A connected Grabber as deciding sees it: what it takes, and whether it can work now.

**Ledger**:
Where Orders are written down before anybody hears of them.

**Set aside**:
What happens to a Post that failed. It is not tried again there, or anywhere, and its name is not held against others.
_Avoid_: blacklist, blocklist, ban

**Pardon**:
The Owner's word to go on although copies came that were no good. It holds for one Title, or for everything.

**Bad day**:
When downloads fail one after the other for want of their parts, whatever they are of. The Grabber waits, and no Post is blamed.
_Avoid_: outage

**Hunt**:
What is remembered of looking for one Unit: when, how often, and what turned up.
_Avoid_: search history

**Pick**:
An Offer the Owner chose, whatever arrtery thinks of it.

**Habit**:
How some people write a Title, as the Owner said once: whom they mean by it, or how they count its episodes.

**Line**:
Whoever waits their turn: Orders in front of a Grabber, or questions in front of a Source.
_Avoid_: queue (fine for a grabber's own)
In code, `arrtery.Line` is something else: a connection an Engine talks over.

**Fault**:
Something wrong with the Post. arrtery tries another one.
_Avoid_: error

**Snag**:
Something wrong on our side, such as a full disk or a paused Grabber. No Post is blamed.
_Avoid_: error, warning

**Stray**:
A Job or finished file in a Grabber that no Order made.
_Avoid_: orphan, unknown

## Having and watching

**Root**:
A folder tree arrtery looks after. It can be away.
_Avoid_: root folder, mount

**Place**:
Where a file is: a Root, and the path below it.
_Avoid_: path

**File**:
A video at a Place that holds one or more Units.
_Avoid_: episode file, movie file

**Filing**:
One finished file on its way to its Place, written down before it moves.
_Avoid_: import

**Newcomer**:
Videos in one folder of a Root that arrtery has not put to a Title yet.
_Avoid_: unmapped, import candidate

**Claim**:
What a Media Server takes a video for. It is evidence for whoever recognises it, and never outweighs what the Owner said.
_Avoid_: match, metadata

**Doubt**:
A Claim against what arrtery took for the likeliest. It is weighed before anything is done or said about it.
_Avoid_: conflict

**Bearings**:
What the paths that a Media Server names say about what it calls our Roots.
_Avoid_: path mapping, remote path

**Suspect**:
A File that could not be seen last time. It is not treated as deleted.
_Avoid_: missing

**Lent** / **Yours**:
Whether a Grabber still uses a finished file (link or copy it) or is done with it (move it).
_Avoid_: seeding, completed

**Track**:
Subtitles or sound in one language, inside a File or beside it.

**Caption**:
Subtitles that somebody offers. Beside a video they are a Track.
_Avoid_: subtitle result, release

**Need**:
Subtitles that a File should have and has not: a language, and whether they are for all that is said or only for what is in another language.
_Avoid_: missing subtitle

**Quest**:
What is remembered of looking for a Need at one place: when, how often, and why there are none. What a Hunt is for a Unit.
_Avoid_: search history

**Media Server**:
A Part that plays the library, such as Plex.
_Avoid_: player

**Play**:
One sitting of somebody watching a Unit. Pausing and resuming is the same Play.
_Avoid_: session, stream

**Suggestion**:
Something arrtery would like to delete or replace, waiting for the Owner.

**Question**:
What only the Owner can say, such as which film a folder holds or whether files were removed on purpose. It is asked once, and the answer is kept.
_Avoid_: prompt, alert, conflict

**News**:
The running account of what happened, in plain words.
_Avoid_: history, log

**Only looking**:
arrtery changes nothing outside its own folder and orders nothing, and says what it would do. The Owner's switch, or `--only-look`.
_Avoid_: dry run, read-only mode, simulation

**Notice**:
One of the few things worth telling somebody who is not looking. Several become one message.
_Avoid_: alert, notification

**Catalogue**:
A Part that knows facts about Titles: names, episodes, dates and posters.
_Avoid_: metadata provider
