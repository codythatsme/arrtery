//! The first run: seven steps, one decision each. The server remembers how far it got.

use crate::api::Failure;
use crate::api::asks;
use crate::api::types::*;
use crate::form::{self, Doorway, Form, Maybe};
use crate::look::parts::{Button, Field, Loud, back, chip, chips, hair, notice, sign};
use crate::look::{Look, icons, motion, type_};
use crate::model::{Model, Slot, field_key};
use crate::words;
use rune::{Autofill, El, Icon, ScrollSpec, TextEdit, Transition, Tx, col, el, row, text};

pub const LEAST_PASSWORD: usize = 8;

#[derive(Default)]
pub struct Setup {
    /// The step on screen. Going back does not undo anything.
    pub at: Option<Step>,
    pub back: bool,
    pub name: TextEdit,
    pub password: TextEdit,
    pub shown: bool,
    pub tv: Option<String>,
    pub films: Option<String>,
    /// Looking through the server's folders for one of the two.
    pub picking: Option<(Kind, Slot<Browse>)>,
    pub quality: Option<(Choice, Choice)>,
    pub languages: Option<Vec<String>>,
    /// Subtitles is one step with two screens: which languages, then where from.
    pub from_where: bool,
    pub busy: bool,
    pub wrong: Option<Failure>,
}

impl Setup {
    fn deep(&self) -> String {
        match &self.picking {
            Some((kind, slot)) => format!("{kind:?} {}", slot.value.as_ref().map_or("", |b| &b.path)),
            None => String::new(),
        }
    }
}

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
        self.api.send(asks::folders(), |m, reply, _| {
            if let Ok(folders) = reply {
                m.setup.tv = folders.tv.as_ref().map(|f| f.path.clone());
                m.setup.films = folders.films.as_ref().map(|f| f.path.clone());
                m.folders.value = Some(folders);
            }
        });
        self.api.send(asks::connections(), move |m, reply, _| {
            m.connections.value = reply.ok();
            m.setup_known(at);
        });
        self.setup_open(at);
    }

    /// Whether the step's connection exists already is known when both the parts and the connections are here, and
    /// either may come last. Whatever somebody has begun meanwhile stays.
    fn setup_known(&mut self, at: Step) {
        let begun = self.form.is_some() || self.setup.picking.is_some() || self.setup.from_where || self.setup.busy;
        if !begun && self.parts.value.is_some() && self.connections.value.is_some() {
            self.setup_open(self.setup.at.unwrap_or(at));
        }
    }

    /// Shows a step, with its form filled in when it was done before.
    pub fn setup_open(&mut self, step: Step) {
        self.setup.at = Some(step);
        self.setup.busy = false;
        self.setup.wrong = None;
        self.setup.picking = None;
        if self.setup.from_where && step != Step::Subtitles {
            self.setup.from_where = false;
        }
        self.form = None;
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
        format!("{:?} {} {} {form}", self.setup.at, self.setup.from_where, self.setup.deep())
    }

    fn connected(&self, role: Role) -> Option<&Connection> {
        self.connections.value.as_ref()?.connections.iter().find(|c| c.role == role)
    }
    fn part(&self, id: &str) -> Option<&Part> {
        self.parts.value.as_ref()?.parts.iter().find(|p| p.id == id)
    }
    fn parts_for(&self, role: Role) -> Vec<&Part> {
        self.parts.value.iter().flat_map(|p| &p.parts).filter(|p| p.role == role).collect()
    }

    pub fn setup_choose(&mut self, id: &str) {
        self.form = self.part(id).cloned().map(|part| Form::new(part, None));
    }

    pub fn setup_back(&mut self) {
        self.setup.back = true;
        let Some(at) = self.setup.at else { return };
        if self.setup.picking.take().is_some() {
            return;
        }
        if let Some(form) = &mut self.form {
            if form.done.is_none() && form.asks_door() && form.door != Doorway::Shut {
                form.door = Doorway::Shut;
                return;
            }
            if form.done.is_none() && role_of(at).is_some_and(|role| !self.parts_for(role).is_empty()) {
                self.form = None;
                return;
            }
        }
        if self.setup.from_where {
            self.setup.from_where = false;
            self.form = None;
            return;
        }
        // The owner is made once; there is no going back to that.
        if let Some(before) = at.before().filter(|s| *s != Step::Owner) {
            self.setup_open(before);
        }
    }

    /// On to the next step, and tells the server so that a restart comes back here.
    pub fn setup_onward(&mut self) {
        let Some(at) = self.setup.at else { return };
        self.setup.back = false;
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
                    m.setup.wrong = Some(why);
                }
            });
        }
        self.setup_open(next);
    }

    fn setup_make_owner(&mut self, tx: &mut Tx) {
        let s = &mut self.setup;
        if s.busy {
            return;
        }
        let name = s.name.text.trim().to_owned();
        let wrong = if name.is_empty() {
            Some(("name", "What should arrtery call you?".to_owned()))
        } else if s.password.text.chars().count() < LEAST_PASSWORD {
            Some(("password", format!("Make it at least {LEAST_PASSWORD} characters. A short sentence works well.")))
        } else {
            None
        };
        if let Some((field, said)) = wrong {
            s.wrong = Some(Failure::No { code: "short".into(), said, field: Some(field.into()) });
            tx.focus(field_key(field), true);
            return;
        }
        s.busy = true;
        s.wrong = None;
        self.api.send(asks::make_owner(&name, &self.setup.password.text), |m, reply, _| {
            m.setup.busy = false;
            match reply {
                Ok(_) => {
                    m.setup.password = TextEdit::default();
                    if let Some(server) = &mut m.server.value {
                        server.signed_in = true;
                        server.setup = Step::Folders;
                    }
                    m.setup_begin(Step::Folders);
                }
                Err(why) => m.setup.wrong = Some(why),
            }
        });
    }

    pub fn setup_pick(&mut self, kind: Kind, path: Option<String>) {
        self.setup.back = false;
        let was = if kind == Kind::Show { &self.setup.tv } else { &self.setup.films };
        let start = path.or_else(|| was.clone()).unwrap_or_else(|| "/".into());
        if self.setup.picking.as_ref().is_none_or(|(k, _)| *k != kind) {
            self.setup.picking = Some((kind, Slot::default()));
        }
        self.api.send(asks::browse(&start), move |m, reply, _| {
            if let Some((k, slot)) = &mut m.setup.picking
                && *k == kind
            {
                match reply {
                    Ok(browse) => {
                        slot.value = Some(browse);
                        slot.failed = None;
                    }
                    Err(why) => slot.failed = Some(why),
                }
            }
        });
    }

    fn setup_picked(&mut self) {
        let Some((kind, slot)) = self.setup.picking.take() else { return };
        self.setup.back = true;
        let path = slot.value.map(|b| b.path);
        if kind == Kind::Show {
            self.setup.tv = path
        } else {
            self.setup.films = path
        }
        self.setup.wrong = None;
        self.setup_check_folders();
    }

    /// Tells the server the two folders, which answers with what it found in them.
    fn setup_check_folders(&mut self) {
        self.setup.busy = true;
        let ask = asks::set_folders(self.setup.tv.as_deref(), self.setup.films.as_deref());
        self.api.send(ask, |m, reply, _| {
            m.setup.busy = false;
            match reply {
                Ok(folders) => m.folders.value = Some(folders),
                Err(why) => m.setup.wrong = Some(why),
            }
        });
    }

    pub fn setup_quality(&self) -> Option<(Choice, Choice)> {
        self.setup.quality.or_else(|| self.quality.value.as_ref().map(|q| (q.tv, q.films)))
    }

    fn setup_keep_quality(&mut self) {
        let Some((tv, films)) = self.setup_quality() else { return };
        self.setup.busy = true;
        self.api.send(asks::set_quality(tv, films), |m, reply, _| {
            m.setup.busy = false;
            match reply {
                Ok(quality) => {
                    m.quality.value = Some(quality);
                    m.setup_onward();
                }
                Err(why) => m.setup.wrong = Some(why),
            }
        });
    }

    pub fn setup_languages(&self) -> Vec<String> {
        self.setup.languages.clone().or_else(|| self.languages.value.as_ref().map(|l| l.subtitles.clone())).unwrap_or_default()
    }

    pub fn setup_keep_languages(&mut self) {
        let subtitles = self.setup_languages();
        let none = subtitles.is_empty();
        let sound = self.languages.value.as_ref().and_then(|l| l.sound.clone());
        self.setup.busy = true;
        self.api.send(asks::set_languages(&Languages { subtitles, sound }), move |m, reply, _| {
            m.setup.busy = false;
            match reply {
                Ok(languages) => {
                    m.languages.value = Some(languages);
                    m.setup.back = false;
                    if none || m.parts_for(Role::Subtitles).is_empty() {
                        m.setup_onward();
                    } else {
                        m.setup_open(Step::Subtitles);
                        m.setup.from_where = true;
                    }
                }
                Err(why) => m.setup.wrong = Some(why),
            }
        });
    }

    fn setup_finish(&mut self) {
        self.setup.busy = true;
        self.api.send(asks::at_step(Step::Done), |m, reply, tx| {
            m.setup.busy = false;
            match reply {
                Ok(_) => {
                    if let Some(server) = &mut m.server.value {
                        server.setup = Step::Done;
                    }
                    m.setup = Setup::default();
                    m.form = None;
                    m.go(crate::model::Route::Home, tx);
                }
                Err(why) => m.setup.wrong = Some(why),
            }
        });
    }
}

/// One screen of setup: what it asks, what is on it, and the ways on.
struct Page {
    /// Changes when the screen does, so the old one leaves and the new one comes.
    key: String,
    ask: String,
    why: String,
    body: El,
    main: Option<El>,
    skip: Option<El>,
}

pub fn view(m: &Model, l: &Look) -> El {
    let at = m.setup.at.unwrap_or(Step::Owner);
    let page = page(m, l, at);
    let shift = if m.setup.back { -28.0 } else { 28.0 };
    let turn = Transition::asymmetric(Transition::offset(shift, 0.0).combined(Transition::opacity()), Transition::opacity());
    let width = if l.wide { 460.0 } else { l.width - 40.0 };

    let mut words = col().w_full().gap(12.0).child(l.voice(page.ask));
    if !page.why.is_empty() {
        words = words.child(l.soft(page.why));
    }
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
    let scroll = col()
        .key("setup-scroll")
        .w_full()
        .grow(1.0)
        .min_h(0.0)
        .items_center()
        .scroll(ScrollSpec::default())
        .scroll_edge_fade(28.0)
        .child(sheet);

    let mut foot = col().w(width).gap(4.0).pt(12.0).pb(if l.wide { 40.0 } else { 12.0 + l.safe[2] });
    if let Some(wrong) = m.setup.wrong.as_ref().filter(|w| w.field().is_none()) {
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
    let deep = m.setup.picking.is_some() || m.setup.from_where || m.form.as_ref().is_some_and(|f| f.done.is_none());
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
    Button::new("main", words, Loud::Main).full(true).busy(m.setup.busy).go(l, |m: &mut Model| m.setup_onward()).default_button()
}
fn skip(l: &Look, words: &str) -> El {
    Button::new("skip", words, Loud::Plain).full(true).go(l, |m: &mut Model| m.setup_onward())
}

fn page(m: &Model, l: &Look, at: Step) -> Page {
    match at {
        Step::Owner | Step::Other => owner(m, l),
        Step::Folders => match &m.setup.picking {
            Some((kind, slot)) => pick(l, *kind, slot),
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
        Step::Grabber => connection(
            m,
            l,
            Role::Grabber,
            "What does the downloading?",
            "arrtery decides what to get. This is the program that fetches it.",
            "Do this later",
        ),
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
    let wrong = |field: &str| s.wrong.as_ref().filter(|w| w.field() == Some(field)).map(Failure::said);
    let send = |m: &mut Model, tx: &mut Tx| m.setup_make_owner(tx);
    let body = col()
        .w_full()
        .gap(22.0)
        .role("form")
        .label("Make your sign-in")
        .child(Field::new("name", "Your name", &s.name).autofill(Autofill::Username).wrong(wrong("name")).build(
            l,
            |m| Some(&mut m.setup.name),
            |_, tx| tx.focus(field_key("password"), true),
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
        main: Some(Button::new("main", "Start", Loud::Main).full(true).busy(s.busy).go(l, send).default_button()),
        skip: None,
    }
}

fn folders(m: &Model, l: &Look) -> Page {
    let s = &m.setup;
    let found = m.folders.value.as_ref();
    let line = |kind: Kind, words: &'static str, path: &Option<String>, folder: Option<&Folder>| {
        let folder = folder.filter(|f| Some(&f.path) == path.as_ref());
        let mut about = col().grow(1.0).shrink().gap(2.0).child(l.strong(words));
        about = match (path, folder) {
            (None, _) => about.child(l.soft("Not chosen yet")),
            (Some(path), None) => about.child(l.soft(path.clone())),
            (Some(path), Some(f)) => {
                let found = words::count(f.videos as i64, "video");
                let mut facts = vec![match (f.counting, f.videos) {
                    (true, _) => format!("{found} so far"),
                    (false, 0) => "empty so far".to_owned(),
                    (false, _) => found,
                }];
                facts.extend(f.free_bytes.map(|b| format!("{} free", words::space(b))));
                about.child(text(path.clone()).font(type_::BODY).color(l.c.ink).wrap_anywhere()).child(l.small(facts.join(", ")))
            }
        };
        let press = move |m: &mut Model| m.setup_pick(kind, None);
        let action = if path.is_some() { "Change" } else { "Choose" };
        let mut whole = col().key(words).w_full().gap(10.0).py(16.0).child(
            row()
                .w_full()
                .gap(14.0)
                .items_center()
                .child(sign(&icons::FOLDER, 28.0, if path.is_some() { l.c.ink } else { l.c.soft }))
                .child(about)
                .child(
                    Button::new(format!("pick-{words}"), action, Loud::Soft)
                        .small()
                        .label(format!("{action} the folder for {}", words.to_lowercase()))
                        .go(l, press),
                ),
        );
        if let Some(said) = folder.and_then(|f| f.said.as_deref()) {
            whole = whole.child(notice(l, "said", None, said));
        } else if folder.is_some_and(|f| !f.writable) {
            whole = whole.child(notice(
                l,
                "said",
                None,
                "arrtery may look in this folder but not put anything there. Give it permission to write.",
            ));
        }
        whole
    };
    let ready = (s.tv.is_some() || s.films.is_some()) && !s.busy;
    Page {
        key: "folders".into(),
        ask: "Where do your shows and films live?".into(),
        why: "Choose the folders your files are in now, or empty ones to start fresh. arrtery moves nothing that is already there.".into(),
        body: col()
            .w_full()
            .child(hair(l))
            .child(line(Kind::Show, "Shows", &s.tv, found.and_then(|f| f.tv.as_ref())))
            .child(hair(l))
            .child(line(Kind::Film, "Films", &s.films, found.and_then(|f| f.films.as_ref())))
            .child(hair(l)),
        main: Some(
            Button::new("main", "Continue", Loud::Main)
                .full(true)
                .busy(s.busy)
                .off(!ready)
                .go(l, |m: &mut Model| m.setup_onward())
                .default_button(),
        ),
        skip: (s.tv.is_none() != s.films.is_none()).then(|| {
            l.small(if s.tv.is_none() { "No shows? Then leave that one empty." } else { "No films? Then leave that one empty." })
                .w_full()
                .align(rune::Align::Center)
                .py(12.0)
        }),
    }
}

fn pick(l: &Look, kind: Kind, slot: &Slot<Browse>) -> Page {
    let what = if kind == Kind::Show { "shows" } else { "films" };
    let mut list = col().key("list").w_full().role("list").label("Folders");
    let row_of = |key: String, glyph: &'static Icon, words: String, label: String, path: String| {
        col().key(key.clone()).w_full().role("listitem").child(
            row()
                .key("go")
                .role("button")
                .label(label)
                .w_full()
                .h(56.0)
                .gap(14.0)
                .items_center()
                .radius(12.0)
                .hover_fill(l.c.line.alpha(0.6))
                .focusable(true)
                .press_on_return()
                .on_press(move |m: &mut Model| m.setup_pick(kind, Some(path.clone())))
                .child(sign(glyph, 24.0, l.c.soft))
                .child(text(words).font(type_::BODY).color(l.c.ink).truncate().grow(1.0))
                .child(sign(&icons::ONWARD, 18.0, l.c.soft)),
        )
    };
    let mut here = String::new();
    if let Some(browse) = &slot.value {
        here.clone_from(&browse.path);
        if let Some(up) = &browse.up {
            list = list
                .child(row_of("up".into(), &icons::UP, "Up one level".into(), format!("Up one level, to {up}"), up.clone()))
                .child(hair(l));
        }
        for folder in &browse.folders {
            list = list.child(row_of(
                folder.path.clone(),
                &icons::FOLDER,
                folder.name.clone(),
                format!("Open {}", folder.name),
                folder.path.clone(),
            ));
        }
        if browse.folders.is_empty() {
            list = list.child(l.soft("No folders in here.").py(16.0));
        }
    }
    if let Some(failed) = &slot.failed {
        list = list.child(notice(l, "failed", None, &failed.said()));
    }
    Page {
        key: format!("pick-{what}-{here}"),
        ask: format!("Which folder holds your {what}?"),
        why: if here.is_empty() { "These are folders on the computer arrtery runs on.".into() } else { format!("You are in {here}") },
        body: list,
        main: Some(
            Button::new("main", if here.is_empty() { "Use this folder".into() } else { format!("Use {here}") }, Loud::Main)
                .full(true)
                .off(slot.value.is_none() || here == "/")
                .go(l, |m: &mut Model| m.setup_picked()),
        ),
        skip: None,
    }
}

fn connection(m: &Model, l: &Look, role: Role, ask: &str, why: &str, later: &str) -> Page {
    let parts = m.parts_for(role);
    let Some(form) = &m.form else {
        let mut list = col().w_full().child(hair(l));
        if let Some(failed) = &m.parts.failed {
            list = col().w_full().child(notice(l, "failed", None, &failed.said()));
        }
        for part in parts {
            let id = part.id.clone();
            list = list
                .child(
                    row()
                        .key(part.id.clone())
                        .role("button")
                        .w_full()
                        .gap(14.0)
                        .py(18.0)
                        .items_center()
                        .radius(12.0)
                        .hover_fill(l.c.line.alpha(0.6))
                        .focusable(true)
                        .press_on_return()
                        .on_press(move |m: &mut Model| {
                            m.setup.back = false;
                            m.setup_choose(&id);
                        })
                        .child(
                            col()
                                .grow(1.0)
                                .shrink()
                                .gap(2.0)
                                .child(text(part.name.clone()).font(type_::HEADING).color(l.c.ink))
                                .child(l.soft(part.about.clone())),
                        )
                        .child(sign(&icons::ONWARD, 22.0, l.c.soft)),
                )
                .child(hair(l));
        }
        return Page { key: format!("{role:?}"), ask: ask.into(), why: why.into(), body: list, main: None, skip: Some(skip(l, later)) };
    };

    let name = form.part.name.clone();
    let done = form.done.is_some();
    let (ask, why) = if done {
        (format!("Your {name} is connected."), String::new())
    } else if form.asks_door() {
        (format!("Sign in to {name}."), String::new())
    } else {
        // "Your" fits before all of them: a program, an account, or "Newznab site".
        (format!("Connect your {name}."), form.part.about.clone())
    };
    // Once it works, the form has nothing left to ask.
    let body = if done && form.tried.is_none() { col().w_full().child(l.soft("Carry on, or change it.")) } else { form::view(l, form) };
    let main = if done {
        onward(l, m, "Continue")
    } else if form.asks_door() {
        match &form.door {
            Doorway::Open(_) => col(),
            _ => Button::new("main", format!("Sign in with {name}"), Loud::Main)
                .full(true)
                .glyph(&icons::AWAY)
                .busy(form.door == Doorway::Opening)
                .go(l, form::knock),
        }
    } else {
        let words = if form.busy { format!("Asking {name}") } else { "Connect".into() };
        Button::new("main", words, Loud::Main).full(true).busy(form.busy).go(l, form::connect).default_button()
    };
    let other = if done {
        Some(Button::new("change", "Change it", Loud::Plain).full(true).go(l, |m: &mut Model| {
            if let Some(form) = &mut m.form {
                form.done = None;
                form.tried = None;
            }
        }))
    } else if form.asks_door() {
        Some(Button::new("by-hand", "Fill it in by hand instead", Loud::Plain).full(true).go(l, |m: &mut Model| {
            if let Some(form) = &mut m.form {
                form.by_hand = true;
                form.door = Doorway::Shut;
            }
        }))
    } else {
        Some(skip(l, later))
    };
    Page { key: format!("{role:?}-{}", form.part.id), ask, why, body, main: Some(main), skip: other }
}

fn quality(m: &Model, l: &Look) -> Page {
    let mut body = col().w_full().gap(32.0);
    if let (Some((tv, films)), Some(q)) = (m.setup_quality(), m.quality.value.as_ref()) {
        let free = |f: Option<&Folder>| f.and_then(|f| f.free_bytes);
        let folders = m.folders.value.as_ref();
        let (for_tv, for_films) = (free(folders.and_then(|f| f.tv.as_ref())), free(folders.and_then(|f| f.films.as_ref())));
        // The same number twice is one disk, and it can be filled only once.
        let shared = for_tv.filter(|_| for_tv == for_films);
        let own = |free: Option<u64>| free.filter(|_| shared.is_none());
        body = body.child(weigh(l, q, Kind::Show, "Shows", tv, own(for_tv))).child(hair(l)).child(weigh(
            l,
            q,
            Kind::Film,
            "Films",
            films,
            own(for_films),
        ));
        if let (Some(free), Some(a), Some(b)) = (shared, gb_of(q, tv), gb_of(q, films)) {
            body = body.child(hair(l)).child(l.soft(format!(
                "Your disk has room for about {} of shows, or {} of films.",
                hours_in(free, a),
                hours_in(free, b)
            )));
        }
    } else if let Some(failed) = &m.quality.failed {
        body = body.child(notice(l, "failed", None, &failed.said()));
    }
    Page {
        key: "quality".into(),
        ask: "How good should it look?".into(),
        why: "Sharper and bigger copies look better and fill your disk sooner. You can choose differently for one film later.".into(),
        body,
        main: Some(
            Button::new("main", "Continue", Loud::Main)
                .full(true)
                .busy(m.setup.busy)
                .off(m.quality.value.is_none())
                .go(l, |m: &mut Model| m.setup_keep_quality())
                .default_button(),
        ),
        skip: None,
    }
}

fn gb_of(q: &Quality, c: Choice) -> Option<f64> {
    q.choices.iter().find(|x| x.look == c.look && x.size == c.size).map(|x| x.gb_per_hour)
}
fn hours_in(free: u64, gb: f64) -> String {
    let hours = (free as f64 / 1e9 / gb) as i64;
    words::count(if hours > 100 { hours / 10 * 10 } else { hours }, "hour")
}

fn weigh(l: &Look, q: &Quality, kind: Kind, words: &str, now: Choice, free: Option<u64>) -> El {
    let set = move |m: &mut Model, change: &dyn Fn(&mut Choice)| {
        if let Some(mut both) = m.setup_quality() {
            change(if kind == Kind::Show { &mut both.0 } else { &mut both.1 });
            m.setup.quality = Some(both);
        }
    };
    let mut looks: Vec<LookOf> = Vec::new();
    let mut sizes: Vec<Size> = Vec::new();
    for c in &q.choices {
        if !looks.contains(&c.look) {
            looks.push(c.look);
        }
        if !sizes.contains(&c.size) {
            sizes.push(c.size);
        }
    }
    let gb = gb_of(q, now);
    let mut head = row().w_full().items_baseline().justify_between().gap(12.0).child(l.heading(words.to_owned()));
    if let Some(gb) = gb {
        head = head.child(text(words::an_hour(gb)).key("gb").font(type_::STRONG).color(l.c.ink).live_region(rune::LiveRegion::Polite));
    }
    let mut out = col()
        .key(words.to_owned())
        .w_full()
        .gap(14.0)
        .child(head)
        .child(l.small_strong("How sharp").a11y_hidden())
        .child(chips(
            &format!("How sharp, for {}", words.to_lowercase()),
            looks
                .into_iter()
                .map(|look| {
                    chip(l, format!("{look:?}"), words::look(look), look == now.look, move |m: &mut Model| set(m, &|c| c.look = look))
                })
                .collect::<Vec<_>>(),
        ))
        .child(l.small_strong("How big").a11y_hidden())
        .child(chips(
            &format!("How big, for {}", words.to_lowercase()),
            sizes
                .into_iter()
                .map(|size| {
                    chip(l, format!("{size:?}"), words::size(size), size == now.size, move |m: &mut Model| set(m, &|c| c.size = size))
                })
                .collect::<Vec<_>>(),
        ));
    if let (Some(gb), Some(free)) = (gb, free) {
        out = out.child(l.small(format!("Its disk has room for about {}.", hours_in(free, gb))));
    }
    out
}
type LookOf = crate::api::types::Look;

fn languages(m: &Model, l: &Look) -> Page {
    let chosen = m.setup_languages();
    let answers = words::LANGUAGES.iter().map(|(code, name)| {
        let on = chosen.iter().any(|c| c == code);
        chip(l, *code, *name, on, move |m: &mut Model| {
            let mut now = m.setup_languages();
            match now.iter().position(|c| c == code) {
                Some(at) => drop(now.remove(at)),
                None => now.push((*code).to_owned()),
            }
            m.setup.languages = Some(now);
        })
        .role("checkbox")
    });
    let names: Vec<String> = chosen.iter().map(|c| words::language(c)).collect();
    Page {
        key: "languages".into(),
        ask: "Which subtitles do you like to have?".into(),
        why: "arrtery adds them to everything that does not have them yet. Choose as many as you want, or none.".into(),
        body: row().role("group").label("Subtitle languages").w_full().flex_wrap().gap(8.0).children(answers.collect::<Vec<_>>()),
        main: Some(
            Button::new(
                "main",
                if names.is_empty() {
                    "Continue without subtitles".into()
                } else if names.len() > 3 {
                    format!("Continue with {} languages", names.len())
                } else {
                    format!("Continue with {}", words::listed(&names))
                },
                Loud::Main,
            )
            .full(true)
            .busy(m.setup.busy)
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
        m.connected(role)
            .map(|c| if m.part(&c.part).is_some_and(|p| p.name == c.name) { format!("Your {}", c.name) } else { c.name.clone() })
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
    for (role, yes, no) in [
        (Role::MediaServer, "hears about new files at once.", "Nothing tells your media server about new files yet."),
        (Role::Source, "is where arrtery looks.", "arrtery cannot find anything new yet."),
        (Role::Grabber, "does the downloading.", "Nothing can be downloaded yet."),
    ] {
        match connected(role) {
            Some(name) => line(true, format!("{name} {yes}")),
            None => line(false, format!("{no} Go back to connect one.")),
        }
    }
    Page {
        key: "done".into(),
        ask: "That’s everything.".into(),
        why: String::new(),
        body: list,
        main: Some(
            Button::new("main", "Open arrtery", Loud::Main)
                .full(true)
                .busy(m.setup.busy)
                .go(l, |m: &mut Model| m.setup_finish())
                .default_button(),
        ),
        skip: None,
    }
}

/// How the pieces fit together, with the one we are talking about lit. It is the whole idea of arrtery on
/// one line: found, chosen, fetched, filed, subtitled, watched.
fn picture(m: &Model, l: &Look, at: Step) -> El {
    let has = |role| m.connected(role).map(|c| c.name.clone());
    let folders = m.setup.tv.clone().or_else(|| m.setup.films.clone());
    let quality = m.setup.quality.is_some() || at.place() > Step::Quality.place();
    let nodes: [(Step, &'static Icon, &str, &str, Option<String>); 6] = [
        (Step::Source, &icons::FIND, "Find", "on a site you belong to", has(Role::Source)),
        (
            Step::Quality,
            &icons::EYE,
            "Choose",
            "the copy that suits you",
            quality.then(|| {
                m.setup_quality()
                    .map_or(String::new(), |(tv, _)| format!("{} {}", words::look(tv.look), words::size(tv.size).to_lowercase()))
            }),
        ),
        (Step::Grabber, &icons::FETCH, "Download", "with a program for that", has(Role::Grabber)),
        (Step::Folders, &icons::FOLDER, "File", "under the right name", folders),
        (
            Step::Subtitles,
            &icons::WORDS,
            "Add subtitles",
            "in your languages",
            (at == Step::Done)
                .then(|| words::listed(&m.setup_languages().iter().map(|c| words::language(c)).collect::<Vec<_>>()))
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
