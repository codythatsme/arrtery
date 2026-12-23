//! Connecting something new: which kind, then its form. Setup asks it step by step, Settings whenever somebody likes.

use super::page::{Page, missing};
use crate::api::types::*;
use crate::form::{self, Doorway, Form};
use crate::look::parts::{Button, Loud, hair, sign};
use crate::look::{Look, icons, type_};
use crate::model::Model;
use rune::{El, col, row, text};

impl Model {
    pub fn choose_part(&mut self, id: &str) {
        self.draft.back = false;
        self.form = self.part(id).cloned().map(|part| Form::new(part, None));
    }
}

/// Everything that can do this job, to choose one from.
pub fn list(m: &Model, l: &Look, role: Role) -> El {
    if m.parts.value.is_none() {
        return missing(l, m.parts.failed.as_ref());
    }
    let mut list = col().w_full().child(hair(l));
    for part in m.parts_for(role) {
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
                    .on_press(move |m: &mut Model| m.choose_part(&id))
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
    list
}

/// The form of the one that was chosen. `onward` is the way on once it works, `later` the way past it.
pub fn page(l: &Look, form: &Form, onward: El, later: Option<El>) -> Page {
    let name = form.part.name.clone();
    let done = form.done.is_some();
    let (ask, why) = if done {
        (format!("Your {name} is connected."), String::new())
    } else if form.asks_door() || !form.picks.is_empty() {
        (format!("Sign in to {name}."), String::new())
    } else {
        // "Your" fits before all of them: a program, an account, or "Newznab site".
        (format!("Connect your {name}."), form.part.about.clone())
    };
    // Once it works, the form has nothing left to ask.
    let body = if done && form.tried.is_none() { col().w_full().child(l.soft("Carry on, or change it.")) } else { form::view(l, form) };
    let main = if done {
        Some(onward)
    } else if form.asks_door() {
        door(l, form, &format!("Sign in with {name}"))
    } else if !form.picks.is_empty() {
        None
    } else {
        let words = if form.busy { format!("Asking {name}") } else { "Connect".into() };
        Some(Button::new("main", words, Loud::Main).full(true).busy(form.busy).go(l, form::connect).default_button())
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
        later
    };
    Page { key: format!("{:?}-{}", form.part.role, form.part.id), ask, why, body, main, skip: other }
}

/// To the other page and back. While that one is open there is nothing to press here.
pub fn door(l: &Look, form: &Form, words: &str) -> Option<El> {
    (!matches!(form.door, Doorway::Open(_))).then(|| {
        Button::new("main", words, Loud::Main)
            .full(true)
            .glyph(&icons::AWAY)
            .busy(form.door == Doorway::Opening)
            .go(l, form::knock)
    })
}
