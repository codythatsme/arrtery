//! The frame around every screen once setup is done: where you are, and the way to everywhere else.

use super::{activity, asking, home, keeping, library, naming, questions, requests, settings, subtitles, title, watching};
use crate::form::Maybe;
use crate::model::{Model, Route};
use crate::theme::parts::{hair, sign};
use crate::theme::{Theme, icons, motion, type_};
use crate::words;
use rune::{El, Icon, ScrollSpec, Transition, Tx, col, el, row, text};

static PLACES: [(Route, &str, &Icon); 5] = [
    (Route::Home, "Home", &icons::HOME),
    (Route::Library, "Library", &icons::LIBRARY),
    (Route::Requests, "Requests", &icons::ASKED),
    (Route::Activity, "Activity", &icons::ACTIVITY),
    (Route::Settings, "Settings", &icons::SETTINGS),
];
pub const TOP: f32 = 72.0;
pub const BOTTOM: f32 = 62.0;

/// How many things wait behind a place.
fn waiting(m: &Model, route: &Route) -> usize {
    match route {
        Route::Requests => m.wanted().count(),
        _ => 0,
    }
}

pub fn view(m: &Model, l: &Theme, now: i64) -> El {
    // What is wrong goes first. That it only looks stands in the bar of a wide window as well.
    let old = old(m, l).or_else(|| if l.wide { None } else { settings::dry_run::line(m, l) });
    // On a phone that line stands above the page and keeps clear of the notch, so the page need not.
    let below = Theme { safe: [if old.is_some() { 0.0 } else { l.safe[0] }, l.safe[1], l.safe[2], l.safe[3]], ..l.clone() };
    let l = if l.wide { l } else { &below };
    let page = match m.route {
        Route::Home => home::view(m, l, now),
        Route::Questions => questions::view(m, l),
        Route::Watching(whose) => watching::view(m, l, now, whose),
        Route::Library => library::view(m, l),
        Route::Title(id) => title::view(m, l, now, id),
        Route::TitleQuality(_) | Route::TitleRemove(_) | Route::TitleNotIt(_) | Route::Copies(..) => keeping::view(m, l, now),
        Route::Subtitles(..) | Route::TitleLanguages(_) => subtitles::view(m, l, now),
        Route::Found(..) => asking::found(m, l, now),
        Route::Requests => requests::view(m, l, now),
        Route::Activity => activity::view(m, l, now),
        Route::UntrackedDownload(_) => naming::view(m, l),
        Route::Settings => settings::view(m, l, now),
        Route::Setting(corner) => settings::corner(m, l, now, corner),
    };
    let key = m.route.url();
    let body = col().key(key).w_full().grow(1.0).min_h(0.0).role("main").child(page);
    let mut whole = col().w_full().h_full();
    whole = if l.wide {
        // The page runs under the bar, so a poster's light reaches the top of the window. The bar comes first all the
        // same: whoever walks the page by keyboard or by ear should not have to pass three hundred films to leave it.
        whole.child(top(m, l).absolute(0.0, 0.0).raise()).child_if(old.map(|o| o.absolute(0.0, TOP).raise())).child(body)
    } else {
        whole.child_if(old.map(|o| o.pt(l.safe[0]))).child(body).child(bottom(m, l))
    };
    match &m.toast {
        Some(words) => whole.child(toast(m, l, words)),
        None => whole,
    }
}

/// What is on screen is not the newest: why, and from when it is. One quiet line above the page.
fn old(m: &Model, l: &Theme) -> Option<El> {
    let (what, since) = m.stale()?;
    let from = since.map_or_else(String::new, |at| format!(" · as of {}", words::time(at, m.clock)));
    let words = l.small_strong(format!("{what}{from}")).grow(1.0).shrink();
    let line = row().w_full().px(l.margin()).py(9.0).gap(10.0).child(sign(&icons::NOTICE, 18.0, l.c.amber)).child(words);
    Some(col().key("old").role("status").live_region(rune::LiveRegion::Polite).w(l.width).fill(l.c.wash).child(line))
}

/// A screen that scrolls, with room for the bars.
pub fn scroller(l: &Theme, page: El) -> El {
    let top = if l.wide { TOP } else { l.safe[0] };
    tell_the_bar(col().key("scroll").w_full().grow(1.0).min_h(0.0).scroll(ScrollSpec::default()))
        .child(col().w_full().pt(top).pb(48.0).child(page))
}

/// The bar is clear at the very top of a page and has a ground of its own as soon as something is under it.
pub fn tell_the_bar(scroll: El) -> El {
    scroll.on_scroll_offset_state(|m: &mut Model, at: rune::ScrollPos, tx: &mut Tx| {
        let under = at.offset[1] > 1.0;
        if m.under_bar == under {
            tx.live_only();
        }
        m.under_bar = under;
    })
}

fn top(m: &Model, l: &Theme) -> El {
    let mut bar = row().key("bar").role("navigation").label("Main").w(l.width).h(TOP).px(l.margin()).gap(4.0).items_center();
    bar = bar.fill(if m.under_bar { l.c.bg } else { l.c.bg.alpha(0.0) }).motion(motion::TOUCH);
    if m.under_bar {
        bar = bar.child(hair(l).absolute(0.0, TOP - 1.0).w(l.width));
    }
    bar = bar.child(
        row()
            .key("mark")
            .role("link")
            .label("arrtery, home")
            .gap(9.0)
            .h(44.0)
            .items_center()
            .mr(22.0)
            .radius(10.0)
            .focusable(true)
            .on_press(|m: &mut Model, tx: &mut Tx| m.go(Route::Home, tx))
            .child(sign(&icons::MARK, 24.0, l.c.ink))
            .child(text("arrtery").font(type_::HEADING).color(l.c.ink)),
    );
    for (route, words, _) in &PLACES {
        let on = m.route.tab() == *route;
        let mut link = row()
            .key(*words)
            .role("link")
            .label(named(words, waiting(m, route)))
            .current_if(on)
            .h(40.0)
            .px(14.0)
            .radius(20.0)
            .gap(7.0)
            .items_center()
            .hover_fill(l.c.line.alpha(0.6))
            .focusable(true)
            .press_scale(0.97)
            .motion(motion::TOUCH)
            .on_press(move |m: &mut Model, tx: &mut Tx| m.go(route.clone(), tx))
            .child(text(*words).font(type_::STRONG).color(if on { l.c.ink } else { l.c.soft }));
        if waiting(m, route) > 0 {
            link = link.child(tally(l, waiting(m, route)));
        }
        if on {
            link = link.child(
                el().key("here")
                    .absolute(14.0, 36.0)
                    .w(18.0)
                    .h(3.0)
                    .radius(1.5)
                    .fill(l.c.ink)
                    .matched("here")
                    .motion(motion::MOVE)
                    .a11y_hidden(),
            );
        }
        if *route == Route::Settings {
            bar = bar.child(el().grow(1.0)).child_if(settings::dry_run::mark(m, l));
        }
        bar = bar.child(link);
    }
    bar
}

fn bottom(m: &Model, l: &Theme) -> El {
    let mut bar = row().role("navigation").label("Main").w_full().h(BOTTOM).px(6.0);
    for (route, words, glyph) in &PLACES {
        let on = m.route.tab() == *route;
        let ink = if on { l.c.ink } else { l.c.soft };
        let mut face = row().size(50.0, 26.0).justify_center().child(sign(glyph, 26.0, ink));
        if waiting(m, route) > 0 {
            face = face.child(tally(l, waiting(m, route)).absolute(29.0, -5.0));
        }
        let mut link = col()
            .key(*words)
            .role("link")
            .label(named(words, waiting(m, route)))
            .current_if(on)
            .grow(1.0)
            .h_full()
            .center()
            .gap(3.0)
            .focusable(true)
            .press_scale(0.94)
            .motion(motion::TOUCH)
            .on_press(move |m: &mut Model, tx: &mut Tx| m.go(route.clone(), tx))
            .child(face)
            .child(text(*words).font(type_::SMALL_STRONG.size_of(11.5)).color(ink));
        if on {
            link = link.child(
                el().key("here")
                    .absolute(((l.width - 12.0) / 5.0 - 18.0) / 2.0, 0.0)
                    .w(18.0)
                    .h(3.0)
                    .radius(1.5)
                    .fill(l.c.ink)
                    .matched("here")
                    .motion(motion::MOVE)
                    .a11y_hidden(),
            );
        }
        bar = bar.child(link);
    }
    col().key("bar").w_full().fill(l.c.bg).child(hair(l)).child(bar).child(el().h(l.safe[2]))
}

fn named(words: &str, waiting: usize) -> String {
    if waiting == 0 { words.to_owned() } else { format!("{words}, {waiting} waiting") }
}

fn tally(l: &Theme, n: usize) -> El {
    row()
        .h(18.0)
        .min_w(18.0)
        .px(5.0)
        .radius(9.0)
        .center()
        .fill(l.c.amber)
        .a11y_hidden()
        .child(text(n.to_string()).font(type_::SMALL_STRONG.size_of(11.5)).color(if l.dark { l.c.bg } else { l.c.raised }))
}

fn toast(m: &Model, l: &Theme, words: &str) -> El {
    // Where the main button stands at the bottom, it stays free: "not right now" is when somebody presses it again.
    let foot = matches!(m.route, Route::Setting(_) | Route::TitleQuality(_) | Route::Found(..));
    let up = if l.wide { 28.0 } else { BOTTOM + l.safe[2] + if foot { 87.0 } else { 14.0 } };
    row().key("toast").pin(Some(20.0), None, Some(20.0), Some(up)).justify_center().raise().child(
        row()
            .key("words")
            .max_w_full()
            .px(20.0)
            .py(13.0)
            .radius(24.0)
            .fill(l.c.ink)
            .shadow(8.0, 28.0, rune::Color::BLACK.alpha(0.28))
            // It lies over the page for a few seconds. Whoever wants what is under it presses it away.
            .on_press(|m: &mut Model| m.toast = None)
            .child(text(words.to_owned()).font(type_::STRONG).color(l.c.bg).wrap_anywhere().shrink())
            .transition(Transition::offset(0.0, 18.0).combined(Transition::opacity())),
    )
}

trait Current {
    fn current_if(self, on: bool) -> Self;
}
impl Current for El {
    fn current_if(self, on: bool) -> El {
        if on { self.current(rune::Current::Page) } else { self }
    }
}
trait Sized2 {
    fn size_of(self, size: f32) -> Self;
}
impl Sized2 for rune::TextStyle {
    fn size_of(self, size: f32) -> Self {
        rune::TextStyle { size, line_height: size * 1.25, ..self }
    }
}
