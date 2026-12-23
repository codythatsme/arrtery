//! Every screen, drawn without a window from contract/, for looking at and for checking. `arrtery-proof`
//! writes the pictures; the tests press the buttons.

use crate::api::asks::RawAsk;
use crate::api::events::Event;
use crate::api::types::{Kind, Step};
use crate::api::{Api, Canned, Line, RawReply};
use crate::form;
use crate::model::{Model, Route};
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

/// What the pretend server says instead of the usual example.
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
        // Any other want or connection answers like the one in the examples.
        let (method, path) = ask.split_once(' ').unwrap_or_default();
        let like = path.rsplit_once('/').map(|(start, _)| format!("{method} {start}/")).unwrap_or_default();
        self.usual
            .iter()
            .find(|(known, _)| known.starts_with(&like))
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
        self.stage().app(self.route)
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

fn typed(m: &mut Model, key: &str, words: &str) {
    if let Some(edit) = m.form.as_mut().and_then(|f| f.text.get_mut(key)) {
        *edit = TextEdit::new(words);
    }
}

fn setup(name: &'static str, step: Step) -> Scene {
    let state = serde_json::json!({"version": "0.1.0", "setup": step, "signed_in": step != Step::Owner});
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
                "grabber" => Step::Grabber,
                "subtitles" => Step::Subtitles,
                _ => return false,
            };
            when.place() < step.place()
        })
        .cloned()
        .collect();
    scene.with("GET /api/connections", Says::Body(200, serde_json::json!({"connections": so_far}).to_string()))
}

/// The orders of the examples, with the disk full under the first.
pub fn full_disk() -> String {
    let mut orders: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(contract().join("orders.json")).unwrap()).unwrap();
    orders["now"][0]["snag"] =
        serde_json::json!({"cause": "storage", "said": "The disk for shows is full. Nothing is lost.", "until": null});
    orders.to_string()
}

pub fn scenes() -> Vec<Scene> {
    let choose = |id: &'static str| -> fn(&mut Model, &mut Tx) {
        match id {
            "plex" => |m, _| m.setup_choose("plex"),
            "newznab" => |m, _| m.setup_choose("newznab"),
            "sabnzbd" => |m, _| m.setup_choose("sabnzbd"),
            _ => |m, _| m.setup_choose("opensubtitles"),
        }
    };
    let sab = |m: &mut Model, _: &mut Tx| {
        typed(m, "address", "http://192.0.2.10:8080");
        typed(m, "key", "3f9c2a71d0");
    };
    let plex_there = r#"{"passed":true,"settings":{"address":"http://192.0.2.10:32400","token":{"set":true}}}"#;
    let plex_works = r#"{"ok":true,"said":"arrtery can talk to Plex on 192.0.2.10.","hints":[],"field":null}"#;
    vec![
        Scene::new("away", Route::Home).with("GET /api/state", Says::Nothing),
        Scene::new("sign-in", Route::Home).with("GET /api/state", Says::File("state.signed_out.json")),
        Scene::new("sign-in-wrong", Route::Home).with("GET /api/state", Says::File("state.signed_out.json")).with("POST /api/session", Says::Body(401, std::fs::read_to_string(contract().join("error.json")).unwrap())).act(|m, tx| {
            m.sign_in.name = TextEdit::new("Robin");
            m.sign_in.password = TextEdit::new("not it");
            m.sign_in(tx);
        }),
        setup("setup-1-owner", Step::Owner),
        setup("setup-2-folders-none", Step::Folders).with("GET /api/folders", Says::File("folders.empty.json")),
        setup("setup-2-folders", Step::Folders),
        setup("setup-2-folders-pick", Step::Folders).act(|m, _| m.setup_pick(Kind::Show, None)),
        setup("setup-3-media-server", Step::MediaServer),
        setup("setup-3-plex", Step::MediaServer).act(choose("plex")),
        setup("setup-3-plex-waiting", Step::MediaServer).act(choose("plex")).act(form::knock),
        setup("setup-3-plex-done", Step::MediaServer)
            .with("POST /api/connections/door/t-5d0c2f", Says::Body(200, plex_there.into()))
            .with("POST /api/connections/try", Says::Body(200, plex_works.into()))
            .act(choose("plex"))
            .act(form::knock)
            .act(|m, _| form::look_through(m, "t-5d0c2f".into())),
        setup("setup-4-source", Step::Source).act(choose("newznab")),
        setup("setup-5-grabber", Step::Grabber).act(choose("sabnzbd")),
        setup("setup-5-grabber-wrong", Step::Grabber).with("POST /api/connections/try", Says::File("try.failed.json")).act(choose("sabnzbd")).act(sab).act(form::connect),
        setup("setup-5-grabber-done", Step::Grabber).act(choose("sabnzbd")).act(sab).act(form::connect),
        setup("setup-6-quality", Step::Quality),
        setup("setup-7-languages", Step::Subtitles),
        setup("setup-7-subtitles", Step::Subtitles).act(|m, _| m.setup_keep_languages()).act(choose("opensubtitles")),
        setup("setup-8-done", Step::Subtitles).act(|m, _| m.setup_keep_languages()).act(|m, _| m.setup_onward()),
        Scene::new("home", Route::Home),
        Scene::new("home-whole", Route::Home).tall(2260.0, 1420.0),
        Scene::new("home-scrolled", Route::Home).down(330.0),
        Scene::new("home-gone", Route::Home).act(|m, _| m.heard(Some(Event::lost()))).act(|m, _| m.still_lost()),
        Scene::new("home-trouble", Route::Home).with("GET /api/health", Says::File("health.trouble.json")),
        Scene::new("home-first-day", Route::Home)
            .with("GET /api/overview", Says::Body(200, r#"{"films":{"count":0,"bytes":0},"shows":{"count":0,"episodes":0,"bytes":0},"free_bytes":2140000000000,"days":[],"fresh":[],"soon":[]}"#.into()))
            .with("GET /api/orders", Says::Body(200, r#"{"now":[],"next":[]}"#.into()))
            .with("GET /api/wants", Says::Body(200, r#"{"wants":[]}"#.into()))
            .with("GET /api/now", Says::Body(200, r#"{"sittings":[]}"#.into())),
        Scene::new("library", Route::Library),
        Scene::new("library-scrolled", Route::Library).down(170.0),
        Scene::new("library-nothing-found", Route::Library).with("GET /api/titles", Says::Body(200, r#"{"titles":[],"total":0,"next":null}"#.into())).act(|m, _| {
            m.search = TextEdit::new("zebra");
            m.shelf.words = "zebra".into();
        }),
        Scene::new("title-show", Route::Title(12)),
        Scene::new("title-show-scrolled", Route::Title(12)).down(260.0),
        Scene::new("title-show-whole", Route::Title(12)).tall(1560.0, 1200.0),
        Scene::new("title-film", Route::Title(14)),
        Scene::new("requests", Route::Requests),
        Scene::new("requests-none", Route::Requests).with("GET /api/wants", Says::Body(200, r#"{"wants":[]}"#.into())),
        Scene::new("requests-answered", Route::Requests).act(|m, tx| m.answer(71, true, tx)),
        Scene::new("activity", Route::Activity),
        Scene::new("activity-trouble", Route::Activity).with("GET /api/orders", Says::Body(200, full_disk())),
        Scene::new("activity-whole", Route::Activity).tall(1500.0, 800.0),
        Scene::new("settings", Route::Settings),
        Scene::new("settings-whole", Route::Settings).tall(1240.0, 800.0),
    ]
}

/// What is wrong with a screen, as far as a machine can see. Empty is good.
pub fn faults(rt: &Runtime<Model>) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for issue in rt.a11y_audit_with(&rune::A11yAuditOptions::all()) {
        // The first words of a screen take the keyboard when it comes, though there is nothing to press.
        if issue.rule.as_str() == "focus-role-mismatch" && issue.key.as_deref() == Some(crate::look::VOICE) {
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
