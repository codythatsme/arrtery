//! What the server answers, as docs/api.md and contract/ describe it. `tests/contract.rs` reads every
//! example into these and writes it back, so a field that is missing or misspelt here fails there.

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

macro_rules! answers {
    ($($(#[$note:meta])* $name:ident { $($(#[$on:meta])* $field:ident: $of:ty),* $(,)? })*) => {
        $($(#[$note])* #[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
        pub struct $name { $($(#[$on])* pub $field: $of),* })*
    };
}
/// A closed set of words. One this app does not know yet reads as `Other` instead of failing the answer.
macro_rules! words {
    ($($(#[$note:meta])* $name:ident { $($word:ident),* $(,)? })*) => {
        $($(#[$note])* #[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
        #[serde(rename_all = "snake_case")]
        pub enum $name { $($word,)* #[serde(other)] Other })*
    };
}

words! {
    /// How far setup got.
    Step { Owner, Folders, MediaServer, Source, Downloader, Quality, Subtitles, Done }
    Kind { Film, Show }
    Role { Source, Downloader, MediaServer, Requests, Subtitles, Notifier, Catalogue }
    Input { Text, Secret, Number, Switch, Choice }
    Status { Unwanted, NotOut, Wanted, Ordered, Fetching, Filing, Here, Suspect }
    Cause { Turn, Supply, Paused, Storage, Login, Offline, Setup, Unclear, Stopping, Skipped }
    Size { Small, Standard, Best }
    Delivery { Direct, Remuxed, Converted }
    TrackKind { Sound, Subtitles }
    /// Subtitles that also say what can be heard: any will do, rather those, or never those.
    Sdh { Either, Rather, Never }
    /// What arrtery makes of an offer. `Here` is the copy there is, `Coming` the one on its way.
    Verdict { Best, Fine, No, Here, Coming }
    Approve { Always, Ask }
    /// What the owner is asked about.
    Doubt { Downloads, Files, Password, Episode, Name, Spoilt, Unread }
    /// How far an update of arrtery is.
    UpdateStep { Downloading, Checking, Waiting, Restarting }
    /// How much of a title somebody asked for.
    Extent { All, New, Season, Unit }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Resolution {
    #[serde(rename = "sd")]
    Sd,
    #[serde(rename = "720p")]
    P720,
    #[serde(rename = "1080p")]
    P1080,
    #[serde(rename = "4k")]
    K4,
    #[serde(other)]
    Other,
}

impl Step {
    pub const ALL: [Step; 7] =
        [Step::Owner, Step::Folders, Step::MediaServer, Step::Source, Step::Downloader, Step::Quality, Step::Subtitles];
    pub fn place(self) -> usize {
        Step::ALL.iter().position(|s| *s == self).unwrap_or(Step::ALL.len())
    }
    pub fn next(self) -> Step {
        Step::ALL.get(self.place() + 1).copied().unwrap_or(Step::Done)
    }
    pub fn before(self) -> Option<Step> {
        self.place().checked_sub(1).and_then(|i| Step::ALL.get(i)).copied()
    }
}

/// What a connection was given for one setting. A secret only says whether it is set.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Given {
    Text(String),
    Secret { set: bool },
}
pub type Settings = BTreeMap<String, Given>;

answers! {
    /// `dry_run` is said to whoever is signed in. `build` is there for the owner: which arrtery exactly, and on what.
    ServerState { version: String, setup: Step, signed_in: bool, dry_run: Option<bool>, build: Option<Build> }
    /// `fixed`: it was started that way. `begins`: what it begins to do as soon as it may. `subtitles`: some of that is for
    /// videos that are here already. `shut`: which folders it may not put anything in, which matters from then on.
    DryRun { only: bool, fixed: bool, begins: Option<String>, subtitles: bool, shut: Option<String> }
    Build { commit: Option<String>, made: Option<i64>, system: String, parts: String }
    Session { name: String }
    /// `keys`: how many keys for scripts there still are. They outlive a password.
    PasswordChanged { name: String, keys: u64 }
    Done {}

    Problem { cause: Cause, said: String, until: Option<i64> }

    Folders { tv: Option<Folder>, films: Option<Folder> }
    Folder { path: String, there: bool, writable: bool, free_bytes: Option<u64>, videos: u64, counting: bool, said: Option<String>, unread: Option<UnreadIn> }
    /// What is in it and cannot be read. `go_on`: whether what may be in there is fetched all the same, once the owner has said so.
    UnreadIn { folders: Vec<String>, count: u64, said: String, go_on: Option<bool> }
    Browse { path: String, up: Option<String>, folders: Vec<Named> }
    Named { name: String, path: String }

    Parts { parts: Vec<Part> }
    /// `several`: what one connection may have more than one of, such as "News server".
    Part { id: String, name: String, role: Role, about: String, sign_in: bool, settings: Vec<Setting>, credit: Option<Credit>, not_yet: Option<String>, several: Option<String> }
    /// What a service wants said wherever its facts are used, word for word and with the link.
    Credit { said: String, link: String }
    /// `each`: it is asked of every one of `several`. That of the second is called "key.2".
    Setting { key: String, label: String, help: String, input: Input, needed: bool, options: Vec<ChoiceOption>, each: bool }
    /// `id` is stored, `label` is shown.
    ChoiceOption { id: String, label: String }

    Connections { connections: Vec<Connection> }
    /// `found`: what arrtery found out by itself about settings that were left empty. It is shown, and never sent back.
    /// `hints`: what stops nothing and is worth knowing.
    Connection {
        id: u64, part: String, name: String, role: Role, settings: Settings, #[serde(default)] found: BTreeMap<String, String>, problem: Option<Problem>,
        #[serde(default)] hints: Vec<String>, list: Option<ListOf>,
    }
    /// Of a watchlist: what counts of it (`all`, `new`, `none`, or `usual` when nobody said), and how many titles on it
    /// are left alone because they were there before.
    ListOf { begin: String, passed: u64 }
    /// `name`: what a site calls itself.
    /// `waits`: what begins to come in as soon as this first downloader is connected, when that is much.
    Tried { ok: bool, said: String, hints: Vec<String>, field: Option<String>, list: Option<OnList>, waits: Option<String>, name: Option<String> }
    /// How much is on a watchlist now, how much of that the owner put there, and what of theirs is not here yet.
    /// `ask`: it is more than somebody expects to be fetched tonight.
    #[derive(Copy)]
    OnList { count: u64, yours: u64, films: u64, episodes: u64, about_bytes: u64, ask: bool }
    Door { url: String, ticket: String }
    /// `choices` when there is something to pick, such as which of their servers. `settings` is the best of them.
    Passed { passed: bool, settings: Option<Settings>, choices: Vec<Earned> }
    Earned { name: String, settings: Settings }

    Quality { tv: Choice, films: Choice, choices: Vec<Weighed>, exclude: Exclusions, holds: QualityHolds }
    #[derive(Copy, Default)]
    Exclusions { full_disc: bool, remux: bool, three_d: bool }
    #[derive(Copy)]
    QualityHolds { shows: u64, films: u64, other: u64 }
    #[derive(Copy)]
    Choice { resolution: Resolution, size: Size }
    #[derive(Copy)]
    Weighed { resolution: Resolution, size: Size, gb_per_hour: f64 }
    /// `foreign`: also those only for what is said in another language. `only_new`: what was here before is left alone.
    Languages { subtitles: Vec<String>, sound: Option<String>, sdh: Sdh, foreign: bool, only_new: bool }
    /// What it would mean to want some languages. `files` lack one of them, `unseen` were not looked into yet.
    /// `texts`: how many subtitles those files lack altogether. Each language is one.
    Outlook { files: u64, texts: u64, unseen: u64, per_day: Option<u64>, said: String }
    Advanced { avoid: Vec<String>, prefer: Vec<String>, most_gb_per_hour: Option<f64>, replace_by_itself: bool }

    /// Where links in messages lead. `seen`: the one they came by, as far as it is of any use.
    Address { address: Option<String>, seen: Option<String>, links: bool }

    Health { connections: Vec<HealthOf>, roots: Vec<RootHealth>, backups: BackupHealth }
    /// `last`: when the last one was made that is whole.
    BackupHealth { last: Option<i64>, problem: Option<Problem> }
    HealthOf { id: u64, part: String, name: String, role: Role, problem: Option<Problem> }
    RootHealth { id: String, path: String, there: bool, free_bytes: Option<u64>, problem: Option<Problem> }

    /// `named`: the owner chose the folder. The daily ones beyond `keep` go by themselves.
    Backups {
        folder: String, named: bool, keep: u64, last: Option<i64>, next: Option<i64>, problem: Option<Problem>, backups: Vec<BackupFile>,
    }
    BackupFile { name: String, at: i64, bytes: u64 }
    /// `newest` is there when it is newer than this one. `how` is what to do about it where arrtery cannot update itself.
    Updates {
        tell: bool, version: String, newest: Option<Newest>, looked: Option<i64>, problem: Option<Problem>, can_update: bool, how: String,
        progress: Option<UpdateProgress>, failed: Option<UpdateFailed>,
    }
    /// `percent` of the download, and `files` that are still being moved.
    UpdateProgress { step: UpdateStep, percent: Option<u64>, files: Option<u64> }
    UpdateFailed { said: String, at: i64 }
    Newest { version: String, link: String, at: Option<i64> }

    /// A title as every list shows it.
    TitleRef { id: u64, kind: Kind, title: String, year: Option<u32>, poster: Option<String> }
    /// `unknown`: videos that have no name yet. `unnamed`: what those of them are called that the words fit.
    Titles { titles: Vec<Card>, total: u64, here: u64, next: Option<String>, unknown: u64, unnamed: Vec<String> }
    Card { #[serde(flatten)] title: TitleRef, status: Status, said: Option<String>, here: u32, of: u32, added: i64 }
    Tags { tags: Vec<TagUse> }
    TagUse { id: u64, name: String, titles: u64 }
    Tag { id: u64, name: String }
    TitleDetail {
        #[serde(flatten)] title: TitleRef,
        about: String, minutes: u32, ended: bool, ids: Vec<Pair>, status: Status, said: Option<String>, here: u32, of: u32,
        bytes: u64, monitor: String, asked_by: Vec<String>, quality: OwnQuality, languages: OwnLanguages, unsure: Vec<Doubts>,
        tags: Vec<Tag>, folders: Vec<OwnFolder>, unit: Option<Unit>, seasons: Vec<Season>,
    }
    /// Where its videos lie that arrtery took for it, and did not fetch as this.
    OwnFolder { path: String, videos: u64 }
    Pair { key: String, value: String }
    OwnQuality { resolution: Resolution, size: Size, own: bool, allowed: Vec<String>, hold: String }
    OwnLanguages { subtitles: Vec<String>, own: bool }
    /// What hangs together: the videos of one season, or one upload. `alike`: what is said of one of them is true of all.
    Doubts { season: Option<u32>, said: String, alike: bool, videos: Vec<Unsure> }
    /// `likely`: what it would be, if one had to say. A video of two episodes is both.
    Unsure { name: String, said: String, likely: Vec<UnitName>, could_be: Vec<UnitName> }
    /// `title` is what the episode is called, and `here` that there is a file of it already.
    UnitName { unit: u64, label: String, title: Option<String>, here: bool }
    Season { number: u32, here: u32, of: u32, units: Vec<Unit> }
    Unit {
        id: u64, episode: Option<u32>, title: String, listed: bool, airs: Option<String>, minutes: u32, status: Status, said: Option<String>,
        next_try: Option<i64>, got: Option<u64>, bytes: Option<u64>, file: Option<VideoFile>, watched_by: Vec<String>,
    }
    VideoFile { resolution: Resolution, bytes: u64, path: String, tracks: Vec<Track>, lacks: Vec<Lack> }
    /// `pictures`: they are drawn, and not written. `ours`: arrtery put them there.
    Track {
        id: u64, kind: TrackKind, language: String, inside: bool, for_sdh: bool, foreign_only: bool, pictures: bool, ours: bool,
    }
    /// Subtitles that a file should have and has not, and why.
    Lack { language: String, foreign_only: bool, said: String, next_try: Option<i64> }
    /// The subtitles there are for one unit in one language, best first. `languages` are those that are wanted for it.
    Subtitles {
        unit: u64, language: String, foreign_only: bool, languages: Vec<String>, looking: bool, at: Option<i64>, found: Vec<Subtitle>,
        problem: Option<Problem>,
    }
    Subtitle { id: String, name: String, source: String, connection: u64, for_sdh: bool, verdict: Verdict, said: String }

    /// `more`: how many titles are looked for beyond those in `next`.
    Downloads { now: Vec<Download>, next: Vec<NextUp>, more: u64 }
    /// `rate`: so many bytes come in a second. `question`: what only the owner can say about it.
    Download {
        id: String, unit: u64, title: TitleRef, label: Option<String>, name: String, status: Status, said: String,
        got: u64, bytes: u64, left_s: Option<u64>, rate: Option<u64>, downloader: String, problem: Option<Problem>, since: i64, question: Option<String>,
    }
    NextUp { unit: u64, title: TitleRef, label: Option<String>, status: Status, said: String, next_try: Option<i64> }

    /// Finished things that nobody ordered. `guess`: what the name begins with, when nobody can tell what it is.
    UntrackedDownloads { untracked_downloads: Vec<UntrackedDownload> }
    UntrackedDownload {
        id: String, name: String, bytes: u64, downloader: String, title: Option<TitleRef>, label: Option<String>, said: String,
        can_file: bool, guess: Option<String>,
    }
    /// Copies that would be better than the ones that are here.
    Suggestions { suggestions: Vec<Suggestion> }
    /// `goes`: the files that are deleted when the other one is in their place.
    Suggestion { id: u64, title: TitleRef, label: Option<String>, said: String, now: Copied, then: Copied, goes: Vec<String>, at: i64 }
    Copied { name: Option<String>, resolution: Resolution, bytes: u64 }

    /// What only the owner can say. `name` is what it is about: a video, an upload, a downloader or a folder. `files` are the
    /// first few that vanished, and `count` how many did.
    Questions { questions: Vec<Question> }
    Question {
        id: String, kind: Doubt, said: String, title: Option<TitleRef>, label: Option<String>, name: Option<String>,
        files: Vec<String>, count: u64, could_be: Vec<UnitName>, download: Option<String>,
    }

    Requests { requests: Vec<Request> }
    /// `label` names the season or the episode, when it is not about all of it. `much`: how long it is, or when it is out.
    Request {
        id: u64, who: Person, title: TitleRef, part: Extent, label: Option<String>, about: String, much: Option<String>,
        about_bytes: Option<u64>, at: i64, state: String,
    }
    Person { id: u64, name: String }

    Now { playbacks: Vec<Playback> }
    Playback {
        id: String, who: Person, title: TitleRef, label: Option<String>, unit_title: Option<String>, at_ms: u64, length_ms: u64, paused: bool,
        video: Delivery, sound: Delivery, why: Option<String>, kbps: u64, player: String, address: String, away: bool,
        captions: Option<String>, server: u64,
    }

    /// One playback each. `percent` is how far they got, and `finished` whether that counts as seen. The number of a title
    /// that was never in the library is 0, and of what a media server only told us of nobody knows how it was played.
    Plays { plays: Vec<Play>, next: Option<String> }
    Play {
        id: u64, who: Person, title: TitleRef, label: Option<String>, unit_title: Option<String>, began: i64, ended: Option<i64>,
        watched_ms: u64, length_ms: u64, percent: Option<u32>, finished: bool, video: Option<Delivery>, sound: Option<Delivery>,
        why: Option<String>, kbps: u64, player: String, address: String, away: bool, captions: Option<String>, server: u64,
    }
    People { people: Vec<Viewer> }
    /// Somebody who watched something, and how much of that there was in all.
    Viewer { id: u64, name: String, plays: u64, minutes: u64, last: i64 }
    PlayTotals { days: Vec<Day>, minutes: u32, plays: u32, people: Vec<PersonTotal>, titles: Vec<TitleTotal> }
    PersonTotal { who: Person, minutes: u32, plays: u32 }
    TitleTotal { title: TitleRef, minutes: u32, plays: u32 }

    Overview { films: Films, shows: Shows, free_bytes: Option<u64>, days: Vec<Day>, fresh: Vec<Fresh>, soon: Vec<Soon> }
    Films { count: u64, bytes: u64 }
    Shows { count: u64, episodes: u64, bytes: u64 }
    Day { day: String, minutes: u32, plays: u32 }
    /// `found`: it was in the folders already when arrtery came. `recent`: it came out in the last two weeks.
    Fresh { title: TitleRef, label: Option<String>, at: i64, found: bool, recent: bool }
    /// `day`: the one where it is shown. `at`: the moment, when that is known, which may be another day here.
    Soon { title: TitleRef, label: Option<String>, day: String, at: Option<i64> }

    News { news: Vec<Item>, next: Option<String> }
    Item { id: u64, at: i64, kind: String, said: String, title: Option<u64> }

    /// Videos of a title that do not say which episode they are. The page of the title asks.
    /// Videos of one season of a show that do not say which episodes they are.
    Episodes { title: TitleRef, season: Option<u32>, videos: u64 }
    /// How far working out what is in the folders is. `first` until all of them were gone through once. `odd` are folders
    /// that look as if they held the other kind. `titles` is how many need a word, whatever that word is about.
    Recognition {
        first: bool, busy: bool, known: u64, of: u64, pending_titles: u64, left_s: Option<u64>, fresh: Vec<TitleRef>, unclear: Vec<Unclear>, more: u64,
        episodes: Vec<Episodes>, titles: u64, odd: Vec<String>, problem: Option<Problem>,
    }
    /// A folder or file whose title only the owner can name.
    ///
    /// `folder`: there are more questions about what lies in the same one, and it can be left alone as a whole.
    Unclear { id: u64, kind: Kind, name: String, path: String, videos: u64, files: Vec<String>, folder: Option<String>, said: String, guesses: Vec<Found> }

    /// A film or show that exists, whether we have it (then it has an `id`) or not.
    Found {
        kind: Kind, ids: Vec<Pair>, title: String, year: Option<u32>, poster: Option<String>, about: String, out: Option<String>,
        id: Option<u64>, status: Option<Status>,
    }
    Finds { looking: bool, found: Vec<Found>, problem: Option<Problem> }
    FoundWhole { #[serde(flatten)] found: Found, minutes: u32, ended: bool, seasons: Vec<FoundSeason> }
    FoundSeason { number: u32, units: u32, from: Option<String> }
    Asked { id: u64 }

    /// The copies there are of one unit, best first.
    Offers { unit: u64, looking: bool, at: Option<i64>, offers: Vec<Offer>, problem: Option<Problem> }
    /// `way`: "Usenet" or "torrent", when there are sites of both kinds.
    Offer {
        id: String, name: String, resolution: Option<Resolution>, bytes: u64, posted: Option<i64>, source: String, way: Option<String>, verdict: Verdict,
        said: String,
    }

    Requesters { requesters: Vec<Requester> }
    Requester { id: u64, name: String, through: String, approve: Approve, asked: u64 }
    Keys { keys: Vec<ApiKey> }
    /// `read_only`: it may look at what a screen on the wall would show, and change nothing.
    ApiKey { id: u64, name: String, made: i64, used: Option<i64>, read_only: bool }
    /// The only time the key itself is said.
    NewKey { id: u64, name: String, key: String }

    Wrong { error: ApiError }
    ApiError { code: String, said: String, field: Option<String> }

    /// One `changed` event: what to fetch again, such as "downloads" or "title:12".
    Changed { what: Vec<String> }
}

impl Found {
    /// As `docs/api.md` writes it in an address: "tvmaze:900044".
    pub fn key(&self) -> String {
        self.ids.first().map(|i| format!("{}:{}", i.key, i.value)).unwrap_or_default()
    }
    /// The same title as lists know it, for drawing its poster. Without one of ours, the number only picks a colour.
    pub fn as_title(&self) -> TitleRef {
        let id =
            self.id.unwrap_or_else(|| self.key().bytes().fold(7, |sum: u64, b| sum.wrapping_mul(31).wrapping_add(u64::from(b)) % 1009));
        TitleRef { id, kind: self.kind, title: self.title.clone(), year: self.year, poster: self.poster.clone() }
    }
}

answers! {
    ImportPreview { ticket: String, state: String, message: String, addresses: Vec<String>, roots: Vec<String>,
        titles: Vec<ImportSummary>, profiles: Vec<ImportProfile>, links: Vec<ImportLink>, omissions: Vec<ImportOmission>, conflicts: u64 }
    ImportProfile { id: u64, details: Vec<String> }
    ImportOmission { kind: String, reason: String, names: Vec<String> }
    ImportSummary { id: u64, name: String, root: String, monitored: bool, future: bool, seasons: Vec<ImportSeason>,
        present: u64, missing: u64, upcoming: u64, unknown: u64, bytes: u64, profile_id: u64, profile: String, resolution: String, allowed: Vec<String>, warnings: Vec<String>, tagged: bool, skipped_tags: bool }
    ImportSeason { number: u32, monitored: bool, episodes: u64, exceptions: u64 }
    ImportLink { part: String, address: String, name: String, user: String, needs_key: bool, category: String }
}
