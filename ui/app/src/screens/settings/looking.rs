//! Whether arrtery only looks: the switch for it, and the word on every page that it is so.

use super::super::page::{Page, missing};
use crate::api::asks;
use crate::form::{Maybe, switch};
use crate::look::parts::{Button, Loud, notice, sign};
use crate::look::{Look, icons, motion, type_};
use crate::model::{Corner, Model, Route};
use rune::{El, Tx, col, row, text};

const WHAT: &str = "Only look for now";
const MEANS: &str = "For when other programs look after the same folders. arrtery then changes nothing: no file, no download, no message. It says what it would do, and you let it when you like what you see.";
/// What asks whether they mean it.
const SURE: &str = "looking";

impl Model {
    pub fn only_looks(&self) -> bool {
        self.server.value.as_ref().is_some_and(|s| s.only_look == Some(true))
    }
}

/// Turns it, whatever that starts.
fn turn(m: &mut Model) {
    let only = !m.only_looks();
    m.desk.sure = None;
    let only_new = std::mem::take(&mut m.desk.only_new) && !only;
    let Some(server) = &mut m.server.value else { return };
    let was = server.only_look.replace(only);
    m.tell(
        asks::only_look(only, only_new),
        |m, new, _| m.looking.value = Some(new),
        move |m| {
            if let Some(s) = &mut m.server.value {
                s.only_look = was;
            }
        },
    );
}
/// The same, but whoever lets it begin with a lot is told first what that is.
fn turn_with_care(m: &mut Model) {
    if m.only_looks() && m.looking.value.as_ref().is_some_and(|s| s.begins.is_some() || s.shut.is_some()) {
        m.desk.sure = if m.desk.sure.is_some() { None } else { Some(SURE.into()) };
    } else {
        turn(m);
    }
}

/// In setup, before the folders: afterwards would be too late for whoever wants nothing in them.
pub fn first(m: &Model, l: &Look) -> El {
    switch(l, "only-look", WHAT, MEANS, m.only_looks(), turn)
}

pub fn view(m: &Model, l: &Look) -> Page {
    let body = match &m.looking.value {
        None => missing(l, m.looking.failed.as_ref()),
        Some(s) if s.fixed => {
            let how = "It was started with --only-look. To have it do more, start it without that.";
            let begins = s.begins.as_ref().map(|begins| notice(l, "begins", Some("Then it begins at once"), begins));
            col().w_full().gap(20.0).child(notice(l, "fixed", None, how)).child_if(shut(l, s)).child_if(begins)
        }
        Some(s) => {
            let asked = m.desk.sure.as_deref() == Some(SURE);
            let sure = (m.only_looks() && asked && (s.begins.is_some() || s.shut.is_some())).then(|| {
                let only_new = m.desk.only_new;
                let texts = s.subtitles.then(|| {
                    let help = "What is here already gets none by itself. You can ask for them on its page.";
                    let turn = move |m: &mut Model| m.desk.only_new = !only_new;
                    switch(l, "only-new", "Subtitles only for what is new", help, only_new, turn)
                });
                col()
                    .key("sure")
                    .w_full()
                    .gap(14.0)
                    .child_if(shut(l, s))
                    .child_if(s.begins.as_ref().map(|begins| notice(l, "begins", Some("Then it begins at once"), begins)))
                    .child_if(texts)
                    .child(
                        row()
                            .w_full()
                            .gap(10.0)
                            .wrap()
                            .child(Button::new("begin", "Let it begin", Loud::Main).small().go(l, turn))
                            .child(Button::new("not-yet", "Not yet", Loud::Soft).small().go(l, |m: &mut Model| m.desk.sure = None)),
                    )
            });
            col().w_full().gap(20.0).child(switch(l, "only-look", WHAT, MEANS, m.only_looks(), turn_with_care)).child_if(sure)
        }
    };
    Page {
        key: "looking".into(),
        ask: if m.only_looks() { "arrtery only looks." } else { "arrtery does its work." }.into(),
        why: if m.only_looks() {
            "What it would do is on the page of each title, and in the news under Activity. What it knows is its own, and is kept."
        } else {
            "It fetches what is asked for, files it, and tells your media server."
        }
        .into(),
        body,
        main: None,
        skip: None,
    }
}

/// While it only looks nobody has to allow it to write. Whoever lets it do more hears of it before.
fn shut(l: &Look, s: &crate::api::types::OnlyLook) -> Option<El> {
    s.shut.as_ref().map(|said| notice(l, "shut", Some("It may not write everywhere yet"), said))
}

const SAID: &str = "arrtery only looks, and changes nothing";

/// Among the links at the top of a wide window.
pub fn mark(m: &Model, l: &Look) -> Option<El> {
    m.only_looks().then(|| {
        leads(l)
            .h(34.0)
            .px(12.0)
            .radius(17.0)
            .gap(7.0)
            .mr(6.0)
            .fill(l.c.wash)
            .child(sign(&icons::EYE, 18.0, l.c.amber))
            .child(text("Only looks").font(type_::SMALL_STRONG).color(l.c.ink))
    })
}
/// A line above the page on a phone.
pub fn line(m: &Model, l: &Look) -> Option<El> {
    m.only_looks().then(|| {
        let words = l.small_strong(format!("{SAID}.")).grow(1.0).shrink();
        leads(l)
            .w(l.width)
            .min_h(44.0)
            .px(l.margin())
            .py(9.0)
            .gap(10.0)
            .fill(l.c.wash)
            .child(sign(&icons::EYE, 18.0, l.c.amber))
            .child(words)
    })
}
fn leads(l: &Look) -> El {
    row()
        .key("only-looks")
        .role("link")
        .label(if l.wide { format!("Only looks. {SAID}") } else { format!("{SAID}.") })
        .items_center()
        .focusable(true)
        .press_scale(0.98)
        .motion(motion::TOUCH)
        .on_press(|m: &mut Model, tx: &mut Tx| m.go(Route::Setting(Corner::Looking), tx))
}
