//! Connecting something: a form drawn from the part's own settings, tried before it is kept.

use crate::api::Failure;
use crate::api::asks::{self, NewConnection};
use crate::api::types::*;
use crate::look::parts::{Button, Field, Loud, answer, answers, chip, chips, hair, notice, sign};
use crate::look::{Look, icons, type_};
use crate::model::{Model, show_field, to_field};
use crate::words;
use rune::{El, TextEdit, Tx, col, row, text};
use std::collections::{BTreeMap, BTreeSet};

/// Signing in at somebody else's page, for parts that offer it.
#[derive(Clone, Debug, Default, PartialEq)]
pub enum Doorway {
    #[default]
    Shut,
    Opening,
    /// The other page is open and we wait for them to come back through.
    Open(Door),
    Through,
}

pub struct Form {
    pub part: Part,
    /// The connection being changed, or none for a new one.
    pub id: Option<u64>,
    /// What they call it. Empty: what it calls itself.
    pub name: TextEdit,
    pub text: BTreeMap<String, TextEdit>,
    pub switch: BTreeMap<String, bool>,
    pub choice: BTreeMap<String, String>,
    /// Secrets the server has already. Left empty, they stay as they were.
    pub kept: BTreeSet<String>,
    /// What arrtery found out by itself, for fields that are empty.
    pub found: BTreeMap<String, String>,
    pub ticket: Option<String>,
    /// What they earned there and have to pick from, such as which of their servers.
    pub picks: Vec<Earned>,
    pub door: Doorway,
    /// They would rather fill it in than sign in elsewhere.
    pub by_hand: bool,
    pub shown: bool,
    /// The settings nobody has to touch are unfolded.
    pub more: bool,
    /// Of several things in one connection the one that is unfolded, from 1. 0: none.
    pub open: usize,
    pub busy: bool,
    pub tried: Option<Tried>,
    pub failed: Option<Failure>,
    /// It works, and it is saved.
    pub done: Option<Connection>,
    /// There is much on the list already, and only they can say what counts of it.
    pub asks: Option<OnList>,
    /// And what they said.
    pub begin: Option<String>,
    /// Much would begin to come in as soon as this is connected, in words. They have not said yet that it may.
    pub waits: Option<String>,
    /// So many titles were on the list before, and are left alone.
    passed: u64,
    /// What it said when it was opened.
    was: NewConnection,
}

impl Form {
    pub fn new(part: Part, was: Option<&Connection>) -> Form {
        let mut form = Form {
            id: was.map(|c| c.id),
            name: was.map(|c| TextEdit::new(c.name.clone())).unwrap_or_default(),
            text: BTreeMap::new(),
            switch: BTreeMap::new(),
            choice: BTreeMap::new(),
            kept: BTreeSet::new(),
            found: BTreeMap::new(),
            ticket: None,
            picks: Vec::new(),
            door: Doorway::Shut,
            by_hand: was.is_some(),
            shown: false,
            // Folding everything away would leave a page with nothing on it.
            more: !part.settings.iter().any(|s| s.needed),
            open: 1,
            busy: false,
            tried: None,
            failed: None,
            done: None,
            asks: None,
            waits: None,
            passed: was.and_then(|c| c.list.as_ref()).map_or(0, |l| l.passed),
            begin: was.and_then(|c| c.list.as_ref()).map(|l| match l.begin.as_str() {
                "usual" if l.passed > 0 => "new".into(),
                "usual" => "all".into(),
                said => said.into(),
            }),
            was: NewConnection::default(),
            part,
        };
        form.lay_out(1);
        if let Some(was) = was {
            // One more for as long as there is anything in it.
            for n in 2.. {
                if !form.part.settings.iter().any(|s| s.each && was.settings.contains_key(&nth(&s.key, n))) {
                    break;
                }
                form.lay_out(n);
                form.open = 0;
            }
            form.fill(&was.settings);
            form.learn(was);
        }
        form.was = form.connection();
        form
    }
    /// What arrtery found out about it, and whether something is wrong that a setting may mend which nobody has to touch: then all of them
    /// are there to be seen. True: that is something new.
    pub fn learn(&mut self, was: &Connection) -> bool {
        let astray = was.role == Role::MediaServer && was.snag.as_ref().is_some_and(|s| s.cause == Cause::Setup);
        let news = self.found != was.found || (astray && !self.more);
        self.more |= astray || !was.found.is_empty();
        self.found.clone_from(&was.found);
        news
    }
    /// Empty fields for the `n`th of several, and for the first one all that is asked once as well.
    fn lay_out(&mut self, n: usize) {
        for setting in self.part.settings.iter().filter(|s| n == 1 || s.each) {
            let key = nth(&setting.key, n);
            match setting.input {
                Input::Switch => drop(self.switch.insert(key, false)),
                Input::Choice => drop(self.choice.insert(key, setting.of.first().cloned().unwrap_or_default())),
                _ => drop(self.text.insert(key, TextEdit::default())),
            }
        }
    }
    /// How many of them there are. 1 for whatever cannot have several.
    pub fn count(&self) -> usize {
        let Some(first) = self.part.settings.iter().find(|s| s.each && s.needed) else { return 1 };
        (2..).find(|n| !self.text.contains_key(&nth(&first.key, *n))).unwrap_or(2) - 1
    }
    /// Every field there is: its key, what it is, and which of several it belongs to.
    fn fields(&self) -> Vec<(String, &Setting, usize)> {
        let each = |n: usize| self.part.settings.iter().filter(move |s| n == 1 || s.each).map(move |s| (nth(&s.key, n), s, n));
        (1..=self.count()).flat_map(each).collect()
    }
    /// One more of them, still empty.
    pub fn add_one(&mut self) {
        let n = self.count() + 1;
        self.lay_out(n);
        self.open = n;
        self.tried = None;
        self.failed = None;
        self.done = None;
    }
    /// These two change places, with all that was typed and what the server has of each.
    fn swap(&mut self, a: usize, b: usize) {
        let keys: Vec<(String, String)> = self.part.settings.iter().filter(|s| s.each).map(|s| (nth(&s.key, a), nth(&s.key, b))).collect();
        for (x, y) in keys {
            trade(&mut self.text, &x, &y);
            trade(&mut self.switch, &x, &y);
            trade(&mut self.choice, &x, &y);
            let (had, has) = (self.kept.remove(&x), self.kept.remove(&y));
            self.kept.extend(had.then(|| y.clone()));
            self.kept.extend(has.then_some(x));
        }
        self.open = if self.open == a {
            b
        } else if self.open == b {
            a
        } else {
            self.open
        };
    }
    fn drop_one(&mut self, n: usize) {
        let last = self.count();
        for i in n..last {
            self.swap(i, i + 1);
        }
        for key in self.part.settings.iter().filter(|s| s.each).map(|s| nth(&s.key, last)).collect::<Vec<_>>() {
            self.text.remove(&key);
            self.switch.remove(&key);
            self.choice.remove(&key);
            self.kept.remove(&key);
        }
        // One alone has nothing to unfold.
        self.open = usize::from(last == 2);
    }

    /// Somebody put something else in it.
    pub fn changed(&self) -> bool {
        self.connection() != self.was
    }

    /// Puts in what the server knows. It never says a secret, only that it has one.
    fn fill(&mut self, settings: &Settings) {
        for (key, given) in settings {
            match given {
                Given::Secret { set: true } => drop(self.kept.insert(key.clone())),
                Given::Secret { set: false } => {}
                Given::Text(value) => {
                    if let Some(edit) = self.text.get_mut(key) {
                        *edit = TextEdit::new(value.clone());
                    } else if let Some(on) = self.switch.get_mut(key) {
                        *on = value == "true";
                    } else if let Some(choice) = self.choice.get_mut(key) {
                        choice.clone_from(value);
                    }
                }
            }
        }
    }

    pub fn connection(&self) -> NewConnection {
        let mut settings = BTreeMap::new();
        for (key, edit) in &self.text {
            let value = edit.text.trim();
            if !value.is_empty() {
                settings.insert(key.clone(), value.to_owned());
            }
        }
        settings.extend(self.switch.iter().map(|(k, on)| (k.clone(), on.to_string())));
        settings.extend(self.choice.iter().map(|(k, v)| (k.clone(), v.clone())));
        let name = Some(self.name.text.trim().to_owned()).filter(|n| !n.is_empty() && self.has_a_name());
        NewConnection { part: self.part.id.clone(), settings, ticket: self.ticket.clone(), begin: self.begin.clone(), name }
    }
    /// Whether there may be several, so that it is worth a name of theirs.
    fn has_a_name(&self) -> bool {
        matches!(self.part.role, Role::Source | Role::Grabber | Role::MediaServer | Role::Notifier)
    }

    /// The first thing still missing: its key, and what it is called.
    fn missing(&self) -> Option<(String, String)> {
        let empty = |key: &str| self.text.get(key).is_some_and(|e| e.text.trim().is_empty());
        self.fields()
            .into_iter()
            .find(|(key, s, _)| s.needed && !self.kept.contains(key) && empty(key))
            .map(|(key, s, _)| (key, s.label.clone()))
    }

    /// The server did not even try it, because of what stands in one of the fields, or for a reason of its own.
    fn refused(&mut self, why: Failure, tx: &mut Tx) {
        if let Some(key) = why.field().filter(|key| self.fields().iter().any(|(k, ..)| k == key)) {
            self.open = which(key);
            show_field(key, tx);
        }
        self.failed = Some(why);
    }

    /// What to say under one field.
    fn wrong_with(&self, key: &str) -> Option<String> {
        if let Some(tried) = self.tried.as_ref().filter(|t| !t.ok && t.field.as_deref() == Some(key)) {
            // How to mend it belongs right where it is wrong.
            return Some(std::iter::once(&tried.said).chain(&tried.hints).cloned().collect::<Vec<_>>().join(" "));
        }
        self.failed.as_ref().filter(|f| f.field() == Some(key)).map(Failure::said)
    }

    pub fn asks_door(&self) -> bool {
        self.part.sign_in && !self.by_hand && self.ticket.is_none()
    }
}

/// What the `n`th of several is called where the first is called `key`.
pub fn nth(key: &str, n: usize) -> String {
    if n < 2 { key.to_owned() } else { format!("{key}.{n}") }
}
/// Which of several a key is about.
fn which(key: &str) -> usize {
    key.rsplit_once('.').and_then(|(_, n)| n.parse().ok()).unwrap_or(1)
}
fn trade<T>(all: &mut BTreeMap<String, T>, a: &str, b: &str) {
    let (x, y) = (all.remove(a), all.remove(b));
    all.extend(x.map(|x| (b.to_owned(), x)));
    all.extend(y.map(|y| (a.to_owned(), y)));
}

/// Something in the form changed, so what we heard about it no longer counts.
fn touched(m: &mut Model) {
    if let Some(form) = &mut m.form {
        form.tried = None;
        form.failed = None;
        form.done = None;
    }
}

/// Tries it, and keeps it only when it works.
pub fn connect(m: &mut Model, tx: &mut Tx) {
    attempt(m, tx, true);
}
/// Tries it and changes nothing.
pub fn only_try(m: &mut Model, tx: &mut Tx) {
    attempt(m, tx, false);
}

fn attempt(m: &mut Model, tx: &mut Tx, and_keep: bool) {
    let Some(form) = &mut m.form else { return };
    if form.busy {
        return;
    }
    form.tried = None;
    form.done = None;
    if let Some((key, label)) = form.missing() {
        form.open = which(&key);
        form.failed = Some(Failure::No { code: "empty".into(), said: format!("{label} is still empty."), field: Some(key.clone()) });
        show_field(&key, tx);
        return;
    }
    form.failed = None;
    form.busy = true;
    let (mut new, id) = (form.connection(), form.id);
    let part = new.part.clone();
    m.api.send(asks::try_connection(&new, id), move |m, reply, tx| {
        // They may have gone to another part meanwhile.
        let Some(form) = m.form.as_mut().filter(|f| f.part.id == part && f.busy) else { return };
        match reply {
            Ok(tried) if tried.ok => {
                // Of several sites behind one address this is what tells them apart.
                new.name = new.name.take().or_else(|| tried.name.clone());
                let first = form.id.is_none();
                let much = tried.list.filter(|l| l.ask && first && form.begin.is_none());
                let waits = tried.waits.clone().filter(|_| first);
                // It was looked at how much that is, and it is what somebody expects.
                if tried.list.is_some() && first && form.begin.is_none() {
                    new.begin = Some("usual".into());
                }
                form.tried = Some(tried);
                if and_keep && (much.is_some() || waits.is_some()) {
                    form.asks = much;
                    form.waits = waits;
                    form.busy = false;
                } else if and_keep {
                    keep(m, new);
                } else {
                    form.busy = false;
                }
            }
            Ok(tried) => {
                form.busy = false;
                if let Some(key) = &tried.field {
                    form.open = which(key);
                    show_field(key, tx);
                }
                form.tried = Some(tried);
            }
            Err(why) => {
                form.busy = false;
                form.refused(why, tx);
            }
        }
    });
}

/// They said what counts of what is on their list. Nothing else was missing.
fn begins(m: &mut Model, how: &str) {
    let Some(form) = &mut m.form else { return };
    form.asks = None;
    form.busy = true;
    form.begin = Some(how.to_owned());
    let new = form.connection();
    keep(m, new);
}

/// What has waited for a downloader may be a hundred episodes, asked for days ago.
pub fn whether_to_begin(l: &Look) -> El {
    let begin = answer(l, "begin", "Connect it, and begin", None, |m: &mut Model, _: &mut Tx| {
        let Some(form) = &mut m.form else { return };
        form.waits = None;
        form.busy = true;
        let new = form.connection();
        keep(m, new);
    });
    let not_yet = answer(
        l,
        "not-yet",
        "Not yet",
        Some("You can take titles out first, or ask for less of them, on their pages."),
        |m: &mut Model, _: &mut Tx| {
            if let Some(form) = &mut m.form {
                form.waits = None;
            }
        },
    );
    answers(l, "Whether to begin", [begin, not_yet])
}

/// "124 episodes and 3 films".
fn how_many(on: &OnList) -> String {
    let some = [(on.episodes, "episode"), (on.films, "film")];
    words::listed(&some.iter().filter(|(n, _)| *n > 0).map(|(n, one)| words::count(*n as i64, one)).collect::<Vec<_>>())
}

/// Somebody has a list of years, or a short one with long shows on it. All of it at once is rarely what they mean, so the first
/// answer is what happens when nobody says anything.
pub fn beginning(l: &Look, on: OnList) -> El {
    let others = on.count - on.yours.min(on.count);
    let much = if on.episodes + on.films == 0 {
        String::new()
    } else {
        format!("What is not here yet is {}, about {}. ", how_many(&on), words::space(on.about_bytes))
    };
    let all = match (on.yours, others) {
        (0, _) => "Each of them waits for your yes.".to_owned(),
        (_, 0) => format!("{much}arrtery looks for all of it at once."),
        (_, others) => {
            format!("{much}arrtery looks for all of yours at once. The {} of others wait for your yes.", words::thousands(others as i64))
        }
    };
    let new = answer(
        l,
        "new",
        "Only what is added from now on",
        Some("What is on it now stays there, and arrtery leaves it alone. You can still take it later, in Settings."),
        |m: &mut Model, _: &mut Tx| begins(m, "new"),
    );
    let whole = answer(l, "all", "Everything on it", Some(&all), |m: &mut Model, _: &mut Tx| begins(m, "all"));
    let none = answer(
        l,
        "none",
        "Nothing of mine",
        Some("Only what others add counts, and waits for your yes. Your own list is left alone, now and later."),
        |m: &mut Model, _: &mut Tx| begins(m, "none"),
    );
    answers(l, "What arrtery should go by", [new, whole, none])
}

fn keep(m: &mut Model, new: NewConnection) {
    let id = m.form.as_ref().and_then(|f| f.id);
    let ask = match id {
        Some(id) => asks::reconnect(id, &new),
        None => asks::connect(&new),
    };
    m.api.send(ask, move |m, reply, tx| {
        let Some(form) = m.form.as_mut().filter(|f| f.part.id == new.part) else { return };
        form.busy = false;
        match reply {
            Ok(connection) => {
                form.id = Some(connection.id);
                form.name = TextEdit::new(connection.name.clone());
                form.done = Some(connection);
                // Secrets are with the server now, and the next change starts from here.
                let secrets: Vec<String> =
                    form.fields().into_iter().filter(|(_, s, _)| s.input == Input::Secret).map(|(key, ..)| key).collect();
                for key in secrets {
                    if form.text.get(&key).is_some_and(|e| !e.text.is_empty()) || form.ticket.is_some() {
                        form.kept.insert(key.clone());
                        form.text.insert(key, TextEdit::default());
                    }
                }
                // Of several nobody is changing one any more.
                form.open = usize::from(form.count() == 1);
                form.ticket = None;
                form.by_hand = true;
                form.was = form.connection();
                m.load(asks::connections(), |m| &mut m.connections);
            }
            Err(why) => {
                form.tried = None;
                form.refused(why, tx);
            }
        }
    });
}

/// Opens the other page, and starts looking whether they came through.
pub fn knock(m: &mut Model, _: &mut Tx) {
    let Some(form) = &mut m.form else { return };
    form.door = Doorway::Opening;
    form.failed = None;
    let part = form.part.id.clone();
    m.api.send(asks::open_door(&part), move |m, reply, tx| {
        let Some(form) = m.form.as_mut().filter(|f| f.part.id == part) else { return };
        match reply {
            Ok(door) => {
                // A browser may refuse to open it by itself. The button on the screen does it then.
                let _ = tx.open_url(&door.url);
                let ticket = door.ticket.clone();
                form.door = Doorway::Open(door);
                wait_at(m, ticket);
            }
            Err(why) => {
                form.door = Doorway::Shut;
                form.failed = Some(why);
            }
        }
    });
}

fn wait_at(m: &mut Model, ticket: String) {
    m.api.later(2.0, move |m, _| look_through(m, ticket));
}

pub fn look_through(m: &mut Model, ticket: String) {
    let waiting = |m: &Model| matches!(m.form.as_ref().map(|f| &f.door), Some(Doorway::Open(door)) if door.ticket == ticket);
    if !waiting(m) {
        return;
    }
    let mine = ticket.clone();
    m.api.send(asks::through_door(&ticket), move |m, reply, tx| {
        let Some(form) = m.form.as_mut().filter(|f| matches!(&f.door, Doorway::Open(door) if door.ticket == mine)) else { return };
        match reply {
            Ok(Passed { passed: true, settings, choices }) => {
                form.door = Doorway::Through;
                form.ticket = Some(mine);
                form.fill(&settings.unwrap_or_default());
                // One of them is no choice.
                if choices.len() > 1 {
                    form.picks = choices;
                } else {
                    connect(m, tx);
                }
            }
            // Not yet, or the network blinked.
            Ok(_) | Err(Failure::Away) => wait_at(m, mine),
            Err(why) => {
                form.door = Doorway::Shut;
                form.failed = Some(why);
            }
        }
    });
}

/// They say which of theirs it is.
fn picked(m: &mut Model, i: usize, tx: &mut Tx) {
    let Some(form) = &mut m.form else { return };
    let mut all = std::mem::take(&mut form.picks);
    if i < all.len() {
        form.fill(&all.swap_remove(i).settings);
        connect(m, tx);
    }
}

fn pick(l: &Look, form: &Form) -> El {
    let mut list = col().key("picks").role("list").label("Which one").w_full().child(l.body("Which one should arrtery work with?").pb(8.0));
    for (i, one) in form.picks.iter().enumerate() {
        let address = match one.settings.get("address") {
            Some(Given::Text(address)) => address.clone(),
            _ => String::new(),
        };
        list = list.child(crate::look::parts::hair(l)).child(
            col().key(format!("pick-{i}")).role("listitem").w_full().child(
                row()
                    .key("open")
                    .role("button")
                    .w_full()
                    .gap(14.0)
                    .py(14.0)
                    .items_center()
                    .radius(12.0)
                    .hover_fill(l.c.line.alpha(0.6))
                    .focusable(true)
                    .press_on_return()
                    .on_press(move |m: &mut Model, tx: &mut Tx| picked(m, i, tx))
                    .child(col().grow(1.0).shrink().gap(2.0).child(l.strong(one.name.clone())).child(l.small(address)))
                    .child(sign(&icons::ONWARD, 20.0, l.c.soft)),
            ),
        );
    }
    list.child(crate::look::parts::hair(l))
}

/// Whose page one signs in at: "Plex watchlists" are Plex's.
pub fn house(part: &Part) -> &str {
    part.name.split(' ').next().unwrap_or(&part.name)
}

/// The host of an address, for telling somebody where they are going.
fn host(url: &str) -> &str {
    url.split("://").nth(1).unwrap_or(url).split(['/', '?', '#']).next().unwrap_or(url)
}

/// The form itself. The buttons under it belong to the screen it is on.
pub fn view(l: &Look, form: &Form) -> El {
    if form.done.is_some() { col().w_full().child_if(good(l, form)) } else { fields(l, form) }
}

/// What it asks for, and what came of trying it.
pub fn fields(l: &Look, form: &Form) -> El {
    let mut out = col().w_full().gap(22.0);
    if form.asks_door() {
        return out.child(door(l, form));
    }
    if !form.picks.is_empty() {
        return out.child(pick(l, form));
    }
    // Something wrong in a folded part would be a riddle, so that unfolds it.
    let more = form.more || form.fields().iter().any(|(key, s, _)| !s.needed && form.wrong_with(key).is_some());
    let count = form.count();
    let mut folded = false;
    let several = form.part.several.clone().unwrap_or_default();
    let mut list = col().key("several").role("list").label(format!("{several}s")).w_full().gap(20.0);
    for n in 1..=count {
        let mut some = form.part.settings.iter().filter(|s| s.each != several.is_empty());
        if count > 1 {
            let mut one = col().key(format!("one-{n}")).role("listitem").w_full().gap(22.0).child(hair(l)).child(head(l, form, n));
            if form.open == n {
                for setting in some.by_ref() {
                    one = one.child_if(asked(l, form, setting, n, more, &mut folded));
                }
                one = one.child(ways(l, form, n, count));
            }
            list = list.child(one);
        } else {
            for setting in some {
                out = out.child_if(asked(l, form, setting, n, more, &mut folded));
            }
        }
    }
    if count > 1 {
        out = out.child(list.child(hair(l)));
    }
    if !several.is_empty() {
        // Whoever connects the first one has enough to fill in.
        if form.id.is_some() && count < MOST_OF_ONE {
            let words = format!("Add another {}", lower(&several));
            out = out.child(row().child(
                Button::new("add-one", words, Loud::Soft).small().glyph(&icons::PLUS).go(l, |m: &mut Model, tx: &mut Tx| add_one(m, tx)),
            ));
        }
        for setting in form.part.settings.iter().filter(|s| !s.each) {
            out = out.child_if(asked(l, form, setting, 1, more, &mut folded));
        }
    }
    if form.has_a_name() {
        if more || form.failed.as_ref().is_some_and(|f| f.field() == Some("name")) {
            let field = Field::new("called", "What to call it here", &form.name)
                .help("Worth it when you have several. Left empty, it has a name of its own.")
                .wrong(form.failed.as_ref().filter(|f| f.field() == Some("name") && !form.text.contains_key("name")).map(Failure::said));
            out = out.child(field.build(l, |m: &mut Model| m.form.as_mut().map(|f| &mut f.name), connect, None));
        } else {
            folded = true;
        }
    }
    if let Some(now) = form.begin.as_deref().filter(|_| form.id.is_some()) {
        let ways = [("new", "Only what is added from now on"), ("all", "Everything on it"), ("none", "Nothing of mine")];
        let left = form.done.as_ref().and_then(|c| c.list.as_ref()).map_or(form.passed, |l| l.passed);
        let said = match (now, left) {
            ("new", 1..) => format!("arrtery leaves {} alone that were on it before.", crate::words::count(left as i64, "title")),
            ("none", _) => "Your own list is left alone. What others add waits for your yes.".into(),
            _ => String::new(),
        };
        out = out.child(
            col()
                .key("begin")
                .w_full()
                .gap(10.0)
                .child(l.small_strong("What counts of the list").a11y_hidden())
                .child(chips(
                    "What counts of the list",
                    ways.map(|(how, words)| {
                        chip(l, format!("begin-{how}"), words, how == now, move |m: &mut Model| {
                            touched(m);
                            if let Some(form) = &mut m.form {
                                form.begin = Some(how.to_owned());
                            }
                        })
                    }),
                ))
                .child_if((!said.is_empty()).then(|| l.small(said))),
        );
    }
    if folded {
        out = out.child(row().child(Button::new("more", "More choices", Loud::Soft).small().go(l, |m: &mut Model| {
            if let Some(form) = &mut m.form {
                form.more = true;
            }
        })));
    }
    out.child_if(good(l, form)).child_if(form.part.credit.as_ref().map(|c| credit(l, c)))
}

/// One field of the form, unless it is folded away.
fn asked(l: &Look, form: &Form, setting: &Setting, n: usize, more: bool, folded: &mut bool) -> Option<El> {
    let key = nth(&setting.key, n);
    if !setting.needed && !more {
        *folded = true;
        return None;
    }
    // Signing in took care of it, and there is nothing a person could type.
    if form.ticket.is_some() && setting.input == Input::Secret {
        return None;
    }
    match setting.input {
        Input::Switch => {
            let on = form.switch.get(&key).copied().unwrap_or(false);
            Some(switch(l, &key, &setting.label, &setting.help, on, {
                let key = key.clone();
                move |m: &mut Model| {
                    touched(m);
                    if let Some(on) = m.form.as_mut().and_then(|f| f.switch.get_mut(&key)) {
                        *on = !*on;
                    }
                }
            }))
        }
        Input::Choice => {
            let now = form.choice.get(&key).cloned().unwrap_or_default();
            let answers = setting.of.iter().map(|answer| {
                let (key, value) = (key.clone(), answer.clone());
                chip(l, format!("{key}-{answer}"), answer.clone(), *answer == now, move |m: &mut Model| {
                    touched(m);
                    if let Some(choice) = m.form.as_mut().and_then(|f| f.choice.get_mut(&key)) {
                        choice.clone_from(&value);
                    }
                })
            });
            Some(
                col()
                    .key(key.clone())
                    .w_full()
                    .gap(10.0)
                    .child(l.small_strong(setting.label.clone()).a11y_hidden())
                    .child_if((!setting.help.is_empty()).then(|| l.small(setting.help.clone())))
                    .child(chips(&setting.label, answers.collect::<Vec<_>>())),
            )
        }
        _ => {
            let edit = form.text.get(&key)?;
            let label = setting.label.clone();
            let found = form.found.get(&key).filter(|_| edit.text.trim().is_empty());
            let help = found.map_or_else(
                || setting.help.clone(),
                |is| format!("It is {is}. arrtery found that out by itself. Fill in another one only when that is wrong."),
            );
            let mut field = Field::new(key.clone(), label, edit).help(help).wrong(form.wrong_with(&key)).address();
            if let Some(is) = found {
                field = field.placeholder(is.clone());
            }
            let secret = setting.input == Input::Secret;
            if secret {
                field = field.secret(form.shown);
                if form.kept.contains(&key) {
                    field = field.placeholder("Unchanged");
                }
            }
            let eye: Option<fn(&mut Model)> = secret.then_some(|m: &mut Model| {
                if let Some(form) = &mut m.form {
                    form.shown = !form.shown;
                }
            });
            Some(field.build(l, move |m: &mut Model| m.form.as_mut().and_then(|f| f.text.get_mut(&key)), connect, eye))
        }
    }
}

/// "News server" in the middle of a sentence.
fn lower(name: &str) -> String {
    let mut letters = name.chars();
    letters.next().map_or_else(String::new, |first| first.to_lowercase().chain(letters).collect())
}

const MOST_OF_ONE: usize = 9;

/// One more of what there may be several of.
pub fn add_one(m: &mut Model, tx: &mut Tx) {
    m.draft.back = false;
    let Some(form) = &mut m.form else { return };
    form.add_one();
    if let Some(first) = form.part.settings.iter().find(|s| s.each && s.needed) {
        to_field(&nth(&first.key, form.open), tx);
    }
}

/// What one of several is called, and a press that unfolds it.
fn head(l: &Look, form: &Form, n: usize) -> El {
    let several = form.part.several.as_deref().unwrap_or_default();
    let first = form.part.settings.iter().find(|s| s.each && s.needed).map(|s| nth(&s.key, n));
    let named = first.and_then(|key| form.text.get(&key)).map(|e| e.text.trim().to_owned()).filter(|t| !t.is_empty());
    let name = named.unwrap_or_else(|| format!("A new {}", lower(several)));
    // A switch that is on says best what is different about it.
    let on = form.part.settings.iter().find(|s| s.each && s.input == Input::Switch && form.switch.get(&nth(&s.key, n)) == Some(&true));
    const PLACES: [&str; MOST_OF_ONE] = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth"];
    let place = PLACES.get(n - 1).map_or_else(String::new, |place| format!("The {place} choice"));
    let about = on.map_or(place, |s| s.label.clone());
    let open = form.open == n;
    row()
        .key("head")
        .role("button")
        .expanded(open)
        .label(format!("{name}. {about}"))
        .w_full()
        .min_h(44.0)
        .gap(14.0)
        .items_center()
        .radius(12.0)
        .hover_fill(l.c.line.alpha(0.6))
        .focusable(true)
        .press_on_return()
        .on_press(move |m: &mut Model| {
            if let Some(form) = &mut m.form {
                form.open = if form.open == n { 0 } else { n };
            }
        })
        .child(col().grow(1.0).shrink().gap(2.0).child(l.strong(name)).child(l.small(about)))
        .child(
            sign(&icons::ONWARD, 16.0, l.c.soft)
                .icon_rotation(if open { std::f32::consts::FRAC_PI_2 } else { 0.0 })
                .motion(crate::look::motion::TOUCH),
        )
}

/// What can be done with one of several.
fn ways(l: &Look, form: &Form, n: usize, count: usize) -> El {
    let button = |key: &str, words: &str, turn: fn(&mut Form, usize)| {
        Button::new(key, words, Loud::Soft).small().go(l, move |m: &mut Model| {
            touched(m);
            if let Some(form) = &mut m.form {
                turn(form, n);
            }
        })
    };
    let several = lower(form.part.several.as_deref().unwrap_or_default());
    row()
        .w_full()
        .flex_wrap()
        .gap(8.0)
        .child_if((n > 1).then(|| button("earlier", "Ask it earlier", |f, n| f.swap(n - 1, n))))
        .child_if((n < count).then(|| button("later", "Ask it later", |f, n| f.swap(n, n + 1))))
        .child(button("drop-one", &format!("Take this {several} out"), |f, n| f.drop_one(n)))
}

/// Their words, and the way to them.
pub fn credit(l: &Look, credit: &Credit) -> El {
    let link = credit.link.clone();
    row()
        .key("credit")
        .role("link")
        .label(credit.said.clone())
        .w_full()
        .gap(10.0)
        .min_h(36.0)
        .items_center()
        .radius(10.0)
        .focusable(true)
        .on_press(move |_: &mut Model, tx: &mut Tx| {
            let _ = tx.open_url(&link);
        })
        .child(l.small(credit.said.clone()).shrink())
        .child(sign(&icons::AWAY, 16.0, l.c.soft))
}

/// It works, and what is worth knowing all the same.
fn good(l: &Look, form: &Form) -> Option<El> {
    if form.done.is_some() || form.tried.as_ref().is_some_and(|t| t.ok) {
        let tried = form.tried.as_ref();
        let said = tried.map_or("It works.", |t| t.said.as_str());
        let mut good = col().key("worked").role("status").w_full().gap(14.0).child(
            row()
                .w_full()
                .gap(12.0)
                .items_center()
                .child(sign(&icons::CHECK, 24.0, l.c.ink))
                .child(text(said.to_owned()).font(type_::STRONG).color(l.c.ink).wrap_anywhere().grow(1.0).shrink()),
        );
        for (i, hint) in tried.iter().flat_map(|t| &t.hints).enumerate() {
            good = good.child(notice(l, &format!("hint-{i}"), None, hint));
        }
        return Some(good);
    }
    None
}

/// Why it does not work, when that is not about one field. It belongs right above the button that was pressed: at the end
/// of a long form nobody on a phone would see it.
pub fn trouble(l: &Look, form: &Form) -> Option<El> {
    if form.asks_door() {
        return None; // said beside the door
    }
    if let Some(tried) = form.tried.as_ref().filter(|t| !t.ok) {
        if tried.field.is_some() {
            return None; // said under that field
        }
        let mut bad = col().key("failed").w_full().gap(10.0).child(notice(l, "said", Some("That did not work"), &tried.said));
        for hint in &tried.hints {
            bad = bad.child(l.soft(hint.clone()));
        }
        return Some(bad);
    }
    let failed = form.failed.as_ref().filter(|f| f.field().is_none())?;
    Some(notice(l, "failed", None, &failed.said()))
}

fn door(l: &Look, form: &Form) -> El {
    let name = house(&form.part);
    let mut out = col().key("door").w_full().gap(18.0);
    if let Doorway::Open(door) = &form.door {
        let url = door.url.clone();
        out = out
            .child(l.body(format!(
                "A page has opened at {}. Sign in there, then come back here. This page notices by itself.",
                host(&door.url)
            )))
            .child(
                row()
                    .w_full()
                    .gap(10.0)
                    .items_center()
                    .child(crate::look::parts::beat(l))
                    .child(l.soft(format!("Waiting for {name}")).live_region(rune::LiveRegion::Polite)),
            )
            .child(row().child(Button::new("open-again", "It did not open. Open it now", Loud::Soft).small().glyph(&icons::AWAY).go(
                l,
                move |_: &mut Model, tx: &mut Tx| {
                    let _ = tx.open_url(&url);
                },
            )));
    } else {
        out = out.child(l.body(format!("You sign in on {name}'s own page. arrtery never sees your password.")));
    }
    if let Some(failed) = &form.failed {
        out = out.child(notice(l, "failed", None, &failed.said()));
    }
    out
}

/// Yes or no, with what it means beside it.
pub fn switch(l: &Look, key: &str, label: &str, help: &str, on: bool, turn: impl Fn(&mut Model) + 'static) -> El {
    let knob = rune::el()
        .key("knob")
        .size(24.0, 24.0)
        .radius(12.0)
        .fill(if on { l.c.bg } else { l.c.edge })
        .absolute(if on { 23.0 } else { 3.0 }, 3.0)
        .motion(crate::look::motion::TOUCH);
    let track = rune::el()
        .key("track")
        .size(50.0, 30.0)
        .radius(15.0)
        .fill(if on { l.c.ink } else { l.c.raised })
        .border(1.0, if on { l.c.ink } else { l.c.edge })
        .motion(crate::look::motion::TOUCH)
        .child(knob);
    let mut words = col().grow(1.0).shrink().gap(2.0).child(l.strong(label.to_owned()));
    if !help.is_empty() {
        words = words.child(l.small(help.to_owned()));
    }
    row()
        .key(key.to_owned())
        .role("switch")
        .checked(on)
        .focusable(true)
        .press_on_return()
        .w_full()
        .gap(16.0)
        .items_center()
        .py(6.0)
        .radius(12.0)
        .on_press(turn)
        .child(words)
        .child(track)
}

/// `child`, when there is one.
pub trait Maybe {
    fn child_if(self, child: Option<El>) -> Self;
}
impl Maybe for El {
    fn child_if(self, child: Option<El>) -> El {
        match child {
            Some(child) => self.child(child),
            None => self,
        }
    }
}
