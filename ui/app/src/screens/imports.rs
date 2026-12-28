//! An import is a preview until the owner accepts it on Ready.
mod review;
use super::page::Page;
use crate::api::{asks, types::*};
use crate::form::{Maybe, switch};
use crate::model::Model;
use crate::theme::{
    Theme, icons,
    parts::{Button, Field, Loud, chip, chips, dots, hair, notice, sign},
};
use crate::words;
use rune::{El, TextEdit, col, row};
use serde_json::{Value, json};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Clone, Copy, Debug, Eq, PartialEq, Ord, PartialOrd)]
pub enum App {
    Sonarr,
    Radarr,
    Prowlarr,
}
impl App {
    fn name(self) -> &'static str {
        match self {
            Self::Sonarr => "Sonarr",
            Self::Radarr => "Radarr",
            Self::Prowlarr => "Prowlarr",
        }
    }
    fn kind(self) -> Kind {
        if self == Self::Sonarr { Kind::Show } else { Kind::Film }
    }
    fn noun(self) -> &'static str {
        if self == Self::Sonarr { "show" } else { "film" }
    }
}

#[derive(Default, Debug, Clone, Copy, Eq, PartialEq)]
pub enum Screen {
    #[default]
    Closed,
    Connect(App),
    Library(App),
    Sites,
    Downloader,
    Rules(App),
    Review,
    Tracking,
    Titles(App, usize),
    Detail(App, usize, usize),
}

#[derive(Default)]
struct Link {
    selected: bool,
    confirmed: Option<(String, String, String)>,
    address: TextEdit,
    key: TextEdit,
    folder: TextEdit,
}
impl Link {
    fn needs_key(&self, source: &ImportLink) -> bool {
        source.needs_key || !self.address.text.trim().is_empty()
    }

    fn confirm(&mut self, source: &ImportLink) {
        if !self.selected || !self.needs_key(source) {
            self.key = TextEdit::default();
        }
        self.confirmed = self
            .selected
            .then(|| (self.address.text.trim().to_owned(), self.key.text.trim().to_owned(), self.folder.text.trim().to_owned()));
    }
}

struct Book {
    preview: ImportPreview,
    links: Vec<Link>,
    root: String,
    local: TextEdit,
    accepted: bool,
    saved: Option<(String, String, bool)>,
    links_accepted: bool,
    tracking: bool,
    quality: bool,
    upcoming: bool,
    missing: BTreeSet<u64>,
    paused: BTreeSet<u64>,
    stop_future: BTreeSet<u64>,
    relaxed: BTreeSet<u64>,
}

impl Book {
    fn new(preview: ImportPreview, app: App) -> Self {
        let root = preview.roots.first().cloned().unwrap_or_default();
        let links = preview.links.iter().map(|_| Link { selected: app == App::Prowlarr, ..Link::default() }).collect();
        Self {
            preview,
            links,
            local: TextEdit::new(root.clone()),
            root,
            accepted: false,
            saved: None,
            links_accepted: false,
            tracking: true,
            quality: true,
            upcoming: true,
            missing: BTreeSet::new(),
            paused: BTreeSet::new(),
            stop_future: BTreeSet::new(),
            relaxed: BTreeSet::new(),
        }
    }
    fn titles(&self) -> impl Iterator<Item = &ImportSummary> {
        self.preview.titles.iter().filter(|t| t.root == self.root)
    }
    fn active(&self) -> bool {
        self.accepted || self.links.iter().any(|l| l.confirmed.is_some())
    }
    fn count(&self, app: App) -> String {
        words::count(self.titles().count() as i64, app.noun())
    }
    fn choices(&self) -> Value {
        let links: Vec<_> = self
            .links
            .iter()
            .enumerate()
            .filter_map(|(index, l)| {
                l.confirmed.as_ref().map(|(address, key, folder)| json!({"index":index,"address":address,"key":key,"folder":folder}))
            })
            .collect();
        json!({"ticket":self.preview.ticket,"root":if self.accepted {self.root.as_str()} else {""}, "local":self.local.text.trim(),
            "tracking": self.tracking,"quality":self.quality,"upcoming":self.upcoming,"missing":self.missing,"paused":self.paused,
            "stop_future":self.stop_future,"relaxed":self.relaxed,"links":links})
    }
}
#[derive(Default)]
pub struct Imports {
    pub screen: Screen,
    books: BTreeMap<App, Book>,
    address: TextEdit,
    key: TextEdit,
    shown: bool,
    message: String,
    progress: Option<String>,
    finding: bool,
    edit_path: bool,
    hint: String,
    candidates: Vec<String>,
    search: TextEdit,
    gaps_only: bool,
    generation: u64,
    reviewed: bool,
    expanded: Option<review::Topic>,
    pub applied: bool,
}
impl Imports {
    pub fn any(&self) -> bool {
        self.applied || self.books.values().any(Book::active)
    }
    pub fn review(&self) -> bool {
        !self.reviewed && self.tracked()
    }
    fn tracked(&self) -> bool {
        self.books.values().any(|b| b.accepted && b.tracking)
    }
    fn open(&mut self, screen: Screen) {
        self.screen = screen;
        self.expanded = None;
        self.message.clear();
        self.key = TextEdit::default();
        self.shown = false;
        self.progress = None;
        self.finding = false;
        self.edit_path = false;
        self.generation += 1;
    }
    fn book_screen(&self, app: App, at: Option<Step>) -> Screen {
        match at {
            Some(Step::Source) => Screen::Sites,
            Some(Step::Downloader) => Screen::Downloader,
            Some(Step::Quality) if self.books.get(&app).is_some_and(|b| b.accepted) => Screen::Rules(app),
            _ => Screen::Library(app),
        }
    }
    fn enter(&mut self, app: App, at: Option<Step>) {
        self.candidates.clear();
        self.address = TextEdit::default();
        self.open(if self.books.contains_key(&app) { self.book_screen(app, at) } else { Screen::Connect(app) });
    }
    pub fn folder_changed(&mut self, folders: &Folders) {
        for (app, folder) in [(App::Sonarr, &folders.tv), (App::Radarr, &folders.films)] {
            let Some(b) = self.books.get_mut(&app) else { continue };
            if let Some(folder) = folder {
                b.local = TextEdit::new(folder.path.clone());
                if let Some((_, local, _)) = &mut b.saved {
                    local.clone_from(&folder.path);
                }
            } else if b.accepted {
                b.accepted = false;
                b.saved = None;
                self.reviewed = false;
            }
        }
    }
    fn selected(&self, site: bool) -> usize {
        self.books.iter().filter(|(a, _)| (**a == App::Prowlarr) == site).flat_map(|(_, b)| &b.links).filter(|l| l.selected).count()
    }
}

fn toggle<T: Ord>(set: &mut BTreeSet<T>, x: T) {
    if !set.remove(&x) {
        set.insert(x);
    }
}
fn set_screen(m: &mut Model, screen: Screen) {
    m.draft.back = false;
    m.setup.imports.open(screen);
}
fn enter(m: &mut Model, app: App) {
    m.draft.back = false;
    m.setup.imports.enter(app, m.setup.at);
    if m.setup.imports.screen == Screen::Connect(app) {
        begin(m, app, true);
    }
}
pub fn back(m: &mut Model) -> bool {
    let s = &mut m.setup.imports;
    if let Screen::Library(app) = s.screen
        && let Some(b) = s.books.get_mut(&app)
        && let Some((root, local, tracking)) = &b.saved
    {
        b.root = root.clone();
        b.local = TextEdit::new(local.clone());
        b.tracking = *tracking;
    }
    if matches!(s.screen, Screen::Sites | Screen::Downloader) {
        for (app, b) in &mut s.books {
            for l in &mut b.links {
                l.selected = l.confirmed.is_some() || (*app == App::Prowlarr && !b.links_accepted);
                let (address, key, folder) = l.confirmed.clone().unwrap_or_default();
                l.address = TextEdit::new(address);
                l.key = TextEdit::new(key);
                l.folder = TextEdit::new(folder);
            }
        }
    }
    let screen = match s.screen {
        Screen::Closed => return false,
        Screen::Detail(a, _, page) => Screen::Titles(a, page),
        Screen::Titles(..) => Screen::Tracking,
        Screen::Tracking if !s.reviewed => {
            s.open(Screen::Closed);
            return false;
        }
        _ => Screen::Closed,
    };
    cancel_load(m);
    m.setup.imports.open(screen);
    true
}
fn discard(m: &mut Model, ticket: &str) {
    m.api.send(asks::setup_import(json!({"action":"discard","ticket":ticket})), |_, _, _| {});
}
fn cancel_load(m: &mut Model) {
    let s = &m.setup.imports;
    if let Some(ticket) = s.progress.as_ref().filter(|t| !t.is_empty()).cloned() {
        discard(m, &ticket);
    }
}
fn forget(m: &mut Model, app: App) {
    if let Some(b) = m.setup.imports.books.remove(&app) {
        discard(m, &b.preview.ticket);
    }
    m.setup.imports.reviewed = false;
    set_screen(m, Screen::Closed);
}
fn host(address: &str) -> String {
    address.trim().rsplit("://").next().unwrap_or("").split(['/', ':']).next().unwrap_or("").to_owned()
}
fn begin(m: &mut Model, app: App, find: bool) {
    let s = &mut m.setup.imports;
    if s.screen != Screen::Connect(app)
        || s.progress.is_some()
        || (!find && (s.address.text.trim().is_empty() || s.key.text.trim().is_empty()))
    {
        return;
    }
    let address = if find { s.hint.clone() } else { s.address.text.trim().to_owned() };
    let key = if find { String::new() } else { std::mem::take(&mut s.key.text) };
    s.key = TextEdit::default();
    s.shown = false;
    s.message.clear();
    s.progress = Some(String::new());
    s.finding = find;
    let job = s.generation;
    let input = json!({"action":if find {"find"} else {"read"},"app":app.name().to_lowercase(),"address":address,"key":key});
    poll(m, app, find, job, input);
}
fn poll(m: &mut Model, app: App, find: bool, job: u64, input: Value) {
    if m.setup.imports.generation != job {
        return;
    }
    m.api.send(asks::setup_import(input), move |m, answer, _| {
        let s = &mut m.setup.imports;
        if s.generation != job || s.screen != Screen::Connect(app) {
            if let Ok(p) = answer
                && !p.ticket.is_empty()
            {
                discard(m, &p.ticket);
            }
            return;
        }
        s.progress = None;
        match answer {
            Err(_) if find => s.message = manual_address(app),
            Err(e) => s.message = e.said(),
            Ok(p) if p.state == "reading" => {
                s.progress = Some(p.ticket.clone());
                s.message = p.message;
                m.api.later(0.75, move |m, _| poll(m, app, find, job, json!({"action":"poll","ticket":p.ticket})));
            }
            Ok(p) if p.state != "ready" => s.message = if find { manual_address(app) } else { p.message },
            Ok(p) if find => {
                if let Some(address) = p.addresses.first() {
                    s.address = TextEdit::new(address.clone());
                    s.message.clear();
                } else {
                    s.message = manual_address(app);
                }
                s.candidates = p.addresses;
                discard(m, &p.ticket);
            }
            Ok(p) => {
                s.hint = host(&s.address.text);
                let mut book = Book::new(p, app);
                if let Some(folder) = m.folders.value.as_ref().and_then(|f| match app {
                    App::Sonarr => f.tv.as_ref(),
                    App::Radarr => f.films.as_ref(),
                    App::Prowlarr => None,
                }) {
                    if book.preview.roots.contains(&folder.path) {
                        book.root.clone_from(&folder.path);
                    }
                    book.local = TextEdit::new(folder.path.clone());
                }
                s.books.insert(app, book);
                s.reviewed = false;
                s.open(s.book_screen(app, m.setup.at));
            }
        }
    });
}
fn start_dry(m: &mut Model, next: impl FnOnce(&mut Model) + Send + 'static) {
    if m.draft.busy {
        return;
    }
    if m.dry_run_on() {
        next(m);
        return;
    }
    m.draft.busy = true;
    m.api.send(asks::set_dry_run(true, false), move |m, reply, _| {
        m.draft.busy = false;
        match reply {
            Ok(state) => {
                m.dry_run.value = Some(state);
                if let Some(s) = &mut m.server.value {
                    s.dry_run = Some(true);
                }
                next(m);
            }
            Err(e) => m.setup.imports.message = e.said(),
        }
    });
}
fn use_library(m: &mut Model, app: App) {
    start_dry(m, move |m| {
        let Some(b) = m.setup.imports.books.get(&app) else {
            return;
        };
        let local = b.local.text.trim().to_owned();
        let path = |kind| m.folder(kind).map(|f| f.path.as_str());
        let tv = if app == App::Sonarr { Some(local.as_str()) } else { path(Kind::Show) };
        let films = if app == App::Radarr { Some(local.as_str()) } else { path(Kind::Film) };
        let ask = asks::set_folders(tv, films, asks::Word::Nothing);
        m.draft.busy = true;
        m.api.send(ask, move |m, reply, _| {
            m.draft.busy = false;
            match reply {
                Err(e) => {
                    m.setup.imports.edit_path = true;
                    m.setup.imports.message = e.said();
                }
                Ok(f) => {
                    m.folders.value = Some(f);
                    let folder = m.folder(app.kind()).map(|x| x.path.clone()).unwrap_or_default();
                    let Some(b) = m.setup.imports.books.get_mut(&app) else {
                        return;
                    };
                    b.accepted = true;
                    b.saved = Some((b.root.clone(), folder.clone(), b.tracking));
                    b.local = TextEdit::new(folder);
                    m.setup.imports.reviewed = false;
                    set_screen(m, if m.setup.at == Some(Step::Quality) { Screen::Rules(app) } else { Screen::Closed });
                }
            }
        });
    });
}
pub fn finish(m: &mut Model) {
    if m.draft.busy {
        return;
    }
    let s = &m.setup.imports;
    if !s.any() || s.applied {
        m.setup_finish();
        return;
    }
    if s.review() {
        set_screen(m, Screen::Tracking);
        return;
    }
    start_dry(m, |m| {
        let choices: Vec<_> = m.setup.imports.books.values().filter(|b| b.active()).map(Book::choices).collect();
        m.draft.busy = true;
        m.api.send(asks::setup_import(json!({"action":"apply","choices":choices})), |m, reply, _| {
            m.draft.busy = false;
            match reply {
                Err(e) => m.setup.imports.message = e.said(),
                Ok(p) => {
                    m.setup.imports.applied = true;
                    for b in m.setup.imports.books.values_mut() {
                        for l in &mut b.links {
                            l.key = TextEdit::default();
                            l.confirmed = None;
                        }
                    }
                    if p.conflicts > 0 {
                        let skipped = words::count(p.conflicts as i64, "item");
                        m.setup.imports.message =
                            format!("Skipped {skipped} due to conflicting IDs or local settings. Check your library and connections.");
                    } else {
                        m.setup_finish();
                    }
                }
            }
        });
    });
}

fn link(l: &Theme, id: &str, label: &str, detail: &str, go: impl Fn(&mut Model) + 'static) -> El {
    row()
        .key(id.to_owned())
        .role("button")
        .label(if detail.is_empty() { label.to_owned() } else { format!("{label} {detail}") })
        .w_full()
        .gap(8.)
        .py(10.)
        .items_center()
        .radius(10.)
        .hover_fill(l.c.line.alpha(0.6))
        .focusable(true)
        .press_on_return()
        .on_press(go)
        .child(col().grow(1.).shrink().gap(3.).child(l.strong(label)).child_if((!detail.is_empty()).then(|| l.small(detail))))
        .child(sign(&icons::ONWARD, 18., l.c.soft))
}
fn action(l: &Theme, words: &str, off: bool, busy: bool, go: impl Fn(&mut Model) + 'static) -> El {
    Button::new("import-action", words, Loud::Main).full(true).off(off).busy(busy).go(l, go).default_button()
}
fn panel(title: &str, body: El, main: El) -> Page {
    Page { key: format!("import-{title}"), ask: title.to_owned(), why: String::new(), body, main: Some(main), skip: None }
}
fn remove(l: &Theme, app: App) -> El {
    Button::new("forget-import", "Remove import", Loud::Plain).full(true).go(l, move |m: &mut Model| forget(m, app))
}
fn stack() -> El {
    col().w_full().gap(15.)
}
pub fn folder_import(m: &Model, l: &Theme, kind: Kind) -> El {
    let app = if kind == Kind::Show { App::Sonarr } else { App::Radarr };
    let s = &m.setup.imports;
    if s.screen == Screen::Connect(app) {
        return credentials(l, app, s);
    }
    let busy = s.screen != Screen::Closed || m.draft.busy;
    if let Some(b) = s.books.get(&app).filter(|b| b.accepted) {
        return row()
            .w_full()
            .gap(8.)
            .items_center()
            .child(sign(&icons::CHECK, 20., l.c.ink))
            .child(l.small_strong(format!("{} from {}", b.count(app), app.name())).grow(1.).shrink())
            .child(
                Button::new("review", "Review", Loud::Plain)
                    .small()
                    .off(busy)
                    .label(format!("Review {} import", app.name()))
                    .go(l, move |m: &mut Model| enter(m, app)),
            );
    }
    let label = if s.books.contains_key(&app) { format!("Review {} import", app.name()) } else { format!("Import from {}", app.name()) };
    row().child(Button::new("import", label, Loud::Soft).small().off(busy).go(l, move |m: &mut Model| enter(m, app)))
}

pub fn folder_actions(m: &Model, l: &Theme, next: El) -> (Option<El>, Option<El>) {
    let s = &m.setup.imports;
    if let Screen::Connect(app) = s.screen {
        return (s.progress.is_none().then(|| connect_button(l, app, s)), Some(cancel(l)));
    }
    (Some(next), None)
}

pub fn connections(m: &Model, l: &Theme, role: Role) -> El {
    let s = &m.setup.imports;
    let mut body = col().w_full().gap(6.);
    if role == Role::Source {
        let selected = s.books.get(&App::Prowlarr).map_or(0, |b| b.links.iter().filter(|l| l.confirmed.is_some()).count());
        let label = if selected == 0 {
            "Import from Prowlarr".to_owned()
        } else {
            format!("Review {} from Prowlarr", words::count(selected as i64, "site"))
        };
        body = body.child(row().child(Button::new("prowlarr", label, Loud::Soft).small().go(l, |m: &mut Model| enter(m, App::Prowlarr))));
    }
    if role == Role::Downloader {
        let mut seen = BTreeSet::new();
        for app in [App::Sonarr, App::Radarr] {
            if let Some(b) = s.books.get(&app) {
                if b.preview.links.is_empty() && b.preview.omissions.iter().any(|o| o.kind == "downloader") {
                    body = body.child(link(l, &format!("skipped-{app:?}"), &format!("Skipped downloaders in {}", app.name()), "", |m| {
                        set_screen(m, Screen::Downloader)
                    }));
                }
                for (i, x) in b.preview.links.iter().enumerate() {
                    if !seen.insert((&x.part, &x.address, &x.user)) {
                        continue;
                    }
                    let who = s
                        .books
                        .iter()
                        .filter(|(_, a)| a.preview.links.iter().any(|y| y.part == x.part && y.address == x.address && y.user == x.user))
                        .map(|(a, _)| a.name())
                        .collect::<Vec<_>>()
                        .join(" and ");
                    body = body.child(link(
                        l,
                        &format!("client-{app:?}-{i}"),
                        &format!("Use {}", x.name),
                        &format!("From {who} · {}", x.address),
                        move |m| {
                            for b in m.setup.imports.books.values_mut() {
                                for (j, l) in b.links.iter_mut().enumerate() {
                                    if b.preview.links[j].part != "torznab" && b.preview.links[j].part != "newznab" {
                                        l.selected = false;
                                    }
                                }
                            }
                            if let Some(b) = m.setup.imports.books.get_mut(&app) {
                                b.links[i].selected = true;
                            }
                            set_screen(m, Screen::Downloader);
                        },
                    ));
                }
            } else {
                body = body.child(link(l, &format!("client-{app:?}"), &format!("Import from {}", app.name()), "", move |m| enter(m, app)));
            }
        }
    }
    body
}
pub fn quality(m: &Model, l: &Theme) -> El {
    let s = &m.setup.imports;
    let mut body = col().w_full().gap(6.);
    for app in [App::Sonarr, App::Radarr] {
        if m.folder(app.kind()).is_none() {
            continue;
        }
        let mut detail = String::new();
        if let Some(b) = s.books.get(&app).filter(|b| b.accepted && b.quality) {
            detail = b.count(app);
            let mut paused = 0;
            let mut names = BTreeSet::new();
            for t in b.titles().filter(|t| b.held(t)) {
                names.insert(profile_name(t));
                paused += 1;
            }
            if paused > 0 {
                let extra = names.len().saturating_sub(3);
                let shown = names.into_iter().take(3).collect::<Vec<_>>().join(", ");
                detail.push_str(&format!(" · {paused} paused\nReview {shown}"));
                if extra > 0 {
                    detail.push_str(&format!(" and {extra} more"));
                }
            }
        }
        let label = if detail.is_empty() { format!("Import from {}", app.name()) } else { format!("{} preferences", app.name()) };
        body = body.child(link(l, app.name(), &label, &detail, move |m| enter(m, app)));
    }
    body.child(l.small("Defaults apply to titles without individual preferences."))
}
pub fn summary(m: &Model, l: &Theme) -> El {
    let s = &m.setup.imports;
    let mut body = stack().child(hair(l));
    if !s.applied {
        let mut chosen = Vec::new();
        for (&app, b) in &s.books {
            let mut parts = Vec::new();
            if b.accepted {
                parts.push(b.count(app));
            }
            let count = b.links.iter().filter(|link| link.confirmed.is_some()).count();
            if count > 0 {
                let noun = if app == App::Prowlarr { "site" } else { "downloader" };
                parts.push(words::count(count as i64, noun));
            }
            if !parts.is_empty() {
                chosen.push(format!("{} from {}", words::listed(&parts), app.name()));
            }
        }
        body = body.child(link(l, "overview", "Import details", &chosen.join(" · "), |m| set_screen(m, Screen::Review)));
        for (&app, b) in &s.books {
            if !b.accepted {
                continue;
            }
            let held = b.titles().filter(|t| b.held(t)).count();
            if held > 0 {
                body = body.child(link(
                    l,
                    &format!("rules-{app:?}"),
                    "Review quality rules",
                    &format!("{} · {held} paused", app.name()),
                    move |m| set_screen(m, Screen::Rules(app)),
                ));
            }
        }
        if s.tracked() {
            let n: u64 = s.books.values().filter(|b| b.accepted).map(Book::picked).sum();
            body =
                body.child(link(l, "tracking", "Review tracking", &format!("{} selected", words::count(n as i64, "older release")), |m| {
                    set_screen(m, Screen::Tracking)
                }));
        }
    }
    body = body.child(l.strong("Dry run")).child(
        l.soft("No downloads or file changes. Searches can use your site limits. Stop overlapping automation before turning off dry run."),
    );
    if !s.message.is_empty() {
        body = body.child(notice(l, "problem", None, &s.message));
    }
    if !s.applied {
        body = body.child(Button::new("discard", "Discard imports", Loud::Plain).go(l, |m: &mut Model| {
            discard(m, "");
            m.setup.imports = Imports::default();
        }));
    }
    body
}
pub fn staged(m: &Model, role: Role) -> Option<String> {
    let sites = role == Role::Source;
    if !sites && role != Role::Downloader {
        return None;
    }
    let names: Vec<_> = m
        .setup
        .imports
        .books
        .iter()
        .filter(|(a, _)| (**a == App::Prowlarr) == sites)
        .flat_map(|(_, b)| b.preview.links.iter().zip(&b.links))
        .filter(|(_, s)| s.confirmed.is_some())
        .map(|(l, _)| l.name.clone())
        .collect();
    (!names.is_empty()).then(|| words::listed(&names))
}

fn manual_address(app: App) -> String {
    format!("Couldn’t find {}. Enter the address manually.", app.name())
}

fn credentials(l: &Theme, app: App, s: &Imports) -> El {
    let name = app.name();
    if s.progress.is_some() {
        let label = if s.finding {
            format!("Looking for {name}…")
        } else if s.message.is_empty() {
            format!("Connecting to {name}…")
        } else {
            s.message.clone()
        };
        return row()
            .role("status")
            .w_full()
            .items_center()
            .gap(10.)
            .py(10.)
            .child(dots(l.c.ink))
            .child(l.strong(label).shrink().live_region(rune::LiveRegion::Polite));
    }
    let mut body = stack();
    if !s.message.is_empty() {
        body = body.child(l.soft(&s.message).live_region(rune::LiveRegion::Polite));
    }
    if s.candidates.is_empty() {
        body = body.child(
            Field::new("address", format!("{name} address"), &s.address)
                .address()
                .help("Host and port or full address, including any base path")
                .build(l, |m| Some(&mut m.setup.imports.address), |_, tx| crate::model::to_field("key", tx), None),
        );
    } else {
        body = body.child(
            row()
                .w_full()
                .gap(8.)
                .items_center()
                .child(col().grow(1.).shrink().gap(3.).child(l.small(format!("{name} address"))).child(l.strong(&s.address.text)))
                .child(Button::new("manual", "Change", Loud::Plain).small().label(format!("Change {name} address")).go(
                    l,
                    |m: &mut Model| {
                        let s = &mut m.setup.imports;
                        s.candidates.clear();
                        s.key = TextEdit::default();
                        s.shown = false;
                        s.message.clear();
                    },
                )),
        );
        for (i, c) in s.candidates.iter().enumerate().filter(|(_, c)| **c != s.address.text) {
            let address = c.clone();
            body = body.child(link(l, &format!("found-{i}"), c, "", move |m| {
                let s = &mut m.setup.imports;
                s.key = TextEdit::default();
                s.shown = false;
                s.message.clear();
                s.address = TextEdit::new(address.clone());
            }));
        }
    }
    body.child(Field::new("key", "API key", &s.key).secret(s.shown).help(format!("{name} → Settings → General")).build(
        l,
        |m| Some(&mut m.setup.imports.key),
        move |m, _| begin(m, app, false),
        Some(|m| m.setup.imports.shown = !m.setup.imports.shown),
    ))
}

fn cancel(l: &Theme) -> El {
    Button::new("cancel", "Cancel", Loud::Plain).full(true).go(l, |m: &mut Model| m.setup_back())
}

fn connect_button(l: &Theme, app: App, s: &Imports) -> El {
    action(l, "Connect", s.address.text.trim().is_empty() || s.key.text.trim().is_empty(), s.progress.is_some(), move |m| {
        begin(m, app, false)
    })
}

fn connect(m: &Model, l: &Theme, app: App) -> Page {
    let s = &m.setup.imports;
    let (key, title) = match m.setup.at {
        Some(Step::Source) => ("Source", "Search sites"),
        Some(Step::Downloader) => ("Downloader", "Downloader"),
        _ => ("quality", "Quality"),
    };
    Page {
        key: key.into(),
        ask: title.into(),
        why: String::new(),
        body: credentials(l, app, s),
        main: s.progress.is_none().then(|| connect_button(l, app, s)),
        skip: Some(cancel(l)),
    }
}
fn library(m: &Model, l: &Theme, app: App, b: &Book) -> Page {
    let mut body = stack();
    if b.preview.roots.len() > 1 {
        body = body.child(l.strong("Original folder"));
        for (i, r) in b.preview.roots.iter().enumerate() {
            let path = r.clone();
            body = body.child(chip(l, format!("root-{i}"), r, b.root == *r, move |m: &mut Model| {
                if let Some(b) = m.setup.imports.books.get_mut(&app) {
                    if b.local.text == b.root {
                        b.local = TextEdit::new(path.clone());
                    }
                    b.root = path.clone();
                }
            }));
        }
    }
    if b.preview.roots.is_empty() {
        body = body.child(l.soft("No library folders found. Add a folder in the source app or set one up manually."));
    }
    let count = b.count(app);
    body = body.child(l.strong(format!("{count} from {}", app.name())));
    if !b.root.is_empty() {
        let editing = m.setup.imports.edit_path;
        if b.preview.roots.len() == 1 && (editing || b.local.text != b.root) {
            body = body.child(l.small(format!("{} folder · {}", app.name(), b.root)));
        }
        if editing {
            body = body.child(
                Field::new("local", "Folder on this server", &b.local)
                    .address()
                    .help("Use the path to the same files as seen by arrtery.")
                    .build(l, move |m| m.setup.imports.books.get_mut(&app).map(|b| &mut b.local), |_, _| {}, None),
            );
        } else {
            let label = if b.local.text == b.root { "Folder" } else { "Folder on this server" };
            body = body.child(
                row()
                    .w_full()
                    .items_center()
                    .gap(10.)
                    .child(col().grow(1.).shrink().gap(3.).child(l.small(label)).child(l.body(&b.local.text)))
                    .child(
                        Button::new("edit-path", "Change", Loud::Soft)
                            .small()
                            .off(m.draft.busy)
                            .label("Change folder on this server")
                            .go(l, |m: &mut Model| m.setup.imports.edit_path = true),
                    ),
            );
        }
    }
    body = body
        .child(hair(l))
        .child(l.strong("What to import"))
        .child(chips(
            "What to import",
            [false, true].map(|on| {
                chip(
                    l,
                    format!("track-{on}"),
                    if on { "Include tracking" } else { "Skip tracking" },
                    b.tracking == on,
                    move |m: &mut Model| {
                        if let Some(b) = m.setup.imports.books.get_mut(&app) {
                            b.tracking = on;
                        }
                    },
                )
            }),
        ))
        .child(review::library(app, b).show(&m.setup.imports, l))
        .child(l.small("Using this folder turns on dry run. Existing files stay in place."));
    let mut p = panel(
        &format!("Import {}s", app.noun()),
        body,
        action(l, &format!("Use {count}"), b.titles().count() == 0 || b.local.text.trim().is_empty(), m.draft.busy, move |m| {
            use_library(m, app)
        }),
    );
    p.skip = Some(remove(l, app));
    p
}

fn links(m: &Model, l: &Theme, sites: bool) -> Page {
    let s = &m.setup.imports;
    let mut body = stack();
    let mut incomplete = false;
    let mut seen = BTreeSet::new();
    for (&app, b) in &s.books {
        if sites != (app == App::Prowlarr) {
            continue;
        }
        for (i, (x, edit)) in b.preview.links.iter().zip(&b.links).enumerate() {
            if !seen.insert((&x.part, &x.address, &x.user)) {
                continue;
            }
            let id = format!("link-{app:?}-{i}");
            let desc = match x.part.as_str() {
                "newznab" => "Usenet",
                "torznab" => "Torrents",
                _ => &x.user,
            };
            body = body.child(switch(l, &id, &x.name, &format!("{desc}  {}", x.address), edit.selected, move |m| {
                let s = &mut m.setup.imports;
                if !sites {
                    for (a, b) in &mut s.books {
                        if *a != App::Prowlarr {
                            for (j, item) in b.links.iter_mut().enumerate() {
                                if *a != app || i != j {
                                    item.selected = false;
                                }
                            }
                        }
                    }
                }
                if let Some(b) = s.books.get_mut(&app) {
                    b.links[i].selected = !b.links[i].selected;
                }
            }));
            if !edit.selected {
                continue;
            }
            if !x.category.is_empty() {
                body = body.child(l.small(format!("Category · {}", x.category)));
            }
            if !sites {
                body = body.child(
                    Field::new(format!("host-{id}"), "Different address", &edit.address)
                        .help("Leave empty to use the address above. Changing it requires the password or API key again.")
                        .build(l, move |m| m.setup.imports.books.get_mut(&app)?.links.get_mut(i).map(|x| &mut x.address), |_, _| {}, None),
                );
            }
            if edit.needs_key(x) {
                incomplete |= edit.key.text.trim().is_empty();
                let label = if sites {
                    format!("{} API key", x.name)
                } else if x.part == "sabnzbd" {
                    "API key".to_owned()
                } else {
                    "Password".to_owned()
                };
                let field = Field::new(format!("secret-{id}"), label, &edit.key).secret(false);
                let field = if sites {
                    field.help("Prowlarr didn’t provide a usable key. Copy it from your account at this site.")
                } else {
                    field
                };
                body = body.child(field.build(
                    l,
                    move |m| m.setup.imports.books.get_mut(&app)?.links.get_mut(i).map(|x| &mut x.key),
                    |_, _| {},
                    None,
                ));
            }
            if !sites {
                body = body.child(
                    Field::new(format!("folder-{id}"), "Finished folder", &edit.folder)
                        .help("Leave empty if the downloader uses the same paths.")
                        .build(l, move |m| m.setup.imports.books.get_mut(&app)?.links.get_mut(i).map(|x| &mut x.folder), |_, _| {}, None),
                );
            }
        }
    }
    if seen.is_empty() {
        body = body.child(l.soft("No compatible connections found. Go back to set one up manually."));
    }
    body = body.child(hair(l)).child(review::connections(s, sites).show(s, l));
    if !sites {
        body = body.child(l.soft("Existing downloads stay separate."));
    }
    let n = s.selected(sites);
    let label = if sites { format!("Use {}", words::count(n as i64, "site")) } else { "Use downloader".to_string() };
    let mut p = panel(
        if sites { "Search sites" } else { "Downloader" },
        body,
        action(l, &label, incomplete || n == 0, m.draft.busy, move |m| {
            start_dry(m, move |m| {
                for (app, b) in &mut m.setup.imports.books {
                    if (*app == App::Prowlarr) == sites {
                        b.links_accepted = true;
                        for (source, item) in b.preview.links.iter().zip(&mut b.links) {
                            item.confirm(source);
                        }
                    }
                }
                set_screen(m, Screen::Closed);
                m.setup_onward();
            })
        }),
    );
    if sites {
        p.skip = Some(remove(l, App::Prowlarr));
    } else if staged(m, Role::Downloader).is_some() {
        p.skip = Some(Button::new("forget-client", "Remove downloader", Loud::Plain).go(l, |m: &mut Model| {
            for (a, b) in &mut m.setup.imports.books {
                if *a != App::Prowlarr {
                    for link in &mut b.links {
                        *link = Link::default();
                    }
                }
            }
            set_screen(m, Screen::Closed);
        }));
    }
    p
}
fn profile_name(t: &ImportSummary) -> &str {
    if t.profile.is_empty() { "Unknown profile" } else { &t.profile }
}
fn rules(m: &Model, l: &Theme, app: App, b: &Book) -> Page {
    let mut body = stack().child(switch(l, "profiles", &format!("Use {} preferences", app.name()), "", b.quality, move |m| {
        if let Some(b) = m.setup.imports.books.get_mut(&app) {
            b.quality = !b.quality;
        }
    }));
    body = body.child(review::quality(app, b, m.setup.imports.screen).show(&m.setup.imports, l));
    if b.quality {
        let mut groups = BTreeMap::new();
        for t in b.titles() {
            groups
                .entry((t.warnings.is_empty(), profile_name(t), t.profile_id, &t.warnings, &t.allowed, &t.resolution))
                .or_insert_with(Vec::new)
                .push(t.id);
        }
        for (i, ((_, name, profile_id, warning, allowed, resolution), ids)) in groups.into_iter().enumerate() {
            body = body.child(hair(l)).child(l.strong(format!("{name} · {}", words::count(ids.len() as i64, app.noun()))));
            if !allowed.is_empty() {
                body = body.child(l.body(review::resolutions(allowed, resolution)));
            }
            if !warning.is_empty() {
                if let Some(profile) = b.preview.profiles.iter().find(|p| p.id == profile_id && !p.details.is_empty()) {
                    let more = profile.details.len() > 4;
                    let topic = review::Topic::Profile(app, i);
                    let open = m.setup.imports.expanded == Some(topic);
                    if more {
                        let label = if open { "Hide rules".to_owned() } else { format!("Show {} unmatched rules", profile.details.len()) };
                        body = body.child(row().child(Button::new(format!("details-{i}"), label, Loud::Soft).small().go(
                            l,
                            move |m: &mut Model| {
                                m.setup.imports.expanded = (!open).then_some(topic);
                            },
                        )));
                    }
                    if !more || open {
                        body = body.child(
                            col().w_full().gap(4.).child(l.small_strong("Unmatched rules")).child(l.small(profile.details.join("\n"))),
                        );
                    }
                }
                let warning = warning.join(" · ");
                if allowed.is_empty() {
                    body = body.child(notice(
                        l,
                        &format!("rule-{i}"),
                        Some(&warning),
                        "Downloads stay paused until you choose a quality for this title.",
                    ));
                    continue;
                }
                let relaxed = ids.iter().all(|id| b.relaxed.contains(id));
                body = body
                    .child(notice(
                        l,
                        &format!("rule-{i}"),
                        Some(&warning),
                        if relaxed { "These rules won’t apply." } else { "Downloads stay paused unless you accept a simpler rule." },
                    ))
                    .child(switch(
                        l,
                        &format!("relax-{i}"),
                        "Use resolution only",
                        "Other release rules will be ignored.",
                        relaxed,
                        move |m| {
                            if let Some(b) = m.setup.imports.books.get_mut(&app) {
                                for id in &ids {
                                    if relaxed {
                                        b.relaxed.remove(id);
                                    } else {
                                        b.relaxed.insert(*id);
                                    }
                                }
                            }
                        },
                    ));
            }
        }
        body = body.child(l.small("File size uses your chosen default."));
    } else if b.titles().any(|t| !t.warnings.is_empty()) {
        body = body.child(notice(l, "defaults", None, "Downloads won’t pause for these rules when you use library defaults."));
    }
    panel("Quality rules", body, action(l, "Keep choices", false, m.draft.busy, |m| set_screen(m, Screen::Closed)))
}
fn tracking(m: &Model, l: &Theme) -> Page {
    let mut body = stack();
    for (&app, b) in &m.setup.imports.books {
        if !b.accepted || !b.tracking {
            continue;
        }
        let active = |t: &&ImportSummary| b.tracked(t);
        let n = b.titles().filter(active).count();
        let here: u64 = b.titles().map(|t| t.present).sum();
        let missing: u64 = b.titles().filter(active).map(|t| t.missing).sum();
        let picked = b.picked();
        let upcoming = if app == App::Sonarr {
            "New episodes in tracked seasons and any new seasons you follow"
        } else {
            "Films with a known digital or disc release date"
        };
        let bytes = b.titles().filter(active).fold(0u64, |a, t| a.saturating_add(t.bytes));
        let partial =
            b.titles().filter(active).filter(|t| t.seasons.iter().any(|s| (!s.monitored && s.number > 0) || s.exceptions > 0)).count();
        let kind = if app == App::Sonarr { "episodes" } else { "films" };
        let on_file = words::count(here as i64, if app == App::Sonarr { "episode" } else { "film" });
        let mut detail = format!("{n} of {} tracked · {on_file} on file", b.titles().count());
        if partial > 0 {
            detail.push_str(&format!("\n{} with partial tracking", words::count(partial as i64, "show")));
        }
        let size = if bytes > 0 { format!(" · about {} for all", words::space(bytes)) } else { String::new() };
        body = body
            .child(link(l, app.name(), if app == App::Sonarr { "Review shows" } else { "Review films" }, &detail, move |m| {
                open_titles(m, app, false)
            }))
            .child(switch(l, &format!("future-{app:?}"), "Follow upcoming releases", upcoming, b.upcoming, move |m| {
                if let Some(b) = m.setup.imports.books.get_mut(&app) {
                    b.upcoming = !b.upcoming;
                }
            }))
            .child(link(
                l,
                &format!("past-{app:?}"),
                &format!("Missing {kind}"),
                &format!("{picked} of {missing} selected{size}"),
                move |m| open_titles(m, app, true),
            ))
            .child(hair(l));
    }
    body = body
        .child(review::tracking(&m.setup.imports).show(&m.setup.imports, l))
        .child(l.soft("Only selected gaps with matching dates can be requested."));
    panel(
        "Review tracking",
        body,
        action(l, "Keep tracking choices", false, false, |m| {
            m.setup.imports.reviewed = true;
            set_screen(m, Screen::Closed);
        }),
    )
}
const PAGE: usize = 25;
fn open_titles(m: &mut Model, app: App, gaps_only: bool) {
    m.setup.imports.search = TextEdit::default();
    m.setup.imports.gaps_only = gaps_only;
    set_screen(m, Screen::Titles(app, 0));
}
fn titles(l: &Theme, app: App, b: &Book, page: usize, s: &Imports) -> Page {
    let query = s.search.text.trim().to_lowercase();
    let mut rows: Vec<_> = b
        .preview
        .titles
        .iter()
        .enumerate()
        .filter(|(_, t)| {
            t.root == b.root
                && (!s.gaps_only || (t.monitored && t.missing > 0 && !b.paused.contains(&t.id)))
                && (query.is_empty() || t.name.to_lowercase().contains(&query))
        })
        .collect();
    let page = page.min(rows.len().saturating_sub(1) / PAGE);
    rows.sort_by_key(|(_, t)| (!t.seasons.iter().any(|s| s.exceptions > 0 || (!s.monitored && s.number != 0)), t.missing == 0, &t.name));
    let mut body = stack();
    if b.titles().count() > PAGE {
        body = body.child(Field::new("import-search", "Search by title", &s.search).build(
            l,
            |m| Some(&mut m.setup.imports.search),
            |_, _| {},
            None,
        ));
    }
    if rows.is_empty() {
        body = body.child(l.soft(if !query.is_empty() { "No matching titles" } else { "No tracked gaps" }));
    }
    for &(index, t) in rows.iter().skip(page * PAGE).take(PAGE) {
        let mut label = if app == App::Radarr {
            film_status(t, b.tracked(t)).to_owned()
        } else if !b.tracked(t) {
            "Off".to_owned()
        } else {
            format!("{} missing · {} upcoming", t.missing, t.upcoming)
        };
        if b.quality && !t.allowed.is_empty() {
            label.push_str(&format!(" · {}", t.allowed.join(", ")));
        }
        if b.missing.contains(&t.id) && !b.paused.contains(&t.id) {
            label.push_str(" · selected");
        }
        body = body.child(link(l, &format!("title-{index}"), &t.name, &label, move |m| set_screen(m, Screen::Detail(app, index, page))));
    }
    for (key, n) in [("Previous", page.checked_sub(1)), ("Next", (rows.len() > (page + 1) * PAGE).then_some(page + 1))] {
        if let Some(n) = n {
            body = body.child(Button::new(key, key, Loud::Soft).go(l, move |m: &mut Model| set_screen(m, Screen::Titles(app, n))));
        }
    }
    let heading = if s.gaps_only {
        if app == App::Sonarr { "Missing episodes".to_owned() } else { "Missing films".to_owned() }
    } else {
        format!("Review {}s", app.noun())
    };
    panel(&heading, body, action(l, "Back to tracking", false, false, |m| set_screen(m, Screen::Tracking)))
}
fn film_status(t: &ImportSummary, tracked: bool) -> &'static str {
    if t.present > 0 {
        if tracked { "On file" } else { "On file · untracked" }
    } else if !tracked {
        "Untracked"
    } else if t.upcoming > 0 {
        "Upcoming"
    } else if t.unknown > 0 {
        "Release date unknown"
    } else {
        "Missing"
    }
}
fn detail(l: &Theme, app: App, b: &Book, t: &ImportSummary, page: usize) -> Page {
    let id = t.id;
    let status = if app == App::Radarr {
        film_status(t, b.tracked(t)).to_owned()
    } else {
        format!("{} on file · {} upcoming · {} undated", t.present, t.upcoming, t.unknown)
    };
    let mut body = stack().child(l.soft(status));
    if b.quality && !t.allowed.is_empty() {
        body = body.child(l.small(format!("Allowed · {}", t.allowed.join(", "))));
    }
    if !t.monitored {
        if app == App::Sonarr {
            body = body.child(l.strong("Untracked"));
        }
    } else {
        body = body.child(switch(l, "tracking", "Keep tracking", "", !b.paused.contains(&id), move |m| {
            if let Some(b) = m.setup.imports.books.get_mut(&app) {
                toggle(&mut b.paused, id);
            }
        }));
    }
    for season in &t.seasons {
        let status = if season.monitored && t.monitored && !b.paused.contains(&id) { "Tracking" } else { "Off" };
        let exceptions =
            if season.exceptions > 0 { format!(" · {}", words::count(season.exceptions as i64, "exception")) } else { String::new() };
        body = body.child(
            row()
                .w_full()
                .gap(6.)
                .child(l.strong(format!("Season {}", season.number)).grow(1.))
                .child(l.small(format!("{status}{exceptions}"))),
        );
    }
    if t.seasons.iter().any(|season| season.exceptions > 0) {
        body = body.child(l.small("Exceptions are episodes with a different tracking choice from their season."));
    }
    if t.monitored && !b.paused.contains(&id) {
        if t.future && !t.seasons.is_empty() && b.upcoming {
            body = body.child(switch(l, "follow", "Follow new seasons", "", !b.stop_future.contains(&id), move |m| {
                if let Some(b) = m.setup.imports.books.get_mut(&app) {
                    toggle(&mut b.stop_future, id);
                }
            }));
        }
        if t.missing > 0 {
            let label = if app == App::Sonarr {
                format!("Get {}", words::count(t.missing as i64, "missing episode"))
            } else {
                "Get this film".into()
            };
            let space = if t.bytes > 0 { format!("About {}", words::space(t.bytes)) } else { "Already released".into() };
            body = body.child(switch(l, "missing", &label, &space, b.missing.contains(&id), move |m| {
                if let Some(b) = m.setup.imports.books.get_mut(&app) {
                    toggle(&mut b.missing, id);
                }
            }));
        }
    }
    if b.held(t) {
        body = body.child(notice(l, "hold", Some("Downloads paused"), &t.warnings.join(" · ")));
    }
    panel(&t.name, body, action(l, "Keep selection", false, false, move |m| set_screen(m, Screen::Titles(app, page))))
}
pub fn page(m: &Model, l: &Theme) -> Option<Page> {
    let s = &m.setup.imports;
    let book = |app| s.books.get(&app);
    let mut p = match s.screen {
        Screen::Closed => return None,
        Screen::Connect(_) if m.setup.at == Some(Step::Folders) => return None,
        Screen::Connect(app) => return Some(connect(m, l, app)),
        Screen::Library(app) => library(m, l, app, book(app)?),
        Screen::Sites => links(m, l, true),
        Screen::Downloader => links(m, l, false),
        Screen::Rules(app) => rules(m, l, app, book(app)?),
        Screen::Tracking => tracking(m, l),
        Screen::Review => review::overview(s, l),
        Screen::Titles(app, n) => titles(l, app, book(app)?, n, s),
        Screen::Detail(app, i, n) => detail(l, app, book(app)?, book(app)?.preview.titles.get(i)?, n),
    };
    p.key = format!("import-{:?}", s.screen);
    if !s.message.is_empty() {
        p.body = stack().child(l.soft(s.message.clone())).child(p.body);
    }
    Some(p)
}

#[cfg(not(target_arch = "wasm32"))]
pub fn example(m: &mut Model, screen: Screen) {
    if let Screen::Connect(app) = screen {
        let s = &mut m.setup.imports;
        s.enter(app, m.setup.at);
        if app == App::Sonarr {
            s.address = TextEdit::new("http://media.example:8989");
            s.candidates.push(s.address.text.clone());
        } else {
            s.message = manual_address(app);
        }
        return;
    }
    let mut p: ImportPreview = serde_json::from_str(include_str!("../../../../contract/import.json")).unwrap();
    if matches!(screen, Screen::Library(App::Radarr) | Screen::Rules(App::Radarr) | Screen::Titles(App::Radarr, _)) {
        let mut films = p.clone();
        films.roots = vec!["/media/films".into(), "/archive".into()];
        films.titles = ["SD", "720p", "1080p", "4K"]
            .into_iter()
            .enumerate()
            .map(|(i, r)| {
                let mut t = p.titles[0].clone();
                t.id = i as u64 + 1;
                t.name = ["Marrow & Tin", "The Quiet Engine", "Children of the Ice Factory", "Last Light"][i].into();
                t.root = films.roots[usize::from(i == 3 && screen == Screen::Library(App::Radarr))].clone();
                t.seasons.clear();
                t.monitored = i != 1;
                t.future = false;
                t.present = 1;
                t.upcoming = 0;
                t.missing = 0;
                t.bytes = 0;
                t.resolution = r.into();
                t.allowed = vec![r.into()];
                t.profile_id = i as u64 + 1;
                t.profile = ["Archive", "Compact", "HD", "Cinema"][i].into();
                t.warnings.clear();
                t.tagged = false;
                t
            })
            .collect();
        let mut film = Book::new(films, App::Radarr);
        film.accepted = true;
        m.setup.imports.books.insert(App::Radarr, film);
    }
    let mut tv = Book::new(p.clone(), App::Sonarr);
    tv.accepted = true;
    tv.links[0].selected = true;
    if matches!(screen, Screen::Closed | Screen::Review) {
        tv.links[0].confirmed = Some(Default::default());
    }
    m.setup.imports.books.insert(App::Sonarr, tv);
    p.omissions[0].kind = "site".into();
    p.links[0].part = "newznab".into();
    p.links[0].name = "Northern Lights".into();
    p.links[0].category.clear();
    p.links[0].address = "https://index.example".into();
    p.links[0].needs_key = screen == Screen::Sites;
    let mut sites = Book::new(p, App::Prowlarr);
    if matches!(screen, Screen::Closed | Screen::Review) {
        sites.links[0].confirmed = Some(Default::default());
    }
    m.setup.imports.books.insert(App::Prowlarr, sites);
    m.setup.imports.open(screen);
    if screen == Screen::Library(App::Radarr) {
        m.setup.imports.expanded = Some(review::Topic::Library(App::Radarr));
    }
}
