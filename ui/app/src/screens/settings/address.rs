//! Under which address arrtery is reached, for the links in its messages. Most people never see this: arrtery remembers
//! the one they came by.

use super::super::page::{Page, missing};
use super::{save, saved};
use crate::api::Failure;
use crate::api::asks;
use crate::api::types::Address;
use crate::form::switch;
use crate::theme::Theme;
use crate::theme::parts::Field;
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
        (false, _) => "No links".into(),
        (true, Some(at)) => at.clone(),
        (true, None) => "Unknown".into(),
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

pub fn view(m: &Model, l: &Theme) -> Page {
    let was = m.address.value.as_ref();
    let body = match (&m.desk.links, was) {
        (Some(links), Some(was)) => {
            // Else the one they came by stands in the field already.
            let help = if was.seen.is_none() { "Example: https://arrtery.example" } else { "" };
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
        ask: "Address".into(),
        why: "For links in messages".into(),
        body,
        main: Some(save(l, m, changed, keep)),
        skip: None,
    }
}
