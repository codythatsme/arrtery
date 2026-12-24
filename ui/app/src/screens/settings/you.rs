//! The owner's own: the password, and keys for programs that talk to arrtery.

use super::super::page::{Page, missing};
use super::super::setup::too_short;
use super::sure;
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
        Some(("password", "Fill in the password you have now.".to_owned()))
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
                    1 => " One key for another program still works.".into(),
                    n => format!(" {} keys for other programs still work.", words::number(n as usize)),
                };
                m.say(format!("Your password is changed. Every other browser is signed out.{keys}"), tx);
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
        .label("Change your password")
        .child(
            Field::new("password", "The password you have now", &m.desk.now)
                .secret(m.desk.shown)
                .autofill(Autofill::CurrentPassword)
                .wrong(wrong("password"))
                .build(l, |m| Some(&mut m.desk.now), |_, tx| to_field("new", tx), Some(eye)),
        )
        .child(
            Field::new("new", "The new one", &m.desk.new)
                .secret(m.desk.shown)
                .autofill(Autofill::NewPassword)
                .help("At least 8 characters. A short sentence is easy to remember.")
                .wrong(wrong("new"))
                .build(l, |m| Some(&mut m.desk.new), change, None),
        );
    // A key was not made with the password, so another password alone does not end it. Whoever changes theirs because
    // they do not trust somebody has to know.
    let keys = m.keys.value.as_ref().map_or(0, |k| k.keys.len());
    let body = body.child_if((keys > 0).then(|| {
        let (label, help) = if keys == 1 {
            ("End the key for another program too".to_owned(), "It works without your password, and would go on opening everything.")
        } else {
            (format!("End the {keys} keys for other programs too"), "They work without your password, and would go on opening everything.")
        };
        switch(l, "end-keys", &label, help, m.desk.end_keys, |m: &mut Model| m.desk.end_keys = !m.desk.end_keys)
    }));
    let why = m.owner.value.as_ref().map_or_else(String::new, |o| format!("You sign in as {}. ", o.name));
    Page {
        key: "change-password".into(),
        ask: "Another password.".into(),
        why: format!("{why}Every other phone and computer is signed out, and signs in again with the new one."),
        body,
        main: Some(Button::new("main", "Change it", Loud::Main).full(true).busy(m.draft.busy).go(l, change).default_button()),
        skip: None,
    }
}

fn make(m: &mut Model, tx: &mut Tx) {
    if m.draft.busy {
        return;
    }
    let name = m.desk.key.text.trim().to_owned();
    if name.is_empty() {
        let said = "Give it a name, so that you know later what it was for.".to_owned();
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
    m.say(format!("{} can no longer talk to arrtery.", was.name), tx);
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
                m.say(if went.is_ok() { "Copied." } else { "This page may not copy. Select the key and copy it yourself." }, tx);
            });
        };
        return Page {
            key: "key-made".into(),
            ask: format!("The key for {}.", made.name),
            why: "Copy it now. arrtery keeps only a fingerprint of it and cannot show it again.".into(),
            body: col()
                .w_full()
                .py(18.0)
                .px(18.0)
                .radius(14.0)
                .fill(l.c.raised)
                .border(1.0, l.c.edge)
                .child(text(made.key.clone()).key("the-key").font(type_::STRONG).color(l.c.ink).wrap_anywhere().selectable(true).w_full()),
            main: Some(Button::new("main", "Copy it", Loud::Main).full(true).go(l, copy)),
            skip: Some(Button::new("done", "I have it", Loud::Plain).full(true).go(l, |m: &mut Model| m.desk.made = None)),
        };
    }
    let mut body = col().w_full();
    match &m.keys.value {
        None => body = body.child(missing(l, m.keys.failed.as_ref())),
        Some(all) => {
            for k in &all.keys {
                let id = k.id;
                let this = format!("key-{id}");
                let used = k.used.map_or_else(|| "never used".to_owned(), |at| format!("last used {}", words::ago(at, m.clock, now)));
                let only = if k.read_only { "May only look. " } else { "" };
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
                            .child(l.small(format!("{only}Made {}, {used}", words::ago(k.made, m.clock, now)))),
                    )
                    .child({
                        let this = this.clone();
                        Button::new("end", "End it", Loud::Soft).small().label(format!("End it: the key for {}", k.name)).go(
                            l,
                            move |m: &mut Model| {
                                m.desk.sure = Some(this.clone());
                            },
                        )
                    });
                let mut whole = col().key(this.clone()).w_full().py(14.0).gap(12.0).child(line);
                if m.desk.sure.as_ref() == Some(&this) {
                    whole = whole.child(sure(
                        l,
                        &format!("End the key for {}?", k.name),
                        "Whatever uses it can no longer talk to arrtery, from this moment on.",
                        "End it",
                        "Keep it",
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
        ask: "Keys for other programs.".into(),
        why: "A script or a screen in the hall can use arrtery with a key instead of your password. Each can do everything you can, unless it may only look.".into(),
        body,
        main: Some(Button::new("main", "Make a key", Loud::Main).full(true).busy(m.draft.busy).go(l, make).default_button()),
        skip: None,
    }
}

fn new_key(m: &Model, l: &Look) -> El {
    let wrong = m.draft.wrong.as_ref().filter(|w| w.field() == Some("name")).map(Failure::said);
    let name = Field::new("name", "What is it for?", &m.desk.key)
        .placeholder("Hall display")
        .help("You see this name in the list, and nobody else does.")
        .wrong(wrong)
        .build(l, |m| Some(&mut m.desk.key), make, None);
    let help = "For a screen or a home that dims the lights: it sees who is watching and what is there, and changes nothing.";
    let only = switch(l, "only-looks", "It may only look", help, m.desk.only_looks, |m: &mut Model| m.desk.only_looks = !m.desk.only_looks);
    col().w_full().gap(20.0).child(name).child(only)
}
