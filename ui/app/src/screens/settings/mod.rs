//! Settings: how the pieces fit together, from finding to watching, with who does what at each step. It is the picture
//! beside setup, grown up: every piece leads to where it can be changed, and a broken one is where the line stops.

mod about;
mod address;
mod connection;
pub mod dry_run;
pub mod people;
mod tags;
mod taste;
mod upkeep;
mod you;

use super::choices::{self, gb_of, look_and_size};
use super::connecting::called;
use super::page::{Page, missing, sheet};
use super::shell::scroller;
use crate::api::asks;
use crate::api::types::*;
use crate::form::{Doorway, Form, Maybe};
use crate::model::{Corner, Model, Route};
use crate::theme::parts::{Button, Loud, hair, leads, notice, sign};
use crate::theme::{Theme, icons, motion, type_};
use crate::words;
use rune::{El, Icon, TextEdit, Tx, col, el, row, text};

/// What somebody is changing in Settings, before it is kept.
#[derive(Default)]
pub struct Desk {
    pub tag: TextEdit,
    pub editing_tag: Option<u64>,
    /// They pressed something that cannot be taken back, and were asked whether they mean it. Which one.
    pub sure: Option<String>,
    pub advanced: Option<taste::Words>,
    pub links: Option<address::Links>,
    pub backups: Option<upkeep::Plan>,
    /// A backup is being made.
    pub copying: bool,
    /// They pressed "Update", and the server has not answered yet.
    pub updating: bool,
    pub sound: Option<Option<String>>,
    pub now: TextEdit,
    pub new: TextEdit,
    pub shown: bool,
    /// With the old password the keys for other programs end too.
    pub end_keys: bool,
    pub key: TextEdit,
    /// The new key may look and change nothing.
    pub read_only: bool,
    /// When arrtery is let go to work, what is here already gets no subtitles by itself.
    pub only_new: bool,
    pub made: Option<NewKey>,
}

impl Model {
    pub(crate) fn visit_corner(&mut self, corner: Corner) {
        match corner {
            Corner::Connection(_) | Corner::Connect(_) => {
                self.fetch_parts();
                self.load(asks::connections(), |m| &mut m.connections);
                // What is still on its way there matters to whoever takes it away.
                self.load(asks::downloads(), |m| &mut m.downloads);
            }
            Corner::Folders => {
                self.load(asks::folders(), |m| &mut m.folders);
                self.load(asks::recognition(), |m| &mut m.recognition);
            }
            Corner::Quality => {
                self.load(asks::quality(), |m| &mut m.quality);
                self.load(asks::folders(), |m| &mut m.folders);
            }
            Corner::Languages => {
                self.load(asks::languages(), |m| &mut m.languages);
                self.look_out_for_languages();
            }
            Corner::Advanced => self.load(asks::advanced(), |m| &mut m.advanced),
            Corner::Tags => self.fetch_tags(),
            Corner::People => {
                self.fetch_parts();
                self.load(asks::connections(), |m| &mut m.connections);
                self.load(asks::requesters(), |m| &mut m.requesters);
                self.load(asks::people(), |m| &mut m.people);
            }
            Corner::Password => {
                self.load(asks::owner(), |m| &mut m.owner);
                self.load(asks::keys(), |m| &mut m.keys);
            }
            Corner::Keys => self.load(asks::keys(), |m| &mut m.keys),
            Corner::Address => self.load(asks::address(), |m| &mut m.address),
            Corner::Backups => self.load(asks::backups(), |m| &mut m.backups),
            Corner::DryRun => self.load(asks::dry_run(), |m| &mut m.dry_run),
            Corner::About => {
                self.fetch_parts();
                self.load(asks::updates(), |m| &mut m.updates);
            }
        }
    }

    /// A form is filled in as soon as both what it asks and what was answered are here, whichever comes last. What
    /// somebody typed meanwhile stays. True when there was something to do.
    pub fn fill_corner(&mut self) -> bool {
        if !self.ready() {
            return false;
        }
        match self.route {
            // It may be found out while somebody looks at the page.
            Route::Setting(Corner::Connection(id)) if self.form.as_ref().is_some_and(|f| f.id == Some(id)) => {
                let is = self.connections.value.as_ref().and_then(|c| c.connections.iter().find(|c| c.id == id));
                is.zip(self.form.as_mut()).is_some_and(|(is, form)| form.learn(is))
            }
            Route::Setting(Corner::Connection(id)) if self.form.is_none() => {
                let was = self.connections.value.as_ref().and_then(|c| c.connections.iter().find(|c| c.id == id));
                let Some((was, part)) = was.and_then(|was| Some((was, self.part(&was.part)?))) else { return false };
                self.form = Some(Form::new(part.clone(), Some(was)));
                true
            }
            Route::Setting(Corner::Advanced) if self.desk.advanced.is_none() => {
                self.desk.advanced = self.advanced.value.as_ref().map(taste::Words::of);
                self.desk.advanced.is_some()
            }
            Route::Setting(Corner::Address) if self.desk.links.is_none() => {
                self.desk.links = self.address.value.as_ref().map(address::Links::of);
                self.desk.links.is_some()
            }
            Route::Setting(Corner::Backups) if self.desk.backups.is_none() => {
                self.desk.backups = self.backups.value.as_ref().map(upkeep::Plan::of);
                self.desk.backups.is_some()
            }
            // Where there is one way to do it, that is no question.
            Route::Setting(Corner::Connect(role)) if self.form.is_none() => match self.parts_for(role).as_slice() {
                [one] => {
                    self.form = Some(Form::new((*one).clone(), None));
                    true
                }
                _ => false,
            },
            _ => false,
        }
    }

    /// Another one for every question asked in one corner.
    pub(crate) fn corner_place(&self) -> String {
        let form = self
            .form
            .as_ref()
            .filter(|f| f.id.is_none() || f.done.is_some() && !matches!(self.route, Route::Setting(Corner::Connection(_))));
        let form = form.map_or(String::new(), |f| format!(" {} {} {} {}", f.part.id, f.done.is_some(), f.asks_door(), f.asks.is_some()));
        format!("{}{form}{}", self.draft.deep(), if self.desk.made.is_some() { " made" } else { "" })
    }

    /// Back, one question at a time.
    fn corner_back(&mut self, tx: &mut Tx) {
        self.draft.back = true;
        self.draft.wrong = None;
        if !self.corner_step_out() {
            self.go_up(tx);
        }
    }
    /// How many questions deep somebody is in a corner. Each of them can be left by itself.
    pub(crate) fn corner_depth(&self) -> usize {
        let Route::Setting(Corner::Connect(role)) = self.route else { return usize::from(self.draft.picking.is_some()) };
        let Some(form) = self.form.as_ref().filter(|f| f.done.is_none()) else { return 0 };
        let door = form.asks_door() && form.door != Doorway::Shut;
        usize::from(self.parts_for(role).len() > 1) + usize::from(door) + usize::from(form.asks.is_some())
    }
    pub(crate) fn corner_step_out(&mut self) -> bool {
        self.draft.back = true;
        if self.draft.picking.take().is_some() {
            return true;
        }
        let Route::Setting(Corner::Connect(role)) = self.route else { return false };
        let several = self.parts_for(role).len() > 1;
        let Some(form) = self.form.as_mut().filter(|f| f.done.is_none()) else { return false };
        if form.asks.take().is_some() {
            return true;
        }
        if form.asks_door() && form.door != Doorway::Shut {
            form.door = Doorway::Shut;
            return true;
        }
        if several {
            self.form = None;
        }
        several
    }
}

/// What was changed is kept: back to where they came from, and one word about it.
fn saved(m: &mut Model, tx: &mut Tx) {
    m.say("Saved", tx);
    m.go_up(tx);
}

/// A button for keeping what was changed, dead until something is.
fn save(l: &Theme, m: &Model, changed: bool, press: fn(&mut Model, &mut Tx)) -> El {
    Button::new("main", "Save", Loud::Main).full(true).busy(m.draft.busy).off(!changed).go(l, press).default_button()
}

/// "Do you mean it?": what would happen, and both ways on. It stands where the button was.
fn sure(l: &Theme, title: &str, said: &str, yes: &str, no: &str, press: impl Fn(&mut Model, &mut Tx) + 'static) -> El {
    // The room below keeps the answers off the bar when it has just come into the window.
    col().key("sure").w_full().gap(12.0).pb(16.0).child(notice(l, "warning", Some(title), said)).child(
        row()
            .w_full()
            .flex_wrap()
            .gap(8.0)
            .child(Button::new("yes", yes, Loud::Main).small().go(l, press))
            .child(Button::new("no", no, Loud::Soft).small().go(l, |m: &mut Model| m.desk.sure = None)),
    )
}

/// Asks once more. The harmless answer has the keyboard, and all of it is in the window, wherever the button was.
fn ask_first(m: &mut Model, about: &str, tx: &mut Tx) {
    m.desk.sure = Some(about.to_owned());
    tx.focus_when_shown("no", false);
    tx.scroll_into_view("sure");
}

/// One corner of Settings.
pub fn corner(m: &Model, l: &Theme, now: i64, corner: Corner) -> El {
    let page = match corner {
        Corner::Connection(id) => connection::change(m, l, now, id),
        Corner::Connect(role) => connection::add(m, l, role),
        Corner::Folders => match &m.draft.picking {
            Some((kind, slot)) => choices::pick(m, l, *kind, slot),
            None => Page {
                key: "folders".into(),
                ask: "Folders".into(),
                why: String::new(),
                body: col()
                    .w_full()
                    .gap(28.0)
                    .child(choices::folders(m, l))
                    .child_if(taste::replaced(m, l))
                    .child_if(taste::folder_ways(m, l)),
                main: None,
                skip: None,
            },
        },
        Corner::Quality => Page {
            key: "quality".into(),
            ask: "Quality".into(),
            why: "New downloads only".into(),
            body: choices::quality(m, l),
            main: Some(save(l, m, m.quality_changed(), |m, _| {
                m.keep_quality(saved);
            })),
            skip: None,
        },
        Corner::Languages => taste::languages(m, l),
        Corner::Tags => tags::view(m, l),
        Corner::Advanced => taste::advanced(m, l),
        Corner::People => people::view(m, l),
        Corner::Password => you::password(m, l),
        Corner::Keys => you::keys(m, l, now),
        Corner::Address => address::view(m, l),
        Corner::Backups => upkeep::backups(m, l, now),
        Corner::DryRun => dry_run::view(m, l),
        Corner::About => about::view(m, l),
    };
    sheet(m, l, page, "Back", |m: &mut Model, tx: &mut Tx| m.corner_back(tx))
}

/// Something connected, as this page needs it: with the newest word on how it is doing.
struct Piece<'a> {
    id: u64,
    name: String,
    part: &'a str,
    role: Role,
    problem: Option<&'a Problem>,
}
fn pieces(m: &Model) -> Option<Vec<Piece<'_>>> {
    let health = m.health.value.as_ref();
    match (&m.connections.value, health) {
        (Some(all), _) => Some(
            all.connections
                .iter()
                .map(|c| {
                    let now = health.and_then(|h| h.connections.iter().find(|h| h.id == c.id));
                    let problem = now.map_or(c.problem.as_ref(), |h| h.problem.as_ref());
                    Piece { id: c.id, name: called(&c.part, &c.name), part: &c.part, role: c.role, problem }
                })
                .collect(),
        ),
        (None, Some(h)) => Some(
            h.connections
                .iter()
                .map(|c| Piece { id: c.id, name: called(&c.part, &c.name), part: &c.part, role: c.role, problem: c.problem.as_ref() })
                .collect(),
        ),
        (None, None) => None,
    }
}

/// A line that leads to where something can be changed.
struct Line<'a> {
    to: Corner,
    name: String,
    second: String,
    problem: Option<&'a Problem>,
}

/// One step on the way from finding to watching.
struct Step<'a> {
    glyph: &'static Icon,
    name: &'static str,
    lines: Vec<Line<'a>>,
    add: Option<(&'static str, Role)>,
}

/// How all of it is, in a few words.
fn state(m: &Model, all: Option<&[Piece]>) -> String {
    let Some(all) = all else { return "Settings".into() };
    let broken = all.iter().filter(|p| p.problem.is_some_and(|s| words::needs_you(s.cause))).count()
        // A folder that is away comes back by itself or not at all, so somebody has to look.
        + m.health.value.iter().flat_map(|h| &h.roots).filter(|r| r.problem.is_some()).count()
        + m.health.value.iter().filter(|h| h.backups.problem.is_some()).count();
    match broken {
        0 => {}
        n => return words::count(n as i64, "problem"),
    }
    let has = |role| all.iter().any(|p| p.role == role);
    if !has(Role::Source) {
        return "No search site".into();
    }
    if !has(Role::Downloader) {
        return "No downloader".into();
    }
    "All working".into()
}

fn steps<'a>(m: &'a Model, all: &[Piece<'a>]) -> Vec<Step<'a>> {
    let who = |role: Role| {
        all.iter()
            .filter(|p| p.role == role)
            .map(|p| Line { to: Corner::Connection(p.id), name: p.name.clone(), second: String::new(), problem: p.problem })
            .collect::<Vec<_>>()
    };
    let mut choose = Vec::new();
    if let Some(q) = &m.quality.value {
        for (kind, c) in [("Shows", q.tv), ("Films", q.films)] {
            let gb = gb_of(q, c).map(|gb| format!(" · {}", words::an_hour(gb))).unwrap_or_default();
            choose.push(Line { to: Corner::Quality, name: kind.into(), second: format!("{}{gb}", look_and_size(c)), problem: None });
        }
        let paused = q.holds.shows + q.holds.films;
        let second = if paused > 0 {
            format!("Unsupported scores · {} paused", words::thousands(paused as i64))
        } else {
            [(q.exclude.full_disc, "Full discs"), (q.exclude.remux, "Remuxes"), (q.exclude.three_d, "3D releases")]
                .into_iter()
                .filter_map(|(on, label)| on.then_some(label))
                .collect::<Vec<_>>()
                .join(", ")
        };
        choose.push(Line { to: Corner::Quality, name: "Release exclusions".into(), second, problem: None });
        let second = m.advanced.value.as_ref().map_or_else(String::new, taste::in_short);
        choose.push(Line { to: Corner::Advanced, name: "More rules".into(), second, problem: None });
    }
    let roots = m.health.value.iter().flat_map(|h| &h.roots).map(|r| Line {
        to: Corner::Folders,
        name: words::root(&r.id, &r.path),
        second: r.free_bytes.map_or_else(|| r.path.clone(), |b| format!("{} · {} free", r.path, words::space(b))),
        problem: r.problem.as_ref(),
    });
    let mut subtitles = Vec::new();
    if let Some(languages) = &m.languages.value {
        let names: Vec<String> = languages.subtitles.iter().map(|c| words::language(c)).collect();
        let second = if names.is_empty() { "None".to_owned() } else { words::listed(&names) };
        subtitles.push(Line { to: Corner::Languages, name: "Languages".into(), second, problem: None });
    }
    subtitles.extend(who(Role::Subtitles));
    vec![
        Step { glyph: &icons::FIND, name: "Find", lines: who(Role::Source), add: Some(("Add a site", Role::Source)) },
        Step { glyph: &icons::EYE, name: "Choose", lines: choose, add: None },
        Step { glyph: &icons::FETCH, name: "Download", lines: who(Role::Downloader), add: Some(("Add a downloader", Role::Downloader)) },
        Step { glyph: &icons::FOLDER, name: "File", lines: roots.collect(), add: None },
        Step { glyph: &icons::WORDS, name: "Subtitles", lines: subtitles, add: Some(("Add a source", Role::Subtitles)) },
        Step { glyph: &icons::SCREEN, name: "Watch", lines: who(Role::MediaServer), add: Some(("Add a media server", Role::MediaServer)) },
    ]
}

pub fn view(m: &Model, l: &Theme, now: i64) -> El {
    let all = pieces(m);
    let voice = state(m, all.as_deref());
    let mut top = col().w_full().gap(if l.wide { 24.0 } else { 18.0 }).child(l.voice(voice));
    top = top.child_if(trouble(m, l));
    let Some(all) = all else {
        let failed = m.connections.failed.as_ref().or(m.health.failed.as_ref());
        return scroller(
            l,
            col().w_full().px(l.margin()).pt(if l.wide { 56.0 } else { 28.0 }).gap(28.0).child(top).child(missing(l, failed)),
        );
    };
    let steps = steps(m, &all);
    let across = l.inside() >= 1080.0;
    let last = steps.len() - 1;
    let mut flow = if across { row().items_start().gap(0.0) } else { col().max_w(720.0) };
    for (i, step) in steps.into_iter().enumerate() {
        flow = flow.child(if across { beside(m, l, &step, i == last, now) } else { below(m, l, &step, i == last, now) });
    }
    let flow = flow.key("flow").w_full().role("list").label("Steps");
    let page = col()
        .w_full()
        .px(l.margin())
        .pt(if l.wide { 56.0 } else { 28.0 })
        .gap(if l.wide { 52.0 } else { 36.0 })
        .child(top)
        .child(flow)
        .child(hair(l))
        .child(rest(m, l, &all, now));
    scroller(l, page)
}

/// Whatever needs a look, each leading to the thing it is about. `Home` and Activity show the same.
pub fn trouble(m: &Model, l: &Theme) -> Option<El> {
    let health = m.health.value.as_ref()?;
    let roots = health.roots.iter().filter_map(|r| {
        let problem = r.problem.as_ref()?;
        Some(leads(l, &format!("root-{}", r.id), &words::root(&r.id, &r.path), &problem.said, Route::Setting(Corner::Folders)))
    });
    // What mends itself is not worth more than a clock, and that is in Settings.
    let connections = health.connections.iter().filter_map(|c| {
        let problem = c.problem.as_ref().filter(|s| words::needs_you(s.cause))?;
        Some(leads(l, &format!("trouble-{}", c.id), &headed(c, problem), &problem.said, Route::Setting(Corner::Connection(c.id))))
    });
    let backups =
        health.backups.problem.iter().map(|s| leads(l, "trouble-backups", "Backup failed", &s.said, Route::Setting(Corner::Backups)));
    let all: Vec<El> = roots.chain(connections).chain(backups).collect();
    (!all.is_empty()).then(|| col().key("trouble").w_full().max_w(720.0).gap(10.0).children(all))
}

/// What a notice about a connection is headed with. The name of a catalogue says nothing to somebody who never chose it.
fn headed(c: &HealthOf, problem: &Problem) -> String {
    match (c.role, problem.cause, c.part.as_str()) {
        (Role::Catalogue, Cause::Setup, "tmdb") => "TMDB key missing".into(),
        _ => called(&c.part, &c.name),
    }
}
/// Why films or shows have no names, when the owner can do something about it, and where.
pub fn why_unnamed(m: &Model, kind: Option<Kind>) -> Option<(Route, String)> {
    let about = |c: &&HealthOf| match kind {
        Some(Kind::Film) => c.part != "tvmaze",
        Some(Kind::Show) => c.part != "tmdb",
        _ => true,
    };
    let all = m.health.value.as_ref()?.connections.iter().filter(|c| c.role == Role::Catalogue).filter(about);
    all.filter_map(|c| Some((c, c.problem.as_ref().filter(|s| words::needs_you(s.cause))?)))
        .map(|(c, s)| {
            // The whole of it stands where this leads.
            let why = if c.part == "tmdb" && s.cause == Cause::Setup { "TMDB key missing".into() } else { s.said.clone() };
            (Route::Setting(Corner::Connection(c.id)), why)
        })
        .next()
}
/// The connection that somebody else's trouble comes from, by what is said of it: what to call it, and where it is mended.
pub fn whose_problem(m: &Model, problem: &Problem) -> Option<(String, Route)> {
    let c = m
        .health
        .value
        .as_ref()?
        .connections
        .iter()
        .find(|c| c.problem.as_ref().is_some_and(|s| s.said == problem.said && words::needs_you(s.cause)))?;
    Some((headed(c, problem), Route::Setting(Corner::Connection(c.id))))
}

fn dot(l: &Theme, step: &Step, size: f32) -> El {
    let broken = step.lines.iter().any(|line| {
        line.problem.is_some_and(|s| words::needs_you(s.cause)) || matches!(line.to, Corner::Folders) && line.problem.is_some()
    });
    let empty = step.lines.is_empty();
    let (fill, ink, edge) = if broken {
        (l.c.wash, l.c.amber, l.c.amber)
    } else if empty {
        (l.c.raised, l.c.soft, l.c.edge)
    } else {
        (l.c.ink, l.c.bg, l.c.ink)
    };
    el().key("dot").size(size, size).radius(size / 2.0).center().fill(fill).border(1.0, edge).a11y_hidden().child(sign(
        step.glyph,
        size * 0.46,
        ink,
    ))
}

/// A step as one of six across a desk.
fn beside(m: &Model, l: &Theme, step: &Step, last: bool, now: i64) -> El {
    let head = row().w_full().items_center().child(dot(l, step, 52.0));
    let head = if last { head } else { head.child(el().grow(1.0).h(2.0).fill(l.c.line).a11y_hidden()) };
    col()
        .key(step.name)
        .role("listitem")
        .label(step.name)
        .grow(1.0)
        .flex_basis(0.0)
        .shrink()
        .gap(14.0)
        .child(head)
        .child(col().w_full().pr(22.0).gap(6.0).child(l.heading(step.name)).child(lines(m, l, step, now)))
}

/// A step as one of six down a phone.
fn below(m: &Model, l: &Theme, step: &Step, last: bool, now: i64) -> El {
    let rail = col().w(44.0).self_stretch().items_center().child(dot(l, step, 44.0));
    let rail = if last { rail } else { rail.child(el().grow(1.0).w(2.0).fill(l.c.line).a11y_hidden()) };
    row().key(step.name).role("listitem").label(step.name).w_full().gap(16.0).items_start().child(rail).child(
        col()
            .grow(1.0)
            .shrink()
            .pt(9.0)
            .pb(if last { 0.0 } else { 26.0 })
            .gap(4.0)
            .child(l.heading(step.name))
            .child(lines(m, l, step, now)),
    )
}

fn lines(m: &Model, l: &Theme, step: &Step, now: i64) -> El {
    let mut out = col().w_full();
    for (i, one) in step.lines.iter().enumerate() {
        out = out.child(line(m, l, one, i, now));
    }
    if let Some((words, role)) = step.add {
        if !m.parts_for(role).is_empty() {
            out = out.child(add(l, words, role));
        } else if let Some(why) = m.parts.value.iter().flat_map(|p| &p.parts).filter(|p| p.role == role).find_map(|p| p.not_yet.as_ref()) {
            out = out.child(l.small(why.clone()).py(4.0));
        }
    }
    out
}

fn add(l: &Theme, words: &str, role: Role) -> El {
    let to = Corner::Connect(role);
    col().key(to.word()).w_full().child(
        face(l)
            .label(words)
            .on_press(move |m: &mut Model, tx: &mut Tx| m.go(Route::Setting(to), tx))
            .child(text(words.to_owned()).font(type_::SMALL_STRONG).color(l.c.ink).wrap_anywhere().grow(1.0).shrink())
            .child(sign(&icons::PLUS, 16.0, l.c.ink)),
    )
}

/// What all of these lines have in common: they can be pressed, and lead somewhere.
fn face(l: &Theme) -> El {
    row()
        .key("open")
        .role("link")
        .w_full()
        .min_h(44.0)
        .py(8.0)
        .gap(8.0)
        .items_center()
        .radius(10.0)
        .hover_fill(l.c.line.alpha(0.6))
        .focusable(true)
        .press_scale(0.99)
        .motion(motion::TOUCH)
}

fn line(m: &Model, l: &Theme, one: &Line, i: usize, now: i64) -> El {
    let mut about = col().grow(1.0).shrink().gap(1.0).child(text(one.name.clone()).font(type_::STRONG).color(l.c.ink).wrap_anywhere());
    let mut said = String::new();
    let mark = match one.problem {
        None => {
            if !one.second.is_empty() {
                about = about.child(l.small(one.second.clone()));
                said.clone_from(&one.second);
            }
            sign(&icons::ONWARD, 16.0, l.c.soft)
        }
        // The whole of it is said at the top of the page. What mends itself is said only here.
        Some(s) if words::needs_you(s.cause) || matches!(one.to, Corner::Folders) => {
            about = about.child(l.small("Problem"));
            said.push_str("Problem");
            sign(&icons::NOTICE, 20.0, l.c.amber)
        }
        Some(s) => {
            let until = s.until.map_or_else(String::new, |at| format!(" · resumes {}", words::until(at, m.clock, now)));
            said = format!("{}{until}", s.said);
            about = about.child(l.small(said.clone()));
            sign(&icons::CLOCK, 20.0, l.c.soft)
        }
    };
    let to = one.to;
    // Two lines can lead to one place. The first of them has its name, so that Back finds it.
    let key = if i > 0 && matches!(to, Corner::Quality | Corner::Folders) { format!("{}-{i}", to.word()) } else { to.word() };
    col().key(key).w_full().child(
        face(l)
            .label(if said.is_empty() { one.name.clone() } else { format!("{}. {said}", one.name) })
            .on_press(move |m: &mut Model, tx: &mut Tx| m.go(Route::Setting(to), tx))
            .child(about)
            .child(mark),
    )
}

/// What is not on that way: who asks, where names come from, and the owner.
fn rest(m: &Model, l: &Theme, all: &[Piece], now: i64) -> El {
    let some = |roles: &[Role]| {
        all.iter()
            .filter(|p| roles.contains(&p.role))
            .map(|p| Line { to: Corner::Connection(p.id), name: p.name.clone(), second: String::new(), problem: p.problem })
            .collect::<Vec<_>>()
    };
    let part = |words: &'static str, list: Vec<Line>, roles: &[(&'static str, Role)]| {
        let mut out = col().key(words).w_full().gap(6.0).child(l.heading(words));
        for (i, one) in list.iter().enumerate() {
            out = out.child(line(m, l, one, i, now));
        }
        for (words, role) in roles {
            if !m.parts_for(*role).is_empty() {
                out = out.child(add(l, words, *role));
            }
        }
        out
    };
    let mut asking = Vec::new();
    if let Some(people) = &m.requesters.value
        && !people.requesters.is_empty()
    {
        asking.push(Line { to: Corner::People, name: "People".into(), second: people::in_short(&people.requesters), problem: None });
    }
    asking.extend(some(&[Role::Requests]));
    let missing_requests = !all.iter().any(|p| p.role == Role::Requests);
    // Nobody chose these, so each says what it is for.
    let mut names: Vec<Line> = all
        .iter()
        .filter(|p| p.role == Role::Catalogue)
        .map(|p| {
            let second = m.part(p.part).map(|part| part.about.clone()).unwrap_or_default();
            Line { to: Corner::Connection(p.id), name: p.name.clone(), second, problem: p.problem }
        })
        .collect();
    // These work without anybody doing anything. A key of one's own is a choice.
    let connected = |part: &str| m.connections.value.iter().flat_map(|c| &c.connections).any(|c| c.part == part);
    names.extend(m.parts_for(Role::Catalogue).into_iter().filter(|p| !connected(&p.id)).map(|p| Line {
        to: Corner::Connect(Role::Catalogue),
        name: p.name.clone(),
        second: p.about.clone(),
        problem: None,
    }));
    let mut telling = some(&[Role::Notifier, Role::Other]);
    if let Some(a) = m.address.value.as_ref().filter(|_| !telling.is_empty()) {
        telling.push(Line { to: Corner::Address, name: "Address".into(), second: address::in_short(a), problem: None });
    }

    let named = m.owner.value.as_ref().map_or_else(String::new, |o| o.name.clone());
    let keys = m.keys.value.as_ref().map_or_else(String::new, |k| match k.keys.len() {
        0 => String::new(),
        n => words::count(n as i64, "key"),
    });
    let version = m.server.value.as_ref().map(|s| format!("arrtery {}", s.version)).unwrap_or_default();
    let newer = m.updates.value.as_ref().and_then(|u| u.newest.as_ref()).map(|n| format!(" · {} available", n.version)).unwrap_or_default();
    let version = version + &newer;
    let backups = m.health.value.as_ref().map(|h| &h.backups);
    let you = vec![
        Line { to: Corner::Tags, name: "Tags".into(), second: "Organise your library".into(), problem: None },
        Line { to: Corner::Password, name: "Password".into(), second: named, problem: None },
        Line { to: Corner::Keys, name: "API keys".into(), second: keys, problem: None },
        Line {
            to: Corner::Backups,
            name: "Backups".into(),
            second: backups.map_or_else(String::new, |b| upkeep::in_short(b, m, now)),
            problem: backups.and_then(|b| b.problem.as_ref()),
        },
        Line { to: Corner::DryRun, name: "Dry run".into(), second: if m.dry_run_on() { "On" } else { "Off" }.into(), problem: None },
        Line { to: Corner::About, name: "About".into(), second: version, problem: None },
    ];
    let people: &[(&str, Role)] = if missing_requests { &[("Connect watchlists", Role::Requests)] } else { &[] };
    let mut parts = vec![part("Requests", asking, people), part("Names and posters", names, &[])];
    if !telling.is_empty() || !m.parts_for(Role::Notifier).is_empty() {
        parts.push(part("Messages", telling, &[("Add a receiver", Role::Notifier)]));
    }
    parts.push(
        part("arrtery", you, &[])
            .child(row().pt(8.0).child(Button::new("sign-out", "Sign out", Loud::Soft).small().go(l, |m: &mut Model| m.sign_out()))),
    );
    if l.wide {
        row()
            .key("rest")
            .w_full()
            .gap(48.0)
            .items_start()
            .children(parts.into_iter().map(|p| col().grow(1.0).flex_basis(0.0).shrink().child(p)).collect::<Vec<_>>())
    } else {
        col().key("rest").w_full().max_w(720.0).gap(36.0).children(parts)
    }
}
