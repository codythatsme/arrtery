//! One connection: what it does, how it is doing, and everything that can be changed about it.

use super::super::connecting;
use super::super::page::{Page, missing};
use super::{ask_first, sure};
use crate::api::asks;
use crate::api::types::*;
use crate::form::{self, Form, Maybe};
use crate::look::parts::{Button, Loud, hair, notice, sign};
use crate::look::{Look, icons, motion, type_};
use crate::model::{Model, Route};
use crate::words;
use rune::{El, Tx, col, row, text};

/// What it does, as the end of a sentence that begins with its name.
fn job(role: Role) -> &'static str {
    match role {
        Role::MediaServer => "plays your library.",
        Role::Source => "is where arrtery looks.",
        Role::Grabber => "does the downloading.",
        Role::Requests => "says what people would like.",
        Role::Subtitles => "has the subtitles.",
        Role::Notifier => "tells you things.",
        Role::Catalogue => "knows names, dates and posters.",
        Role::Other => "is newer than this app. Reload the page.",
    }
}

/// What is lost with it, and what is not. `own`: it is arrtery itself that fetches.
fn without(role: Role, last: bool, own: bool) -> &'static str {
    match (role, last) {
        (Role::Grabber, true) if own => {
            "arrtery forgets your news servers and their passwords, and stops what it is fetching from them. Nothing new is fetched until you add another way. What you have stays."
        }
        (Role::Grabber, false) if own => {
            "arrtery forgets your news servers and their passwords, and stops what it is fetching from them. Your other downloader gets it instead. What you have stays."
        }
        (Role::Source, true) => {
            "arrtery forgets it and its key. It is the only place arrtery looks, so nothing new turns up until you add another. What you have stays."
        }
        (Role::Source, false) => "arrtery forgets it and its key, and looks in the other places. What you have stays.",
        (Role::Grabber, true) => {
            "arrtery forgets it and its key. What it is fetching right now carries on there, but arrtery does not pick it up. Nothing new is fetched until you add another. What you have stays."
        }
        (Role::Grabber, false) => {
            "arrtery forgets it and its key. What it is fetching right now carries on there, but arrtery does not pick it up. What you have stays."
        }
        (Role::MediaServer, _) => {
            "arrtery forgets it, and no longer sees what is watched there. What was watched so far is kept, and the media server itself is not changed."
        }
        (Role::Requests, _) => "arrtery forgets it, and nobody can ask through it any more. What was asked already stays.",
        (Role::Catalogue, _) => "arrtery uses its own way in again. Nothing you have changes.",
        (Role::Subtitles, _) => "arrtery forgets it and its password. Subtitles you have stay.",
        _ => "arrtery forgets it and what you filled in. Your films and shows stay.",
    }
}

impl Model {
    fn disconnect(&mut self, id: u64) {
        let Some(it) = self.connections.value.as_ref().and_then(|c| c.connections.iter().find(|c| c.id == id)) else { return };
        let (name, stays) = (it.name.clone(), it.role == Role::Catalogue);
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
            m.say(if stays { format!("{name} forgets it.") } else { format!("{name} is removed.") }, tx);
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
        tx.announce(format!("{} is number {place} now.", connecting::called(&moved.part, &moved.name)), rune::LiveRegion::Polite);
        self.tell(asks::order_connections(&ids), |_, _, _| {}, |m| m.load(asks::connections(), |m| &mut m.connections));
    }
}

/// A new one for `role`.
pub fn add(m: &Model, l: &Look, role: Role) -> Page {
    let (ask, why) = match role {
        Role::Source => ("Where should arrtery look?", "It searches a site you have an account with. More than one finds more."),
        Role::Grabber => ("What does the downloading?", connecting::who_fetches(m)),
        Role::MediaServer => ("What do you watch with?", "arrtery tells it about new files, and learns what has been watched."),
        Role::Subtitles => ("Where do subtitles come from?", "Only for what has none inside already."),
        Role::Requests => (
            "How do people ask?",
            "With a watchlist, in the app they watch with. What they would like shows up under Requests, and waits for your yes.",
        ),
        Role::Catalogue => ("Who knows the names and dates?", ""),
        Role::Notifier | Role::Other => {
            ("Where should messages go?", "arrtery writes to you when something needs you, and when something new is there.")
        }
    };
    match &m.form {
        Some(form) => {
            let done = Button::new("main", "Done", Loud::Main).full(true).go(l, |m: &mut Model, tx: &mut Tx| m.go(Route::Settings, tx));
            let page = connecting::page(l, form, done.default_button(), None);
            // Whoever adds a second downloader mostly means it to go first, and would not know that it goes last.
            let all: Vec<&Connection> =
                m.connections.value.iter().flat_map(|c| &c.connections).filter(|c| c.role == Role::Grabber).collect();
            match form.done.as_ref().and_then(|new| all.iter().find(|c| c.id == new.id)) {
                Some(it) if all.len() > 1 => Page { body: col().w_full().gap(32.0).child(page.body).child(order(l, it, &all)), ..page },
                _ => page,
            }
        }
        None => {
            Page { key: format!("{role:?}"), ask: ask.into(), why: why.into(), body: connecting::list(m, l, role), main: None, skip: None }
        }
    }
}

/// One that is there.
pub fn change(m: &Model, l: &Look, now: i64, id: u64) -> Page {
    let key = format!("connection-{id}");
    let gone = |body: El, ask: &str| Page { key: key.clone(), ask: ask.into(), why: String::new(), body, main: None, skip: None };
    let Some(all) = &m.connections.value else { return gone(missing(l, m.connections.failed.as_ref()), "Settings") };
    let Some(it) = all.connections.iter().find(|c| c.id == id) else {
        return gone(l.soft("It may have been removed on another screen."), "This is not connected any more.");
    };
    let health = m.health.value.as_ref().and_then(|h| h.connections.iter().find(|c| c.id == id));
    let snag = health.map_or(it.snag.as_ref(), |h| h.snag.as_ref());
    let same: Vec<&Connection> = all.connections.iter().filter(|c| c.role == it.role).collect();

    let mut body = col().w_full().gap(32.0);
    let form = m.form.as_ref().filter(|f| f.id == Some(id));
    // Once it was changed and works, what was wrong before is old news.
    if let Some(s) = snag.filter(|_| form.is_none_or(|f| f.done.is_none())) {
        body = body.child(if words::needs_you(s.cause) {
            notice(l, "snag", None, &s.said)
        } else {
            let until = s
                .until
                .map_or_else(|| "It goes on by itself.".into(), |at| format!("It goes on by itself {}.", words::until(at, m.clock, now)));
            row()
                .key("snag")
                .role("status")
                .w_full()
                .gap(12.0)
                .child(sign(&icons::CLOCK, 24.0, l.c.soft))
                .child(l.body(format!("{} {until}", s.said)).grow(1.0).shrink())
        });
    }
    if form.is_none_or(|f| f.done.is_none()) {
        for (i, hint) in it.hints.iter().enumerate() {
            body = body.child(l.soft(hint.clone()).key(format!("hint-{i}")));
        }
    }
    let (mut main, mut skip) = (None, None);
    match form {
        Some(form) => {
            let fields = form::fields(l, form);
            // Without a button at the foot there was only "Try it now", and what came of that is said beside it.
            let tried = if form.changed() { None } else { form::trouble(l, form) };
            body = body.child(if form.asks_door() {
                fields
            } else {
                col().w_full().gap(16.0).child(fields).child(ways(l, form)).child_if(tried)
            });
            if form.asks_door() {
                main = connecting::door(l, form, &format!("Sign in with {}", form::house(&form.part)));
                skip = Some(Button::new("by-hand", "Never mind", Loud::Plain).full(true).go(l, |m: &mut Model| {
                    if let Some(form) = &mut m.form {
                        form.by_hand = true;
                        form.door = form::Doorway::Shut;
                    }
                }));
            } else {
                main = (form.changed() && form.picks.is_empty()).then(|| {
                    let words = if form.busy { format!("Asking {}", it.name) } else { "Save".into() };
                    let main = Button::new("main", words, Loud::Main).full(true).busy(form.busy).go(l, form::connect).default_button();
                    connecting::with_trouble(l, form, main)
                });
            }
        }
        None => body = body.child(missing(l, m.parts.failed.as_ref())),
    }
    if same.len() > 1 && matches!(it.role, Role::Source | Role::Grabber | Role::Subtitles) {
        body = body.child(order(l, it, &same));
    }
    let key_of = format!("connection-{id}");
    // Without a catalogue nothing would have a name, so those stay. What was filled in can be forgotten.
    let stays = it.role == Role::Catalogue;
    if stays && it.settings.is_empty() {
        return Page { key, ask: format!("{} {}", it.name, job(it.role)), why: String::new(), body, main, skip };
    }
    let ask =
        if it.part == connecting::OWN { "arrtery fetches from Usenet by itself.".into() } else { format!("{} {}", it.name, job(it.role)) };
    let own = it.part == connecting::OWN;
    let mut lost = without(it.role, same.len() == 1, own).to_owned();
    // Whoever moves to another downloader need not lose what this one is half through with.
    let there = m.moving().filter(|o| it.role == Role::Grabber && o.grabber == it.name).count();
    if there > 0 && !own {
        let still = match there {
            1 => "One thing is still on its way there. Wait until it is here, and nothing has to be fetched twice.".to_owned(),
            n => format!(
                "{} things are still on their way there. Wait until they are here, and nothing has to be fetched twice.",
                words::number(n)
            ),
        };
        lost = format!("{still} {lost}");
    }
    let remove = if stays { "Forget what I filled in".to_owned() } else { format!("Remove {}", it.name) };
    body = body.child(hair(l)).child(if m.desk.sure.as_ref() == Some(&key_of) {
        sure(
            l,
            &if stays { "Forget what you filled in?".to_owned() } else { format!("Remove {}?", it.name) },
            &lost,
            &remove,
            "Keep it",
            move |m, _| m.disconnect(id),
        )
    } else {
        row().w_full().child(Button::new("remove", remove, Loud::Soft).small().go(l, move |m: &mut Model, tx: &mut Tx| {
            ask_first(m, &key_of, tx);
        }))
    });
    Page { key, ask, why: String::new(), body, main, skip }
}

/// Asking it whether it works, and signing in again where that is how it is done.
fn ways(l: &Look, form: &Form) -> El {
    let mut ways = row().w_full().flex_wrap().gap(8.0);
    if !form.picks.is_empty() {
        return ways;
    }
    if !form.busy && !form.changed() {
        ways = ways.child(Button::new("try", "Try it now", Loud::Soft).small().go(l, form::only_try));
    } else if form.busy && !form.changed() {
        ways = ways.child(Button::new("try", format!("Asking {}", form.part.name), Loud::Soft).small().busy(true).go(l, form::only_try));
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
fn order(l: &Look, it: &Connection, same: &[&Connection]) -> El {
    let (title, why) = match it.role {
        Role::Source => ("Which one goes first", "When two have an equally good copy, the first one gets it."),
        Role::Grabber => (
            "Which one goes first",
            "What the first one can get is fetched there. The next takes over when that comes to nothing, or when the first cannot work just now.",
        ),
        _ => ("Which one goes first", "The first one is asked first, and the next only when it has nothing."),
    };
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
    col().key("order").w_full().gap(10.0).child(l.heading(title)).child(l.soft(why)).child(list.child(hair(l)))
}
