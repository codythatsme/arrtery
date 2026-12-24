//! Subtitles: what a file has and what it lacks, choosing them yourself, and which languages a title should have.

use super::choices::any_languages;
use super::hand::refused;
use super::page::{Page, missing, sheet, soon};
use super::title::TEXT;
use crate::api::asks;
use crate::api::types::*;
use crate::form::{Maybe, credit};
use crate::look::parts::{Button, Loud, chip, chips, dots, empty, hair, notice, sign};
use crate::look::{Look, icons};
use crate::model::{Corner, Model, Route};
use crate::words;
use rune::{El, Tx, col, row};

impl Model {
    /// Whether anything is connected that has subtitles. While nobody knows, it is taken to be.
    fn has_subtitles(&self) -> bool {
        self.health.value.as_ref().is_none_or(|h| h.connections.iter().any(|c| c.role == Role::Subtitles))
    }

    /// All that it lacks, now. The page says at once that somebody is asking.
    fn look_for_subtitles(&mut self, title: u64, unit: u64, tx: &mut Tx) {
        self.say("Good. arrtery asks for them now.", tx);
        let was = self.unit_mut(title, unit).and_then(|u| u.file.clone());
        if let Some(file) = self.unit_mut(title, unit).and_then(|u| u.file.as_mut()) {
            for lack in &mut file.lacks {
                (lack.said, lack.next_try) = ("arrtery is asking for them now.".into(), None);
            }
        }
        self.tell(
            asks::look_for_subtitles(unit),
            move |m, _, _| m.fetch_title(title),
            move |m| {
                if let Some(u) = m.unit_mut(title, unit) {
                    u.file = was;
                }
            },
        );
    }

    /// Away with these. They leave the page at once, and come back if the server will not have it.
    fn wrong_subtitles(&mut self, title: u64, unit: u64, track: u64, tx: &mut Tx) {
        let key = format!("track-{track}");
        self.refused.remove(&key);
        let Some(file) = self.unit_mut(title, unit).and_then(|u| u.file.as_mut()) else { return };
        let was = file.clone();
        file.tracks.retain(|t| t.id != track);
        self.say("They are gone, and the next ones are tried.", tx);
        self.api.send(asks::wrong_subtitles(track), move |m, reply, tx| {
            m.look_out(&reply);
            match reply {
                Ok(_) => m.fetch_title(title),
                Err(why) => {
                    if let Some(u) = m.unit_mut(title, unit) {
                        u.file = Some(was);
                    }
                    m.refused.insert(key, why.said());
                    m.say(why.said(), tx);
                }
            }
        });
    }

    fn take_subtitles(&mut self, title: u64, unit: u64, id: &str, tx: &mut Tx) {
        if self.asking.taking.is_some() {
            return;
        }
        let Some(all) = &self.subtitles.value else { return };
        let language = all.language.clone();
        self.asking.taking = Some(id.to_owned());
        let key = format!("subtitle-{id}");
        self.refused.remove(&key);
        self.say("Good. Those it is.", tx);
        let from = self.route.clone();
        self.api.send(asks::take_subtitles(unit, id, &language), move |m, reply, tx| {
            m.look_out(&reply);
            m.asking.taking = None;
            match reply {
                Ok(_) => m.go_from(&from, Route::Title(title), tx),
                Err(why) => {
                    m.refused.insert(key, why.said());
                    m.say(why.said(), tx);
                }
            }
        });
    }
}

// ---- on the page of a title

/// "In the file. Drawn as pictures, so some players have to convert the video to show them."
fn where_from(t: &Track) -> String {
    let mut out = vec![match (t.inside, t.ours) {
        (true, _) => "In the file".to_owned(),
        (false, true) => "Beside it, from arrtery".into(),
        (false, false) => "Beside it".into(),
    }];
    if t.for_deaf {
        out.push("They also say what can be heard".into());
    }
    if t.foreign_only {
        out.push("Only for what is said in another language".into());
    }
    if t.pictures {
        out.push("They are pictures, and some players have to convert the video to show them".into());
    }
    if out.len() == 1 { out.remove(0) } else { words::sentences(&out) }
}
fn named(language: &str) -> String {
    if language.is_empty() { "Nobody knows which language".into() } else { words::language(language) }
}

/// What there is to read for one unit, what is missing and why, and what can be done about it.
pub fn block(m: &Model, l: &Look, t: &TitleDetail, u: &Unit, now: i64) -> Option<El> {
    let file = u.file.as_ref()?;
    let (title, unit) = (t.title.id, u.id);
    let what = u.episode.map_or_else(|| t.title.title.clone(), |n| format!("episode {n}"));
    let all: Vec<&Track> = file.tracks.iter().filter(|t| t.kind == TrackKind::Subtitles).collect();
    // A disc may bring thirty languages. Those that somebody wants stand by themselves.
    let base = |code: &str| code.split('-').next().unwrap_or_default().to_owned();
    let wanted: Vec<String> = t.languages.subtitles.iter().map(|c| base(c)).collect();
    let (own, rest): (Vec<&Track>, Vec<&Track>) =
        all.iter().partition(|t| !t.inside || wanted.contains(&base(&t.language)) || all.len() < 4);

    let mut list = col().key("list").role("list").label(format!("Subtitles of {what}")).w_full();
    for track in &own {
        let id = track.id;
        let wrong = track.ours.then(|| {
            Button::new("wrong", "These are wrong", Loud::Soft)
                .small()
                .label(format!("These are wrong: {}", named(&track.language)))
                .go(l, move |m: &mut Model, tx: &mut Tx| m.wrong_subtitles(title, unit, id, tx))
        });
        let words = col()
            .grow(1.0)
            .shrink()
            .min_w(180.0)
            .gap(1.0)
            .child(l.body(named(&track.language)))
            .child(l.small(where_from(track)))
            .child_if(refused(m, l, &format!("track-{id}")).map(|r| r.pt(6.0)));
        list = list.child(hair(l)).child(
            row()
                .key(format!("track-{id}"))
                .role("listitem")
                .w_full()
                .flex_wrap()
                .gap(12.0)
                .py(11.0)
                .items_center()
                .child(words)
                .child_if(wrong),
        );
    }
    if !rest.is_empty() {
        let mut names: Vec<String> = Vec::new();
        for t in &rest {
            let name = named(&t.language);
            if !names.contains(&name) {
                names.push(name);
            }
        }
        let words = col().w_full().gap(1.0).child(l.body("And in the file")).child(l.small(words::listed(&names)));
        list = list.child(hair(l)).child(row().key("rest").role("listitem").w_full().py(11.0).child(words));
    }
    for lack in &file.lacks {
        let mut said = vec![lack.said.clone()];
        if let Some(at) = lack.next_try {
            said.push(format!("Next look {}", words::until(at, m.clock, now)));
        }
        let part = if lack.foreign_only { ", for what is said in another language" } else { "" };
        let words = col()
            .grow(1.0)
            .shrink()
            .gap(1.0)
            .child(l.body(format!("No {} ones{part}", named(&lack.language))).color(l.c.soft))
            .child(l.small(words::sentences(&said)));
        list = list
            .child(hair(l))
            .child(row().key(format!("lack-{}-{}", lack.language, lack.foreign_only)).role("listitem").w_full().py(11.0).child(words));
    }
    if all.is_empty() && file.lacks.is_empty() {
        let none = if t.languages.subtitles.is_empty() { "None, and none are wanted" } else { "Nobody has looked into this file yet" };
        list = list.child(hair(l)).child(row().key("none").role("listitem").w_full().py(11.0).child(l.soft(none)));
    }

    let mut ways = row().key("subtitle-ways").w_full().flex_wrap().gap(8.0).pt(4.0);
    if m.has_subtitles() {
        if !file.lacks.is_empty() {
            ways = ways.child(
                Button::new("look", "Look now", Loud::Soft)
                    .small()
                    .label(format!("Look for subtitles now: {what}"))
                    .go(l, move |m: &mut Model, tx: &mut Tx| m.look_for_subtitles(title, unit, tx)),
            );
        }
        ways = ways.child(
            Button::new("choose-subtitles", "Choose subtitles myself", Loud::Soft)
                .small()
                .label(format!("Choose subtitles myself: {what}"))
                .go(l, move |m: &mut Model, tx: &mut Tx| m.go(Route::Subtitles(title, unit), tx)),
        );
    } else {
        ways = ways.child(
            Button::new("connect-subtitles", "Add something that has subtitles", Loud::Soft)
                .small()
                .go(l, |m: &mut Model, tx: &mut Tx| m.go(Route::Setting(Corner::Connect(Role::Subtitles)), tx)),
        );
    }
    Some(col().key("subtitles").w_full().max_w(TEXT).gap(8.0).child(l.heading("Subtitles")).child(list.child(hair(l))).child(ways))
}

/// "English and Dutch, like everything else".
pub fn in_short(t: &TitleDetail) -> String {
    let names: Vec<String> = t.languages.subtitles.iter().map(|c| words::language(c)).collect();
    let what = if names.is_empty() { "None".to_owned() } else { words::listed(&names) };
    if t.languages.own { format!("{what}, only for this one") } else { format!("{what}, like everything else") }
}

// ---- pages behind it

pub fn view(m: &Model, l: &Look, now: i64) -> El {
    let page = match m.titled(&m.route) {
        None => {
            let failed = m.route.title().and_then(|id| m.title.get(&id)).and_then(|t| t.failed.as_ref());
            Page { key: "soon".into(), ask: String::new(), why: String::new(), body: missing(l, failed), main: None, skip: None }
        }
        Some(t) => match m.route {
            Route::Subtitles(_, unit) => choose(m, l, t, unit, now),
            _ => languages(m, l, t),
        },
    };
    sheet(m, l, page, "Back to the title", |m: &mut Model, tx: &mut Tx| m.go_up(tx))
}

/// Which languages this title should have: the usual ones, or some of its own.
fn languages(m: &Model, l: &Look, t: &TitleDetail) -> Page {
    let id = t.title.id;
    let was = t.languages.own.then(|| t.languages.subtitles.clone());
    let own = m.asking.own.unwrap_or(t.languages.own);
    let chosen = m.asking.languages.clone().unwrap_or_else(|| t.languages.subtitles.clone());
    let new = own.then(|| chosen.clone());
    let answers = [("usual", "Like everything else", false), ("own", "Only for this one", true)]
        .map(|(key, words, is)| chip(l, key, words, own == is, move |m: &mut Model| m.asking.own = Some(is)));
    let body = col().w_full().gap(24.0).child(chips("Which choice", answers));
    let body = if own {
        body.child(any_languages(l, &chosen, |m, now| m.asking.languages = Some(now)))
    } else {
        let usual: Vec<String> = m.languages.value.iter().flat_map(|v| &v.subtitles).map(|c| words::language(c)).collect();
        let usual = if usual.is_empty() { "No subtitles".to_owned() } else { words::listed(&usual) };
        body.child(l.soft(format!("{usual}. You change that for everything in Settings.")))
    };
    let send = new.clone();
    let keep = move |m: &mut Model| {
        if m.asking.busy {
            return;
        }
        m.asking.busy = true;
        let from = m.route.clone();
        let done = move |m: &mut Model, _, tx: &mut Tx| {
            m.asking.busy = false;
            m.say("Saved.", tx);
            m.go_from(&from, Route::Title(id), tx);
        };
        m.tell(asks::set_own_languages(id, send.as_deref()), done, |m| m.asking.busy = false);
    };
    Page {
        key: "languages".into(),
        ask: format!("Which subtitles should {} have?", t.title.title),
        why: "What is there already stays. What is missing is looked for from now on.".into(),
        body,
        main: Some(Button::new("main", "Save", Loud::Main).full(true).busy(m.asking.busy).off(new == was).go(l, keep).default_button()),
        skip: None,
    }
}

/// So many of a kind are shown before somebody asks for the rest.
const MOST: usize = 6;

/// All there are for one unit in one language, with why they are or are not the ones.
fn choose(m: &Model, l: &Look, t: &TitleDetail, unit: u64, now: i64) -> Page {
    let season = t.seasons.iter().find(|s| s.units.iter().any(|u| u.id == unit));
    let it = t.unit.iter().chain(season.iter().flat_map(|s| &s.units)).find(|u| u.id == unit);
    let what = match (season, it.and_then(|u| u.episode)) {
        (Some(s), Some(n)) if s.number > 0 => format!("season {}, episode {n}", s.number),
        (Some(_), Some(n)) => format!("special {n}"),
        _ => t.title.title.clone(),
    };
    let mut body = col().w_full().gap(28.0);
    let mut why = "arrtery takes the best ones by itself. Here you see what it sees, and can take others.".to_owned();
    let on = m.asking.language.clone().or_else(|| m.subtitles.value.as_ref().map(|s| s.language.clone()));
    if let Some(on) = &on {
        body = body.child(which(m, l, t, on, unit));
    }
    match &m.subtitles.value {
        None => {
            body = body.child(match &m.subtitles.failed {
                Some(_) => missing(l, m.subtitles.failed.as_ref()),
                None => soon(l),
            });
        }
        Some(s) => {
            if let Some(snag) = &s.snag {
                body = body.child(notice(l, "snag", None, &snag.said));
            }
            if s.looking {
                let words = l.soft("Asking for them").shrink();
                body = body.child(row().key("looking").role("status").w_full().gap(12.0).items_center().child(dots(l.c.soft)).child(words));
            } else if let Some(at) = s.at {
                why = format!("{why} Looked {}.", words::ago(at, m.clock, now));
            }
            if s.found.is_empty() && !s.looking && s.snag.is_none() {
                body = body.child(empty(
                    l,
                    &format!("Nobody has {} ones yet", words::language(&s.language)),
                    "arrtery keeps looking for those you want.",
                ));
            }
            for (title, is) in [
                ("What you have", Verdict::Here),
                ("The best ones", Verdict::Best),
                ("These would do", Verdict::Fine),
                ("Not these, and why", Verdict::No),
            ] {
                let some: Vec<&Subtitle> = s.found.iter().filter(|x| x.verdict == is).collect();
                if some.is_empty() {
                    continue;
                }
                let shown = if m.hand.is_open(title) { some.len() } else { MOST };
                let mut list = col().key(title).role("list").label(title).w_full().child(l.heading(title).pb(6.0));
                for x in some.iter().take(shown) {
                    list = list.child(hair(l)).child(one(m, l, t.title.id, unit, x));
                }
                if some.len() > shown {
                    let more = Button::new("more", format!("All {}", some.len()), Loud::Soft).small();
                    list = list.child(hair(l)).child(row().pt(16.0).child(more.go(l, move |m: &mut Model| m.hand.turn(title))));
                }
                body = body.child(list);
            }
        }
    }
    // Whoever hands them out wants to be named where somebody picks from them.
    let connected: Vec<&str> =
        m.health.value.iter().flat_map(|h| &h.connections).filter(|c| c.role == Role::Subtitles).map(|c| c.part.as_str()).collect();
    let credits = m
        .parts
        .value
        .iter()
        .flat_map(|p| &p.parts)
        .filter(|p| p.role == Role::Subtitles && (connected.is_empty() || connected.contains(&p.id.as_str())));
    for c in credits.filter_map(|p| p.credit.as_ref()) {
        body = body.child(credit(l, c));
    }
    Page { key: format!("subtitles-{unit}"), ask: format!("Subtitles for {what}."), why, body, main: None, skip: None }
}

/// The languages that are wanted, and a way to all others.
fn which(m: &Model, l: &Look, t: &TitleDetail, on: &str, unit: u64) -> El {
    let turn = move |code: String| {
        move |m: &mut Model| {
            m.asking.language = Some(code.clone());
            m.hand.open.remove("languages");
            m.subtitles.forget();
            m.fetch_subtitles(unit);
        }
    };
    let mut codes: Vec<String> = t.languages.subtitles.clone();
    if !codes.iter().any(|c| c == on) {
        codes.push(on.to_owned());
    }
    let open = m.hand.is_open("languages");
    if open {
        codes = words::LANGUAGES.iter().map(|(code, _)| (*code).to_owned()).collect();
    }
    let mut answers: Vec<El> = codes.iter().map(|c| chip(l, format!("in-{c}"), words::language(c), c == on, turn(c.clone()))).collect();
    if !open {
        answers.push(Button::new("others", "Another language", Loud::Plain).small().go(l, |m: &mut Model| {
            m.hand.turn("languages");
        }));
    }
    chips("Language", answers)
}

fn one(m: &Model, l: &Look, title: u64, unit: u64, x: &Subtitle) -> El {
    let best = x.verdict == Verdict::Best;
    let (words, loud) = match x.verdict {
        Verdict::Best => ("Take these", Loud::Main),
        Verdict::No => ("Take them anyway", Loud::Soft),
        _ => ("Take these", Loud::Soft),
    };
    let id = x.id.clone();
    let take = (x.verdict != Verdict::Here).then(|| {
        Button::new("take", words, loud)
            .small()
            .off(m.asking.taking.is_some())
            .label(format!("{words}: {}", x.name))
            .go(l, move |m: &mut Model, tx: &mut Tx| m.take_subtitles(title, unit, &id, tx))
    });
    let mark = matches!(x.verdict, Verdict::Best | Verdict::Here).then(|| sign(&icons::CHECK, 22.0, l.c.ink));
    let said = if best { l.strong(x.said.clone()) } else { l.body(x.said.clone()) };
    let from = if x.for_deaf { format!("{}. They also say what can be heard", x.source) } else { x.source.clone() };
    let text = col()
        .grow(1.0)
        .shrink()
        .min_w(260.0)
        .gap(3.0)
        .child(row().w_full().gap(8.0).items_center().child_if(mark).child(said.shrink()))
        .child(l.small(from))
        .child(l.small(x.name.clone()))
        .child_if(refused(m, l, &format!("subtitle-{}", x.id)).map(|r| r.pt(6.0)));
    row().key(x.id.clone()).role("listitem").w_full().flex_wrap().gap(14.0).py(14.0).items_center().child(text).child_if(take)
}
