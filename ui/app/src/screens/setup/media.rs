//! The owner can sign in with a media server or supply its connection details.
use super::{Doorway, Form, Model, Page, Theme, choice, connection_page, either, form, icons, onward};
use crate::api::types::Given;
use crate::form::Maybe;
use crate::theme::parts::{Button, Loud, dots};
use rune::{El, LiveRegion, col, row};

fn methods(m: &mut Model) {
    let Some(form) = &m.form else { return };
    let saved = form.done.as_ref().or_else(|| m.connections.value.as_ref()?.connections.iter().find(|c| Some(c.id) == form.id));
    let mut fresh = Form::new(form.part.clone(), saved);
    fresh.by_hand = false;
    m.form = Some(fresh);
}

fn options(l: &Theme, form: &Form) -> El {
    let sign_in = format!("Sign in with {}", form::house(&form.part));
    let sign_in = choice(l, &icons::AWAY, &sign_in, "Find your servers automatically").key("sign-in").on_press(form::knock);
    let manual =
        choice(l, &icons::SCREEN, "Enter server details", "Use a server address and token").key("manual").on_press(|m: &mut Model| {
            if let Some(form) = &mut m.form {
                form.by_hand = true;
                form.failed = None;
            }
        });
    col().w_full().gap(10.).child(sign_in).child(either(l)).child(manual).child_if(form.failed.as_ref().map(|_| form::view(l, form)))
}

pub(super) fn page(m: &Model, l: &Theme, form: &Form) -> Page {
    let name = &form.part.name;
    let change = |words| Button::new("change", words, Loud::Soft).small().go(l, methods);
    let mut main = None;
    let (phase, content) = if let Some(saved) = &form.done {
        main = Some(onward(l, m, "Continue"));
        let mut body = col().w_full().gap(10.).child(form::view(l, form).live_region(LiveRegion::Polite));
        if let Some(Given::Text(address)) = saved.settings.get("address") {
            body = body.child(l.small(address));
        }
        ("connected", body.child(row().child(change("Change connection"))))
    } else if form.busy || form.door == Doorway::Opening {
        let words = if form.busy { format!("Connecting to {name}…") } else { format!("Opening {name} sign-in…") };
        (
            "working",
            row()
                .w_full()
                .items_center()
                .gap(10.)
                .role("status")
                .child(dots(l.c.ink))
                .child(l.strong(words).live_region(LiveRegion::Polite)),
        )
    } else if form.asks_door() && form.door == Doorway::Shut {
        ("methods", options(l, form))
    } else {
        let entering = !form.asks_door() && form.picks.is_empty();
        if entering {
            main = Some(Button::new("main", "Connect", Loud::Main).off(form.missing().is_some()).go(l, form::connect).default_button());
        }
        let phase = if entering {
            "details"
        } else if form.picks.is_empty() {
            "waiting"
        } else {
            "servers"
        };
        (phase, col().w_full().gap(14.).child(form::fields(l, form)).child(row().child(change("Change sign-in method"))))
    };
    let main = main.unwrap_or_else(|| Button::new("main", "Continue", Loud::Main).off(true).go(l, |_: &mut Model| {}));
    connection_page(&form.part.id, format!("Connect to {name}"), phase, content, main)
}
