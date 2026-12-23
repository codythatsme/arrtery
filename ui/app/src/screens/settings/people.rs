//! People who ask, and whether they get what they ask for without a yes.

use super::super::page::{Page, missing};
use crate::api::asks;
use crate::api::types::*;
use crate::look::parts::{Button, Loud, chip, chips, empty, hair};
use crate::look::{Look, icons};
use crate::model::{Corner, Model, Route};
use crate::words;
use rune::{Tx, col, row};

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
        Some(all) => {
            for person in &all.requesters {
                let id = person.id;
                let often = match person.asked {
                    0 => "has not asked yet".to_owned(),
                    1 => "asked once".into(),
                    n => format!("asked {} times", words::thousands(n as i64)),
                };
                let answer = |approve: Approve, words: &str| {
                    chip(l, format!("{approve:?}"), words, person.approve == approve, move |m: &mut Model, tx: &mut Tx| {
                        m.approve(id, approve, tx)
                    })
                };
                body = body.child(hair(l)).child(
                    row()
                        .key(format!("person-{id}"))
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
                        ),
                );
            }
            body = body.child(hair(l));
        }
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
