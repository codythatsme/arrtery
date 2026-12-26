//! The owner's own: the password, and keys for programs that talk to arrtery.

use super::super::page::{Page, missing};
use super::super::setup::{LEAST_PASSWORD, too_short};
use super::{ask_first, sure};
use crate::api::Failure;
use crate::api::asks;
use crate::api::types::Session;
use crate::form::{Maybe, switch};
use crate::look::parts::{Button, Field, Loud, hair};
use crate::look::{Look, type_};
use crate::model::{Corner, Model, Route, to_field};
use crate::words;
use rune::{Autofill, El, TextEdit, Tx, col, row, text};

fn change(m: &mut Model, tx: &mut Tx) {
    if m.draft.busy {
        return;
    }
    let wrong = if m.desk.now.text.is_empty() {
        Some(("password", "Enter your current password".to_owned()))
    } else {
        too_short(&m.desk.new.text).map(|said| ("new", said))
    };
    if let Some((field, said)) = wrong {
        m.draft.wrong = Some(Failure::No { code: "empty".into(), said, field: Some(field.into()) });
        to_field(field, tx);
        return;
    }
    m.draft.busy = true;
    m.draft.wrong = None;
    m.api.send(asks::set_password(&m.desk.now.text, &m.desk.new.text, m.desk.end_keys), |m, reply, tx| {
        m.draft.busy = false;
        match reply {
            Ok(changed) => {
                m.owner.value = Some(Session { name: changed.name });
                m.go_from(&Route::Setting(Corner::Password), Route::Settings, tx);
                let keys = match changed.keys {
                    0 => String::new(),
                    n => format!(" · {} still valid", words::count(n as i64, "API key")),
                };
                m.say(format!("Password changed{keys}"), tx);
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

pub fn password(m: &Model, l: &Look) -> Page {
    let wrong = |field: &str| m.draft.wrong.as_ref().filter(|w| w.field() == Some(field)).map(Failure::said);
    let eye: fn(&mut Model) = |m| m.desk.shown = !m.desk.shown;
    let body = col()
        .w_full()
        .gap(22.0)
        .role("form")
        .label("Password")
        .child(
            Field::new("password", "Current password", &m.desk.now)
                .secret(m.desk.shown)
                .autofill(Autofill::CurrentPassword)
                .wrong(wrong("password"))
                .build(l, |m| Some(&mut m.desk.now), |_, tx| to_field("new", tx), Some(eye)),
        )
        .child(
            Field::new("new", "New password", &m.desk.new)
                .secret(m.desk.shown)
                .autofill(Autofill::NewPassword)
                .help(format!("At least {LEAST_PASSWORD} characters"))
                .wrong(wrong("new"))
                .build(l, |m| Some(&mut m.desk.new), change, None),
        );
    // A key was not made with the password, so another password alone does not end it. Whoever changes theirs because
    // they do not trust somebody has to know.
    let keys = m.keys.value.as_ref().map_or(0, |k| k.keys.len());
    let body = body.child_if((keys > 0).then(|| {
        let label = format!("Revoke {} too", words::count(keys as i64, "API key"));
        switch(l, "end-keys", &label, "", m.desk.end_keys, |m: &mut Model| m.desk.end_keys = !m.desk.end_keys)
    }));
    let why = m.owner.value.iter().map(|o| o.name.clone()).chain(["signs out other devices".to_owned()]);
    Page {
        key: "change-password".into(),
        ask: "Password".into(),
        why: words::side_by_side(&why.collect::<Vec<_>>()),
        body,
        main: Some(Button::new("main", "Change", Loud::Main).full(true).busy(m.draft.busy).go(l, change).default_button()),
        skip: None,
    }
}

fn make(m: &mut Model, tx: &mut Tx) {
    if m.draft.busy {
        return;
    }
    let name = m.desk.key.text.trim().to_owned();
    if name.is_empty() {
        let said = "Enter a name".to_owned();
        m.draft.wrong = Some(Failure::No { code: "empty".into(), said, field: Some("name".into()) });
        to_field("name", tx);
        return;
    }
    m.draft.busy = true;
    m.draft.wrong = None;
    m.api.send(asks::make_key(&name, m.desk.only_looks), |m, reply, _| {
        m.draft.busy = false;
        match reply {
            Ok(made) => {
                m.desk.made = Some(made);
                m.desk.key = TextEdit::default();
                m.desk.only_looks = false;
                m.load(asks::keys(), |m| &mut m.keys);
            }
            Err(why) => m.draft.wrong = Some(why),
        }
    });
}

fn end(m: &mut Model, id: u64, tx: &mut Tx) {
    m.desk.sure = None;
    let Some(keys) = &mut m.keys.value else { return };
    let Some(at) = keys.keys.iter().position(|k| k.id == id) else { return };
    let was = keys.keys.remove(at);
    m.say("Revoked", tx);
    m.tell(
        asks::drop_key(id),
        |_, _, _| {},
        move |m| {
            if let Some(keys) = &mut m.keys.value {
                keys.keys.insert(at.min(keys.keys.len()), was);
            }
        },
    );
}

pub fn keys(m: &Model, l: &Look, now: i64) -> Page {
    if let Some(made) = &m.desk.made {
        let key = made.key.clone();
        let copy = move |_: &mut Model, tx: &mut Tx| {
            tx.copy_then(key.clone(), |m: &mut Model, went, tx| {
                m.say(if went.is_ok() { "Copied" } else { "Select and copy it yourself" }, tx);
            });
        };
        return Page {
            key: "key-made".into(),
            ask: made.name.clone(),
            why: "API key, shown only once".into(),
            body: col()
                .w_full()
                .py(18.0)
                .px(18.0)
                .radius(14.0)
                .fill(l.c.raised)
                .border(1.0, l.c.edge)
                .child(text(made.key.clone()).key("the-key").font(type_::STRONG).color(l.c.ink).wrap_anywhere().selectable(true).w_full()),
            main: Some(Button::new("main", "Copy", Loud::Main).full(true).go(l, copy)),
            skip: Some(Button::new("done", "Done", Loud::Plain).full(true).go(l, |m: &mut Model| m.desk.made = None)),
        };
    }
    let mut body = col().w_full();
    match &m.keys.value {
        None => body = body.child(missing(l, m.keys.failed.as_ref())),
        Some(all) => {
            for k in &all.keys {
                let id = k.id;
                let this = format!("key-{id}");
                let used = k.used.map_or_else(|| "never used".to_owned(), |at| format!("used {}", words::ago(at, m.clock, now)));
                let only = if k.read_only { "Read-only · " } else { "" };
                let line = row()
                    .w_full()
                    .gap(12.0)
                    .items_center()
                    .child(
                        col()
                            .grow(1.0)
                            .shrink()
                            .gap(2.0)
                            .child(l.strong(k.name.clone()))
                            .child(l.small(format!("{only}made {} · {used}", words::ago(k.made, m.clock, now)))),
                    )
                    .child({
                        let this = this.clone();
                        Button::new("end", "Revoke", Loud::Soft)
                            .small()
                            .label(format!("Revoke {}", k.name))
                            .go(l, move |m: &mut Model, tx: &mut Tx| ask_first(m, &this, tx))
                    });
                let mut whole = col().key(this.clone()).w_full().py(14.0).gap(12.0).child(line);
                if m.desk.sure.as_ref() == Some(&this) {
                    whole = whole.child(sure(
                        l,
                        &format!("Revoke {}?", k.name),
                        "",
                        "Revoke",
                        "Cancel",
                        move |m, tx| end(m, id, tx),
                    ));
                }
                body = body.child(hair(l)).child(whole);
            }
            if !all.keys.is_empty() {
                body = body.child(hair(l)).child(rune::el().h(28.0));
            }
            body = body.child(new_key(m, l));
        }
    }
    Page {
        key: "keys".into(),
        ask: "API keys".into(),
        why: String::new(),
        body,
        main: Some(Button::new("main", "Create", Loud::Main).full(true).busy(m.draft.busy).go(l, make).default_button()),
        skip: None,
    }
}

fn new_key(m: &Model, l: &Look) -> El {
    let wrong = m.draft.wrong.as_ref().filter(|w| w.field() == Some("name")).map(Failure::said);
    let name = Field::new("name", "New key", &m.desk.key).placeholder("Hall display").wrong(wrong).build(
        l,
        |m| Some(&mut m.desk.key),
        make,
        None,
    );
    let only = switch(l, "only-looks", "Read-only", "Otherwise it can do all you can", m.desk.only_looks, |m: &mut Model| m.desk.only_looks = !m.desk.only_looks);
    col().w_full().gap(20.0).child(name).child(only)
}
