//! One connection: what it does, how it is doing, and everything that can be changed about it.

use super::super::connecting;
use super::super::page::{Page, missing};
use super::{ask_first, sure};
use crate::api::asks;
use crate::api::types::*;
use crate::form::{self, Form, Maybe};
use crate::model::{Model, Route};
use crate::theme::parts::{Button, Loud, hair, notice, sign};
use crate::theme::{Theme, icons, motion, type_};
use crate::words;
use rune::{El, Tx, col, row, text};

/// What somebody should know before they take it away. `last`: there is no other for the same. `own`: it is arrtery itself that
/// fetches.
fn without(role: Role, last: bool, own: bool) -> &'static str {
    match (role, last) {
        (Role::Downloader, true) if own => "Stops all downloads",
        (Role::Downloader, false) if own => "Its downloads move to your other downloader",
        (Role::Downloader, true) => "Your only downloader",
        (Role::Source, true) => "Your only search site",
        (Role::MediaServer, _) => "Stops watch history from there",
        (Role::Requests, _) => "Stops requests from there",
        _ => "",
    }
}

impl Model {
    fn disconnect(&mut self, id: u64) {
        let Some(it) = self.connections.value.as_ref().and_then(|c| c.connections.iter().find(|c| c.id == id)) else { return };
        let stays = it.role == Role::Catalogue;
        if self.draft.busy {
            return;
        }
        self.draft.busy = true;
        let from = self.route.clone();
        let done = move |m: &mut Model, _, tx: &mut Tx| {
            m.draft.busy = false;
            if let Some(all) = m.connections.value.as_mut().filter(|_| !stays) {
                all.connections.retain(|c| c.id != id);
            }
            m.say("Removed", tx);
            m.go_from(&from, Route::Settings, tx);
        };
        self.tell(asks::disconnect(id), done, |m| m.draft.busy = false);
    }

    /// Changes places with the one before it or after it. The screen moves at once, and moves back if the server says no.
    pub fn reorder(&mut self, id: u64, earlier: bool, tx: &mut Tx) {
        let Some(all) = &mut self.connections.value else { return };
        let Some(at) = all.connections.iter().position(|c| c.id == id) else { return };
        let role = all.connections[at].role;
        let same: Vec<usize> = (0..all.connections.len()).filter(|i| all.connections[*i].role == role).collect();
        let Some(place) = same.iter().position(|i| *i == at) else { return };
        let other = if earlier { place.checked_sub(1) } else { Some(place + 1) }.and_then(|p| same.get(p)).copied();
        let Some(other) = other else { return };
        all.connections.swap(at, other);
        let ids: Vec<u64> = all.connections.iter().filter(|c| c.role == role).map(|c| c.id).collect();
        let place = ids.iter().position(|i| *i == id).unwrap_or(0) + 1;
        let moved = &all.connections[other];
        tx.announce(format!("{}: number {place}", connecting::called(&moved.part, &moved.name)), rune::LiveRegion::Polite);
        self.tell(asks::order_connections(&ids), |_, _, _| {}, |m| m.load(asks::connections(), |m| &mut m.connections));
    }
}

/// A new one for `role`.
pub fn add(m: &Model, l: &Theme, role: Role) -> Page {
    let ask = match role {
        Role::Source => "Search sites",
        Role::Downloader => "Downloaders",
        Role::MediaServer => "Media servers",
        Role::Subtitles => "Subtitle sources",
        Role::Requests => "Requests",
        Role::Catalogue => "Names and posters",
        Role::Notifier | Role::Other => "Messages",
    };
    match &m.form {
        Some(form) => {
            let done = Button::new("main", "Done", Loud::Main).full(true).go(l, |m: &mut Model, tx: &mut Tx| m.go(Route::Settings, tx));
            let mut page = connecting::page(l, form, done.default_button(), None);
            // With one way to do it there was no list that says what it is.
            if m.parts_for(role).len() == 1 && page.why.is_empty() && form.done.is_none() && form.asks.is_none() {
                page.why.clone_from(&form.part.about);
            }
            // Whoever adds a second downloader mostly means it to go first, and would not know that it goes last.
            let all: Vec<&Connection> =
                m.connections.value.iter().flat_map(|c| &c.connections).filter(|c| c.role == Role::Downloader).collect();
            match form.done.as_ref().and_then(|new| all.iter().find(|c| c.id == new.id)) {
                Some(it) if all.len() > 1 => Page { body: col().w_full().gap(32.0).child(page.body).child(download(l, it, &all)), ..page },
                _ => page,
            }
        }
        None => Page {
            key: format!("{role:?}"),
            ask: ask.into(),
            why: String::new(),
            body: connecting::list(m, l, role),
            main: None,
            skip: None,
        },
    }
}

/// One that is there.
pub fn change(m: &Model, l: &Theme, now: i64, id: u64) -> Page {
    let key = format!("connection-{id}");
    let gone = |body: El, ask: &str| Page { key: key.clone(), ask: ask.into(), why: String::new(), body, main: None, skip: None };
    let Some(all) = &m.connections.value else { return gone(missing(l, m.connections.failed.as_ref()), "Settings") };
    let Some(it) = all.connections.iter().find(|c| c.id == id) else {
        return gone(col().child(l.soft("This connection has been removed. You can add it again in Settings.")), "Connection removed");
    };
    let health = m.health.value.as_ref().and_then(|h| h.connections.iter().find(|c| c.id == id));
    let problem = health.map_or(it.problem.as_ref(), |h| h.problem.as_ref());
    let same: Vec<&Connection> = all.connections.iter().filter(|c| c.role == it.role).collect();

    let mut body = col().w_full().gap(32.0);
    let form = m.form.as_ref().filter(|f| f.id == Some(id));
    // Once it was changed and works, what was wrong before is old news.
    if let Some(s) = problem.filter(|_| form.is_none_or(|f| f.done.is_none())) {
        body = body.child(if words::needs_you(s.cause) {
            notice(l, "problem", None, &s.said)
        } else {
            let until = s.until.map(|at| format!("resumes {}", words::until(at, m.clock, now)));
            let said = words::side_by_side(&std::iter::once(s.said.clone()).chain(until).collect::<Vec<_>>());
            row()
                .key("problem")
                .role("status")
                .w_full()
                .gap(12.0)
                .child(sign(&icons::CLOCK, 24.0, l.c.soft))
                .child(l.body(said).grow(1.0).shrink())
        });
    }
    if form.is_none_or(|f| f.done.is_none()) {
        for (i, hint) in it.hints.iter().enumerate() {
            body = body.child(l.soft(hint.clone()).key(format!("hint-{i}")));
        }
    }
    if it.role == Role::Other {
        body = body.child(l.soft("Reload the page"));
    }
    let (mut main, mut skip) = (None, None);
    match form {
        Some(form) => {
            let fields = form::fields(l, form);
            // Without a button at the foot there was only "Test", and what came of that is said beside it.
            let tried = if form.changed() { None } else { form::trouble(l, form) };
            body = body.child(if form.asks_door() {
                fields
            } else {
                col().w_full().gap(16.0).child(fields).child(ways(l, form)).child_if(tried)
            });
            if form.asks_door() {
                main = connecting::door(l, form, &format!("Sign in with {}", form::house(&form.part)));
                skip = Some(Button::new("by-hand", "Cancel", Loud::Plain).full(true).go(l, |m: &mut Model| {
                    if let Some(form) = &mut m.form {
                        form.by_hand = true;
                        form.door = form::Doorway::Shut;
                    }
                }));
            } else {
                main = (form.changed() && form.picks.is_empty()).then(|| {
                    let words = if form.busy { "Connecting" } else { "Save" };
                    let main = Button::new("main", words, Loud::Main).full(true).busy(form.busy).go(l, form::connect).default_button();
                    connecting::with_trouble(l, form, main)
                });
            }
        }
        None => body = body.child(missing(l, m.parts.failed.as_ref())),
    }
    if same.len() > 1 && matches!(it.role, Role::Source | Role::Downloader | Role::Subtitles) {
        body = body.child(download(l, it, &same));
    }
    let key_of = format!("connection-{id}");
    // Without a catalogue nothing would have a name, so those stay. What was filled in can be forgotten.
    let stays = it.role == Role::Catalogue;
    let ask = connecting::called(&it.part, &it.name);
    if stays && it.settings.is_empty() {
        return Page { key, ask, why: String::new(), body, main, skip };
    }
    let own = it.part == connecting::OWN;
    let mut lost = without(it.role, same.len() == 1, own).to_owned();
    // Whoever moves to another downloader need not lose what this one is half through with.
    let there = m.moving().filter(|o| it.role == Role::Downloader && o.downloader == it.name).count();
    if there > 0 && !own {
        let still = format!("Abandons {}", words::count(there as i64, "download"));
        lost = words::side_by_side(&std::iter::once(still).chain(Some(lost).filter(|l| !l.is_empty())).collect::<Vec<_>>());
    }
    let remove = if stays { "Clear settings" } else { "Remove" };
    body = body.child(hair(l)).child(if m.desk.sure.as_ref() == Some(&key_of) {
        sure(l, &if stays { "Clear settings?".to_owned() } else { format!("Remove {}?", it.name) }, &lost, remove, "Cancel", move |m, _| {
            m.disconnect(id)
        })
    } else {
        row().w_full().child(Button::new("remove", remove, Loud::Soft).small().go(l, move |m: &mut Model, tx: &mut Tx| {
            ask_first(m, &key_of, tx);
        }))
    });
    Page { key, ask, why: String::new(), body, main, skip }
}

/// Asking it whether it works, and signing in again where that is how it is done.
fn ways(l: &Theme, form: &Form) -> El {
    let mut ways = row().w_full().flex_wrap().gap(8.0);
    if !form.picks.is_empty() {
        return ways;
    }
    if !form.busy && !form.changed() {
        ways = ways.child(Button::new("try", "Test", Loud::Soft).small().go(l, form::only_try));
    } else if form.busy && !form.changed() {
        ways = ways.child(Button::new("try", "Testing", Loud::Soft).small().busy(true).go(l, form::only_try));
    }
    if form.part.sign_in {
        ways = ways.child(Button::new("again", "Sign in again", Loud::Soft).small().go(l, |m: &mut Model| {
            if let Some(form) = &mut m.form {
                form.by_hand = false;
                form.tried = None;
            }
        }));
    }
    ways
}

/// Which of several goes first.
fn download(l: &Theme, it: &Connection, same: &[&Connection]) -> El {
    let title = "Priority";
    let mut list = col().role("list").label(title).w_full();
    for (i, c) in same.iter().enumerate() {
        let id = c.id;
        let name = connecting::called(&c.part, &c.name);
        let step = |earlier: bool, off: bool| {
            let (key, glyph, words) = if earlier { ("up", &icons::UP, "Earlier") } else { ("down", &icons::DOWN, "Later") };
            let face = row()
                .key(key)
                .role("button")
                .label(format!("{words}: {name}"))
                .size(40.0, 40.0)
                .radius(20.0)
                .center()
                .child(sign(glyph, 20.0, l.c.ink));
            if off {
                return face.disabled(true).layer_opacity(0.3);
            }
            face.hover_fill(l.c.line.alpha(0.6))
                .focusable(true)
                .press_on_return()
                .press_scale(0.94)
                .on_press(move |m: &mut Model, tx: &mut Tx| m.reorder(id, earlier, tx))
        };
        list = list.child(hair(l)).child(
            row()
                .key(format!("place-{id}"))
                .role("listitem")
                .w_full()
                .gap(14.0)
                .py(8.0)
                .items_center()
                .motion(motion::MOVE)
                .child(text((i + 1).to_string()).font(type_::BODY).color(l.c.soft).w(16.0))
                .child(if c.id == it.id { l.strong(name.clone()) } else { l.body(name.clone()) }.grow(1.0).shrink())
                .child(step(true, i == 0))
                .child(step(false, i + 1 == same.len())),
        );
    }
    col().key("download").w_full().gap(10.0).child(l.heading(title)).child(list.child(hair(l)))
}
