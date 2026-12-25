//! Connecting something new: which kind, then its form. Setup asks it step by step, Settings whenever somebody likes.

use super::page::{Page, missing};
use crate::api::types::*;
use crate::form::{self, Doorway, Form, Maybe, house};
use crate::look::parts::{Button, Loud, hair, sign};
use crate::look::{Look, icons, type_};
use crate::model::Model;
use crate::words;
use rune::{El, col, row, text};

/// The one that is no way to talk to another program: arrtery fetches by itself.
pub const OWN: &str = "usenet";

/// What a connection is called beside others. arrtery's own way to Usenet is called after that unless somebody gives it a name,
/// and next to SABnzbd, which fetches from there too, nobody would guess what it is.
pub fn called(part: &str, name: &str) -> String {
    if part == OWN && name == "Usenet" { format!("arrtery, from {name}") } else { name.to_owned() }
}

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
        // Beside the names of programs nobody would guess what this is.
        let name = called(&part.id, &part.name);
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
                            .child(text(name).font(type_::HEADING).color(l.c.ink))
                            .child(l.soft(part.about.clone())),
                    )
                    .child(sign(&icons::ONWARD, 22.0, l.c.soft)),
            )
            .child(hair(l));
    }
    list
}

/// What it asks for, and what is true once it works, in words that fit what it is: a program, an account, a place to
/// write to.
fn sentences(part: &Part) -> (String, String) {
    let name = &part.name;
    match part.role {
        _ if part.id == OWN => ("Your account at a news server.".into(), format!("arrtery fetches from {name} by itself.")),
        Role::Notifier => ("Where should messages go?".into(), "arrtery can send you messages.".into()),
        Role::Subtitles => (format!("Your account at {name}."), format!("Your account at {name} is connected.")),
        Role::Requests => ("Hear what people would like.".into(), "arrtery hears what people would like.".into()),
        Role::Catalogue => (format!("Your key for {name}."), format!("{name} knows your key.")),
        // "Your" fits before the rest of them: a program, or "Newznab site".
        _ => (format!("Connect your {name}."), format!("Your {name} is connected.")),
    }
}

/// Why somebody is asked what downloads.
pub fn who_fetches(m: &Model) -> &'static str {
    if m.parts_for(Role::Grabber).iter().any(|p| p.id == OWN) {
        "arrtery decides what to get. It can fetch from Usenet by itself, or leave that to a program you have."
    } else {
        "arrtery decides what to get. This is the program that fetches it."
    }
}

/// What somebody should know who sees this form for the first time.
fn why(part: &Part) -> String {
    if part.id == OWN {
        return "A news server is where everything on Usenet lies. You rent a way in, by the month or by the gigabyte, and get an address, a name and a password for it. It is another one than the site that you search.".into();
    }
    part.about.clone()
}

/// The main button, with why it did not work right above it.
pub fn with_trouble(l: &Look, form: &Form, main: El) -> El {
    col().w_full().gap(12.0).child_if(form::trouble(l, form)).child(main)
}

/// The form of the one that was chosen. `onward` is the way on once it works, `later` the way past it.
pub fn page(l: &Look, form: &Form, onward: El, later: Option<El>) -> Page {
    let name = form.part.name.clone();
    let done = form.done.is_some();
    if let Some(on) = form.asks {
        let whose = match on.yours {
            0 => String::new(),
            yours if yours == on.count => "All of them are yours, and what you ask for needs nobody's yes. ".into(),
            yours => format!("{} of them are yours, and what you ask for needs nobody's yes. ", words::thousands(yours as i64)),
        };
        return Page {
            key: format!("{}-begins", form.part.id),
            ask: format!("{} titles are on the list already.", words::thousands(on.count as i64)),
            why: format!("{whose}What should arrtery go by?"),
            body: form::beginning(l, on),
            main: None,
            skip: None,
        };
    }
    if let Some(waits) = &form.waits {
        return Page {
            key: format!("{}-waits", form.part.id),
            ask: "There is much to fetch already.".into(),
            why: waits.clone(),
            body: form::whether_to_begin(l),
            main: None,
            skip: None,
        };
    }
    let (ask, why) = if done {
        (sentences(&form.part).1, String::new())
    } else if form.asks_door() || !form.picks.is_empty() {
        // Nobody should have to sign in somewhere without knowing what for.
        (format!("Sign in to {}.", house(&form.part)), if form.picks.is_empty() { form.part.about.clone() } else { String::new() })
    } else {
        (sentences(&form.part).0, why(&form.part))
    };
    // Once it works, the form has nothing left to ask.
    let body = if done && form.tried.is_none() { col().w_full().child(l.soft("Carry on, or change it.")) } else { form::view(l, form) };
    let main = if done {
        Some(onward)
    } else if form.asks_door() {
        door(l, form, &format!("Sign in with {}", house(&form.part)))
    } else if !form.picks.is_empty() {
        None
    } else {
        let words = if form.busy { format!("Asking {name}") } else { "Connect".into() };
        let main = Button::new("main", words, Loud::Main).full(true).busy(form.busy).go(l, form::connect).default_button();
        Some(with_trouble(l, form, main))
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
        Button::new("main", words, Loud::Main).full(true).glyph(&icons::AWAY).busy(form.door == Doorway::Opening).go(l, form::knock)
    })
}
