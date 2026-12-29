//! Every screen, drawn without a window from contract/, for looking at and for checking. `arrtery-proof`
//! writes the pictures; the tests press the buttons.

use crate::api::asks::RawAsk;
use crate::api::events::Event;
use crate::api::types::{Choice, Kind, Role, Size, Step};
use crate::api::{Api, Canned, Line, RawReply};
use crate::form;
use crate::model::{Corner, Model, Route, Whose};
use crate::posters::Posters;
use crate::words::Clock;
use rune::render::{Gpu, OFFSCREEN_FORMAT, Offscreen, Renderer, write_png};
use rune::{App, Runtime, TextEdit, Tx};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

/// Thursday 24 December 2026, 19:40 UTC: the moment the examples are about.
pub const NOW: i64 = 1_798_141_200;
pub const PHONE: (f32, f32) = (390.0, 844.0);
pub const DESK: (f32, f32) = (1280.0, 800.0);

pub fn contract() -> PathBuf {
    std::env::var_os("ARRTERY_CONTRACT").map_or_else(|| PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../contract"), PathBuf::from)
}

/// What the mock server says instead of the usual example.
#[derive(Clone)]
pub enum Says {
    File(&'static str),
    Body(u16, String),
    Nothing,
}

/// The examples, as a server that never changes. Everything asked is written down.
#[derive(Clone)]
pub struct Stage {
    usual: Arc<HashMap<String, String>>,
    instead: Arc<Mutex<HashMap<String, Says>>>,
    pub asked: Arc<Mutex<Vec<RawAsk>>>,
    dir: PathBuf,
}

impl Stage {
    pub fn new(instead: &[(&str, Says)]) -> Stage {
        let dir = contract();
        let index = std::fs::read_to_string(dir.join("index.json")).expect("contract/index.json");
        let rows: Vec<serde_json::Value> = serde_json::from_str(&index).expect("contract/index.json");
        let mut usual = HashMap::new();
        for row in rows {
            if row.get("when").is_none() {
                usual.insert(short(row["ask"].as_str().expect("ask")), row["answer"].as_str().expect("answer").to_owned());
            }
        }
        // The film among the examples has a page of its own; every other title borrows the show's.
        usual.insert("GET /api/titles/14".into(), "title.film.json".into());
        usual.insert("GET /api/titles/31".into(), "title.wanted.json".into());
        // On most days there is nothing to ask. What there can be has scenes of its own.
        usual.insert("GET /api/questions".into(), "questions.none.json".into());
        usual.insert("GET /api/find/film/tmdb%3A9000041".into(), "found.film.json".into());
        Stage {
            usual: Arc::new(usual),
            instead: Arc::new(Mutex::new(instead.iter().map(|(ask, says)| ((*ask).to_owned(), says.clone())).collect())),
            asked: Arc::default(),
            dir,
        }
    }

    pub fn say(&self, ask: &str, says: Says) {
        self.instead.lock().unwrap().insert(ask.to_owned(), says);
    }

    fn answer(&self, ask: &RawAsk) -> RawReply {
        self.asked.lock().unwrap().push(ask.clone());
        let ask = short(&format!("{} {}", ask.method.word(), ask.path));
        let file = |name: &str| Some((200, std::fs::read_to_string(self.dir.join(name)).unwrap_or_else(|e| panic!("{name}: {e}"))));
        match self.instead.lock().unwrap().get(&ask) {
            Some(Says::File(name)) => return file(name),
            Some(Says::Body(status, body)) => return Some((*status, body.clone())),
            Some(Says::Nothing) => return None,
            None => {}
        }
        if let Some(name) = self.usual.get(&ask) {
            return file(name);
        }
        // Any other want, title or connection answers like the one in the examples.
        let like = |ask: &str| {
            let number = |bit: &str| bit.bytes().any(|b| b.is_ascii_digit() || b == b'-');
            ask.split('/').map(|bit| if number(bit) { "*" } else { bit }).collect::<Vec<_>>().join("/")
        };
        self.usual
            .iter()
            .find(|(known, _)| like(known) == like(&ask))
            .map(|(_, name)| file(name))
            .unwrap_or_else(|| panic!("nothing in contract/ answers {ask}"))
    }

    /// The app in front of this stage.
    pub fn app(&self, route: Route) -> App<Model> {
        let app = App::new(crate::spec());
        let (handle, stage) = (app.handle(), self.clone());
        let line: Canned = Arc::new(move |ask| stage.answer(ask));
        let posters = Posters::on_disk(self.dir.join("posters"));
        app.init(move || {
            let mut m = Model::new(Api::new(handle, Line::Canned(line)), Clock::Held(NOW, 0), posters, route);
            m.start();
            m
        })
    }
}

/// Without the query: the examples are about one of each.
fn short(ask: &str) -> String {
    ask.split('?').next().unwrap_or(ask).to_owned()
}

/// One screen in one state.
pub struct Scene {
    pub name: &'static str,
    route: Route,
    instead: Vec<(&'static str, Says)>,
    /// Pressed or typed one after the other, with the answers landing in between.
    acts: Vec<fn(&mut Model, &mut Tx)>,
    /// How tall to draw it, on a phone and on a desk, to see all of a long screen at once.
    tall: Option<(f32, f32)>,
    /// How far down it is scrolled.
    down: f32,
}

impl Scene {
    fn new(name: &'static str, route: Route) -> Scene {
        Scene { name, route, instead: Vec::new(), acts: Vec::new(), tall: None, down: 0.0 }
    }
    fn tall(mut self, phone: f32, desk: f32) -> Scene {
        self.tall = Some((phone, desk));
        self
    }
    fn down(mut self, by: f32) -> Scene {
        self.down = by;
        self
    }
    fn with(mut self, ask: &'static str, says: Says) -> Scene {
        self.instead.push((ask, says));
        self
    }
    fn act(mut self, act: fn(&mut Model, &mut Tx)) -> Scene {
        self.acts.push(act);
        self
    }
    pub fn stage(&self) -> Stage {
        Stage::new(&self.instead)
    }
    pub fn app(&self) -> App<Model> {
        self.stage().app(self.route.clone())
    }
    pub fn play(&self, rt: &mut Runtime<Model>) {
        settle(rt);
        for act in &self.acts {
            rt.update(act);
            settle(rt);
        }
        if self.down > 0.0 {
            let (w, h) = rt.viewport();
            rt.wheel(w / 2.0, h / 2.0, -self.down);
            settle(rt);
        }
    }
}

/// Runs until nothing moves and every poster is there.
pub fn settle(rt: &mut Runtime<Model>) {
    for i in 0..400 {
        rt.frame(1.0 / 60.0);
        // An answer lands one frame after it was asked for, and may ask for more.
        if i > 9 && rt.settled() && rt.state.posters.all_here() {
            break;
        }
        if !rt.state.posters.all_here() {
            std::thread::sleep(std::time::Duration::from_millis(2));
        }
    }
    rt.settle_all();
    rt.frame(1.0 / 60.0);
}

/// A film off a disc with a dozen languages in it, of which one is missing and one is nobody's.
fn many_tongues() -> String {
    let mut t: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(contract().join("title.film.json")).unwrap()).unwrap();
    let file = &mut t["unit"]["file"];
    let track = |id: u64, language: &str, inside: bool, ours: bool| serde_json::json!({"id": id, "kind": "subtitles", "language": language, "inside": inside, "for_sdh": id == 301, "foreign_only": false, "pictures": inside, "ours": ours});
    let mut all: Vec<_> = ["en", "de", "fr", "es", "it", "da", "sv", "no", "fi", "pt", "ja"]
        .iter()
        .zip(301..)
        .map(|(l, id)| track(id, l, true, false))
        .collect();
    all.push(track(320, "", false, false));
    file["tracks"] = all.into();
    file["lacks"] = serde_json::json!([{"language": "nl", "foreign_only": false, "said": "No subtitle source", "next_try": null}]);
    t.to_string()
}
/// A show with a second folder, which may well be another one's.
fn two_folders() -> String {
    let mut t: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(contract().join("title.json")).unwrap()).unwrap();
    t["folders"] = serde_json::json!([
        {"path": "/media/tv/The Lantern Keepers (2024)", "videos": 13},
        {"path": "/media/tv/Reality/The Lantern Keepers of the Northern Coast - Australia", "videos": 1},
        // Four that share a folder with something else, by the first of them.
        {"path": t["seasons"][0]["units"][0]["file"]["path"], "videos": 4},
    ]);
    t.to_string()
}
fn no_subtitle_site() -> String {
    let mut h: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(contract().join("health.json")).unwrap()).unwrap();
    h["connections"].as_array_mut().unwrap().retain(|c| c["role"] != "subtitles");
    h.to_string()
}

/// Plex has many videos, and none of them is in a folder that arrtery knows.
fn nothing_of_ours(name: &str) -> String {
    let mut all = example(name);
    let plex = &mut all["connections"][0];
    plex["problem"] = serde_json::json!({"cause": "setup", "until": null, "said": "Plex uses other folder names: films in /data/movies, shows in /data/series. Enter them here."});
    if plex["found"].is_object() {
        plex["found"] = serde_json::json!({});
    }
    all.to_string()
}

fn typed(m: &mut Model, key: &str, words: &str) {
    if let Some(edit) = m.form.as_mut().and_then(|f| f.text.get_mut(key)) {
        *edit = TextEdit::new(words);
    }
}

fn setup(name: &'static str, step: Step) -> Scene {
    let state = serde_json::json!({"version": "0.1.0", "setup": step, "signed_in": step != Step::Owner, "build": null});
    let scene = Scene::new(name, Route::Home).with("GET /api/state", Says::Body(200, state.to_string()));
    // What the steps before this one connected, and nothing after.
    let all: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(contract().join("connections.json")).unwrap()).unwrap();
    let so_far: Vec<_> = all["connections"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|c| {
            let when = match c["role"].as_str().unwrap() {
                "media_server" => Step::MediaServer,
                "source" => Step::Source,
                "downloader" => Step::Downloader,
                "subtitles" => Step::Subtitles,
                _ => return false,
            };
            when.place() < step.place()
        })
        .cloned()
        .collect();
    scene.with("GET /api/connections", Says::Body(200, serde_json::json!({"connections": so_far}).to_string()))
}

/// The downloads of the examples, with the disk full under the first.
pub fn full_disk() -> String {
    let mut downloads: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(contract().join("downloads.json")).unwrap()).unwrap();
    downloads["now"][0]["problem"] = serde_json::json!({"cause": "storage", "said": "Disk for shows is full", "until": null});
    downloads.to_string()
}

const NO_TITLES: &str = r#"{"titles":[],"total":0,"here":0,"next":null,"unknown":0,"unnamed":[]}"#;

fn example(name: &str) -> serde_json::Value {
    serde_json::from_str(&std::fs::read_to_string(contract().join(name)).unwrap()).unwrap()
}
/// The first day, with somebody outside not answering.
fn stuck() -> String {
    let mut known = example("recognition.first.json");
    known["problem"] = serde_json::json!({"cause": "offline", "said": "TMDB is not responding", "until": NOW + 900});
    known["left_s"] = serde_json::Value::Null;
    known.to_string()
}
/// Any other day, with something left that only the owner can say.
fn later_day() -> String {
    let mut known = example("recognition.first.json");
    known["first"] = false.into();
    known["busy"] = false.into();
    known["known"] = 1589.into();
    known.to_string()
}
/// Shows where films belong.
fn odd_folders() -> String {
    let mut known = example("recognition.first.json");
    known["odd"] = serde_json::json!(["films"]);
    known["unclear"] = serde_json::json!([]);
    known["more"] = 0.into();
    known["busy"] = false.into();
    known["left_s"] = serde_json::Value::Null;
    known.to_string()
}
/// Nothing moves and nobody watches: only what comes out soon is left to say.
fn quiet() -> String {
    let mut all = example("overview.json");
    all["days"] = serde_json::json!([]);
    all.to_string()
}
/// And nothing new either, for a week.
fn still() -> String {
    let mut all = example("overview.json");
    for f in all["fresh"].as_array_mut().unwrap() {
        f["at"] = (f["at"].as_i64().unwrap() - 8 * 86_400).into();
    }
    for d in all["days"].as_array_mut().unwrap() {
        d["minutes"] = 0.into();
    }
    all.to_string()
}
/// A show that is on every day.
fn daily() -> String {
    let mut show = example("title.json");
    show["seasons"][0]["number"] = 2026.into();
    for (i, unit) in show["seasons"][0]["units"].as_array_mut().unwrap().iter_mut().enumerate() {
        if i % 2 == 0 {
            unit["title"] = format!("Episode {}", 230 + i).into();
        }
        unit["airs"] = format!("2026-12-{:02}", 21 + i).into();
    }
    show["unsure"] = serde_json::json!([]);
    show.to_string()
}
fn small_disk() -> String {
    let mut folders = example("folders.json");
    folders["tv"]["free_bytes"] = 17_000_000_000_u64.into();
    folders.to_string()
}
/// arrtery without keys of its own.
fn keyless_parts() -> String {
    let mut all = example("parts.json");
    for part in all["parts"].as_array_mut().unwrap() {
        if part["id"] == "tmdb" {
            part["settings"][0]["needed"] = true.into();
            part["settings"][0]["label"] = "Your key".into();
            part["settings"][0]["help"] = "themoviedb.org: Settings, API".into();
        }
        if part["id"] == "opensubtitles" {
            part["not_yet"] = "Not available yet".into();
        }
    }
    all.to_string()
}
const NO_KEY: &str = r#"{"cause":"setup","said":"Needed for films","until":null}"#;
fn only_tmdb() -> String {
    format!(r#"{{"connections":[{{"id":8,"part":"tmdb","name":"TMDB","role":"catalogue","settings":{{}},"problem":{NO_KEY}}}]}}"#)
}
fn health_without_key() -> String {
    format!(
        r#"{{"connections":[{{"id":8,"part":"tmdb","name":"TMDB","role":"catalogue","problem":{NO_KEY}}}],"roots":[],"backups":{{"last":null,"problem":null}}}}"#
    )
}
fn one_title() -> String {
    let mut page = example("titles.json");
    let title = example("title.wanted.json");
    let mut card = page["titles"][0].clone();
    for key in ["id", "kind", "title", "year", "poster", "status", "said", "here", "of"] {
        card[key] = title[key].clone();
    }
    page["titles"] = serde_json::json!([card]);
    (page["total"], page["here"]) = (1.into(), 1.into());
    page["next"] = serde_json::Value::Null;
    page.to_string()
}
/// Two films of one name.
fn twins() -> String {
    let mut page = example("titles.json");
    let mut other = page["titles"][0].clone();
    (other["id"], other["year"], other["poster"]) = (999.into(), 1974.into(), serde_json::Value::Null);
    page["titles"].as_array_mut().unwrap().insert(1, other);
    page.to_string()
}
/// A show of which everything is here, and a season that nobody can have yet.
fn between_seasons() -> String {
    let mut show = example("title.json");
    let mut next = show["seasons"][0].clone();
    for s in show["seasons"].as_array_mut().unwrap() {
        s["here"] = s["of"].clone();
        for u in s["units"].as_array_mut().unwrap() {
            (u["status"], u["said"], u["next_try"], u["got"]) =
                ("here".into(), serde_json::Value::Null, serde_json::Value::Null, serde_json::Value::Null);
        }
    }
    let number = next["number"].as_u64().unwrap() + 1;
    (next["number"], next["here"]) = (number.into(), 0.into());
    for u in next["units"].as_array_mut().unwrap() {
        let id = u["id"].as_u64().unwrap() + 5000;
        (u["id"], u["status"], u["said"]) = (id.into(), "not_out".into(), "Out on 23 May 2027".into());
        (u["airs"], u["file"], u["next_try"], u["got"]) =
            ("2027-05-23".into(), serde_json::Value::Null, serde_json::Value::Null, serde_json::Value::Null);
    }
    show["seasons"].as_array_mut().unwrap().insert(0, next);
    (show["status"], show["monitor"]) = ("here".into(), "new".into());
    show["said"] = format!("Up to date · season {number} from 23 May 2027").into();
    show.to_string()
}
/// A film that may be in a folder nobody can look into.
fn unread_title() -> Says {
    let mut film = example("title.wanted.json");
    let said = "Folder “Kids” is unreadable, needs your answer";
    (film["said"], film["unit"]["said"]) = (said.into(), said.into());
    film["unit"]["next_try"] = serde_json::Value::Null;
    Says::Body(200, film.to_string())
}
/// The same, and the owner said to wait.
fn waiting_title() -> Says {
    let Says::Body(status, film) = unread_title() else { unreachable!() };
    Says::Body(
        status,
        film.replace(
            "Only you can say whether to fetch it all the same.",
            "arrtery waits until it can, as you said. In Settings, under your folders, you can say otherwise.",
        ),
    )
}
/// The seasons of one show whose videos are not what their names say, and nothing else to ask.
fn videos(name: &'static str, change: impl Fn(&mut serde_json::Value)) -> Scene {
    let (mut known, mut show) = (example("recognition.first.json"), example("title.unsure.json"));
    (known["first"], known["unclear"], known["more"]) = (false.into(), serde_json::json!([]), 0.into());
    change(&mut show);
    Scene::new(name, Route::Questions)
        .with("GET /api/recognition", Says::Body(200, known.to_string()))
        .with("GET /api/titles/24", Says::Body(200, show.to_string()))
}
fn kitchen(name: &str) -> String {
    format!("Kitchen for Strangers/Season 02/Kitchen for Strangers - {name}.mkv")
}
/// Only this one of the questions there can be.
fn one_question(n: usize) -> Says {
    let all = example("questions.json");
    Says::Body(200, serde_json::json!({"questions": [all["questions"][n]]}).to_string())
}
/// A download that waits for a word: the one the first question is about.
fn locked_download() -> String {
    let mut downloads = example("downloads.json");
    let mut download = downloads["now"][2].clone();
    let q = &example("questions.json")["questions"][0];
    download["id"] = q["download"].clone();
    download["question"] = q["id"].clone();
    download["title"] = q["title"].clone();
    download["unit"] = 1800.into();
    download["label"] = serde_json::Value::Null;
    download["name"] = q["name"].clone();
    download["problem"] = serde_json::Value::Null;
    download["said"] = "A password is required to unpack this download.".into();
    downloads["now"].as_array_mut().unwrap().push(download);
    downloads["next"].as_array_mut().unwrap().pop();
    downloads.to_string()
}
/// Somebody whose downloader was busy for years before arrtery came.
fn many_untracked_downloads() -> String {
    let mut all = example("untracked-downloads.json");
    let one = all["untracked_downloads"][0].clone();
    for i in 0..40 {
        let mut more = one.clone();
        more["id"] = format!("3-nzo_{i}").into();
        all["untracked_downloads"].as_array_mut().unwrap().push(more);
    }
    all.to_string()
}
fn one_watching() -> String {
    let mut now = example("now.json");
    now["playbacks"].as_array_mut().unwrap().truncate(1);
    now.to_string()
}
/// A disk with less room than the second one asks for.
fn tight_disk() -> String {
    let mut folders = example("folders.json");
    folders["tv"]["free_bytes"] = 17_000_000_000_u64.into();
    folders.to_string()
}
const NOTHING_WATCHED: &str = r#"{"days":[],"minutes":0,"plays":0,"people":[],"titles":[]}"#;

/// Titles in the letters of the world.
fn letters() -> String {
    let rows: Vec<serde_json::Value> = serde_json::from_str(include_str!("../../letters.json")).unwrap();
    let found: Vec<_> = rows
        .into_iter()
        .enumerate()
        .map(|(i, mut row)| {
            for (key, value) in [
                ("about", "".into()),
                ("out", serde_json::Value::Null),
                ("poster", serde_json::Value::Null),
                ("id", serde_json::Value::Null),
                ("status", serde_json::Value::Null),
            ] {
                row[key] = value;
            }
            row["ids"] = serde_json::json!([{"key": "tmdb", "value": (9900 + i).to_string()}]);
            row
        })
        .collect();
    serde_json::json!({"looking": false, "found": found, "problem": null}).to_string()
}
fn one_in_letters() -> String {
    let rows: Vec<serde_json::Value> = serde_json::from_str(include_str!("../../letters.json")).unwrap();
    let mut whole = example("found.film.json");
    whole["title"] = rows[5]["title"].clone();
    whole["poster"] = serde_json::Value::Null;
    whole.to_string()
}
fn two_downloaders() -> String {
    let mut all = example("connections.json");
    let mut second = all["connections"].as_array().unwrap().iter().find(|c| c["role"] == "downloader").unwrap().clone();
    second["id"] = 31.into();
    second["part"] = "qbittorrent".into();
    second["name"] = "qBittorrent".into();
    all["connections"].as_array_mut().unwrap().push(second);
    all.to_string()
}
const NOT_THIS_PASSWORD: &str = r#"{"ok":false,"said":"news.example.com: wrong name or password. Reason: “Authentication failed”.","hints":["In the provider's welcome email or account page"],"field":"password","list":null,"waits":null,"name":null}"#;
const THERE_IT_IS: &str = r#"{"ok":true,"said":"Connected","hints":[],"field":null,"list":null,"waits":null,"name":null}"#;
fn news_server(m: &mut Model, _: &mut Tx) {
    let form = m.form.as_mut().unwrap();
    for (key, words) in [("address", "news.example.com"), ("name", "robin"), ("password", "tide 42")] {
        *form.text.get_mut(key).unwrap() = TextEdit::new(words);
    }
}
fn ours_alone() -> String {
    let all: serde_json::Value = serde_json::from_str(&two_ways_to_usenet()).unwrap();
    all["connections"].as_array().unwrap().last().unwrap().to_string()
}
/// Everything that can be connected, and arrtery's own way to Usenet among it, whether or not this version has it.
pub fn parts_with_ours() -> String {
    let mut all = example("parts.json");
    for part in all["parts"].as_array_mut().unwrap() {
        if part["id"] == "usenet" {
            part["not_yet"] = serde_json::Value::Null;
        }
    }
    all.to_string()
}
/// SABnzbd, and arrtery itself with an account by the month and one by the gigabyte.
pub fn two_ways_to_usenet() -> String {
    let mut all = example("connections.json");
    all["connections"].as_array_mut().unwrap().push(serde_json::json!({
        "id": 32, "part": "usenet", "name": "Usenet", "role": "downloader", "problem": null, "list": null,
        "settings": {
            "address": "news.example.com", "name": "robin", "password": {"set": true}, "connections": "30", "plain": "false", "reserve": "false",
            "address.2": "block.example.net", "name.2": "robin", "password.2": {"set": true}, "allowance.2": "500", "reserve.2": "true", "plain.2": "false",
        },
    }));
    all.to_string()
}
/// The same, and some files of a download that is over cannot be deleted.
pub fn that_left_something() -> String {
    let mut all: serde_json::Value = serde_json::from_str(&two_ways_to_usenet()).unwrap();
    all["connections"].as_array_mut().unwrap().last_mut().unwrap()["hints"] = serde_json::json!([
        "Some files that downloads came in cannot be deleted, though nobody needs them any more: 482 MB in /media/films/.arrtery-downloads/coming/c32/0f3a9c2d71-17. Another program may have one of them open. arrtery goes on trying, and you may delete that folder yourself."
    ]);
    all.to_string()
}
fn two_sources() -> String {
    let mut all = example("connections.json");
    let mut more = all["connections"][1].clone();
    more["id"] = 6.into();
    more["name"] = "Lantern Index".into();
    all["connections"].as_array_mut().unwrap().push(more);
    all.to_string()
}
/// News while arrtery only looks.
fn would_have() -> String {
    let mut all = example("news.json");
    let first = &mut all["news"][0];
    first["kind"] = "would".into();
    first["said"] = "Would download with SABnzbd: “Salt.and.Satellites.2024.1080p.WEB.H264-EXAMPLE”, 6.4 GB".into(); // check: invented
    all.to_string()
}
fn search_for(m: &mut Model, words: &str) {
    m.search = TextEdit::new(words);
    m.look_for();
    m.find();
}

pub fn scenes() -> Vec<Scene> {
    use crate::screens::imports::{
        App::{Radarr, Sonarr},
        Screen as Import, example as import_example, example_edit,
    };
    let choose = |id: &'static str| -> fn(&mut Model, &mut Tx) {
        match id {
            "plex" => |m, _| m.choose_part("plex"),
            "newznab" => |m, _| m.choose_part("newznab"),
            "sabnzbd" => |m, _| m.choose_part("sabnzbd"),
            "usenet" => |m, _| m.choose_part("usenet"),
            "torznab" => |m, _| m.choose_part("torznab"),
            "qbittorrent" => |m, _| m.choose_part("qbittorrent"),
            _ => |m, _| m.choose_part("opensubtitles"),
        }
    };
    let sab = |m: &mut Model, _: &mut Tx| {
        typed(m, "address", "http://192.0.2.10:8080");
        typed(m, "key", "3f9c2a71d0");
    };
    let plex_there = r#"{"passed":true,"settings":{"address":"http://192.0.2.10:32400","token":{"set":true}},"choices":[]}"#;
    let plex_works = r#"{"ok":true,"said":"Connected","hints":[],"field":null}"#;
    vec![
        Scene::new("away", Route::Home).with("GET /api/state", Says::Nothing),
        Scene::new("sign-in", Route::Home).with("GET /api/state", Says::File("state.signed_out.json")),
        Scene::new("sign-in-wrong", Route::Home).with("GET /api/state", Says::File("state.signed_out.json")).with("POST /api/session", Says::Body(401, std::fs::read_to_string(contract().join("error.json")).unwrap())).act(|m, tx| {
            m.sign_in.name = TextEdit::new("Robin");
            m.sign_in.password = TextEdit::new("not it");
            m.sign_in(tx);
        }),
        setup("setup-1-owner", Step::Owner),
        setup("import-connect", Step::Folders).with("GET /api/folders", Says::File("folders.empty.json")).act(|m, _| import_example(m, Import::Connect(Sonarr))),
        setup("import-manual", Step::Folders).with("GET /api/folders", Says::File("folders.empty.json")).act(|m, _| import_example(m, Import::Connect(Radarr))).tall(1050., 950.),
        setup("import-accepted", Step::Folders).act(|m, _| import_example(m, Import::Closed)),
        setup("import-access", Step::Folders).act(|m, _| {
            import_example(m, Import::Library(Radarr));
            m.draft.busy = true;
        }),
        setup("import-quality", Step::Quality).act(|m, _| import_example(m, Import::Closed)).tall(1500., 1300.),
        setup("import-library", Step::Folders).act(|m, _| import_example(m, Import::Library(Sonarr))),
        setup("import-exclusions", Step::Folders).act(|m, _| import_example(m, Import::Library(Radarr))).tall(1280., 1160.),
        setup("import-sites", Step::Source).act(|m, _| import_example(m, Import::Sites)),
        setup("import-sites-edit", Step::Source).act(|m, _| example_edit(m, Import::Sites)).tall(1150., 1040.),
        setup("import-downloader-edit", Step::Downloader).act(|m, _| example_edit(m, Import::Downloader)).tall(1070., 980.),
        setup("import-downloader", Step::Downloader).act(|m, _| import_example(m, Import::Downloader)),
        setup("import-film-rules", Step::Quality).act(|m, _| import_example(m, Import::Rules(Radarr))),
        setup("import-films", Step::Subtitles).act(|m, _| import_example(m, Import::Titles(Radarr, 0))),
        setup("import-rules", Step::Quality).act(|m, _| import_example(m, Import::Rules(Sonarr))).tall(1400., 1200.),
        setup("import-tracking", Step::Subtitles).act(|m, _| import_example(m, Import::Tracking)).tall(1420., 1340.),
        setup("import-titles", Step::Subtitles).act(|m, _| import_example(m, Import::Titles(Sonarr, 0))),
        setup("import-detail", Step::Subtitles).act(|m, _| import_example(m, Import::Detail(Sonarr, 0, 0))),
        setup("import-overview", Step::Subtitles).act(|m, _| import_example(m, Import::Review)).tall(2740., 2570.),
        setup("import-ready", Step::Subtitles).act(|m, _| {
            import_example(m, Import::Closed);
            m.setup_open(Step::Done);
            m.setup.imports.screen = Import::Closed;
        }),
        setup("setup-2-folders-none", Step::Folders).with("GET /api/folders", Says::File("folders.empty.json")),
        setup("setup-2-folders", Step::Folders),
        setup("setup-2-folders-looking", Step::Folders).act(|m, _| m.server.value.as_mut().unwrap().dry_run = Some(true)),
        setup("setup-2-folders-pick", Step::Folders).act(|m, _| m.pick(Kind::Show, None)),
        setup("setup-2-folders-pick-nothing", Step::Folders)
            .with("GET /api/folders", Says::File("folders.empty.json"))
            .with("GET /api/browse", Says::Body(200, r#"{"path":"/srv/media","up":"/srv","folders":[]}"#.into()))
            .act(|m, _| m.pick(Kind::Show, None)),
        setup("setup-2-folders-pick-new", Step::Folders)
            .with("POST /api/browse", Says::Body(422, r#"{"error":{"code":"bad_name","said":"“new/shows” is not a valid folder name","field":"names"}}"#.into()))
            .act(|m, _| m.pick(Kind::Show, None))
            .act(|m, _| m.draft.new_folder = Some(TextEdit::new("new/shows")))
            .act(|m, tx| m.make_folder(tx)),
        setup("setup-2-folders-taken", Step::Folders)
            .with("PUT /api/folders", Says::Body(422, r#"{"error":{"code":"same_folder","said":"Choose separate folders for shows and films","field":"films"}}"#.into()))
            .act(|m, _| m.set_folder(Kind::Film, m.folder(Kind::Show).map(|f| f.path.clone()))),
        setup("setup-2-naming", Step::Folders)
            .with("GET /api/parts", Says::Body(200, keyless_parts()))
            .with("GET /api/connections", Says::Body(200, only_tmdb()))
            .act(|m, _| m.setup_onward()),
        setup("setup-steps", Step::Downloader).act(|m, _| {
            m.folders.value.as_mut().unwrap().tv.as_mut().unwrap().there = false;
            m.setup.show_steps = true;
        }),
        setup("setup-3-media-server", Step::MediaServer),
        setup("setup-3-plex", Step::MediaServer).act(choose("plex")),
        setup("setup-3-plex-waiting", Step::MediaServer).act(choose("plex")).act(form::knock),
        setup("setup-3-plex-several", Step::MediaServer)
            .with("POST /api/connections/door/t-5d0c2f", Says::File("door.several.json"))
            .act(choose("plex"))
            .act(form::knock)
            .act(|m, _| form::look_through(m, "t-5d0c2f".into())),
        setup("setup-3-plex-done", Step::MediaServer)
            .with("POST /api/connections/door/t-5d0c2f", Says::Body(200, plex_there.into()))
            .with("POST /api/connections/try", Says::Body(200, plex_works.into()))
            .act(choose("plex"))
            .act(form::knock)
            .act(|m, _| form::look_through(m, "t-5d0c2f".into())),
        Scene::new("settings-list-of-years", Route::Setting(Corner::Connect(Role::Requests)))
            .with("POST /api/connections/try", Says::File("try.list.json"))
            .act(|m, _| m.form.as_mut().unwrap().by_hand = true)
            .act(|m, _| typed(m, "token", "example-token"))
            .act(form::connect),
        setup("setup-5-downloader-waits", Step::Downloader)
            .with("POST /api/connections/try", Says::Body(200, r#"{"ok":true,"said":"","hints":[],"field":null,"list":null,"waits":"3 films and 124 episodes, about 210 GB","name":null}"#.into()))
            .act(choose("sabnzbd"))
            .act(|m, _| typed(m, "address", "http://sab.example:8080"))
            .act(|m, _| typed(m, "key", "example-key"))
            .act(form::connect),
        setup("setup-4-sources", Step::Source),
        setup("setup-4-source", Step::Source).act(choose("newznab")),
        setup("setup-4-source-torrents", Step::Source).act(choose("torznab")),
        setup("setup-4-source-more", Step::Source).act(choose("torznab")).act(|m, _| m.form.as_mut().unwrap().more = true),
        setup("setup-4-source-done", Step::Source)
            .act(choose("newznab"))
            .act(|m, _| typed(m, "address", "https://api.example.org"))
            .act(|m, _| typed(m, "key", "example-key"))
            .act(form::connect),
        setup("setup-5-downloaders", Step::Downloader),
        setup("setup-5-downloaders-ours", Step::Downloader).with("GET /api/parts", Says::Body(200, parts_with_ours())),
        setup("setup-5-usenet", Step::Downloader).with("GET /api/parts", Says::Body(200, parts_with_ours())).act(choose("usenet")),
        setup("setup-5-usenet-more", Step::Downloader)
            .with("GET /api/parts", Says::Body(200, parts_with_ours()))
            .act(choose("usenet"))
            .act(|m, _| m.form.as_mut().unwrap().more = true)
            .tall(2000.0, 1800.0),
        setup("setup-5-usenet-wrong", Step::Downloader)
            .with("GET /api/parts", Says::Body(200, parts_with_ours()))
            .with("POST /api/connections/try", Says::Body(200, NOT_THIS_PASSWORD.into()))
            .act(choose("usenet"))
            .act(news_server)
            .act(form::connect)
            .tall(1000.0, 900.0),
        setup("setup-5-usenet-done", Step::Downloader)
            .with("GET /api/parts", Says::Body(200, parts_with_ours()))
            .with("POST /api/connections/try", Says::Body(200, THERE_IT_IS.into()))
            .with("POST /api/connections", Says::Body(200, ours_alone()))
            .act(choose("usenet"))
            .act(news_server)
            .act(form::connect),
        setup("setup-5-downloader", Step::Downloader).act(choose("sabnzbd")),
        setup("setup-5-downloader-torrents", Step::Downloader).act(choose("qbittorrent")),
        setup("setup-5-downloader-torrents-more", Step::Downloader).act(choose("qbittorrent")).act(|m, _| m.form.as_mut().unwrap().more = true).tall(1500.0, 1300.0),
        setup("setup-5-downloader-wrong", Step::Downloader).with("POST /api/connections/try", Says::File("try.failed.json")).act(choose("sabnzbd")).act(sab).act(form::connect),
        setup("setup-5-downloader-away", Step::Downloader)
            .with("POST /api/connections/try", Says::Nothing)
            .act(choose("sabnzbd"))
            .act(sab)
            .act(|m, _| m.form.as_mut().unwrap().more = true)
            .act(form::connect),
        setup("setup-5-downloader-done", Step::Downloader).act(choose("sabnzbd")).act(sab).act(form::connect),
        setup("setup-6-quality", Step::Quality),
        setup("setup-7-languages", Step::Subtitles).act(|m, _| m.draft.languages = Some(vec!["en".into()])),
        setup("setup-7-languages-more", Step::Subtitles).act(|m, _| m.setup.show_languages = true),
        setup("setup-7-languages-chosen", Step::Subtitles),
        setup("setup-7-subtitles", Step::Subtitles).act(|m, _| m.setup_keep_languages()).act(choose("opensubtitles")),
        setup("setup-7-connected", Step::Subtitles)
            .with("GET /api/connections", Says::File("connections.json"))
            .act(|m, _| m.setup_keep_languages()),
        setup("setup-8-done", Step::Subtitles).act(|m, _| m.setup_keep_languages()).act(|m, _| m.setup_onward()),
        setup("setup-8-done-all", Step::Subtitles)
            .with("GET /api/connections", Says::File("connections.json"))
            .act(|m, _| m.setup_keep_languages())
            .act(|m, _| m.setup_onward()),
        setup("setup-8-done-keyless", Step::Subtitles)
            .with("GET /api/parts", Says::Body(200, keyless_parts()))
            .with("GET /api/connections", Says::Body(200, only_tmdb()))
            .act(|m, _| m.setup_keep_languages()),
        Scene::new("home", Route::Home),
        Scene::new("home-whole", Route::Home).tall(2260.0, 1420.0),
        Scene::new("home-scrolled", Route::Home).down(330.0),
        Scene::new("home-gone", Route::Home).act(|m, _| m.heard(Some(Event::lost()))).act(|m, _| m.still_lost()),
        Scene::new("home-trouble", Route::Home).with("GET /api/health", Says::File("health.trouble.json")),
        Scene::new("home-first-day", Route::Home).with("GET /api/recognition", Says::File("recognition.first.json")).with("GET /api/health", Says::File("health.json")),
        Scene::new("home-title-lookups", Route::Home).with("GET /api/recognition", Says::File("recognition.first.json")).act(|m, _| {
            let known = m.recognition.value.as_mut().unwrap();
            known.pending_titles = 32;
            known.left_s = None;
        }),
        Scene::new("home-quiet", Route::Home)
            .with("GET /api/overview", Says::Body(200, quiet()))
            .with("GET /api/downloads", Says::Body(200, r#"{"now":[],"next":[],"more":0}"#.into()))
            .with("GET /api/now", Says::Body(200, r#"{"playbacks":[]}"#.into()))
            .tall(1900.0, 1400.0),
        Scene::new("home-still", Route::Home)
            .with("GET /api/overview", Says::Body(200, still()))
            .with("GET /api/downloads", Says::Body(200, r#"{"now":[],"next":[],"more":0}"#.into()))
            .with("GET /api/requests", Says::Body(200, r#"{"requests":[]}"#.into()))
            .with("GET /api/now", Says::Body(200, r#"{"playbacks":[]}"#.into()))
            .tall(1600.0, 1300.0),
        Scene::new("home-asks", Route::Home).with("GET /api/questions", Says::File("questions.json")),
        Scene::new("home-watching", Route::Home)
            .with("GET /api/requests", Says::Body(200, r#"{"requests":[]}"#.into()))
            .act(|m, _| m.hand.turn("playback-s-92"))
            .tall(1300.0, 1000.0),
        Scene::new("home-one-watching", Route::Home).with("GET /api/now", Says::Body(200, one_watching())).tall(1300.0, 1000.0),
        Scene::new("home-odd", Route::Home).with("GET /api/recognition", Says::Body(200, odd_folders())),
        Scene::new("home-first-day-keyless", Route::Home).with("GET /api/recognition", Says::File("recognition.first.json")).with("GET /api/health", Says::Body(200, health_without_key())),
        Scene::new("home-first-day-stuck", Route::Home).with("GET /api/recognition", Says::Body(200, stuck())),
        Scene::new("home-unclear", Route::Home).with("GET /api/recognition", Says::Body(200, later_day())),
        Scene::new("unclear", Route::Questions).with("GET /api/recognition", Says::File("recognition.first.json")),
        Scene::new("unclear-look-up", Route::Questions).with("GET /api/recognition", Says::File("recognition.first.json")).act(|m, _| {
            m.look_up = TextEdit::new("moth");
            m.find();
        }),
        Scene::new("unclear-no-guess", Route::Questions).with("GET /api/recognition", Says::File("recognition.first.json")).act(|m, _| m.hand.put_off = [3, 4, 9].map(|id| format!("folder-{id}")).to_vec()),
        Scene::new("unclear-files", Route::Questions).with("GET /api/recognition", Says::File("recognition.first.json")).act(|m, _| {
            m.hand.put_off = m.recognition.value.iter().flat_map(|r| &r.unclear).filter(|u| u.name != "holiday 2019").map(|u| format!("folder-{}", u.id)).collect();
        }),
        Scene::new("unclear-in-a-folder", Route::Questions).with("GET /api/recognition", Says::File("recognition.first.json")).act(|m, _| {
            m.hand.put_off = m.recognition.value.iter().flat_map(|r| &r.unclear).filter(|u| u.folder.is_none()).map(|u| format!("folder-{}", u.id)).collect();
        }),
        Scene::new("library-missing", Route::Library).act(|m, _| m.sort_by(crate::api::asks::View::Missing)),
        Scene::new("library-tags", Route::Library).act(|m, _| m.hand.turn("tags")),
        Scene::new("library-tagged", Route::Library).with("GET /api/titles", {
            let mut page = example("titles.json");
            page["titles"].as_array_mut().unwrap().truncate(2);
            page["here"] = 2.into();
            page["total"] = 2.into();
            page["next"] = serde_json::Value::Null;
            Says::Body(200, page.to_string())
        }).act(|m, _| m.filter_tag(Some(2))),
        Scene::new("title-tags", Route::TitleTags(12)),
        Scene::new("settings-tags", Route::Setting(Corner::Tags)),
        Scene::new("settings-tag-edit", Route::Setting(Corner::Tags)).act(|m, _| {
            m.desk.editing_tag = Some(2);
            m.desk.tag = TextEdit::new("Friends");
        }),
        Scene::new("settings-tag-delete", Route::Setting(Corner::Tags)).act(|m, _| {
            m.desk.editing_tag = Some(2);
            m.desk.sure = Some("tag".into());
        }),
        videos("videos", |_| ()).tall(1240.0, 1180.0),
        videos("videos-chosen", |_| ()).tall(1500.0, 1300.0).act(|m, _| {
            m.hand.said.insert(kitchen("S02E01 - A Word Before Dinner"), vec![2427]);
            m.hand.said.insert(kitchen("S02E05 - Rain Soup"), vec![]);
            m.hand.turn(&format!("video-{}", kitchen("S02E04 - Blunt Knives")));
        }),
        videos("videos-many", |t| {
            let one = t["unsure"][0]["videos"].as_array().unwrap()[1..].to_vec();
            let all = t["unsure"][0]["videos"].as_array_mut().unwrap();
            for i in 0..40 {
                let mut v = one[i % one.len()].clone();
                v["name"] = v["name"].as_str().unwrap().replace("S02E0", &format!("S02E{}", i / 7 + 1)).into();
                all.push(v);
            }
        }),
        videos("videos-alike", |t| {
            let d = &mut t["unsure"][0];
            (d["alike"], d["said"]) = (true.into(), "Episode number is ambiguous".into());
            for v in d["videos"].as_array_mut().unwrap() {
                v["likely"] = serde_json::json!([]);
            }
        }),
        videos("videos-unknown", |t| _ = t["unsure"].as_array_mut().unwrap().remove(0)).act(|m, _| m.hand.put_off.push("videos-24-2".into())),
        Scene::new("title-unsure", Route::Title(24)).with("GET /api/titles/24", Says::File("title.unsure.json")),
        Scene::new("title-unlisted", Route::Title(12)).tall(2660.0, 1800.0).act(|m, _| (m.season, m.asking.unit) = (Some(1), Some(1190))),
        Scene::new("questions-none", Route::Questions),
        Scene::new("naming", Route::UntrackedDownload("3-SABnzbd_nzo_g7h8i9".into())),
        Scene::new("naming-episode", Route::UntrackedDownload("3-SABnzbd_nzo_g7h8i9".into())).act(|m, _| {
            m.naming.title = Some(12);
            m.fetch_title(12);
        }),
        Scene::new("home-nothing", Route::Home)
            .with("GET /api/overview", Says::Body(200, r#"{"films":{"count":0,"bytes":0},"shows":{"count":0,"episodes":0,"bytes":0},"free_bytes":2140000000000,"days":[],"fresh":[],"soon":[]}"#.into()))
            .with("GET /api/downloads", Says::Body(200, r#"{"now":[],"next":[],"more":0}"#.into()))
            .with("GET /api/requests", Says::Body(200, r#"{"requests":[]}"#.into()))
            .with("GET /api/now", Says::Body(200, r#"{"playbacks":[]}"#.into())),
        Scene::new("library", Route::Library),
        Scene::new("library-scrolled", Route::Library).down(170.0),
        Scene::new("library-twins", Route::Library).with("GET /api/titles", Says::Body(200, twins())),
        Scene::new("library-empty", Route::Library).with("GET /api/titles", Says::Body(200, NO_TITLES.into())),
        Scene::new("library-search", Route::Library).with("GET /api/titles", Says::Body(200, one_title())).act(|m, _| search_for(m, "moth")).tall(1500.0, 1300.0),
        Scene::new("library-search-many", Route::Library).act(|m, _| search_for(m, "moth")),
        Scene::new("library-unnamed", Route::Library)
            .with("GET /api/titles", Says::Body(200, r#"{"titles":[],"total":0,"here":0,"next":null,"unknown":62,"unnamed":["Slow Thunder (2013)","Slow.Thunder.2.2016.1080p.WEB-GRP"]}"#.into()))
            .with("GET /api/health", Says::Body(200, health_without_key()))
            .with("GET /api/find", Says::Body(200, format!(r#"{{"looking":false,"found":[],"problem":{NO_KEY}}}"#)))
            .act(|m, _| search_for(m, "thunder")),
        Scene::new("library-letters", Route::Library).with("GET /api/titles", Says::Body(200, NO_TITLES.into())).with("GET /api/find", Says::Body(200, letters())).act(|m, _| search_for(m, "letters")).tall(1500.0, 1100.0),
        Scene::new("found-letters", Route::Found(Kind::Film, "tmdb:9000041".into())).with("GET /api/find/film/tmdb%3A9000041", Says::Body(200, one_in_letters())),
        Scene::new("library-looking", Route::Library).with("GET /api/titles", Says::Body(200, NO_TITLES.into())).with("GET /api/find", Says::Body(200, r#"{"looking":true,"found":[],"problem":null}"#.into())).act(|m, _| search_for(m, "moth")),
        Scene::new("library-nobody-knows", Route::Library).with("GET /api/titles", Says::Body(200, NO_TITLES.into())).with("GET /api/find", Says::Body(200, r#"{"looking":false,"found":[],"problem":null}"#.into())).act(|m, _| search_for(m, "zebra")),
        Scene::new("library-find-failed", Route::Library).with("GET /api/titles", Says::Body(200, NO_TITLES.into())).with("GET /api/find", Says::Nothing).act(|m, _| search_for(m, "zebra")),
        Scene::new("found-show", Route::Found(Kind::Show, "tvmaze:900044".into())),
        Scene::new("found-show-own-look", Route::Found(Kind::Show, "tvmaze:900044".into())).act(|m, _| m.asking.open = true).tall(1200.0, 900.0),
        Scene::new("found-show-full", Route::Found(Kind::Show, "tvmaze:900044".into())).with("GET /api/folders", Says::Body(200, small_disk())),
        Scene::new("found-film", Route::Found(Kind::Film, "tmdb:9000041".into())),
        Scene::new("found-away", Route::Found(Kind::Film, "tmdb:9000041".into())).with("GET /api/find/film/tmdb%3A9000041", Says::Nothing),
        Scene::new("title-show", Route::Title(12)),
        Scene::new("title-show-scrolled", Route::Title(12)).down(260.0),
        Scene::new("title-show-whole", Route::Title(12)).tall(1560.0, 1200.0),
        Scene::new("title-daily", Route::Title(12)).with("GET /api/titles/12", Says::Body(200, daily())).tall(1500.0, 1200.0),
        Scene::new("title-between-seasons", Route::Title(12)).with("GET /api/titles/12", Says::Body(200, between_seasons())).tall(1500.0, 1200.0),
        Scene::new("title-film", Route::Title(14)),
        Scene::new("title-wanted", Route::Title(31)).tall(1000.0, 800.0),
        Scene::new("title-episode-open", Route::Title(12)).act(|m, _| m.asking.unit = Some(1213)).tall(1760.0, 1300.0),
        Scene::new("title-film-whole", Route::Title(14)).tall(1700.0, 1300.0),
        Scene::new("title-film-unread", Route::Title(14)).with("GET /api/titles/14", Says::Body(200, many_tongues())).with("GET /api/health", Says::Body(200, no_subtitle_site())).tall(1700.0, 1300.0),
        Scene::new("title-quality", Route::TitleQuality(31)),
        Scene::new("title-import-hold", Route::TitleQuality(31)).with("GET /api/titles/31", {
            let mut title = example("title.wanted.json");
            title["quality"]["allowed"]=serde_json::json!(["1080p"]);
            title["quality"]["hold"]=serde_json::json!("WEB releases only");
            title["quality"]["own"]=serde_json::json!(true);
            Says::Body(200,title.to_string())
        }),
        Scene::new("title-languages", Route::TitleLanguages(14)).act(|m, _| m.asking.own = Some(true)),
        Scene::new("subtitles", Route::Subtitles(14, 1400)).tall(1500.0, 1200.0),
        Scene::new("subtitles-looking", Route::Subtitles(12, 1213)).with("GET /api/units/1213/subtitles", Says::File("subtitles.looking.json")),
        Scene::new("subtitles-none", Route::Subtitles(12, 1213)).with(
            "GET /api/units/1213/subtitles",
            Says::Body(200, r#"{"unit":1213,"language":"nl","foreign_only":false,"languages":["en","nl"],"looking":false,"at":1798141100,"found":[],"problem":null}"#.into()),
        ),
        Scene::new("title-remove", Route::TitleRemove(12)).act(|m, _| m.asking.sure = true),
        Scene::new("title-not-it", Route::TitleNotIt(14)),
        Scene::new("title-not-it-several", Route::TitleNotIt(12)).with("GET /api/titles/12", Says::Body(200, two_folders())),
        Scene::new("copies", Route::Copies(31, 3100)).tall(1500.0, 1200.0),
        Scene::new("copies-looking", Route::Copies(31, 3100)).with("GET /api/units/3100/offers", Says::Body(200, r#"{"unit":3100,"looking":true,"at":null,"offers":[],"problem":null}"#.into())),
        Scene::new("copies-none", Route::Copies(31, 3100)).with("GET /api/units/3100/offers", Says::Body(200, r#"{"unit":3100,"looking":false,"at":1798141100,"offers":[],"problem":null}"#.into())),
        Scene::new("requests", Route::Requests),
        Scene::new("requests-whole", Route::Requests).tall(1300.0, 900.0),
        Scene::new("requests-other", Route::Requests)
            .act(|m, _| m.hand.turn("request-71-quality"))
            .act(|m, _| {
                m.hand.quality.insert(71, Choice { resolution: crate::api::types::Resolution::K4, size: Size::Small });
            })
            .tall(1500.0, 1000.0),
        Scene::new("requests-full", Route::Requests).with("GET /api/folders", Says::Body(200, tight_disk())).tall(1100.0, 800.0),
        Scene::new("requests-refused", Route::Requests)
            .with("POST /api/requests/70", Says::Body(422, r#"{"error":{"code":"full","said":"Not enough room","field":null}}"#.into()))
            .act(|m, tx| m.answer(70, true, tx))
            .tall(1100.0, 800.0),
        Scene::new("requests-long", Route::Requests)
            .with("GET /api/requests", Says::File("requests.long.json"))
            .act(|m, _| m.hand.turn("request-69-quality"))
            .act(|m, _| {
                m.hand.only.insert(69, crate::api::asks::Only::Latest);
            })
            .tall(1400.0, 1000.0),
        Scene::new("requests-away", Route::Requests).with("GET /api/requests", Says::Nothing),
        Scene::new("requests-none", Route::Requests).with("GET /api/requests", Says::Body(200, r#"{"requests":[]}"#.into())),
        Scene::new("requests-disconnected", Route::Requests).with("GET /api/requests", Says::Body(200, r#"{"requests":[]}"#.into())).with("GET /api/health", Says::Body(200, r#"{"connections":[],"roots":[],"backups":{"last":null,"problem":null}}"#.into())).with("GET /api/requesters", Says::Body(200, r#"{"requesters":[]}"#.into())),
        Scene::new("requests-later", Route::Requests).with("GET /api/requests", Says::Body(404, r#"{"error":{"code":"not_built","said":"This part of arrtery is not built yet.","field":null}}"#.into())),
        Scene::new("activity-later", Route::Activity).with("GET /api/downloads", Says::Body(404, r#"{"error":{"code":"not_built","said":"This part of arrtery is not built yet.","field":null}}"#.into())),
        Scene::new("requests-answered", Route::Requests).act(|m, tx| m.answer(71, true, tx)),
        Scene::new("activity", Route::Activity),
        Scene::new("activity-trouble", Route::Activity).with("GET /api/downloads", Says::Body(200, full_disk())),
        Scene::new("activity-whole", Route::Activity).tall(2400.0, 1500.0),
        Scene::new("activity-open", Route::Activity).act(|m, _| m.hand.turn("download-o7f3a")).act(|m, _| m.hand.turn("next-1800")).tall(1300.0, 900.0),
        Scene::new("activity-asks", Route::Activity).with("GET /api/questions", Says::File("questions.json")).with("GET /api/downloads", Says::Body(200, locked_download())).tall(1200.0, 900.0),
        Scene::new("activity-untracked", Route::Activity).with("GET /api/downloads", Says::Body(200, r#"{"now":[],"next":[],"more":0}"#.into())).with("GET /api/untracked-downloads", Says::Body(200, many_untracked_downloads())).tall(1500.0, 1100.0),
        Scene::new("activity-refused", Route::Activity)
            .with("DELETE /api/downloads/o7f39", Says::Body(409, r#"{"error":{"code":"filing","said":"Already filing","field":null}}"#.into()))
            .act(|m, tx| m.drop_download("o7f39", false, tx)),
        Scene::new("activity-nothing", Route::Activity)
            .with("GET /api/downloads", Says::Body(200, r#"{"now":[],"next":[],"more":0}"#.into()))
            .with("GET /api/untracked-downloads", Says::Body(200, r#"{"untracked_downloads":[]}"#.into()))
            .with("GET /api/suggestions", Says::Body(200, r#"{"suggestions":[]}"#.into()))
            .with("GET /api/news", Says::Body(200, r#"{"news":[],"next":null}"#.into())),
        Scene::new("activity-away", Route::Activity).with("GET /api/downloads", Says::Nothing).with("GET /api/news", Says::Nothing),
        Scene::new("questions-password", Route::Questions).with("GET /api/questions", Says::File("questions.json")).act(|m, _| m.hand.word = TextEdit::new("lantern")),
        Scene::new("questions-episode", Route::Questions).with("GET /api/questions", one_question(1)),
        Scene::new("questions-jobs", Route::Questions).with("GET /api/questions", one_question(2)),
        Scene::new("questions-files", Route::Questions).with("GET /api/questions", one_question(3)),
        Scene::new("questions-name", Route::Questions).with("GET /api/questions", one_question(4)),
        Scene::new("questions-spoilt", Route::Questions).with("GET /api/questions", one_question(5)),
        Scene::new("questions-unread", Route::Questions).with("GET /api/questions", one_question(6)),
        Scene::new("title-unread", Route::Title(31)).with("GET /api/questions", one_question(6)).with("GET /api/titles/31", unread_title()),
        Scene::new("title-unread-waits", Route::Title(31)).with("GET /api/questions", Says::File("questions.none.json")).with("GET /api/folders", Says::File("folders.unread.json")).with("GET /api/titles/31", waiting_title()),
        Scene::new("questions-refused", Route::Questions)
            .with("GET /api/questions", one_question(2))
            .with("POST /api/questions/d3", Says::Body(503, r#"{"error":{"code":"away","said":"SABnzbd is not responding. Try again.","field":null}}"#.into()))
            .act(|m, tx| m.answer_question("d3", crate::api::asks::Answer::Removed(false), tx)),
        Scene::new("questions-later", Route::Questions).with("GET /api/questions", one_question(2)).act(|m, _| m.hand.put_off.push("question-d3".into())),
        Scene::new("questions-away", Route::Questions).with("GET /api/recognition", Says::Nothing).with("GET /api/questions", Says::Nothing),
        Scene::new("watching", Route::Watching(Whose::All)),
        Scene::new("watching-whole", Route::Watching(Whose::All)).tall(2000.0, 1900.0),
        Scene::new("watching-day", Route::Watching(Whose::All)).act(|m, _| m.hand.day = Some(9)),
        Scene::new("watching-person", Route::Watching(Whose::Person(2))).tall(1500.0, 1300.0),
        Scene::new("watching-title", Route::Watching(Whose::Title(12))),
        Scene::new("watching-nothing", Route::Watching(Whose::All)).with("GET /api/plays", Says::Body(200, r#"{"plays":[],"next":null}"#.into())).with("GET /api/plays/totals", Says::Body(200, NOTHING_WATCHED.into())),
        Scene::new("watching-away", Route::Watching(Whose::All)).with("GET /api/plays", Says::Nothing).with("GET /api/plays/totals", Says::Nothing),
        Scene::new("settings", Route::Settings),
        Scene::new("settings-whole", Route::Settings).tall(1900.0, 1000.0),
        Scene::new("settings-trouble", Route::Settings).with("GET /api/health", Says::File("health.trouble.json")),
        Scene::new("settings-bare", Route::Settings).with("GET /api/connections", Says::Body(200, r#"{"connections":[]}"#.into())).with("GET /api/health", Says::Body(200, r#"{"connections":[],"roots":[],"backups":{"last":null,"problem":null}}"#.into())).with("GET /api/requesters", Says::Body(200, r#"{"requesters":[]}"#.into())).tall(1700.0, 900.0),
        Scene::new("settings-away", Route::Settings).with("GET /api/connections", Says::Nothing).with("GET /api/health", Says::Nothing),
        Scene::new("settings-connection", Route::Setting(Corner::Connection(3))),
        Scene::new("settings-connection-trouble", Route::Setting(Corner::Connection(3))).with("GET /api/health", Says::File("health.trouble.json")).act(|m, _| typed(m, "key", "a-new-key")),
        Scene::new("settings-connection-remove", Route::Setting(Corner::Connection(3))).act(|m, _| m.desk.sure = Some("connection-3".into())).tall(1000.0, 800.0),
        Scene::new("settings-connection-tried", Route::Setting(Corner::Connection(3))).act(form::only_try).tall(1000.0, 800.0),
        Scene::new("settings-connection-waits", Route::Setting(Corner::Connection(5))),
        Scene::new("settings-connection-plex", Route::Setting(Corner::Connection(1))).tall(1100.0, 900.0),
        Scene::new("settings-connection-lost", Route::Setting(Corner::Connection(1))).with("GET /api/connections", Says::Body(200, nothing_of_ours("connections.json"))).with("GET /api/health", Says::Body(200, nothing_of_ours("health.json"))).tall(1200.0, 1000.0),
        Scene::new("settings-connection-list", Route::Setting(Corner::Connection(4))),
        Scene::new("settings-connection-gone", Route::Setting(Corner::Connection(77))),
        Scene::new("settings-order", Route::Setting(Corner::Connection(2))).with("GET /api/connections", Says::Body(200, two_sources())).tall(1000.0, 800.0),
        Scene::new("settings-order-downloaders", Route::Setting(Corner::Connection(3))).with("GET /api/connections", Says::Body(200, two_downloaders())).tall(1000.0, 800.0),
        Scene::new("settings-usenet", Route::Setting(Corner::Connection(32)))
            .with("GET /api/parts", Says::Body(200, parts_with_ours()))
            .with("GET /api/connections", Says::Body(200, two_ways_to_usenet()))
            .tall(1100.0, 900.0),
        Scene::new("settings-usenet-left", Route::Setting(Corner::Connection(32)))
            .with("GET /api/parts", Says::Body(200, parts_with_ours()))
            .with("GET /api/connections", Says::Body(200, that_left_something()))
            .tall(1200.0, 1000.0),
        Scene::new("settings-usenet-second", Route::Setting(Corner::Connection(32)))
            .with("GET /api/parts", Says::Body(200, parts_with_ours()))
            .with("GET /api/connections", Says::Body(200, two_ways_to_usenet()))
            .act(|m, _| {
                let form = m.form.as_mut().unwrap();
                (form.open, form.more) = (2, true);
            })
            .tall(2400.0, 2000.0),
        Scene::new("settings-usenet-added", Route::Setting(Corner::Connect(Role::Downloader)))
            .with("GET /api/parts", Says::Body(200, parts_with_ours()))
            .with("GET /api/connections", Says::Body(200, two_ways_to_usenet()))
            .with("POST /api/connections/try", Says::Body(200, THERE_IT_IS.into()))
            .with("POST /api/connections", Says::Body(200, ours_alone()))
            .act(|m, _| m.choose_part("usenet"))
            .act(news_server)
            .act(form::connect)
            .tall(900.0, 800.0),
        Scene::new("settings-connect", Route::Setting(Corner::Connect(Role::MediaServer))),
        Scene::new("settings-connect-source", Route::Setting(Corner::Connect(Role::Source))),
        Scene::new("settings-folders", Route::Setting(Corner::Folders)),
        Scene::new("settings-folders-mismatch", Route::Setting(Corner::Folders)).with("GET /api/recognition", Says::Body(200, odd_folders())),
        Scene::new("settings-folders-away", Route::Setting(Corner::Folders)).with("GET /api/health", Says::File("health.trouble.json")).act(|m, _| m.desk.sure = Some("anew-shows".into())),
        Scene::new("settings-folders-unread", Route::Setting(Corner::Folders)).with("GET /api/folders", Says::File("folders.unread.json")),
        Scene::new("settings-folders-pick", Route::Setting(Corner::Folders)).act(|m, _| m.pick(Kind::Film, None)),
        Scene::new("settings-score-holds", Route::Setting(Corner::Quality)).act(|m, _| {
            let q = m.quality.value.as_mut().unwrap();
            q.holds.shows = 42;
            q.holds.films = 989;
            q.holds.other = 7;
            q.exclude.full_disc = true;
        }).tall(1450., 1250.),
        Scene::new("settings-quality", Route::Setting(Corner::Quality)).act(|m, _| {
            if let Some((tv, films)) = m.chosen_quality() {
                m.draft.quality = Some((Choice { size: Size::Best, ..tv }, films));
            }
        }),
        Scene::new("settings-languages", Route::Setting(Corner::Languages)).tall(1500.0, 1200.0),
        Scene::new("settings-languages-new", Route::Setting(Corner::Languages)).act(|m, _| m.draft.languages = Some(vec!["en".into(), "nl".into(), "fr".into()])),
        Scene::new("settings-languages-more", Route::Setting(Corner::Languages)).act(|m, _| m.hand.turn("finer")).tall(1900.0, 1500.0),
        Scene::new("settings-advanced", Route::Setting(Corner::Advanced)),
        Scene::new("settings-dry-run", Route::Setting(Corner::DryRun)),
        Scene::new("settings-dry-run-only", Route::Setting(Corner::DryRun)).with("GET /api/state", Says::File("state.dry-run.json")).with("GET /api/dry-run", Says::File("dry-run.on.json")).act(|m, _| m.desk.sure = Some("dry-run".into())),
        Scene::new("settings-dry-run-fixed", Route::Setting(Corner::DryRun)).with("GET /api/state", Says::File("state.dry-run.json")).with("GET /api/dry-run", Says::File("dry-run.fixed.json")),
        Scene::new("only-looks", Route::Activity).with("GET /api/state", Says::File("state.dry-run.json")).with("GET /api/news", Says::Body(200, would_have())),
        Scene::new("settings-people", Route::Setting(Corner::People)),
        Scene::new("settings-people-same", Route::Setting(Corner::People)).act(|m, _| m.desk.sure = Some("same-5".into())).tall(1000.0, 800.0),
        Scene::new("settings-people-none", Route::Setting(Corner::People)).with("GET /api/requesters", Says::Body(200, r#"{"requesters":[]}"#.into())),
        Scene::new("settings-password", Route::Setting(Corner::Password)),
        Scene::new("settings-keys", Route::Setting(Corner::Keys)).act(|m, _| m.desk.sure = Some("key-2".into())),
        Scene::new("settings-key-made", Route::Setting(Corner::Keys)).act(|m, _| m.desk.made = Some(serde_json::from_str(&std::fs::read_to_string(contract().join("key.json")).unwrap()).unwrap())),
        Scene::new("settings-address", Route::Setting(Corner::Address)),
        Scene::new("settings-backups", Route::Setting(Corner::Backups)).tall(1100.0, 900.0),
        Scene::new("settings-backups-none", Route::Setting(Corner::Backups)).with("GET /api/backups", Says::File("backups.none.json")),
        Scene::new("settings-about", Route::Setting(Corner::About)).tall(1700.0, 1400.0),
        Scene::new("settings-about-newer", Route::Setting(Corner::About)).with("GET /api/updates", Says::File("updates.newer.json")),
        Scene::new("settings-about-docker", Route::Setting(Corner::About)).with("GET /api/updates", Says::File("updates.docker.json")),
        Scene::new("settings-about-updating", Route::Setting(Corner::About)).with("GET /api/updates", Says::File("updates.downloading.json")),
        Scene::new("settings-about-failed", Route::Setting(Corner::About)).with("GET /api/updates", Says::File("updates.failed.json")),
    ]
}

/// What is wrong with a screen, as far as a machine can see. Empty is good.
pub fn faults(rt: &Runtime<Model>) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for issue in rt.a11y_audit_with(&rune::A11yAuditOptions::all()) {
        // The first words of a screen take the keyboard when it comes, though there is nothing to press.
        if issue.rule.as_str() == "focus-role-mismatch" && issue.key.as_deref() == Some(crate::theme::VOICE) {
            continue;
        }
        out.push(format!("{}: {} {:?}: {}", issue.rule.as_str(), issue.role, issue.key, issue.detail));
    }
    out.extend(rt.overflow_warnings().into_iter().map(|w| w.message));

    let all = rt.elements();
    let (width, height) = rt.viewport();
    let up = |mut at: Option<usize>, test: &dyn Fn(&rune::ElementInfo) -> bool| {
        while let Some(i) = at {
            if test(&all[i]) {
                return true;
            }
            at = all[i].parent;
        }
        false
    };
    for e in &all {
        if e.opacity < 0.05 || e.exiting {
            continue;
        }
        let named = |words: &str| {
            up(Some(all.iter().position(|x| std::ptr::eq(x, e)).unwrap()), &|p| {
                p.accessible_name.as_deref().is_some_and(|n| n.contains(words)) && p.role != "text"
            })
        };
        if let Some(words) = &e.text {
            // Cut short on purpose is fine when the whole of it is still said aloud.
            if e.text_cut && !named(words) {
                out.push(format!("cut short: {words:?} at {}", e.path));
            }
            let sideways = up(e.parent, &|p| p.scroll_axes[0]);
            let [x, y, w, h] = e.rect;
            if !sideways && !words.is_empty() && (x < -0.5 || x + w > width + 0.5) {
                out.push(format!("past the side of the window: {words:?} at {}", e.path));
            }
            if !up(e.parent, &|p| p.scroll_axes[1]) && (y < -0.5 || y + h > height + 0.5) {
                out.push(format!("past the end of the window, and nothing scrolls: {words:?} at {}", e.path));
            }
        }
        // Fingers need more than the 24 points the audit asks for.
        if e.focusable
            && !e.disabled
            && matches!(e.role, "button" | "link" | "radio" | "checkbox" | "switch")
            && (e.rect[3] < 34.0 || e.rect[2] < 34.0)
        {
            out.push(format!("small to press, {}x{}: {}", e.rect[2], e.rect[3], e.path));
        }
    }
    let first = all.iter().filter(|e| e.role == "heading" && e.level == Some(1)).count();
    if first > 1 {
        out.push(format!("{first} first headings on one screen"));
    }
    if !all.iter().any(|e| e.role == "main") {
        out.push("no main part".into());
    }
    out.sort();
    out.dedup();
    out
}

/// The element tree as lines a person can read: depth, role, name, place.
pub fn tree(rt: &Runtime<Model>) -> String {
    let all = rt.elements();
    let mut out = String::new();
    for e in &all {
        let says = e.accessible_name.clone().or_else(|| e.text.clone());
        if says.is_none() && !e.focusable && e.key.is_none() {
            continue;
        }
        let mut depth = 0;
        let mut at = e.parent;
        while let Some(i) = at {
            depth += 1;
            at = all[i].parent;
        }
        let [x, y, w, h] = e.rect.map(f32::round);
        out.push_str(&format!(
            "{:indent$}{} {} [{x} {y} {w} {h}]{}\n",
            "",
            e.role,
            says.map(|s| format!("{s:?}")).unwrap_or_else(|| format!("#{}", e.key.clone().unwrap_or_default())),
            if e.focusable { " focusable" } else { "" },
            indent = depth
        ));
    }
    out
}

/// `ARRTERY_SIZE=320x568` draws at that size instead.
fn asked_size() -> Option<(f32, f32)> {
    let size = std::env::var("ARRTERY_SIZE").ok()?;
    let (w, h) = size.split_once('x')?;
    Some((w.parse().ok()?, h.parse().ok()?))
}

/// Draws the scenes and says what is wrong with them.
pub fn run(out: &Path, only: &[String]) -> Result<Vec<String>, String> {
    std::fs::create_dir_all(out).map_err(|e| e.to_string())?;
    let mut wrong = Vec::new();
    let gpu = Gpu::headless();
    for scene in scenes().iter().filter(|s| only.is_empty() || only.iter().any(|o| s.name.contains(o.as_str()))) {
        let (phone, desk) = scene.tall.unwrap_or((PHONE.1, DESK.1));
        let mut places = vec![("phone", (PHONE.0, phone), 2.0), ("desk", (DESK.0, desk), 1.0)];
        if let Some(size) = asked_size() {
            places = vec![("asked", size, 1.0)];
        }
        for (place, size, scale) in places {
            for (theme, dark) in [("light", false), ("dark", true)] {
                let name = format!("{}.{place}.{theme}", scene.name);
                let mut rt = scene.app().headless_runtime(size, rune::Env::new(dark, scale));
                scene.play(&mut rt);
                let (w, h) = ((size.0 * scale) as u32, (size.1 * scale) as u32);
                let paper = Offscreen::new(&gpu.device, w, h).with_readback(&gpu.device);
                let mut pen = Renderer::new(&gpu.device, OFFSCREEN_FORMAT);
                pen.attach_text(&mut rt.text.atlas);
                pen.render_runtime_to_offscreen(&gpu.device, &gpu.queue, &paper, &mut rt);
                write_png(&out.join(format!("{name}.png")), w, h, &paper.read(&gpu.device)).map_err(|e| e.to_string())?;
                let rt = &rt;
                if theme == "light" {
                    std::fs::write(out.join(format!("{}.{place}.txt", scene.name)), tree(rt)).map_err(|e| e.to_string())?;
                }
                let faults = faults(rt);
                wrong.extend(faults.iter().map(|f| format!("{name}: {f}")));
                println!("{name}{}", if faults.is_empty() { String::new() } else { format!("  {} wrong", faults.len()) });
            }
        }
    }
    Ok(wrong)
}
