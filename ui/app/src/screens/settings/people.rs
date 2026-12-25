//! People who ask, and whether they get what they ask for without a yes.

use super::super::page::{Page, missing};
use crate::api::asks;
use crate::api::types::*;
use crate::form::Maybe;
use crate::look::parts::{Button, Loud, chip, chips, empty, hair};
use crate::look::{Look, icons};
use crate::model::{Corner, Model, Route};
use crate::words;
use rune::{El, Tx, col, row};

/// The line in Settings about them.
pub fn in_short(all: &[Requester]) -> String {
    let names = |approve| all.iter().filter(|r| r.approve == approve).map(|r| r.name.clone()).collect::<Vec<_>>();
    let (always, ask) = (names(Approve::Always), names(Approve::Ask));
    match (always.is_empty(), ask.is_empty()) {
        (true, _) => "You say yes or no to everything".into(),
        (_, true) => "Everybody gets what they ask for".into(),
        _ if always.len() > 3 => format!("Always yes to {} of them", always.len()),
        _ => format!("Always yes to {}", words::listed(&always)),
    }
}

impl Model {
    /// Two entries turn out to be one person.
    fn same_person(&mut self, id: u64, other: u64, tx: &mut Tx) {
        self.desk.sure = None;
        let Some(all) = &mut self.requesters.value else { return };
        let Some(at) = all.requesters.iter().position(|r| r.id == id) else { return };
        let was = all.requesters.remove(at);
        self.say("Good. They are one person from now on.", tx);
        self.tell(
            asks::same_person(id, other),
            |m, _, _| {
                m.load(asks::requesters(), |m| &mut m.requesters);
                m.load(asks::people(), |m| &mut m.people);
            },
            move |m| {
                if let Some(all) = &mut m.requesters.value {
                    all.requesters.insert(at.min(all.requesters.len()), was);
                }
            },
        );
    }
    /// The screen moves at once, and moves back if the server says no.
    fn approve(&mut self, id: u64, approve: Approve, tx: &mut Tx) {
        let Some(it) = self.requesters.value.as_mut().and_then(|r| r.requesters.iter_mut().find(|r| r.id == id)) else { return };
        let was = std::mem::replace(&mut it.approve, approve);
        if was == approve {
            return;
        }
        let words = if approve == Approve::Always {
            format!("What {} asks for is on the list at once.", it.name)
        } else {
            format!("What {} asks for waits for your yes.", it.name)
        };
        self.say(words, tx);
        self.tell(
            asks::set_approve(id, approve),
            |_, _, _| {},
            move |m| {
                if let Some(it) = m.requesters.value.as_mut().and_then(|r| r.requesters.iter_mut().find(|r| r.id == id)) {
                    it.approve = was;
                }
            },
        );
    }
}

pub fn view(m: &Model, l: &Look) -> Page {
    let mut body = col().w_full();
    let mut skip = None;
    match &m.requesters.value {
        None => body = body.child(missing(l, m.requesters.failed.as_ref())),
        Some(all) if all.requesters.is_empty() => {
            body = body.child(empty(
                l,
                "Nobody has asked yet",
                "Whoever adds something to a watchlist that arrtery is connected to shows up here.",
            ));
            if !m.parts_for(Role::Requests).is_empty() && m.connected(Role::Requests).is_none() {
                skip = Some(
                    Button::new("add", "Let people ask", Loud::Soft)
                        .full(true)
                        .glyph(&icons::PLUS)
                        .go(l, |m: &mut Model, tx: &mut Tx| m.go(Route::Setting(Corner::Connect(Role::Requests)), tx)),
                );
            }
        }
        Some(all) => body = body.child(rows(l, all, &|person| same(m, l, person))),
    }
    Page {
        key: "people".into(),
        ask: "Who may ask.".into(),
        why: "What somebody asks for waits under Requests for your yes. For people you trust, arrtery can take it as said.".into(),
        body,
        main: None,
        skip,
    }
}

/// Everybody who asks, how often they did, and whether they get it without a yes.
/// `more`: what else can be done about one of them.
pub fn rows(l: &Look, all: &Requesters, more: &dyn Fn(&Requester) -> Option<El>) -> El {
    let mut body = col().role("list").label("People who ask").w_full();
    for person in &all.requesters {
        let id = person.id;
        let often = match person.asked {
            0 => "has not asked yet".to_owned(),
            1 => "asked once".into(),
            n => format!("asked {} times", words::thousands(n as i64)),
        };
        let answer = |approve: Approve, words: &str| {
            chip(l, format!("{approve:?}"), words, person.approve == approve, move |m: &mut Model, tx: &mut Tx| m.approve(id, approve, tx))
        };
        body = body.child(hair(l)).child(
            row()
                .key(format!("person-{id}"))
                .role("listitem")
                .w_full()
                .flex_wrap()
                .gap(12.0)
                .py(16.0)
                .items_center()
                .child(
                    col()
                        .grow(1.0)
                        .shrink()
                        .min_w(150.0)
                        .gap(2.0)
                        .child(l.strong(person.name.clone()))
                        .child(l.small(format!("{}, {often}", person.through))),
                )
                .child(
                    chips(
                        &format!("What {} asks for", person.name),
                        [answer(Approve::Always, "Always yes"), answer(Approve::Ask, "Ask me")],
                    )
                    .w_fit(),
                )
                .child_if(more(person)),
        );
    }
    body.child(hair(l))
}

/// Somebody who watches on one server and asks through another has two names here, and nobody but the owner knows that they
/// are one. It cannot be taken back, so what becomes of it is said before the names to choose from.
fn same(m: &Model, l: &Look, person: &Requester) -> Option<El> {
    let id = person.id;
    let mut others: Vec<Person> =
        m.people.value.iter().flat_map(|p| &p.people).map(|p| Person { id: p.id, name: p.name.clone() }).collect();
    others.extend(m.requesters.value.iter().flat_map(|r| &r.requesters).map(|r| Person { id: r.id, name: r.name.clone() }));
    others.retain(|o| o.id != id);
    others.sort_by(|a, b| a.name.cmp(&b.name));
    others.dedup_by_key(|o| o.id);
    if others.is_empty() {
        return None;
    }
    let key = format!("same-{id}");
    if m.desk.sure.as_ref() != Some(&key) {
        let ask = Button::new("same", "The same person as\u{2026}", Loud::Plain)
            .small()
            .label(format!("The same person as\u{2026} {}", person.name));
        return Some(row().w_full().child(ask.go(l, move |m: &mut Model, tx: &mut Tx| {
            m.desk.sure = Some(key.clone());
            tx.scroll_into_view("same");
        })));
    }
    let name = |o: &Person| {
        let other = o.id;
        Button::new(format!("is-{other}"), o.name.clone(), Loud::Soft)
            .small()
            .label(format!("{} is {}", person.name, o.name))
            .go(l, move |m: &mut Model, tx: &mut Tx| m.same_person(id, other, tx))
    };
    Some(
        col()
            .key("same")
            .w_full()
            .gap(12.0)
            .child(l.soft(format!("Who is {} as well? What both asked for and watched goes together, for good.", person.name)))
            .child(
                row()
                    .w_full()
                    .flex_wrap()
                    .gap(8.0)
                    .children(others.iter().map(name).collect::<Vec<_>>())
                    .child(Button::new("no", "Nobody else", Loud::Plain).small().go(l, |m: &mut Model| m.desk.sure = None)),
            ),
    )
}
