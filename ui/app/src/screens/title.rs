use super::shell::{TOP, scroller};
use crate::api::types::*;
use crate::form::Maybe;
use crate::look::parts::{Button, Loud, beat, chip, chips, glow, hair, notice, poster, progress, sign};
use crate::look::{Look, icons, parts, type_};
use crate::model::{Model, Route};
use crate::words;
use rune::{El, Tx, col, el, row, text};

pub fn view(m: &Model, l: &Look, now: i64, id: u64) -> El {
    let slot = m.title.get(&id);
    let Some(t) = slot.and_then(|s| s.value.as_ref()) else {
        let failed = slot.and_then(|s| s.failed.as_ref()).map(|why| notice(l, "failed", None, &why.said()));
        return scroller(l, col().w_full().px(l.margin()).pt(28.0).gap(20.0).child(back(l)).child_if(failed));
    };
    let top = if l.wide { TOP } else { l.safe[0] };
    let art = |w: f32| {
        el().radius(14.0).shadow(18.0, 48.0, rune::Color::BLACK.alpha(if l.dark { 0.55 } else { 0.28 })).child(poster(
            &m.posters,
            l,
            &t.title,
            w,
            w * 1.5,
            14.0,
        ))
    };

    let mut facts: Vec<String> = t.title.year.iter().map(u32::to_string).collect();
    facts.push(match t.title.kind {
        Kind::Show => format!("Show, {} episodes", if t.minutes > 0 { words::length(t.minutes) } else { "short".into() }),
        _ => {
            if t.minutes > 0 {
                words::length(t.minutes)
            } else {
                "Film".into()
            }
        }
    });
    if !t.asked_by.is_empty() {
        facts.push(format!("asked for by {}", words::listed(&t.asked_by)));
    }
    let lead = col().w_full().gap(10.0).child(l.voice(t.title.title.clone())).child(l.soft(facts.join(" · ")));
    let about = l.body(t.about.clone()).max_w(TEXT);
    let body = match &t.unit {
        Some(unit) => film(l, t, unit, m, now),
        None => show(m, l, t, now),
    };
    let unsure = t.unsure.first().map(|u| which(l, t.title.id, u));

    let page = if l.wide {
        row().w_full().px(l.margin()).pt(48.0).gap(56.0).items_start().child(col().w(300.0).gap(24.0).child(art(300.0))).child(
            col()
                .grow(1.0)
                .flex_basis(0.0)
                .shrink()
                .gap(26.0)
                .pt(6.0)
                .child(lead)
                .child(standing(l, t))
                .child(about)
                .child_if(unsure)
                .child(body),
        )
    } else {
        col()
            .w_full()
            .px(l.margin())
            .pt(4.0)
            .gap(22.0)
            .child(back(l))
            .child(row().w_full().justify_center().child(art(184.0)))
            .child(lead)
            .child(standing(l, t))
            .child(about)
            .child_if(unsure)
            .child(body)
    };
    scroller(l, col().w_full().child(glow(l, &m.posters, Some(&t.title), if l.wide { 640.0 } else { 540.0 }).offset(0.0, -top)).child(page))
}

/// The text, the question and the episodes end at the same line.
const TEXT: f32 = 720.0;

/// A name that could mean several things, and the ways to say which. It is asked once, and the answer is kept.
fn which(l: &Look, title: u64, u: &Unsure) -> El {
    let answer = |key: String, words: String, units: Vec<u64>| {
        let name = u.name.clone();
        Button::new(key, words, Loud::Soft).small().go(l, move |m: &mut Model, tx: &mut Tx| m.settle_match(title, &name, units.clone(), tx))
    };
    let mut answers = row().role("group").label("Which episode is this?").w_full().flex_wrap().gap(8.0);
    for c in &u.could_be {
        answers = answers.child(answer(format!("is-{}", c.unit), c.label.clone(), vec![c.unit]));
    }
    answers = answers.child(answer(
        "is-none".into(),
        if u.could_be.len() > 1 { "None of these".into() } else { "Something else".into() },
        vec![],
    ));
    col()
        .key("unsure")
        .w_full()
        .max_w(TEXT)
        .gap(12.0)
        .child(notice(l, "which", Some("Which episode is this?"), &format!("{}\n{}", u.said, u.name)))
        .child(answers)
}

fn back(l: &Look) -> El {
    parts::back(l, "Back to the library", |m: &mut Model, tx: &mut Tx| m.go(Route::Library, tx))
}

/// Where this title stands, in one line.
fn standing(l: &Look, t: &TitleDetail) -> El {
    let said = t.said.clone().unwrap_or_else(|| match (t.status, t.title.kind) {
        (Status::Here, Kind::Show) => "Every episode so far is here".into(),
        (Status::Here, _) => "Ready to watch".into(),
        (other, _) => words::status(other).into(),
    });
    let lead = match t.status {
        Status::Fetching | Status::Filing => row().w(24.0).justify_center().child(beat(l)),
        Status::Here => sign(&icons::CHECK, 24.0, l.c.ink),
        Status::Suspect => sign(&icons::NOTICE, 24.0, l.c.amber),
        _ => sign(&icons::CLOCK, 24.0, l.c.soft),
    };
    row().key("standing").role("status").w_full().gap(10.0).items_center().child(lead).child(l.strong(said).grow(1.0).shrink())
}

fn inside(file: &VideoFile) -> String {
    let named = |kind: TrackKind| {
        let mut names: Vec<String> = Vec::new();
        for t in file.tracks.iter().filter(|t| t.kind == kind) {
            let name = words::language(&t.language);
            if !names.contains(&name) {
                names.push(name);
            }
        }
        words::listed(&names)
    };
    let mut out = Vec::new();
    let (sound, subtitles) = (named(TrackKind::Sound), named(TrackKind::Subtitles));
    if !sound.is_empty() {
        out.push(format!("{sound} sound"));
    }
    out.push(if subtitles.is_empty() { "no subtitles".into() } else { format!("{subtitles} subtitles") });
    out.join(", ")
}

fn film(l: &Look, t: &TitleDetail, unit: &Unit, m: &Model, now: i64) -> El {
    let mut list = col().w_full().max_w(TEXT);
    let mut line = |what: &str, value: String| {
        let made = row().w_full().gap(20.0).py(13.0).child(l.soft(what.to_owned()).w(110.0)).child(l.body(value).grow(1.0).shrink());
        list = std::mem::replace(&mut list, col()).child(hair(l)).child(made);
    };
    if let Some(file) = &unit.file {
        line("Copy", format!("{}, {}", words::look(file.look), words::space(file.bytes)));
        line("Inside", inside(file));
    } else {
        line("Wanted in", format!("{}, {}", words::look(t.quality.look), words::size(t.quality.size).to_lowercase()));
        if let Some(at) = unit.next_try {
            line("Next look", words::until(at, m.clock, now));
        }
    }
    if !unit.watched_by.is_empty() {
        line("Watched by", words::listed(&unit.watched_by));
    }
    list.child(hair(l))
}

fn show(m: &Model, l: &Look, t: &TitleDetail, now: i64) -> El {
    // The season that has something going on, or the newest.
    let busy = t.seasons.iter().find(|s| s.units.iter().any(|u| matches!(u.status, Status::Fetching | Status::Filing | Status::Ordered)));
    let newest = t.seasons.iter().max_by_key(|s| s.number);
    let Some(season) = m.season.and_then(|n| t.seasons.iter().find(|s| s.number == n)).or(busy).or(newest) else {
        return l.soft("No episodes are known yet.");
    };
    let mut seasons: Vec<&Season> = t.seasons.iter().collect();
    seasons.sort_by_key(|s| s.number);
    let picks = seasons.iter().map(|s| {
        let number = s.number;
        let words = if number == 0 { "Specials".to_owned() } else { format!("Season {number}") };
        chip(l, format!("season-{number}"), words, number == season.number, move |m: &mut Model| m.season = Some(number))
    });
    let mut list = col().key(format!("episodes-{}", season.number)).role("list").label("Episodes").w_full().max_w(TEXT);
    for unit in &season.units {
        list = list.child(hair(l)).child(episode(m, l, unit, now));
    }
    let tally = if season.here == season.of {
        format!("All {} episodes are here", season.of)
    } else {
        format!("{} of {} episodes are here", season.here, season.of)
    };
    col().w_full().gap(16.0).pt(8.0).child(chips("Season", picks.collect::<Vec<_>>())).child(l.small(tally)).child(list.child(hair(l)))
}

fn episode(m: &Model, l: &Look, u: &Unit, now: i64) -> El {
    let here = u.status == Status::Here;
    let quiet = matches!(u.status, Status::NotOut | Status::Unwanted);
    let day = u.airs.as_deref().map(|d| words::day(d, m.clock, now));
    let right = match u.status {
        Status::Here => sign(&icons::CHECK, 20.0, l.c.soft),
        Status::NotOut => l.small(day.clone().map(|d| words::capital(&d)).unwrap_or_else(|| "Not out yet".into())).nowrap(),
        Status::Fetching | Status::Filing => beat(l),
        Status::Suspect => sign(&icons::NOTICE, 20.0, l.c.amber),
        other => l.small(words::status(other)).nowrap(),
    };
    let mut words_of = col()
        .grow(1.0)
        .shrink()
        .gap(2.0)
        .child(text(u.title.clone()).font(type_::BODY).color(if quiet { l.c.soft } else { l.c.ink }).wrap_anywhere());
    let mut second = Vec::new();
    if let Some(said) = &u.said {
        second.push(said.clone());
    } else if here && !u.watched_by.is_empty() {
        second.push(format!("Watched by {}", words::listed(&u.watched_by)));
    }
    if let Some(at) = u.next_try {
        second.push(format!("Next look {}", words::until(at, m.clock, now)));
    }
    if !second.is_empty() {
        words_of = words_of.child(l.small(second.join(". ")));
    }
    if let (Status::Fetching, Some(got), Some(of)) = (u.status, u.got, u.bytes.filter(|b| *b > 0)) {
        words_of = words_of.child(el().h(5.0)).child(progress(l, "progress", got as f32 / of as f32, &format!("{} downloaded", u.title)));
    }
    let number = u.episode.map(|n| n.to_string()).unwrap_or_default();
    let label = format!(
        "Episode {number}, {}. {}",
        u.title,
        u.said
            .clone()
            .or(day.filter(|_| u.status == Status::NotOut).map(|d| format!("Comes {d}")))
            .unwrap_or_else(|| words::status(u.status).into())
    );
    row()
        .key(format!("unit-{}", u.id))
        .role("listitem")
        .label(label)
        .w_full()
        .gap(16.0)
        .py(13.0)
        .items_center()
        .child(text(number).font(type_::BODY.features("'tnum' 1")).color(l.c.soft).w(24.0))
        .child(words_of)
        .child(right)
}
