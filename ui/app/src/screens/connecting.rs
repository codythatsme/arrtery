//! Connecting something new: which kind, then its form. Setup asks it step by step, Settings whenever somebody likes.

use super::page::{Page, missing};
use crate::api::types::*;
use crate::form::{self, Doorway, Form, Maybe, house};
use crate::model::Model;
use crate::theme::parts::{Button, Loud, hair, sign};
use crate::theme::{Theme, icons, type_};
use crate::words;
use rune::{El, col, el, row, text};

/// The one that is no way to talk to another program: arrtery fetches by itself.
pub const OWN: &str = "usenet";

/// What a connection is called beside others. arrtery's own way to Usenet is called after that unless somebody gives it a name,
/// and next to SABnzbd, which fetches from there too, nobody would guess what it is.
pub fn called(part: &str, name: &str) -> String {
    if part == OWN && name == "Usenet" { format!("arrtery ({name})") } else { name.to_owned() }
}

impl Model {
    pub fn choose_part(&mut self, id: &str) {
        self.draft.back = false;
        self.form = self.part(id).cloned().map(|part| Form::new(part, None));
    }
}

/// Everything that can do this job, to choose one from.
pub fn list(m: &Model, l: &Theme, role: Role) -> El {
    if m.parts.value.is_none() {
        return missing(l, m.parts.failed.as_ref());
    }
    let mut list = if l.setup { col().w_full().gap(10.) } else { col().w_full().child(hair(l)) };
    for part in m.parts_for(role) {
        let id = part.id.clone();
        // Beside the names of programs nobody would guess what this is.
        let name = called(&part.id, &part.name);
        let button = if l.setup {
            let glyph = match role {
                Role::MediaServer => &icons::SCREEN,
                Role::Source => &icons::SEARCH,
                Role::Subtitles => &icons::WORDS,
                _ => &icons::FETCH,
            };
            row()
                .border(1., l.c.line)
                .px(14.)
                .py(12.)
                .child(el().size(36., 36.).radius(10.).fill(l.c.bg).center().child(sign(glyph, 19., l.c.ink)))
        } else {
            row().py(18.)
        };
        list = list
            .child(
                button
                    .key(part.id.clone())
                    .role("button")
                    .w_full()
                    .gap(14.0)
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
                            .child(text(name).font(if l.setup { type_::STRONG } else { type_::HEADING }).color(l.c.ink))
                            .child_if(
                                (!part.about.is_empty())
                                    .then(|| if l.setup { l.small(part.about.clone()) } else { l.soft(part.about.clone()) }),
                            ),
                    )
                    .child(sign(&icons::ONWARD, 22.0, l.c.soft)),
            )
            .child_if((!l.setup).then(|| hair(l)));
    }
    list
}

/// The main button, with why it did not work right above it.
pub fn with_trouble(l: &Theme, form: &Form, main: El) -> El {
    if l.setup {
        return main;
    }
    col().w_full().gap(12.0).child_if(form::trouble(l, form)).child(main)
}

/// The form of the one that was chosen. `onward` is the way on once it works, `later` the way past it.
pub fn page(l: &Theme, form: &Form, onward: El, later: Option<El>) -> Page {
    let name = form.part.name.clone();
    let done = form.done.is_some();
    if let Some(on) = form.asks {
        let mut there = vec![format!("{} on the list", words::count(on.count as i64, "title"))];
        there.extend((on.yours > 0 && on.yours < on.count).then(|| format!("{} yours", words::thousands(on.yours as i64))));
        return Page {
            key: format!("{}-begins", form.part.id),
            ask: name,
            why: words::side_by_side(&there),
            body: form::beginning(l, on),
            main: None,
            skip: None,
        };
    }
    if let Some(waits) = &form.waits {
        return Page {
            key: format!("{}-waits", form.part.id),
            ask: "Waiting to download".into(),
            why: waits.clone(),
            body: form::whether_to_begin(l),
            main: None,
            skip: None,
        };
    }
    // Whoever has a site to search easily takes that account for this one.
    let why = match (done, form.part.id == OWN) {
        // The form says so itself after a test.
        (true, _) if form.tried.is_some() => "",
        (true, _) => "Connected",
        (false, true) => "News server account, not a search site",
        (false, false) => "",
    };
    // Once it works, the form has nothing left to ask.
    let body = if done && form.tried.is_none() { col().w_full() } else { form::view(l, form) };
    let main = if done {
        Some(onward)
    } else if form.asks_door() {
        door(l, form, &format!("Sign in with {}", house(&form.part)))
    } else if !form.picks.is_empty() {
        None
    } else {
        let words = if form.busy { "Connecting" } else { "Connect" };
        let main = Button::new("main", words, Loud::Main).full(true).busy(form.busy).go(l, form::connect).default_button();
        Some(with_trouble(l, form, main))
    };
    let other = if done {
        Some(Button::new("change", "Change", Loud::Plain).full(true).go(l, |m: &mut Model| {
            if let Some(form) = &mut m.form {
                form.done = None;
                form.tried = None;
            }
        }))
    } else if form.asks_door() {
        Some(Button::new("by-hand", "Enter by hand", Loud::Plain).full(true).go(l, |m: &mut Model| {
            if let Some(form) = &mut m.form {
                form.by_hand = true;
                form.door = Doorway::Shut;
            }
        }))
    } else {
        later
    };
    Page { key: format!("{:?}-{}", form.part.role, form.part.id), ask: name, why: why.into(), body, main, skip: other }
}

/// To the other page and back. While that one is open there is nothing to press here.
pub fn door(l: &Theme, form: &Form, words: &str) -> Option<El> {
    (!matches!(form.door, Doorway::Open(_))).then(|| {
        Button::new("main", words, Loud::Main).full(true).glyph(&icons::AWAY).busy(form.door == Doorway::Opening).go(l, form::knock)
    })
}
