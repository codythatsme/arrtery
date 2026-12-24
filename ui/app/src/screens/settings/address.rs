//! Under which address arrtery is reached, for the links in its messages. Most people never see this: arrtery remembers
//! the one they came by.

use super::super::page::{Page, missing};
use super::{save, saved};
use crate::api::Failure;
use crate::api::asks;
use crate::api::types::Address;
use crate::form::switch;
use crate::look::Look;
use crate::look::parts::Field;
use crate::model::{Corner, Model, Route, to_field};
use rune::{TextEdit, Tx, col};

/// What somebody types here, before it is kept.
pub struct Links {
    pub address: TextEdit,
    pub none: bool,
}
impl Links {
    pub fn of(was: &Address) -> Links {
        Links { address: TextEdit::new(was.address.clone().unwrap_or_default()), none: !was.links }
    }
    fn changed(&self, was: &Address) -> bool {
        self.none == was.links || !self.none && self.address.text.trim() != was.address.as_deref().unwrap_or_default()
    }
}

/// In a line, for the page that leads here.
pub fn in_short(a: &Address) -> String {
    match (a.links, a.address.as_ref().or(a.seen.as_ref())) {
        (false, _) => "Messages have no links".into(),
        (true, Some(at)) => at.clone(),
        (true, None) => "Not known yet, so messages have no links".into(),
    }
}

fn keep(m: &mut Model, tx: &mut Tx) {
    let Some(links) = &m.desk.links else { return };
    if m.draft.busy || !m.address.value.as_ref().is_some_and(|was| links.changed(was)) {
        return;
    }
    let ask = asks::set_address(links.address.text.trim(), !links.none);
    m.draft.busy = true;
    m.draft.wrong = None;
    m.api.send(ask, |m, reply, tx| {
        m.draft.busy = false;
        match reply {
            Ok(new) => {
                m.address.value = Some(new);
                if m.route == Route::Setting(Corner::Address) {
                    saved(m, tx);
                }
            }
            Err(why) => {
                m.draft.wrong = Some(why);
                to_field("address", tx);
            }
        }
    });
    let _ = tx;
}

pub fn view(m: &Model, l: &Look) -> Page {
    let was = m.address.value.as_ref();
    let body = match (&m.desk.links, was) {
        (Some(links), Some(was)) => {
            let help: String = match &was.seen {
                Some(_) => "This is the one you came by, and arrtery goes by it as long as you fill in no other.".into(),
                None => "Such as https://arrtery.example. You have only opened arrtery on the machine it runs on so far, and that leads nowhere from a phone.".into(),
            };
            let mut body = col().w_full().gap(24.0);
            if !links.none {
                let field = Field::new("address", "Address", &links.address)
                    .address()
                    .placeholder(was.seen.clone().unwrap_or_default())
                    .help(help)
                    .wrong(m.draft.wrong.as_ref().filter(|w| w.field() == Some("address")).map(Failure::said))
                    .build(l, |m| m.desk.links.as_mut().map(|w| &mut w.address), keep, None);
                body = body.child(field);
            }
            body.child(switch(l, "no-links", "No links in messages", "", links.none, |m: &mut Model| {
                if let Some(links) = &mut m.desk.links {
                    links.none = !links.none;
                }
            }))
        }
        _ => missing(l, m.address.failed.as_ref()),
    };
    let changed = m.desk.links.as_ref().is_some_and(|links| was.is_some_and(|was| links.changed(was)));
    Page {
        key: "address".into(),
        ask: "Where you reach arrtery.".into(),
        why: "A message that a film is ready can lead to its page. For that arrtery has to know what you type to open it.".into(),
        body,
        main: Some(save(l, m, changed, keep)),
        skip: None,
    }
}
