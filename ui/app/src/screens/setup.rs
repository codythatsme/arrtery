//! The first run: seven steps, one decision each. The server remembers how far it got.

use super::choices::{self, Draft};
use super::connecting;
use super::page::Page;
use super::settings::looking;
use crate::api::Failure;
use crate::api::asks;
use crate::api::types::*;
use crate::form::{self, Doorway, Form, Maybe};
use crate::look::parts::{Button, Field, Loud, back, notice, sign};
use crate::look::{Look, icons, motion, type_};
use crate::model::{Model, to_field};
use crate::words;
use rune::{Autofill, El, Icon, ScrollSpec, TextEdit, Transition, Tx, col, el, row, text};

pub const LEAST_PASSWORD: usize = 8;

#[derive(Default)]
pub struct Setup {
    /// The step on screen. Going back does not undo anything.
    pub at: Option<Step>,
    pub name: TextEdit,
    pub password: TextEdit,
    pub shown: bool,
    /// Subtitles is one step with two screens: which languages, then where from.
    pub from_where: bool,
    /// And so are the folders for as long as arrtery brings no key of its own: where the films are, then what they are
    /// called.
    pub naming: bool,
    /// They have one, and want another beside it.
    pub another: bool,
    pub past: Past,
}

/// What the browser's Back has to go back through. Each question somebody goes on to is an entry of its own in its
/// history, `#/setup/3`, so that Back does what the arrow at the top does, and does not leave with a form half filled.
#[derive(Debug, Default, PartialEq)]
pub struct Past {
    /// The number in the address.
    pub entry: u32,
    /// How many entries there are of questions that the arrow went back from. The next ones take their place.
    spare: u32,
    /// It was the browser that went back, so there is one entry less already.
    popped: bool,
    /// The question changed because an answer came, and not because anybody went anywhere.
    quiet: bool,
}

/// The number of an entry, from its address. 0: it is none.
pub fn entry(url: &str) -> u32 {
    url.rsplit_once("#/setup/").and_then(|(_, n)| n.parse().ok()).unwrap_or(0)
}

/// Who knows what films are called.
const FILMS: &str = "tmdb";
const THEIR_KEYS: &str = "https://www.themoviedb.org/settings/api";

/// The kind of thing a step connects.
fn role_of(step: Step) -> Option<Role> {
    match step {
        Step::MediaServer => Some(Role::MediaServer),
        Step::Source => Some(Role::Source),
        Step::Grabber => Some(Role::Grabber),
        Step::Subtitles => Some(Role::Subtitles),
        _ => None,
    }
}

impl Model {
    /// Setup carries on where it was. Everything the steps draw from is fetched once.
    pub fn setup_begin(&mut self, at: Step) {
        let turn = self.parts.begin();
        self.api.send(asks::parts(), move |m, reply, _| {
            m.parts.land(turn, reply);
            m.setup_known(at);
        });
        self.load(asks::quality(), |m| &mut m.quality);
        self.load(asks::languages(), |m| &mut m.languages);
        self.load(asks::folders(), |m| &mut m.folders);
        self.api.send(asks::connections(), move |m, reply, _| {
            m.connections.value = reply.ok();
            m.setup_known(at);
        });
        self.setup_open(at);
    }

    /// Whether the step's connection exists already is known when both the parts and the connections are here, and
    /// either may come last. Whatever somebody has begun meanwhile stays.
    fn setup_known(&mut self, at: Step) {
        let begun = self.form.is_some() || self.draft.picking.is_some() || self.setup.from_where || self.draft.busy;
        if !begun && self.parts.value.is_some() && self.connections.value.is_some() {
            let here = self.setup_place();
            self.setup_open(self.setup.at.unwrap_or(at));
            self.setup.past.quiet |= self.setup_place() != here;
        }
    }

    /// Shows a step, with its form filled in when it was done before.
    pub fn setup_open(&mut self, step: Step) {
        self.setup.at = Some(step);
        self.draft.busy = false;
        self.draft.wrong = None;
        self.draft.picking = None;
        if self.setup.from_where && step != Step::Subtitles {
            self.setup.from_where = false;
        }
        self.setup.naming = false;
        self.setup.another = false;
        self.form = None;
        if step == Step::Done {
            // Whether the folders are the right way round can be told by now, more often than not.
            self.load(asks::recognition(), |m| &mut m.recognition);
        }
        if let Some(was) = role_of(step).and_then(|role| self.connected(role)).cloned()
            && let Some(part) = self.part(&was.part).cloned()
        {
            let mut form = Form::new(part, Some(&was));
            form.done = Some(was);
            self.form = Some(form);
        }
    }

    /// Another one for every question that is asked.
    pub fn setup_place(&self) -> String {
        let form = self.form.as_ref().map_or(String::new(), |f| format!("{} {} {}", f.part.id, f.done.is_some(), f.asks_door()));
        let Setup { at, from_where, naming, another, .. } = &self.setup;
        format!("{at:?} {from_where} {naming} {another} {} {form}", self.draft.deep())
    }

    /// Another question is on screen: the browser hears of it.
    pub(crate) fn setup_turned(&mut self, tx: &mut Tx) {
        let past = &mut self.setup.past;
        if std::mem::take(&mut past.quiet) {
            return;
        }
        if self.draft.back {
            if !std::mem::take(&mut past.popped) {
                past.spare += 1;
            }
        } else if past.spare > 0 {
            past.spare -= 1;
        } else {
            past.entry += 1;
            let _ = tx.push_url(&format!("#/setup/{}", past.entry));
        }
    }
    /// Somebody went back or forward in the browser.
    pub fn setup_travelled(&mut self, url: &str) {
        let to = entry(url);
        let back = to < self.setup.past.entry;
        self.setup.past.entry = to;
        if !back {
            // What they went back from is not kept, so there is nothing to go forward to.
            self.setup.past.spare += 1;
            return;
        }
        let here = self.setup_place();
        self.setup_back();
        self.setup.past.popped = self.setup_place() != here;
    }

    /// The connection films are looked up with, when it still waits for a key of the owner's.
    pub(crate) fn films_need_a_key(&self) -> Option<&Connection> {
        let part = self.parts.value.as_ref()?.parts.iter().find(|p| p.id == FILMS && p.settings.iter().any(|s| s.needed))?;
        self.connections.value.as_ref()?.connections.iter().find(|c| c.part == part.id && c.settings.is_empty())
    }

    pub(crate) fn connected(&self, role: Role) -> Option<&Connection> {
        self.connections.value.as_ref()?.connections.iter().find(|c| c.role == role)
    }
    pub(crate) fn part(&self, id: &str) -> Option<&Part> {
        self.parts.value.as_ref()?.parts.iter().find(|p| p.id == id)
    }
    pub(crate) fn parts_for(&self, role: Role) -> Vec<&Part> {
        // One without anything to fill in works by itself.
        let asks = |p: &&Part| p.role == role && p.not_yet.is_none() && (p.sign_in || !p.settings.is_empty());
        self.parts.value.iter().flat_map(|p| &p.parts).filter(asks).collect()
    }

    pub fn setup_back(&mut self) {
        self.draft.back = true;
        let Some(at) = self.setup.at else { return };
        if self.draft.picking.take().is_some() {
            return;
        }
        if let Some(form) = &mut self.form {
            if form.asks.take().is_some() {
                return;
            }
            if form.done.is_none() && form.asks_door() && form.door != Doorway::Shut {
                form.door = Doorway::Shut;
                return;
            }
            if self.setup.another && form.done.is_some() {
                // The one they have just added. The first one is behind it.
                self.setup_open(at);
                return;
            }
            if form.done.is_none() && !self.setup.naming && role_of(at).is_some_and(|role| !self.parts_for(role).is_empty()) {
                self.form = None;
                return;
            }
        }
        if self.setup.another {
            self.setup_open(at);
            return;
        }
        if self.setup.from_where || self.setup.naming {
            self.setup.from_where = false;
            self.setup.naming = false;
            self.form = None;
            return;
        }
        // The owner is made once; there is no going back to that.
        if let Some(before) = at.before().filter(|s| *s != Step::Owner) {
            self.setup_open(before);
        }
    }

    /// One more of what this step connects.
    fn setup_another(&mut self) {
        self.draft.back = false;
        self.setup.another = true;
        self.form = None;
    }

    /// On to the next step, and tells the server so that a restart comes back here.
    pub fn setup_onward(&mut self) {
        let Some(at) = self.setup.at else { return };
        self.draft.back = false;
        if at == Step::Folders
            && !self.setup.naming
            && self.folder(Kind::Film).is_some()
            && let Some(was) = self.films_need_a_key().cloned()
            && let Some(part) = self.part(FILMS).cloned()
        {
            self.setup.naming = true;
            self.form = Some(Form::new(part, Some(&was)));
            return;
        }
        let next = at.next();
        let furthest = self.server.value.as_ref().map_or(next, |s| if s.setup.place() > next.place() { s.setup } else { next });
        if let Some(server) = &mut self.server.value
            && next != Step::Done
        {
            server.setup = furthest;
        }
        // The last page says so to the server itself, when somebody has read it.
        if next != Step::Done {
            self.api.send(asks::at_step(furthest), |m, reply, _| {
                if let Err(why) = reply {
                    m.draft.wrong = Some(why);
                }
            });
        }
        self.setup_open(next);
    }

    fn setup_make_owner(&mut self, tx: &mut Tx) {
        if self.draft.busy {
            return;
        }
        let name = self.setup.name.text.trim().to_owned();
        let wrong = if name.is_empty() {
            Some(("name", "What should arrtery call you?".to_owned()))
        } else {
            too_short(&self.setup.password.text).map(|said| ("password", said))
        };
        if let Some((field, said)) = wrong {
            self.draft.wrong = Some(Failure::No { code: "short".into(), said, field: Some(field.into()) });
            to_field(field, tx);
            return;
        }
        self.draft.busy = true;
        self.draft.wrong = None;
        self.api.send(asks::make_owner(&name, &self.setup.password.text), |m, reply, tx| {
            m.draft.busy = false;
            match reply {
                Ok(_) => {
                    m.setup.password = TextEdit::default();
                    m.api.listen_now();
                    if let Some(server) = &mut m.server.value {
                        server.signed_in = true;
                        server.setup = Step::Folders;
                    }
                    m.setup_begin(Step::Folders);
                }
                // Somebody else was quicker, or this page was open for long. Then this is where one signs in.
                Err(Failure::No { code, said, .. }) if code == "taken" => {
                    m.sign_in.name = std::mem::take(&mut m.setup.name);
                    m.setup.password = TextEdit::default();
                    m.sign_in.wrong = Some(Failure::No { code, said, field: None });
                    m.ask_server();
                }
                Err(why) => {
                    if let Some(field) = why.field() {
                        to_field(field, tx);
                    }
                    m.draft.wrong = Some(why);
                }
            }
        });
    }

    pub fn setup_keep_languages(&mut self) {
        let sound = self.languages.value.as_ref().and_then(|l| l.sound.clone());
        self.keep_languages(sound, |m, _| {
            m.draft.back = false;
            if m.chosen_languages().is_empty() || m.parts_for(Role::Subtitles).is_empty() {
                m.setup_onward();
            } else {
                m.setup_open(Step::Subtitles);
                m.setup.from_where = true;
            }
        });
    }

    fn setup_finish(&mut self) {
        self.draft.busy = true;
        self.api.send(asks::at_step(Step::Done), |m, reply, tx| {
            m.draft.busy = false;
            match reply {
                Ok(_) => {
                    if let Some(server) = &mut m.server.value {
                        server.setup = Step::Done;
                    }
                    m.setup = Setup::default();
                    m.draft = Draft::default();
                    m.form = None;
                    let _ = tx.replace_url(&crate::model::Route::Home.url());
                    m.go(crate::model::Route::Home, tx);
                }
                Err(why) => m.draft.wrong = Some(why),
            }
        });
    }
}

/// What is wrong with a new password, if anything.
pub fn too_short(password: &str) -> Option<String> {
    (password.chars().count() < LEAST_PASSWORD)
        .then(|| format!("Make it at least {LEAST_PASSWORD} characters. A short sentence works well."))
}

pub fn view(m: &Model, l: &Look) -> El {
    let at = m.setup.at.unwrap_or(Step::Owner);
    let page = page(m, l, at);
    let shift = if m.draft.back { -28.0 } else { 28.0 };
    let turn = Transition::asymmetric(Transition::offset(shift, 0.0).combined(Transition::opacity()), Transition::opacity());
    let width = if l.wide { 460.0 } else { l.width - 40.0 };

    let mut words = col().w_full().gap(12.0).child(l.voice(page.ask));
    if !page.why.is_empty() {
        words = words.child(l.soft(page.why));
    }
    // One for each question, so that the next one begins at its first words and not as far down as the last one was read.
    let scroller = format!("setup-scroll-{}", page.key);
    let sheet = col()
        .key(page.key)
        .w(width)
        .gap(28.0)
        .pt(if l.wide { 44.0 } else { 20.0 })
        .pb(32.0)
        .child(words)
        .child(page.body)
        .transition(turn)
        .motion(motion::MOVE);
    let scroll =
        col().key(scroller).w_full().grow(1.0).min_h(0.0).items_center().scroll(ScrollSpec::default()).scroll_edge_fade(28.0).child(sheet);

    let mut foot = col().w(width).gap(4.0).pt(12.0).pb(if l.wide { 40.0 } else { 12.0 + l.safe[2] });
    if let Some(wrong) = m.draft.wrong.as_ref().filter(|w| w.field().is_none()) {
        foot = foot.child(notice(l, "wrong", None, &wrong.said())).child(el().h(8.0));
    }
    foot = foot.child_if(page.main).child_if(page.skip);

    let pane = col()
        .h_full()
        .grow(1.0)
        .min_w(0.0)
        .items_center()
        .child(head(m, l, at, width))
        .child(scroll)
        .child(col().w_full().items_center().child(foot));
    let page = row().w_full().h_full().fill(l.c.bg).pt(l.safe[0]).role("main").child(pane);
    if l.wide { page.child(picture(m, l, at)) } else { page }
}

/// Back, and how far along we are.
fn head(m: &Model, l: &Look, at: Step, width: f32) -> El {
    let deep = m.draft.picking.is_some() || m.setup.from_where || m.setup.naming || m.form.as_ref().is_some_and(|f| f.done.is_none());
    let can_go_back = at != Step::Owner && (deep || at != Step::Folders);
    let place = at.place().min(Step::ALL.len());
    let mut bar = row()
        .key("steps")
        .role("progressbar")
        .label(format!("Step {} of {}", (place + 1).min(7), 7))
        .range_value(place as f64, 0.0, 7.0)
        .grow(1.0)
        .gap(5.0)
        .items_center();
    for i in 0..Step::ALL.len() {
        let colour = if i < place {
            l.c.ink
        } else if i == place {
            l.c.pulse
        } else {
            l.c.line
        };
        bar = bar.child(el().key(format!("s{i}")).grow(1.0).h(4.0).radius(2.0).fill(colour).motion(motion::MOVE));
    }
    let way: El = if can_go_back {
        back(l, "Back", |m: &mut Model| m.setup_back())
    } else {
        el().size(48.0, 48.0).items_center().child(sign(&icons::MARK, 32.0, l.c.ink))
    };
    row()
        .w(width)
        .h(64.0)
        .gap(12.0)
        .items_center()
        .child(way)
        .child(bar)
        .child(l.small(if at == Step::Done { "Done".to_owned() } else { format!("{} of 7", place + 1) }).w_fit().nowrap())
}

fn onward(l: &Look, m: &Model, words: &str) -> El {
    Button::new("main", words, Loud::Main).full(true).busy(m.draft.busy).go(l, |m: &mut Model| m.setup_onward()).default_button()
}
fn skip(l: &Look, words: &str) -> El {
    Button::new("skip", words, Loud::Plain).full(true).go(l, |m: &mut Model| m.setup_onward())
}

fn page(m: &Model, l: &Look, at: Step) -> Page {
    match at {
        Step::Owner | Step::Other => owner(m, l),
        Step::Folders => match &m.draft.picking {
            Some((kind, slot)) => choices::pick(m, l, *kind, slot),
            None if m.setup.naming => naming(m, l),
            None => folders(m, l),
        },
        Step::MediaServer => connection(
            m,
            l,
            Role::MediaServer,
            "What do you watch with?",
            "arrtery tells it about new files, and learns what has been watched.",
            "I don’t have one yet",
        ),
        Step::Source => connection(
            m,
            l,
            Role::Source,
            "Where should arrtery look?",
            "It searches a site you have an account with. Without one it can look after what you have, but not find anything new.",
            "Do this later",
        ),
        Step::Grabber => connection(m, l, Role::Grabber, "What does the downloading?", connecting::who_fetches(m), "Do this later"),
        Step::Quality => quality(m, l),
        Step::Subtitles if m.setup.from_where => {
            connection(m, l, Role::Subtitles, "Where do subtitles come from?", "Only for what has none inside already.", "Do this later")
        }
        Step::Subtitles => languages(m, l),
        Step::Done => done(m, l),
    }
}

fn owner(m: &Model, l: &Look) -> Page {
    let s = &m.setup;
    let wrong = |field: &str| m.draft.wrong.as_ref().filter(|w| w.field() == Some(field)).map(Failure::said);
    let send = |m: &mut Model, tx: &mut Tx| m.setup_make_owner(tx);
    let body = col()
        .w_full()
        .gap(22.0)
        .role("form")
        .label("Make your sign-in")
        .child(Field::new("name", "Your name", &s.name).autofill(Autofill::Username).wrong(wrong("name")).build(
            l,
            |m| Some(&mut m.setup.name),
            |_, tx| to_field("password", tx),
            None,
        ))
        .child(
            Field::new("password", "A password", &s.password)
                .secret(s.shown)
                .autofill(Autofill::NewPassword)
                .help("At least 8 characters. A short sentence is easy to remember.")
                .wrong(wrong("password"))
                .build(l, |m| Some(&mut m.setup.password), send, Some(|m| m.setup.shown = !m.setup.shown)),
        );
    Page {
        key: "owner".into(),
        ask: "Welcome. Let’s make this yours.".into(),
        why: "Only you sign in here. It takes about five minutes, and you can stop at any point.".into(),
        body,
        main: Some(Button::new("main", "Start", Loud::Main).full(true).busy(m.draft.busy).go(l, send).default_button()),
        skip: None,
    }
}

fn folders(m: &Model, l: &Look) -> Page {
    let found = m.folders.value.as_ref();
    let (tv, films) = (found.is_some_and(|f| f.tv.is_some()), found.is_some_and(|f| f.films.is_some()));
    Page {
        key: "folders".into(),
        ask: "Where do your shows and films live?".into(),
        why: "Choose the folders your files are in now, or empty ones to start fresh. arrtery moves nothing that is already there.".into(),
        // It comes first, because it has to be said before anything is chosen.
        body: col().w_full().gap(20.0).child(looking::first(m, l)).child(choices::folders(m, l)),
        main: Some(
            Button::new("main", "Continue", Loud::Main)
                .full(true)
                .busy(m.draft.busy)
                .off(!tv && !films)
                .go(l, |m: &mut Model| m.setup_onward())
                .default_button(),
        ),
        skip: (tv != films).then(|| {
            l.small(if films { "No shows? Then leave that one empty." } else { "No films? Then leave that one empty." })
                .w_full()
                .align(rune::Align::Center)
                .py(12.0)
        }),
    }
}

/// What films are called. Nobody would guess that this needs a key, or miss it before the library stays without names.
fn naming(m: &Model, l: &Look) -> Page {
    let Some(form) = &m.form else { return folders(m, l) };
    let page = connecting::page(l, form, onward(l, m, "Continue"), Some(skip(l, "Do this later")));
    if form.done.is_some() {
        return page;
    }
    let get = Button::new("get-key", "Get a key at themoviedb.org", Loud::Soft).small().glyph(&icons::AWAY).go(
        l,
        |_: &mut Model, tx: &mut Tx| {
            let _ = tx.open_url(THEIR_KEYS);
        },
    );
    Page {
        key: "naming".into(),
        ask: "What are your films called?".into(),
        why: "arrtery looks up names, dates and posters at TMDB, and needs a key of yours for that. Shows work without one.".into(),
        body: col().w_full().gap(20.0).child(row().child(get)).child(page.body),
        ..page
    }
}

fn connection(m: &Model, l: &Look, role: Role, ask: &str, why: &str, later: &str) -> Page {
    match &m.form {
        Some(form) => {
            let page = connecting::page(l, form, onward(l, m, "Continue"), Some(skip(l, later)));
            // Usenet and torrents go together, and nobody would guess that there is room for both.
            if form.done.is_none() || !matches!(role, Role::Source | Role::Grabber) {
                return page;
            }
            let words = if role == Role::Source { "Add another site" } else { "Add another program" };
            let another = Button::new("another", words, Loud::Plain).full(true).go(l, |m: &mut Model| m.setup_another());
            // A second account fills the gaps of the first.
            let more = (form.part.id == connecting::OWN)
                .then(|| Button::new("add-one", "Add another news server", Loud::Plain).full(true).go(l, form::add_one));
            Page { skip: Some(col().w_full().gap(4.0).child_if(more).child(another).child_if(page.skip)), ..page }
        }
        None => Page {
            key: format!("{role:?}"),
            ask: ask.into(),
            why: why.into(),
            body: connecting::list(m, l, role),
            main: None,
            skip: Some(skip(l, if m.setup.another { "That is all of them" } else { later })),
        },
    }
}

fn quality(m: &Model, l: &Look) -> Page {
    Page {
        key: "quality".into(),
        ask: "How good should it look?".into(),
        why: "Sharper and bigger copies look better and fill your disk sooner. You can choose differently for one film later.".into(),
        body: choices::quality(m, l),
        main: Some(
            Button::new("main", "Continue", Loud::Main)
                .full(true)
                .busy(m.draft.busy)
                .off(m.quality.value.is_none())
                .go(l, |m: &mut Model| m.keep_quality(|m, _| m.setup_onward()))
                .default_button(),
        ),
        skip: None,
    }
}

fn languages(m: &Model, l: &Look) -> Page {
    Page {
        key: "languages".into(),
        ask: "Which subtitles do you like to have?".into(),
        why: "arrtery adds them to everything that does not have them yet. Choose as many as you want, or none.".into(),
        body: choices::languages(m, l),
        main: Some(
            Button::new("main", choices::with_languages(m, "Continue"), Loud::Main)
                .full(true)
                .busy(m.draft.busy)
                .go(l, |m: &mut Model| m.setup_keep_languages())
                .default_button(),
        ),
        skip: None,
    }
}

fn done(m: &Model, l: &Look) -> Page {
    let videos: u64 = m.folders.value.iter().flat_map(|f| [&f.tv, &f.films]).flatten().map(|f| f.videos).sum();
    // One that nobody gave a name is called by its kind, which takes a "your": "Your Newznab site".
    let connected = |role| {
        let all = m.connections.value.iter().flat_map(|c| &c.connections).filter(|c| c.role == role);
        let names: Vec<String> = all
            .map(|c| match m.part(&c.part) {
                Some(p) if p.name == c.name && p.id == connecting::OWN => "arrtery itself".into(),
                Some(p) if p.name == c.name => format!("Your {}", c.name),
                _ => c.name.clone(),
            })
            .collect();
        (!names.is_empty()).then_some(names)
    };
    let mut list = col().w_full().gap(14.0);
    let mut line = |good: bool, words: String| {
        let (glyph, colour) = if good { (&icons::CHECK, l.c.ink) } else { (&icons::CLOCK, l.c.soft) };
        let words = if good { l.body(words) } else { l.soft(words) };
        list = std::mem::replace(&mut list, col())
            .child(row().w_full().gap(12.0).child(sign(glyph, 24.0, colour)).child(words.grow(1.0).shrink()));
    };
    line(
        true,
        if videos > 0 {
            format!("{} found. arrtery is working out what they are.", words::count(videos as i64, "video"))
        } else {
            "Your folders are ready, and empty.".into()
        },
    );
    if m.films_need_a_key().is_some() && m.folder(Kind::Film).is_some() {
        line(false, "Your films stay without names until you give arrtery a key for TMDB. Go back to the folders to do that.".into());
    }
    for (role, one, several, no) in [
        (
            Role::MediaServer,
            "hears about new files at once.",
            "hear about new files at once.",
            "Nothing tells your media server about new files yet.",
        ),
        (Role::Source, "is where arrtery looks.", "are where arrtery looks.", "arrtery cannot find anything new yet."),
        (Role::Grabber, "does the downloading.", "do the downloading.", "Nothing can be downloaded yet."),
    ] {
        match connected(role) {
            Some(names) => line(true, format!("{} {}", words::listed(&names), if names.len() == 1 { one } else { several })),
            None => line(false, format!("{no} Go back to connect one.")),
        }
    }
    if let (Some(c), Some(read)) = (m.connected(Role::Subtitles), Some(m.chosen_languages()).filter(|l| !l.is_empty())) {
        let read: Vec<String> = read.iter().map(|c| words::language(c)).collect();
        line(true, format!("Subtitles in {} come from {}.", words::listed(&read), c.name));
    }
    if !m.chosen_languages().is_empty() && m.connected(Role::Subtitles).is_none() {
        // One that nobody can use yet is not a thing to go back for.
        let not_yet = m.parts.value.iter().flat_map(|p| &p.parts).filter(|p| p.role == Role::Subtitles).find_map(|p| p.not_yet.clone());
        let usable = !m.parts_for(Role::Subtitles).is_empty();
        line(
            false,
            match not_yet.filter(|_| !usable) {
                Some(why) => format!("Subtitles are not looked for yet. {}", why.trim_start_matches("Not yet: ")),
                None => "Nothing looks for subtitles yet. Go back to connect something.".into(),
            },
        );
    }
    if m.only_looks() {
        line(
            true,
            "arrtery only looks for now, and changes nothing. It says what it would do, and Settings has the switch for that.".into(),
        );
    }
    Page {
        key: "done".into(),
        ask: if m.films_need_a_key().is_some() && m.folder(Kind::Film).is_some() {
            "Almost everything.".into()
        } else {
            "That’s everything.".into()
        },
        why: String::new(),
        body: col()
            .w_full()
            .gap(28.0)
            .child_if(choices::odd(m, l))
            .child(list)
            .child(l.small("Settings has a place for more sites and programs, for messages, and for people who ask for things.")),
        main: Some(
            Button::new("main", "Open arrtery", Loud::Main)
                .full(true)
                .busy(m.draft.busy)
                .go(l, |m: &mut Model| m.setup_finish())
                .default_button(),
        ),
        skip: None,
    }
}

/// How the pieces fit together, with the one we are talking about lit. It is the whole idea of arrtery on
/// one line: found, chosen, fetched, filed, subtitled, watched.
fn picture(m: &Model, l: &Look, at: Step) -> El {
    let has = |role| m.connected(role).map(|c| connecting::called(&c.part, &c.name));
    let folders = m.folders.value.as_ref().and_then(|f| f.tv.as_ref().or(f.films.as_ref())).map(|f| f.path.clone());
    let ours = m.parts_for(Role::Grabber).iter().any(|p| p.id == connecting::OWN);
    let quality = m.draft.quality.is_some() || at.place() > Step::Quality.place();
    let nodes: [(Step, &'static Icon, &str, &str, Option<String>); 6] = [
        (Step::Source, &icons::FIND, "Find", "on a site you belong to", has(Role::Source)),
        (
            Step::Quality,
            &icons::EYE,
            "Choose",
            "the copy that suits you",
            quality.then(|| {
                m.chosen_quality()
                    .map_or(String::new(), |(tv, _)| format!("{} {}", words::look(tv.look), words::size(tv.size).to_lowercase()))
            }),
        ),
        (
            Step::Grabber,
            &icons::FETCH,
            "Download",
            if ours { "by itself, or with a program" } else { "with a program for that" },
            has(Role::Grabber),
        ),
        (Step::Folders, &icons::FOLDER, "File", "under the right name", folders),
        (
            Step::Subtitles,
            &icons::WORDS,
            "Add subtitles",
            "in your languages",
            (at == Step::Done)
                .then(|| words::listed(&m.chosen_languages().iter().map(|c| words::language(c)).collect::<Vec<_>>()))
                .filter(|s| !s.is_empty()),
        ),
        (Step::MediaServer, &icons::SCREEN, "Watch", "in the app you know", has(Role::MediaServer)),
    ];
    let mut list = col().role("list").label("How arrtery works").gap(0.0);
    for (i, (step, glyph, what, how, with)) in nodes.into_iter().enumerate() {
        let (now, set) = (step == at, with.is_some());
        let (fill, ink, edge) = if now {
            (l.c.pulse, if l.dark { l.c.bg } else { l.c.raised }, l.c.pulse)
        } else if set {
            (l.c.ink, l.c.bg, l.c.ink)
        } else {
            (l.c.raised, l.c.soft, l.c.line)
        };
        if i > 0 {
            list =
                list.child(
                    row().w(52.0).h(34.0).justify_center().a11y_hidden().child(
                        el().key(format!("line{i}")).w(2.0).h_full().fill(if now { l.c.pulse } else { l.c.line }).motion(motion::MOVE),
                    ),
                );
        }
        let second = with.unwrap_or_else(|| how.to_owned());
        list = list.child(
            row()
                .key(format!("node{i}"))
                .role("listitem")
                .label(format!("{what}: {second}"))
                .gap(18.0)
                .items_center()
                .child(
                    el().key("dot")
                        .size(52.0, 52.0)
                        .radius(26.0)
                        .center()
                        .fill(fill)
                        .border(1.0, edge)
                        .motion(motion::MOVE)
                        .child(sign(glyph, 24.0, ink)),
                )
                .child(
                    col()
                        .gap(1.0)
                        .w(230.0)
                        .child(text(what).font(type_::STRONG).color(if now || set { l.c.ink } else { l.c.soft }))
                        .child(text(second).font(type_::SMALL).color(l.c.soft).truncate_middle()),
                ),
        );
    }
    col().key("picture").w_frac(0.42).h_full().fill(l.c.raised).center().child(list)
}
