//! The front page. It opens with one sentence about tonight, and only then the rest.

use super::shell::scroller;
use crate::api::types::*;
use crate::form::Maybe;
use crate::look::parts::{Button, Loud, beat, glow, hair, halted, notice, poster, progress, sign};
use crate::look::{Look, icons, type_};
use crate::model::{Model, Route};
use crate::words;
use rune::{El, Tx, col, el, row, text};

/// What the page opens with, and the title it is about.
fn opening(m: &Model, now: i64) -> (String, Option<TitleRef>) {
    let fresh = m.overview.value.as_ref().and_then(|o| o.fresh.first());
    if let Some(f) = fresh.filter(|f| now - f.at < 3 * 86_400) {
        let words = if f.found {
            "Your library is here.".into()
        } else if f.label.is_some() {
            format!("A new episode of {} is ready.", f.title.title)
        } else {
            format!("{} is ready to watch.", f.title.title)
        };
        return (words, Some(f.title.clone()));
    }
    if let Some(s) = m.now.value.as_ref().and_then(|n| n.sittings.first()) {
        return (format!("{} is watching {}.", s.who.name, s.title.title), Some(s.title.clone()));
    }
    if let Some(o) = m.orders.value.as_ref().and_then(|o| o.now.first()) {
        return (format!("{} is on its way.", o.title.title), Some(o.title.clone()));
    }
    match &m.overview.value {
        Some(o) if o.films.count + o.shows.count == 0 => ("Nothing here yet.".into(), None),
        Some(_) => ("All is quiet.".into(), fresh.map(|f| f.title.clone())),
        None => (String::new(), None),
    }
}

pub fn view(m: &Model, l: &Look, now: i64) -> El {
    let (words, about) = opening(m, now);
    let day = words::part_of_day(m.clock, now);

    let failed = m.overview.failed.as_ref().filter(|_| m.overview.value.is_none()).map(|why| notice(l, "failed", None, &why.said()));
    let trouble = super::settings::trouble(m, l);
    if let Some(known) = m.recognition.value.as_ref().filter(|r| r.first && r.of > 0) {
        return super::unclear::first_day(m, l, known, trouble, now);
    }
    let unclear = super::unclear::some(m, l);
    let odd = super::choices::odd(m, l);
    let any = failed.is_some() || trouble.is_some() || unclear.is_some() || odd.is_some();
    let trouble = col().w_full().gap(10.0).child_if(odd).child_if(failed).child_if(trouble).child_if(unclear);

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

    let words = col().key("opening").w_full().gap(if l.wide { 14.0 } else { 6.0 }).child(l.small_strong(day)).child(l.voice(words));
    let trouble = any.then_some(trouble.key("notices"));
    let wants = asked(m, l);
    // On a desk there is room beside the poster for the one thing that waits for an answer.
    let (beside, mut wants) = if l.wide { (wants, None) } else { (None, wants) };
    // The sentence comes before the picture: a poster takes a third of the window, and stands beside the words when a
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
                .child(col().w_full().gap(14.0).child(words).child(facts(m, l)))
                .child_if(beside),
        )
    } else if sideways {
        row().key("hero").w_full().px(l.margin()).pt(20.0).gap(28.0).items_start().child_if(art(128.0)).child(
            col().key("beside").grow(1.0).shrink().gap(18.0).child_if(trouble).child(words).child(facts(m, l)).child_if(wants.take()),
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
            .child(facts(m, l))
            // The one thing that waits for an answer comes before everything that is only nice to know.
            .child_if(wants.take().map(|w| w.pt(22.0)))
    };

    let moving = moving(m, l);
    let watching = watching(m, l);
    let soon = soon(m, l, now);
    let weeks = weeks(m, l);
    // With nothing on one side the other would hang in half the page.
    let sides = l.wide && (moving.is_some() || weeks.is_some()) && (watching.is_some() || soon.is_some());
    let narrow = |section: El| if l.wide { section.max_w(720.0) } else { section };
    let lower = if sides {
        row()
            .key("lower")
            .w_full()
            .px(l.margin())
            .gap(72.0)
            .items_start()
            .child(col().key("left").grow(1.0).flex_basis(0.0).shrink().gap(52.0).child_if(moving).child_if(weeks))
            .child(col().key("right").grow(1.0).flex_basis(0.0).shrink().gap(52.0).child_if(watching).child_if(soon))
    } else {
        col()
            .key("lower")
            .w_full()
            .px(l.margin())
            .gap(if l.wide { 52.0 } else { 44.0 })
            .child_if(moving.map(narrow))
            .child_if(watching.map(narrow))
            .child_if(soon.map(narrow))
            .child_if(weeks.map(narrow))
    };
    let page = col().w_full().gap(if l.wide { 64.0 } else { 44.0 }).child(hero).child_if(fresh(m, l, now)).child(lower);
    let top = if l.wide { super::shell::TOP } else { l.safe[0] };
    scroller(l, col().w_full().child(glow(l, &m.posters, about.as_ref(), if l.wide { 640.0 } else { 520.0 }).offset(0.0, -top)).child(page))
}

/// One quiet line of numbers.
fn facts(m: &Model, l: &Look) -> El {
    let Some(o) = &m.overview.value else { return col() };
    if o.films.count + o.shows.count == 0 {
        return l.soft("What is in your folders shows up here as soon as arrtery knows what it is.").max_w(560.0);
    }
    let kinds = [(o.films.count, "film"), (o.shows.count, "show")];
    let mut facts: Vec<String> = kinds.iter().filter(|(n, _)| *n > 0).map(|(n, one)| words::count(*n as i64, one)).collect();
    facts.extend(o.free_bytes.map(|b| format!("{} free", words::space(b))));
    l.soft(facts.join(" · "))
}

fn section(l: &Look, words: &str) -> El {
    col().key(words.to_owned()).w_full().gap(16.0).child(l.heading(words.to_owned()))
}

fn thumb(m: &Model, l: &Look, title: &TitleRef) -> El {
    poster(&m.posters, l, title, 52.0, 78.0, 7.0)
}

fn asked(m: &Model, l: &Look) -> Option<El> {
    let wants = m.wants.value.as_ref().filter(|w| !w.wants.is_empty())?;
    let most = if l.wide { 2 } else { 3 };
    let shown = wants.wants.iter().take(most).map(|w| super::requests::want(m, l, w));
    let mut out = section(l, "Waiting for your yes");
    out = if l.wide {
        out.child(row().key("wants").w_full().gap(40.0).children(shown.map(|w| w.grow(1.0).flex_basis(0.0).shrink()).collect::<Vec<_>>()))
    } else {
        out.children(shown.collect::<Vec<_>>())
    };
    if wants.wants.len() > most {
        out = out.child(
            row().child(
                Button::new("all-wants", format!("All {}", wants.wants.len()), Loud::Soft)
                    .small()
                    .go(l, |m: &mut Model, tx: &mut Tx| m.go(Route::Requests, tx)),
            ),
        );
    }
    Some(out)
}

/// An order, wherever it is shown: what, what is happening, how far.
pub fn order(m: &Model, l: &Look, o: &Order) -> El {
    let moving = matches!(o.status, Status::Fetching | Status::Filing);
    let id = o.title.id;
    // What is in the way matters more than how long it would take without it.
    let said = match (&o.snag, o.left_s) {
        (Some(s), _) => s.said.clone(),
        (None, Some(left)) => words::left(left),
        (None, None) => o.said.clone(),
    };
    let trouble = o.snag.as_ref().is_some_and(|s| s.cause != Cause::Turn);
    let mut words = col().grow(1.0).shrink().gap(3.0).child(text(o.title.title.clone()).font(type_::STRONG).color(l.c.ink).truncate());
    if let Some(label) = &o.label {
        words = words.child(l.small(words::label(label)));
    }
    let mut line = row().w_full().gap(8.0).items_center();
    if trouble {
        line = line.child(sign(&icons::NOTICE, 18.0, l.c.amber));
    } else if moving {
        line = line.child(beat(l));
    }
    words = words.child(line.child(l.small(said).grow(1.0).shrink()));
    if o.status == Status::Fetching && o.bytes > 0 {
        let bar = if trouble { halted } else { progress };
        words = words.child(el().h(5.0)).child(bar(l, "progress", o.got as f32 / o.bytes as f32, &format!("{} downloaded", o.title.title)));
    }
    row()
        .key(o.id.clone())
        .role("link")
        .w_full()
        .gap(16.0)
        .items_center()
        .radius(10.0)
        .focusable(true)
        .on_press(move |m: &mut Model, tx: &mut Tx| m.go(Route::Title(id), tx))
        .child(thumb(m, l, &o.title))
        .child(words)
}

fn moving(m: &Model, l: &Look) -> Option<El> {
    let orders = m.orders.value.as_ref().filter(|o| !o.now.is_empty())?;
    let mut out = section(l, "On its way");
    for o in orders.now.iter().take(3) {
        out = out.child(order(m, l, o));
    }
    Some(out)
}

fn watching(m: &Model, l: &Look) -> Option<El> {
    let now = m.now.value.as_ref().filter(|n| !n.sittings.is_empty())?;
    let mut out = section(l, "Watching now");
    for s in &now.sittings {
        let left = s.length_ms.saturating_sub(s.at_ms) / 60_000;
        let state = if s.paused { "Paused".to_owned() } else { format!("{} left", words::length(left as u32)) };
        let part = s.at_ms as f32 / s.length_ms.max(1) as f32;
        let bar = if s.paused {
            halted(l, "progress", part, &format!("{}, paused", s.title.title))
        } else {
            progress(l, "progress", part, &format!("{} watched", s.title.title))
        };
        out = out.child(
            row().key(s.id.clone()).w_full().gap(16.0).items_center().child(thumb(m, l, &s.title)).child(
                col()
                    .grow(1.0)
                    .shrink()
                    .gap(3.0)
                    .child(text(format!("{} · {}", s.who.name, s.title.title)).font(type_::STRONG).color(l.c.ink).wrap_anywhere())
                    .child(l.small(s.label.as_deref().map_or_else(|| s.player.clone(), words::label)))
                    .child(l.small(state))
                    .child(el().h(5.0))
                    .child(bar),
            ),
        );
    }
    Some(out)
}

fn fresh(m: &Model, l: &Look, now: i64) -> Option<El> {
    let o = m.overview.value.as_ref()?;
    // The first one is the sentence at the top already.
    let rest: Vec<&Fresh> = o.fresh.iter().skip(usize::from(o.fresh.first().is_some_and(|f| now - f.at < 3 * 86_400))).collect();
    if rest.is_empty() {
        return None;
    }
    // Five across on a desk, and on a phone two and a bit, so it is plain that there are more.
    let w = if l.wide { ((l.inside() - 4.0 * 22.0) / 5.0).min(224.0) } else { 128.0 };
    // What was there before arrtery came is not new.
    let heading = if rest.iter().all(|f| f.found) { "From your library" } else { "New here" };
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
    Some(col().key("fresh").w_full().gap(16.0).child(row().px(l.margin()).child(l.heading(heading))).child(line))
}

fn soon(m: &Model, l: &Look, now: i64) -> Option<El> {
    let o = m.overview.value.as_ref()?;
    let mut soon: Vec<&Soon> = o.soon.iter().collect();
    soon.sort_by(|a, b| a.day.cmp(&b.day));
    if soon.is_empty() {
        return None;
    }
    let mut out = col().key("Coming up").w_full().gap(8.0).child(l.heading("Coming up"));
    for (i, s) in soon.into_iter().enumerate() {
        let id = s.title.id;
        if i > 0 {
            out = out.child(hair(l));
        }
        // It is still to come, so a day that is over here is not over where it comes from.
        let when = words::day(&s.day, m.clock, now);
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

/// Two weeks of watching: a sentence, and one bar a day. Today is still running, so it has the accent.
fn weeks(m: &Model, l: &Look) -> Option<El> {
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
                        .motion(crate::look::motion::MOVE),
                ),
        );
    }
    let first = words::dated(&o.days[0].day);
    Some(
        col()
            .key("weeks")
            .w_full()
            .gap(14.0)
            .child(l.heading(format!("{} watched in two weeks", words::count(i64::from((total + 30) / 60), "hour"))))
            .child(
                col()
                    .role("img")
                    .label(format!("Minutes watched on each of {} days. The most was {} in one day.", o.days.len(), words::length(most)))
                    .w_full()
                    .gap(6.0)
                    .child(bars)
                    .child(row().w_full().justify_between().child(l.small(first).nowrap()).child(l.small("Today").nowrap())),
            ),
    )
}
