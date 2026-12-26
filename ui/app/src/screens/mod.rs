//! What is on screen, from what the model knows.

mod activity;
pub mod asking;
pub mod choices;
mod connecting;
pub mod hand;
mod home;
mod keeping;
mod library;
pub mod naming;
mod page;
pub mod questions;
mod requests;
pub mod settings;
pub mod setup;
mod shell;
mod sign_in;
mod subtitles;
mod title;
mod unclear;
pub mod videos;
mod watching;

use crate::api::types::Step;
use crate::look::parts::{beat, notice, sign};
use crate::look::{Look, icons};
use crate::model::{Model, Route};
use rune::{Cx, El, Transition, col, row};

pub fn view(m: &Model, cx: &mut Cx<Model>) -> El {
    let l = Look::of(cx);
    let now = m.clock.now(cx.unix_ms());
    let whole = match &m.server.value {
        None => waiting(m, &l),
        Some(s) if s.setup == Step::Owner => setup::view(m, &l),
        Some(s) if !s.signed_in => sign_in::view(m, &l),
        Some(s) if s.setup != Step::Done => setup::view(m, &l),
        // Half a front page says less than none. It is there with the first answer about it.
        Some(_) if m.route == Route::Home && m.overview.value.is_none() && m.overview.failed.is_none() => waiting(m, &l),
        Some(_) => shell::view(m, &l, now),
    };
    col().w_full().h_full().fill(l.c.bg).child(whole)
}

/// Before the first answer. Nothing moves until it has taken a while, so a quick start stays still.
fn waiting(m: &Model, l: &Look) -> El {
    let page = col().w_full().h_full().center().gap(24.0).px(l.margin()).role("main").child(sign(&icons::MARK, 64.0, l.c.ink));
    match &m.server.failed {
        None => page,
        Some(why) => page.child(
            col()
                .key("away")
                .w_full()
                .max_w(460.0)
                .gap(16.0)
                .child(notice(l, "said", Some("Nothing there yet"), &why.said()))
                .child(
                    row()
                        .w_full()
                        .justify_center()
                        .gap(10.0)
                        .items_center()
                        .child(beat(l))
                        .child(l.small("Trying again by itself").nowrap()),
                )
                .transition(Transition::opacity()),
        ),
    }
}
