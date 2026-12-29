//! Every request the app makes. Each is a value, so a test can hold it against contract/index.json.

use super::types::*;
use serde_json::{Value, json};
use std::collections::BTreeMap;
use std::marker::PhantomData;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Method {
    Get,
    Post,
    Put,
    Delete,
}

impl Method {
    pub fn word(self) -> &'static str {
        match self {
            Method::Get => "GET",
            Method::Post => "POST",
            Method::Put => "PUT",
            Method::Delete => "DELETE",
        }
    }
}

/// A request, and the type of its answer.
pub struct Ask<T> {
    pub raw: RawAsk,
    answer: PhantomData<fn() -> T>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct RawAsk {
    pub method: Method,
    pub path: String,
    pub body: Option<Value>,
}

/// A connection as it is typed in. A secret left empty is left out, and stays as it was.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct NewConnection {
    pub part: String,
    pub settings: BTreeMap<String, String>,
    /// From signing in elsewhere: the server fills in what that earned.
    pub ticket: Option<String>,
    /// Of a watchlist: what counts of it. See `ListOf`.
    pub begin: Option<String>,
    /// What it is called here. The server knows a name for most of them.
    pub name: Option<String>,
}

impl NewConnection {
    fn body(&self) -> Value {
        let mut body = json!({"part": self.part, "settings": self.settings});
        if let Some(ticket) = &self.ticket {
            body["ticket"] = json!(ticket);
        }
        if let Some(begin) = &self.begin {
            body["begin"] = json!(begin);
        }
        if let Some(name) = &self.name {
            body["name"] = json!(name);
        }
        body
    }
}

fn ask<T>(method: Method, path: impl Into<String>, body: Option<Value>) -> Ask<T> {
    Ask { raw: RawAsk { method, path: path.into(), body }, answer: PhantomData }
}
fn get<T>(path: impl Into<String>) -> Ask<T> {
    ask(Method::Get, path, None)
}
fn post<T>(path: impl Into<String>, body: Value) -> Ask<T> {
    ask(Method::Post, path, Some(body))
}
fn put<T>(path: impl Into<String>, body: Value) -> Ask<T> {
    ask(Method::Put, path, Some(body))
}

/// Text as one value of a query.
pub fn escaped(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for byte in text.bytes() {
        match byte {
            b'a'..=b'z' | b'A'..=b'Z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => out.push(byte as char),
            _ => out.push_str(&format!("%{byte:02X}")),
        }
    }
    out
}

/// The way back.
pub fn plain(escaped: &str) -> String {
    let (mut out, bytes) = (Vec::with_capacity(escaped.len()), escaped.as_bytes());
    let mut at = 0;
    while at < bytes.len() {
        let code = (bytes[at] == b'%').then(|| escaped.get(at + 1..at + 3)).flatten().and_then(|two| u8::from_str_radix(two, 16).ok());
        out.push(code.unwrap_or(bytes[at]));
        at += if code.is_some() { 3 } else { 1 };
    }
    String::from_utf8_lossy(&out).into_owned()
}

pub fn state() -> Ask<ServerState> {
    get("/api/state")
}
pub fn make_owner(name: &str, password: &str) -> Ask<Session> {
    post("/api/setup/owner", json!({"name": name, "password": password}))
}
pub fn at_step(step: Step) -> Ask<Done> {
    post("/api/setup/step", json!({"at": step}))
}
pub fn sign_in(name: &str, password: &str) -> Ask<Session> {
    post("/api/session", json!({"name": name, "password": password}))
}
pub fn sign_out() -> Ask<Done> {
    ask(Method::Delete, "/api/session", None)
}
pub fn owner() -> Ask<Session> {
    get("/api/owner")
}
pub fn set_password(now: &str, new: &str, end_keys: bool) -> Ask<PasswordChanged> {
    let mut body = json!({"password": now, "new": new});
    if end_keys {
        body["end_keys"] = json!(true);
    }
    put("/api/owner", body)
}
pub fn keys() -> Ask<Keys> {
    get("/api/keys")
}
pub fn make_key(name: &str, read_only: bool) -> Ask<NewKey> {
    let mut body = json!({"name": name});
    if read_only {
        body["read_only"] = json!(true);
    }
    post("/api/keys", body)
}
pub fn drop_key(id: u64) -> Ask<Done> {
    ask(Method::Delete, format!("/api/keys/{id}"), None)
}
pub fn folders() -> Ask<Folders> {
    get("/api/folders")
}
/// What the owner says of one of the folders, beside where it is.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Word {
    Nothing,
    /// Its disk was replaced: what is in it now is right.
    Anew(&'static str),
    /// It looked as if it held the other kind, and does not.
    Sure(&'static str),
}
pub fn set_folders(tv: Option<&str>, films: Option<&str>, word: Word) -> Ask<Folders> {
    let mut body = json!({"tv": tv, "films": films});
    match word {
        Word::Nothing => {}
        Word::Anew(which) => body["anew"] = json!([which]),
        Word::Sure(which) => body["sure"] = json!([which]),
    }
    put("/api/folders", body)
}
pub fn browse(path: &str) -> Ask<Browse> {
    get(format!("/api/browse?path={}", escaped(path)))
}
/// Folders inside another one, made there.
pub fn make_folders(path: &str, names: &[&str]) -> Ask<Browse> {
    post("/api/browse", json!({"path": path, "names": names}))
}
pub fn parts() -> Ask<Parts> {
    get("/api/parts")
}
pub fn connections() -> Ask<Connections> {
    get("/api/connections")
}
pub fn connect(new: &NewConnection) -> Ask<Connection> {
    post("/api/connections", new.body())
}
pub fn reconnect(id: u64, new: &NewConnection) -> Ask<Connection> {
    put(format!("/api/connections/{id}"), new.body())
}
pub fn disconnect(id: u64) -> Ask<Done> {
    ask(Method::Delete, format!("/api/connections/{id}"), None)
}
/// Which of several goes first. The ones not named come after, as they were.
pub fn order_connections(ids: &[u64]) -> Ask<Done> {
    post("/api/connections/order", json!({"ids": ids}))
}
/// `id` is the connection being changed: a secret that was left out is the one it has.
pub fn try_connection(new: &NewConnection, id: Option<u64>) -> Ask<Tried> {
    let mut body = new.body();
    if let Some(id) = id {
        body["id"] = json!(id);
    }
    post("/api/connections/try", body)
}
pub fn open_door(part: &str) -> Ask<Door> {
    post("/api/connections/door", json!({"part": part}))
}
pub fn through_door(ticket: &str) -> Ask<Passed> {
    ask(Method::Post, format!("/api/connections/door/{}", escaped(ticket)), None)
}
pub fn quality() -> Ask<Quality> {
    get("/api/quality")
}
pub fn set_quality(tv: Choice, films: Choice, exclude: Exclusions, resume_scores: u64) -> Ask<Quality> {
    put("/api/quality", json!({"tv": tv, "films": films, "exclude": exclude, "resume_scores": resume_scores}))
}
pub fn languages() -> Ask<Languages> {
    get("/api/languages")
}
pub fn set_languages(languages: &Languages) -> Ask<Languages> {
    put("/api/languages", json!(languages))
}
/// How many files lack one of these, and how long it would take to get them.
pub fn outlook(languages: &[String], foreign: bool) -> Ask<Outlook> {
    get(format!("/api/languages/outlook?subtitles={}&foreign={foreign}", languages.join(",")))
}
/// Languages of its own, or the usual ones again.
pub fn set_own_languages(id: u64, own: Option<&[String]>) -> Ask<Done> {
    put(format!("/api/titles/{id}/languages"), json!({"own": own}))
}
/// What there is for a unit, in one language or in the first that it lacks.
pub fn subtitles(unit: u64, language: Option<&str>) -> Ask<Subtitles> {
    get(format!("/api/units/{unit}/subtitles{}", language.map_or_else(String::new, |l| format!("?language={l}"))))
}
/// All that it lacks, now.
pub fn look_for_subtitles(unit: u64) -> Ask<Done> {
    post(format!("/api/units/{unit}/subtitles"), json!({"do": "search"}))
}
/// These very ones, whatever arrtery thinks of them.
pub fn take_subtitles(unit: u64, id: &str, language: &str) -> Ask<Done> {
    post(format!("/api/units/{unit}/subtitles"), json!({"do": "take", "id": id, "language": language}))
}
/// Away with them, and never again. The next ones are tried.
pub fn wrong_subtitles(track: u64) -> Ask<Done> {
    post(format!("/api/tracks/{track}"), json!({"do": "wrong"}))
}
pub fn dry_run() -> Ask<DryRun> {
    get("/api/dry-run")
}
/// `only_new`: from then on subtitles only for what is new.
pub fn set_dry_run(only: bool, only_new: bool) -> Ask<DryRun> {
    put("/api/dry-run", if only_new { json!({"only": only, "only_new": true}) } else { json!({"only": only}) })
}
pub fn advanced() -> Ask<Advanced> {
    get("/api/advanced")
}
pub fn set_advanced(advanced: &Advanced) -> Ask<Advanced> {
    put("/api/advanced", json!(advanced))
}
pub fn backups() -> Ask<Backups> {
    get("/api/backups")
}
/// No folder is arrtery's own.
pub fn plan_backups(folder: Option<&str>, keep: u64) -> Ask<Backups> {
    put("/api/backups", json!({"folder": folder, "keep": keep}))
}
pub fn back_up_now() -> Ask<Backups> {
    ask(Method::Post, "/api/backups", None)
}
pub fn updates() -> Ask<Updates> {
    get("/api/updates")
}
pub fn tell_of_updates(tell: bool) -> Ask<Updates> {
    put("/api/updates", json!({"tell": tell}))
}
pub fn update_to(version: &str) -> Ask<Updates> {
    ask(Method::Post, "/api/updates", Some(json!({"version": version})))
}
pub fn health() -> Ask<Health> {
    get("/api/health")
}

pub fn recognition() -> Ask<Recognition> {
    get("/api/recognition")
}
/// Goes through the folders now, or rests until somebody says to go on.
pub fn go_through(on: bool) -> Ask<Done> {
    post("/api/recognition", json!({"do": if on { "go" } else { "stop" }}))
}
/// What the owner says of an unclear folder.
#[derive(Clone, Debug, PartialEq)]
pub enum Ruling {
    It(Found),
    /// None of arrtery's business.
    Never,
    /// And neither is anything else in the same folder, now or later.
    NeverTheFolder,
}
pub fn recognise(id: u64, is: &Ruling) -> Ask<Done> {
    let body = match is {
        Ruling::It(f) => json!({"kind": f.kind, "ids": f.ids}),
        Ruling::Never => json!({"never": true}),
        Ruling::NeverTheFolder => json!({"never": true, "folder": true}),
    };
    post(format!("/api/recognition/{id}"), body)
}
fn word(kind: Kind) -> &'static str {
    if kind == Kind::Film { "film" } else { "show" }
}
/// Everything there is by a name, whether we have it or not.
pub fn find(words: &str, kind: Option<Kind>) -> Ask<Finds> {
    let kind = kind.map_or_else(String::new, |k| format!("&kind={}", word(k)));
    get(format!("/api/find?words={}{kind}", escaped(words.trim())))
}
pub fn found(kind: Kind, key: &str) -> Ask<FoundWhole> {
    get(format!("/api/find/{}/{}", word(kind), escaped(key)))
}

/// How somebody goes through their library.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum View {
    #[default]
    Name,
    /// What came last goes first.
    Newest,
    Year,
    /// Only what was asked for and is not all here.
    Missing,
}
/// What the library grid shows.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Shelf {
    pub kind: Option<Kind>,
    pub tag: Option<u64>,
    pub words: String,
    pub view: View,
    pub after: Option<String>,
}
pub fn titles(shelf: &Shelf) -> Ask<Titles> {
    let mut query = Vec::new();
    match shelf.kind {
        Some(Kind::Film) => query.push("kind=film".to_owned()),
        Some(Kind::Show) => query.push("kind=show".to_owned()),
        _ => {}
    }
    if !shelf.words.trim().is_empty() {
        query.push(format!("words={}", escaped(shelf.words.trim())));
    }
    if let Some(id) = shelf.tag {
        query.push(format!("tag={id}"));
    }
    match shelf.view {
        View::Name => {}
        View::Newest => query.push("sort=added".into()),
        View::Year => query.push("sort=year".into()),
        View::Missing => query.push("status=missing".into()),
    }
    if let Some(after) = &shelf.after {
        query.push(format!("after={}", escaped(after)));
    }
    get(if query.is_empty() { "/api/titles".to_owned() } else { format!("/api/titles?{}", query.join("&")) })
}
pub fn title(id: u64) -> Ask<TitleDetail> {
    get(format!("/api/titles/{id}"))
}
pub fn tags() -> Ask<Tags> {
    get("/api/tags")
}
pub fn create_tag(name: &str) -> Ask<Done> {
    post("/api/tags", json!({"name": name}))
}
pub fn rename_tag(id: u64, name: &str) -> Ask<Done> {
    put(format!("/api/tags/{id}"), json!({"name": name}))
}
pub fn delete_tag(id: u64) -> Ask<Done> {
    ask(Method::Delete, format!("/api/tags/{id}"), None)
}
pub fn set_tags(title: u64, tags: &[u64], create: &[String]) -> Ask<Done> {
    put(format!("/api/titles/{title}/tags"), json!({"tags": tags, "create": create}))
}
/// In place of the units of a video that is of this title and that no list of its episodes has. No unit has this number.
pub const UNLISTED: u64 = 0;
/// What uncertain names mean: each of them these units, or `UNLISTED`, or, when there are none, nothing of this title.
pub fn settle_matches(id: u64, all: &[(String, Vec<u64>)]) -> Ask<Done> {
    let one = |(name, units): &(String, Vec<u64>)| match units.as_slice() {
        [] => json!({"name": name, "never": true}),
        [UNLISTED] => json!({"name": name, "unlisted": true}),
        _ => json!({"name": name, "units": units}),
    };
    let body = if let [only] = all { one(only) } else { json!({"all": all.iter().map(one).collect::<Vec<_>>()}) };
    post(format!("/api/titles/{id}/match"), body)
}
/// How much of a title somebody would like.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Monitor {
    All,
    /// What comes out from now on.
    New,
    None,
    Season(u32),
    Unit(u64),
    /// Not this one any more. The rest stays as it is.
    Without(u64),
}
impl Monitor {
    fn into(self, mut body: Value) -> Value {
        let (word, more) = match self {
            Monitor::All => ("all", None),
            Monitor::New => ("new", None),
            Monitor::None => ("none", None),
            Monitor::Season(n) => ("season", Some(("season", u64::from(n)))),
            Monitor::Unit(id) => ("unit", Some(("unit", id))),
            Monitor::Without(id) => ("none", Some(("unit", id))),
        };
        body["monitor"] = json!(word);
        if let Some((key, value)) = more {
            body[key] = json!(value);
        }
        body
    }
}
/// Asks for something we do not have yet. `quality` only when it is not the usual one.
pub fn ask_for(what: &Found, part: Monitor, quality: Option<Choice>) -> Ask<Asked> {
    let mut body = part.into(json!({"kind": what.kind, "ids": what.ids}));
    if let Some(quality) = quality {
        body["quality"] = json!(quality);
    }
    post("/api/titles", body)
}
pub fn monitor(id: u64, part: Monitor) -> Ask<Done> {
    post(format!("/api/titles/{id}/monitor"), part.into(json!({})))
}
/// All of it, looked for at once although it is not out yet.
pub fn monitor_early(id: u64) -> Ask<Done> {
    post(format!("/api/titles/{id}/monitor"), json!({"monitor": "all", "early": true}))
}
/// A look and size of its own, or the usual one again.
pub fn set_own_quality(id: u64, quality: Option<Choice>) -> Ask<Done> {
    put(format!("/api/titles/{id}/quality"), json!({"own": quality}))
}
pub fn remove_title(id: u64, files_too: bool) -> Ask<Done> {
    ask(Method::Delete, format!("/api/titles/{id}?files={}", if files_too { "delete" } else { "keep" }), None)
}
/// What is in this folder is something else. The answer is the number of the question that is left of it.
pub fn not_it(id: u64, folder: &str) -> Ask<Asked> {
    post(format!("/api/titles/{id}/not-it"), json!({"path": folder}))
}
pub fn offers(unit: u64) -> Ask<Offers> {
    get(format!("/api/units/{unit}/offers"))
}
/// Not this copy: it is set aside, and the next one is looked for.
pub fn another(unit: u64) -> Ask<Done> {
    ask(Method::Post, format!("/api/units/{unit}/another"), None)
}
/// This very one, whatever arrtery thinks of it.
pub fn take_offer(unit: u64, offer: &str) -> Ask<Done> {
    post("/api/downloads", json!({"unit": unit, "offer": offer}))
}
pub fn address() -> Ask<Address> {
    get("/api/address")
}
/// Empty: the one arrtery found out.
pub fn set_address(address: &str, links: bool) -> Ask<Address> {
    put("/api/address", json!({"address": (!address.is_empty()).then_some(address), "links": links}))
}
pub fn requesters() -> Ask<Requesters> {
    get("/api/requesters")
}
pub fn set_approve(id: u64, approve: Approve) -> Ask<Done> {
    put(format!("/api/requesters/{id}"), json!({"approve": approve}))
}
pub fn downloads() -> Ask<Downloads> {
    get("/api/downloads")
}
/// Stop a download, and either try another copy or leave it.
pub fn drop_download(id: &str, try_next: bool) -> Ask<Done> {
    ask(Method::Delete, format!("/api/downloads/{}?then={}", escaped(id), if try_next { "next" } else { "stop" }), None)
}
pub fn requests() -> Ask<Requests> {
    get("/api/requests?state=asked")
}
/// `quality` only when it is not the usual one.
/// Less than all of a show that somebody asked for.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Only {
    New,
    Latest,
}
pub fn answer_request(id: u64, yes: bool, quality: Option<Choice>, only: Option<Only>) -> Ask<Done> {
    let mut body = json!({"do": if yes { "approve" } else { "decline" }});
    if let Some(only) = only.filter(|_| yes) {
        body["only"] = json!(if only == Only::New { "new" } else { "latest" });
    }
    if let Some(quality) = quality.filter(|_| yes) {
        body["resolution"] = json!(quality.resolution);
        body["size"] = json!(quality.size);
    }
    post(format!("/api/requests/{id}"), body)
}
pub fn untracked_downloads() -> Ask<UntrackedDownloads> {
    get("/api/untracked-downloads")
}
/// Into the library with it, or never show it again.
pub fn settle_untracked_download(id: &str, file: bool) -> Ask<Done> {
    post(format!("/api/untracked-downloads/{}", escaped(id)), json!({"do": if file { "file" } else { "forget" }}))
}
/// These are what is in it, whatever its name says.
pub fn name_untracked_download(id: &str, units: &[u64]) -> Ask<Done> {
    post(format!("/api/untracked-downloads/{}", escaped(id)), json!({"do": "file", "units": units}))
}
pub fn suggestions() -> Ask<Suggestions> {
    get("/api/suggestions")
}
pub fn settle_suggestion(id: u64, yes: bool) -> Ask<Done> {
    post(format!("/api/suggestions/{id}"), json!({"do": if yes { "yes" } else { "no" }}))
}
pub fn questions() -> Ask<Questions> {
    get("/api/questions")
}
/// What the owner says to one of them.
#[derive(Clone, Debug, PartialEq)]
pub enum Answer {
    /// It vanished because somebody removed it, or it did not and will be back.
    Removed(bool),
    Password(String),
    /// What a video is: these units, or none of this title.
    Is(Vec<u64>),
    /// Whether to go on, though so many copies were no good.
    GoOn(bool),
}
pub fn settle_question(id: &str, answer: &Answer) -> Ask<Done> {
    let body = match answer {
        Answer::Removed(removed) => json!({"removed": removed}),
        Answer::Password(word) => json!({"password": word}),
        Answer::Is(units) if units.is_empty() => json!({"never": true}),
        Answer::Is(units) => json!({"units": units}),
        Answer::GoOn(on) => json!({"go_on": on}),
    };
    post(format!("/api/questions/{}", escaped(id)), body)
}
/// Two entries turn out to be one person. `id` goes, and all that hangs on it is the other's.
pub fn same_person(id: u64, other: u64) -> Ask<Done> {
    put(format!("/api/requesters/{id}"), json!({"same_as": other}))
}
pub fn now() -> Ask<Now> {
    get("/api/now")
}
pub fn overview() -> Ask<Overview> {
    get("/api/overview")
}
pub fn news(after: Option<&str>) -> Ask<News> {
    get(after.map_or_else(|| "/api/news".to_owned(), |after| format!("/api/news?after={}", escaped(after))))
}
/// What was watched, by one person or of one title when they say so.
pub fn plays(who: Option<u64>, title: Option<u64>, after: Option<&str>) -> Ask<Plays> {
    let query: Vec<String> =
        [who.map(|id| format!("who={id}")), title.map(|id| format!("title={id}")), after.map(|after| format!("after={}", escaped(after)))]
            .into_iter()
            .flatten()
            .collect();
    get(if query.is_empty() { "/api/plays".to_owned() } else { format!("/api/plays?{}", query.join("&")) })
}
/// Everybody who watched something.
pub fn people() -> Ask<People> {
    get("/api/people")
}
pub fn play_totals(days: u32, who: Option<u64>) -> Ask<PlayTotals> {
    get(format!("/api/plays/totals?days={days}{}", who.map_or_else(String::new, |id| format!("&who={id}"))))
}

pub fn setup_import(input: Value) -> Ask<ImportPreview> {
    post("/api/setup/import", input)
}
