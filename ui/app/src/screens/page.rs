//! One question to a screen: what it asks, why, what is on it, and the ways on. Setup and Settings lay it out each in
//! their own way.

use super::shell::{TOP, scroller};
use crate::form::Maybe;
use crate::theme::parts::{back, hair, notice};
use crate::theme::{Theme, motion};
use crate::model::Model;
use rune::{El, IntoPressHandler, Transition, col, row};

pub struct Page {
    /// Changes when the screen does, so the old one leaves and the new one comes.
    pub key: String,
    pub ask: String,
    pub why: String,
    pub body: El,
    pub main: Option<El>,
    pub skip: Option<El>,
}

/// Fields and lists are easiest to read this wide.
const ANSWER: f32 = 560.0;

/// A question behind another page: Back above it. On a desk the answer stands beside the question, on a phone what is
/// pressed most stays at the bottom, above the navigation.
pub fn sheet<M>(m: &Model, l: &Theme, page: Page, up: &str, press: impl IntoPressHandler<M>) -> El {
    let wrong = m.draft.wrong.as_ref().filter(|w| w.field().is_none()).map(|w| notice(l, "wrong", None, &w.said()));
    let mut words = col().w_full().gap(12.0).child(l.voice(page.ask));
    if !page.why.is_empty() {
        words = words.child(l.soft(page.why));
    }
    let any = wrong.is_some() || page.main.is_some() || page.skip.is_some();
    let foot = col().gap(4.0).child_if(wrong.map(|w| w.mb(8.0))).child_if(page.main).child_if(page.skip);
    let way = back(l, up, press);
    let coming = Transition::asymmetric(Transition::offset(20.0, 0.0).combined(Transition::opacity()), Transition::opacity());
    if l.wide {
        let answer = col().grow(6.0).flex_basis(0.0).shrink().max_w(ANSWER).gap(36.0).child(page.body.key("answer"));
        let answer = if any { answer.child(foot.w_full()) } else { answer };
        return scroller(
            l,
            row()
                .key(page.key)
                .w_full()
                .px(l.margin())
                .pt(40.0)
                .gap(72.0)
                .items_start()
                .child(col().grow(5.0).flex_basis(0.0).shrink().gap(14.0).child(way).child(words))
                .child(answer.pt(58.0))
                .transition(coming)
                .motion(motion::MOVE),
        );
    }
    let narrow = (l.width - 40.0).min(ANSWER);
    let body = col()
        .key(page.key)
        .w(narrow)
        .pt(4.0)
        .gap(26.0)
        .child(col().w_full().gap(8.0).child(way).child(words))
        .child(page.body.key("answer"))
        .transition(coming)
        .motion(motion::MOVE);
    let page = col().w_full().h_full().child(scroller(l, col().w_full().items_center().child(body)));
    if any { page.child(hair(l)).child(col().w_full().items_center().py(10.0).child(foot.w(narrow))) } else { page }
}

/// While something is not here yet: why not, or nothing for a moment.
pub fn missing(l: &Theme, failed: Option<&crate::api::Failure>) -> El {
    match failed {
        Some(why) => notice(l, "failed", None, &why.said()),
        None => soon(l),
    }
}
/// It takes longer than a blink, so say that it comes. Three dots that breathe, after nothing for a moment.
pub fn soon(l: &Theme) -> El {
    row().key("soon").role("status").label("One moment").w_full().h(52.0).items_center().child(crate::theme::parts::dots(l.c.soft))
}

/// Where the page begins, below the bar of a desk.
pub fn top(l: &Theme) -> f32 {
    if l.wide { TOP } else { l.safe[0] }
}
