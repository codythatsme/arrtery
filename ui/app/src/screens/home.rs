//! The front page. It opens with the title that matters most now and how it is, and only then the rest.

use super::shell::scroller;
use crate::api::types::*;
use crate::form::Maybe;
use crate::model::{Model, Route, Whose};
use crate::theme::parts::{Button, Loud, glow, hair, notice, poster};
use crate::theme::{Theme, type_};
use crate::words;
use rune::{El, Tx, col, el, row, text};

/// What the page opens with: a title and how it is, or else the library. And whose poster stands beside it.
struct Opening {
    head: String,
    state: Option<&'static str>,
    about: Option<TitleRef>,
    /// What brings it. How far that is stands under the title, and not a second time further down.
    download: Option<String>,
}
fn opening(m: &Model, now: i64) -> Opening {
    let title = |t: &TitleRef, state| Opening { head: t.title.clone(), state, about: Some(t.clone()), download: None };
    let fresh = m.overview.value.as_ref().and_then(|o| o.fresh.first());
    if let Some(f) = fresh.filter(|f| now - f.at < 3 * 86_400 && !f.found) {
        return title(&f.title, (f.label.is_some() && f.recent).then_some("New episode"));
    }
    if fresh.is_none_or(|f| now - f.at >= 3 * 86_400) {
        if let Some(s) = m.now.value.as_ref().and_then(|n| n.playbacks.first()) {
            return title(&s.title, Some("Playing"));
        }
        if let Some(o) = m.moving().find(|o| m.question_about(o).is_none()) {
            return Opening { download: Some(o.key()), ..title(&o.title, None) };
        }
    }
    let head = match &m.overview.value {
        Some(o) if o.films.count + o.shows.count == 0 => "Nothing here yet.",
        Some(_) => "Library",
        None => "",
    };
    Opening { head: head.into(), state: None, about: fresh.map(|f| f.title.clone()), download: None }
}

pub fn view(m: &Model, l: &Theme, now: i64) -> El {
    let Opening { head, state, about, download } = opening(m, now);

    let failed = m.overview.failed.as_ref().filter(|_| m.overview.value.is_none()).map(|why| notice(l, "failed", None, &why.said()));
    let trouble = super::settings::trouble(m, l);
    if let Some(known) = m.recognition.value.as_ref().filter(|r| r.first && r.of > 0) {
        return super::unclear::first_day(m, l, known, trouble, now);
    }
    let asks = super::questions::way_in(m, l, &[]);
    let odd = super::choices::odd(m, l);
    let any = failed.is_some() || trouble.is_some() || asks.is_some() || odd.is_some();
    let trouble = col().w_full().gap(10.0).child_if(odd).child_if(failed).child_if(trouble).child_if(asks);

    let press = |t: &TitleRef| {
        let id = t.id;
        move |m: &mut Model, tx: &mut Tx| m.go(Route::Title(id), tx)
    };
    let art = |w: f32| {
        about.as_ref().map(|t| {
            el().key("tonight")
                .role("link")
                .label(format!("Open {}", t.title))
                .focusable(true)
                .radius(14.0)
                .press_scale(0.985)
                .shadow(18.0, 48.0, rune::Color::BLACK.alpha(if l.dark { 0.55 } else { 0.28 }))
                .on_press(press(t))
                .child(poster(&m.posters, l, t, w, w * 1.5, 14.0))
        })
    };

    let words = col().key("opening").w_full().gap(8.0).child(l.voice(head)).child_if(state.map(|state| l.strong(state)));
    let coming = m.moving().find(|o| Some(o.key()) == download).map(|o| super::activity::state(l, o, false, false).max_w(460.0));
    let empty = about.is_none() && download.is_none() && m.overview.value.as_ref().is_some_and(|o| o.films.count + o.shows.count == 0);
    let search = empty.then(|| {
        let search = Button::new("search", "Search", Loud::Main).small().label("Search for a film or show");
        col()
            .w_full()
            .max_w(460.0)
            .gap(20.0)
            .child(l.soft("Films and shows appear here as arrtery recognises them in your folders."))
            .child(row().child(search.go(l, |m: &mut Model, tx: &mut Tx| m.go_to_search(tx))))
    });
    let words = words.child_if(coming).child_if(search);
    let trouble = any.then_some(trouble.key("notices"));
    let requests = asked(m, l);
    // On a desk there is room beside the poster for the one thing that waits for an answer.
    let (beside, mut requests) = if l.wide { (requests, None) } else { (None, requests) };
    // Or else for whoever is watching.
    let there = l.inside() - 272.0 - 64.0;
    let beside_now = if l.wide && beside.is_none() && about.is_some() { super::watching::now(m, l, now, there) } else { None };
    let watching = if beside_now.is_none() { super::watching::now(m, l, now, l.inside()).map(|w| w.px(l.margin())) } else { None };
    let beside = beside.or(beside_now);
    // The words come before the picture: a poster takes a third of the window, and stands beside the words when a
    // phone is held sideways.
    let art_w = 188.0_f32.min(l.height / 3.0 / 1.5).max(72.0);
    let sideways = !l.wide && l.width > l.height && l.width >= 560.0;
    let hero = if l.wide {
        row().key("hero").w_full().px(l.margin()).pt(40.0).gap(64.0).items_start().child_if(art(272.0)).child(
            col()
                .key("beside")
                .grow(1.0)
                .shrink()
                .gap(40.0)
                .pt(10.0)
                .child_if(trouble)
                .child(col().w_full().gap(14.0).child(words).child_if(facts(m, l)))
                .child_if(beside),
        )
    } else if sideways {
        row().key("hero").w_full().px(l.margin()).pt(20.0).gap(28.0).items_start().child_if(art(128.0)).child(
            col().key("beside").grow(1.0).shrink().gap(18.0).child_if(trouble).child(words).child_if(facts(m, l)).child_if(requests.take()),
        )
    } else {
        col()
            .key("hero")
            .w_full()
            .px(l.margin())
            .pt(28.0)
            .gap(22.0)
            .child_if(trouble)
            .child_if(art(art_w).map(|a| row().key("art").w_full().justify_center().child(a)))
            .child(words)
            .child_if(facts(m, l))
            // The one thing that waits for an answer comes before everything that is only nice to know.
            .child_if(requests.take().map(|w| w.pt(22.0)))
    };

    let moving = moving(m, l, download.as_deref());
    let soon = soon(m, l, now);
    let weeks = weeks(m, l).or_else(|| watched(m, l));
    // With nothing on one side the other would hang in half the page.
    let sides = l.wide && (moving.is_some() || weeks.is_some()) && soon.is_some();
    let narrow = |section: El| if l.wide { section.max_w(720.0) } else { section };
    let lower = if sides {
        row()
            .key("lower")
            .w_full()
            .px(l.margin())
            .gap(72.0)
            .items_start()
            .child(col().key("left").grow(1.0).flex_basis(0.0).shrink().gap(52.0).child_if(moving).child_if(weeks))
            .child(col().key("right").grow(1.0).flex_basis(0.0).shrink().gap(52.0).child_if(soon))
    } else {
        col()
            .key("lower")
            .w_full()
            .px(l.margin())
            .gap(if l.wide { 52.0 } else { 44.0 })
            .child_if(moving.map(narrow))
            .child_if(soon.map(narrow))
            .child_if(weeks.map(narrow))
    };
    let page = col().w_full().gap(if l.wide { 64.0 } else { 44.0 });
    // Who is watching right now comes before what there is to watch.
    let page = page.child(hero).child_if(watching).child_if(fresh(m, l, now)).child(lower);
    let top = if l.wide { super::shell::TOP } else { l.safe[0] };
    scroller(l, col().w_full().child(glow(l, &m.posters, about.as_ref(), if l.wide { 640.0 } else { 520.0 }).offset(0.0, -top)).child(page))
}

/// One quiet line of numbers.
fn facts(m: &Model, l: &Theme) -> Option<El> {
    let o = m.overview.value.as_ref().filter(|o| o.films.count + o.shows.count > 0)?;
    let kinds = [(o.films.count, "film"), (o.shows.count, "show")];
    let mut facts: Vec<String> = kinds.iter().filter(|(n, _)| *n > 0).map(|(n, one)| words::count(*n as i64, one)).collect();
    facts.extend(o.free_bytes.map(|b| format!("{} free", words::space(b))));
    Some(l.soft(facts.join(" · ")))
}

fn section(l: &Theme, words: &str) -> El {
    col().key(words.to_owned()).w_full().gap(16.0).child(l.heading(words.to_owned()))
}

fn asked(m: &Model, l: &Theme) -> Option<El> {
    let requests: Vec<&Request> = m.wanted().collect();
    if requests.is_empty() {
        return None;
    }
    let most = if l.wide { 2 } else { 3 };
    let shown = requests.iter().take(most).map(|w| super::requests::request(m, l, w));
    let mut out = section(l, "Requests");
    out = if l.wide {
        out.child(
            row().key("requests").w_full().gap(40.0).children(shown.map(|w| w.grow(1.0).flex_basis(0.0).shrink()).collect::<Vec<_>>()),
        )
    } else {
        out.children(shown.collect::<Vec<_>>())
    };
    if requests.len() > most {
        out = out.child(
            row().child(
                Button::new("all-requests", format!("All {}", requests.len()), Loud::Soft)
                    .small()
                    .go(l, |m: &mut Model, tx: &mut Tx| m.go(Route::Requests, tx)),
            ),
        );
    }
    Some(out)
}

fn moving(m: &Model, l: &Theme, above: Option<&str>) -> Option<El> {
    let all: Vec<&Download> = m.moving().filter(|o| Some(o.key().as_str()) != above).collect();
    if all.is_empty() {
        return None;
    }
    let most = 3;
    let mut out = section(l, "Downloads");
    for o in all.iter().take(most) {
        out = out.child(super::activity::passing(m, l, o));
    }
    if all.len() > most {
        let more = Button::new("all-moving", format!("All {}", all.len()), Loud::Soft).small();
        out = out.child(row().child(more.go(l, |m: &mut Model, tx: &mut Tx| m.go(Route::Activity, tx))));
    }
    Some(out)
}

fn fresh(m: &Model, l: &Theme, now: i64) -> Option<El> {
    let o = m.overview.value.as_ref()?;
    // The first one is at the top already.
    let rest: Vec<&Fresh> = o.fresh.iter().skip(usize::from(o.fresh.first().is_some_and(|f| now - f.at < 3 * 86_400))).collect();
    if rest.is_empty() {
        return None;
    }
    // Five across on a desk, and on a phone two and a bit, so it is plain that there are more.
    let w = if l.wide { ((l.inside() - 4.0 * 22.0) / 5.0).min(224.0) } else { 128.0 };
    // What was there before arrtery came is not new.
    let found = rest.iter().all(|f| f.found);
    let heading = if found { "From your library" } else { "New" };
    let mut line =
        row().key("fresh-row").role("list").label(heading).w_full().gap(if l.wide { 22.0 } else { 14.0 }).px(l.margin()).scroll_x();
    for f in rest {
        let id = f.title.id;
        let when = if f.found { f.title.year.map(|y| y.to_string()).unwrap_or_default() } else { words::ago(f.at, m.clock, now) };
        line = line.child(
            col().key(format!("fresh-{id}")).w(w).role("listitem").child(
                col()
                    .key("open")
                    .role("link")
                    .w(w)
                    .gap(10.0)
                    .radius(10.0)
                    .focusable(true)
                    .press_scale(0.98)
                    .on_press(move |m: &mut Model, tx: &mut Tx| m.go(Route::Title(id), tx))
                    .child(poster(&m.posters, l, &f.title, w, w * 1.5, 10.0))
                    .child(
                        col()
                            .w_full()
                            .gap(1.0)
                            .child(text(f.title.title.clone()).font(type_::SMALL_STRONG).color(l.c.ink).wrap_anywhere().max_lines(2))
                            .child(text(words::capital(&when)).font(type_::SMALL).color(l.c.soft).truncate()),
                    ),
            ),
        );
    }
    let heading = (!found).then(|| row().px(l.margin()).child(l.heading(heading)));
    Some(col().key("fresh").w_full().gap(16.0).child_if(heading).child(line))
}

fn soon(m: &Model, l: &Theme, now: i64) -> Option<El> {
    let o = m.overview.value.as_ref()?;
    // An evening in New York is a morning in Sydney, so where the moment is known it is the reader's own day that counts.
    let mut soon: Vec<(String, &Soon)> =
        o.soon.iter().map(|s| (s.at.map_or_else(|| s.day.clone(), |at| words::day_at(at, m.clock)), s)).collect();
    soon.sort_by(|a, b| a.0.cmp(&b.0).then(a.1.at.cmp(&b.1.at)));
    if soon.is_empty() {
        return None;
    }
    let mut out = col().key("Upcoming releases").w_full().gap(8.0).child(l.heading("Upcoming releases"));
    for (i, (day, s)) in soon.into_iter().enumerate() {
        let id = s.title.id;
        if i > 0 {
            out = out.child(hair(l));
        }
        // It is still to come, so a day that is over here is not over where it comes from.
        let when = words::day(&day, m.clock, now);
        let when = if when == "yesterday" { "Today".to_owned() } else { words::capital(&when) };
        out = out.child(
            row()
                .key(format!("soon-{id}-{i}"))
                .role("link")
                .w_full()
                .gap(16.0)
                .py(9.0)
                .radius(8.0)
                .items_center()
                .focusable(true)
                .on_press(move |m: &mut Model, tx: &mut Tx| m.go(Route::Title(id), tx))
                .child(
                    col()
                        .grow(1.0)
                        .shrink()
                        .gap(1.0)
                        .child(text(s.title.title.clone()).font(type_::STRONG).color(l.c.ink).truncate())
                        .child(l.small(match &s.label {
                            // Its day is beside it already.
                            Some(label) if *label == s.day => "New episode".into(),
                            Some(label) => words::label(label),
                            None if s.title.kind == Kind::Film => "Film".into(),
                            None => "Show".into(),
                        })),
                )
                .child(l.body(when).nowrap().w_fit()),
        );
    }
    Some(out)
}

/// Two weeks of watching: how long it was, and one bar a day. Today is still running, so it has the accent.
fn weeks(m: &Model, l: &Theme) -> Option<El> {
    let o = m.overview.value.as_ref()?;
    let most = o.days.iter().map(|d| d.minutes).max().filter(|m| *m > 0)?;
    let total: u32 = o.days.iter().map(|d| d.minutes).sum();
    let tall = 72.0;
    let last = o.days.len() - 1;
    let mut bars = row().key("bars").w_full().h(tall).gap(4.0).items_end();
    for (i, d) in o.days.iter().enumerate() {
        let h = (d.minutes as f32 / most as f32 * tall).max(3.0);
        let when = words::dated(&d.day);
        bars = bars.child(
            col()
                .key(d.day.clone())
                .grow(1.0)
                .h_full()
                .justify_end()
                .help(format!("{when}: {}", if d.minutes == 0 { "nothing watched".to_owned() } else { words::length(d.minutes) }))
                .child(
                    el().w_full()
                        .h(h)
                        .corners([4.0, 4.0, 0.0, 0.0])
                        .fill(if i == last {
                            l.c.pulse
                        } else if d.minutes == 0 {
                            l.c.line
                        } else {
                            l.c.edge
                        })
                        .motion(crate::theme::motion::MOVE),
                ),
        );
    }
    let first = words::dated(&o.days[0].day);
    Some(
        col()
            .key("weeks")
            .w_full()
            .gap(14.0)
            .child(l.heading(format!("{} watched", words::count(i64::from((total + 30) / 60), "hour"))))
            .child(
                col()
                    .role("img")
                    .label(format!("Watched on each of {} days, at most {}", o.days.len(), words::length(most)))
                    .w_full()
                    .gap(6.0)
                    .child(bars)
                    .child(row().w_full().justify_between().child(l.small(first).nowrap()).child(l.small("Today").nowrap())),
            )
            .child(row().child(more_watched(l))),
    )
}

fn more_watched(l: &Theme) -> El {
    let open = |m: &mut Model, tx: &mut Tx| m.go(Route::Watching(Whose::All), tx);
    Button::new("watched", "History", Loud::Soft).small().go(l, open)
}
/// Two weeks without a play have no chart. What was watched before them is still worth finding.
fn watched(m: &Model, l: &Theme) -> Option<El> {
    let server = m.health.value.as_ref()?.connections.iter().any(|c| c.role == Role::MediaServer);
    let known = m.overview.value.as_ref().is_some_and(|o| o.films.count + o.shows.count > 0);
    let on = m.now.value.as_ref().is_some_and(|n| !n.playbacks.is_empty());
    let heading = if on { "Nothing else in two weeks" } else { "Nothing watched in two weeks" };
    (server && known).then(|| col().key("weeks").w_full().gap(14.0).child(l.heading(heading)).child(row().child(more_watched(l))))
}
