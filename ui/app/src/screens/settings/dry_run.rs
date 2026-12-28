//! Whether arrtery only looks: the switch for it, and the word on every page that it is so.

use super::super::page::{Page, missing};
use crate::api::asks;
use crate::form::{Maybe, switch};
use crate::model::{Corner, Model, Route};
use crate::theme::parts::{Button, Loud, notice, sign};
use crate::theme::{Theme, icons, motion, type_};
use rune::{El, Tx, col, row, text};

const WHAT: &str = "Dry run";
const MEANS: &str = "Changes, downloads and sends nothing";
/// What asks whether they mean it.
const SURE: &str = "dry-run";

impl Model {
    pub fn dry_run_on(&self) -> bool {
        self.server.value.as_ref().is_some_and(|s| s.dry_run == Some(true))
    }
}

/// Turns it, whatever that starts.
fn turn(m: &mut Model) {
    let only = !m.dry_run_on();
    m.desk.sure = None;
    let only_new = std::mem::take(&mut m.desk.only_new) && !only;
    let Some(server) = &mut m.server.value else { return };
    let was = server.dry_run.replace(only);
    m.tell(
        asks::set_dry_run(only, only_new),
        |m, new, _| m.dry_run.value = Some(new),
        move |m| {
            if let Some(s) = &mut m.server.value {
                s.dry_run = was;
            }
        },
    );
}
/// The same, but whoever lets it begin with a lot is told first what that is.
fn turn_with_care(m: &mut Model) {
    if m.dry_run_on() && m.dry_run.value.as_ref().is_some_and(|s| s.begins.is_some() || s.shut.is_some()) {
        m.desk.sure = if m.desk.sure.is_some() { None } else { Some(SURE.into()) };
    } else {
        turn(m);
    }
}

/// In setup, before the folders: afterwards would be too late for whoever wants nothing in them.
pub fn first(m: &Model, l: &Theme) -> El {
    let on = m.dry_run_on();
    row()
        .key("only-look")
        .h(44.)
        .gap(6.)
        .px(4.)
        .radius(8.)
        .items_center()
        .role("switch")
        .label(WHAT)
        .description(MEANS)
        .checked(on)
        .focusable(true)
        .press_on_return()
        .on_press(turn)
        .hover_fill(l.c.line)
        .child(sign(&icons::EYE, 16., l.c.soft))
        .child(l.small(WHAT))
        .child(rune::el().size(30., 18.).radius(9.).fill(if on { l.c.ink } else { l.c.edge }).child(
            rune::el().key("knob").size(14., 14.).radius(7.).fill(l.c.bg).absolute(if on { 14. } else { 2. }, 2.).motion(motion::TOUCH),
        ))
}

pub fn view(m: &Model, l: &Theme) -> Page {
    let body = match &m.dry_run.value {
        None => missing(l, m.dry_run.failed.as_ref()),
        Some(s) if s.fixed => {
            let how = "Set by --only-look";
            let begins = s.begins.as_ref().map(|begins| notice(l, "begins", Some("Then downloads"), begins));
            col().w_full().gap(20.0).child(notice(l, "fixed", None, how)).child_if(shut(l, s)).child_if(begins)
        }
        Some(s) => {
            let asked = m.desk.sure.as_deref() == Some(SURE);
            let sure = (m.dry_run_on() && asked && (s.begins.is_some() || s.shut.is_some())).then(|| {
                let only_new = m.desk.only_new;
                let texts = s.subtitles.then(|| {
                    let turn = move |m: &mut Model| m.desk.only_new = !only_new;
                    switch(l, "only-new", "Subtitles for new files only", "", only_new, turn)
                });
                col()
                    .key("sure")
                    .w_full()
                    .gap(14.0)
                    .child_if(shut(l, s))
                    .child_if(s.begins.as_ref().map(|begins| notice(l, "begins", Some("Downloads at once"), begins)))
                    .child_if(texts)
                    .child(
                        row()
                            .w_full()
                            .gap(10.0)
                            .wrap()
                            .child(Button::new("begin", "Start", Loud::Main).small().go(l, turn))
                            .child(Button::new("not-yet", "Cancel", Loud::Soft).small().go(l, |m: &mut Model| m.desk.sure = None)),
                    )
            });
            col().w_full().gap(20.0).child(switch(l, "only-look", WHAT, MEANS, m.dry_run_on(), turn_with_care)).child_if(sure)
        }
    };
    Page { key: "dry-run".into(), ask: WHAT.into(), why: String::new(), body, main: None, skip: None }
}

/// While it only looks nobody has to allow it to write. Whoever lets it do more hears of it before.
fn shut(l: &Theme, s: &crate::api::types::DryRun) -> Option<El> {
    s.shut.as_ref().map(|said| notice(l, "shut", Some("No permission to write"), said))
}

pub const SAID: &str = "Dry run";

/// Among the links at the top of a wide window.
pub fn mark(m: &Model, l: &Theme) -> Option<El> {
    m.dry_run_on().then(|| {
        leads()
            .h(34.0)
            .px(12.0)
            .radius(17.0)
            .gap(7.0)
            .mr(6.0)
            .fill(l.c.wash)
            .child(sign(&icons::EYE, 18.0, l.c.amber))
            .child(text(WHAT).font(type_::SMALL_STRONG).color(l.c.ink))
    })
}
/// A line above the page on a phone.
pub fn line(m: &Model, l: &Theme) -> Option<El> {
    m.dry_run_on().then(|| {
        let words = l.small_strong(SAID).grow(1.0).shrink();
        leads()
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
fn leads() -> El {
    row()
        .key("only-looks")
        .role("link")
        .label(SAID)
        .items_center()
        .focusable(true)
        .press_scale(0.98)
        .motion(motion::TOUCH)
        .on_press(|m: &mut Model, tx: &mut Tx| m.go(Route::Setting(Corner::DryRun), tx))
}
