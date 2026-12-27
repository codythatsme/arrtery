//! Videos in the folders that are not the episodes their names say, or do not say which they are. Whoever named a season named all
//! of it, so it is one question: what arrtery would take each of them for, and one press for all of them.

use super::naming;
use super::questions::{Sheet, about};
use crate::api::asks::UNLISTED;
use crate::api::types::*;
use crate::form::Maybe;
use crate::look::parts::{Button, Loud, hair, sign};
use crate::look::{Look, icons, motion};
use crate::model::Model;
use crate::words;
use rune::{El, Tx, col, row};

/// The question about one season of a show.
pub fn key(title: u64, season: Option<u32>) -> String {
    format!("videos-{title}-{}", season.map_or_else(|| "none".into(), |s| s.to_string()))
}
/// "season 2", as it stands within a sentence.
pub fn season_of(season: Option<u32>) -> Option<String> {
    season.map(|n| match n {
        0 => "the specials".into(),
        n if n >= 1900 => n.to_string(),
        n => format!("season {n}"),
    })
}
/// "Season 2 of Kitchen for Strangers".
pub fn named(title: &str, season: Option<u32>) -> String {
    season_of(season).map_or_else(|| title.to_owned(), |s| format!("{} of {title}", words::capital(&s)))
}

/// What a video is called without what stands in front of every one of them.
fn short(name: &str, title: &str) -> String {
    let file = name.rsplit('/').next().unwrap_or(name);
    let stem = file.rsplit_once('.').map_or(file, |(stem, _)| stem);
    let behind = stem.get(..title.len()).filter(|front| front.eq_ignore_ascii_case(title)).map(|_| &stem[title.len()..]);
    let behind = behind.unwrap_or(stem).trim_start_matches([' ', '-', '.', '_']);
    if behind.is_empty() { stem.to_owned() } else { behind.to_owned() }
}
/// "Blunt Knives", and where it is. Two for a video that holds two.
fn in_words(units: &[&UnitName]) -> (String, String) {
    let names: Vec<String> = units.iter().map(|u| u.title.clone().unwrap_or_else(|| words::label(&u.label))).collect();
    let places: Vec<String> = units.iter().map(|u| words::label(&u.label)).collect();
    let here = if units.iter().all(|u| u.here) { ". You have this one already" } else { "" };
    let place = words::listed(&places);
    (words::listed(&names), if names == places { here.trim_start_matches(". ").to_owned() } else { format!("{place}{here}") })
}

/// More than these are folded away: with forty of them nobody finds the button.
const AT_ONCE: usize = 6;

impl Model {
    /// What a video is by what they chose here, or else by what arrtery would say.
    fn taken_for(&self, v: &Unsure) -> Option<Vec<u64>> {
        let chosen = self.hand.said.get(&v.name).cloned();
        chosen.or_else(|| (!v.likely.is_empty()).then(|| v.likely.iter().map(|u| u.unit).collect()))
    }
    fn choose_one(&mut self, name: &str, units: Vec<u64>) {
        self.hand.said.insert(name.to_owned(), units);
        self.hand.open.retain(|k| !k.starts_with("video-"));
        self.naming = Default::default();
    }
}

/// The question, once it is known what the videos are called.
pub fn sheet(m: &Model, l: &Look, t: &TitleRef, d: &Doubts) -> Sheet {
    let id = t.id;
    let head = named(&t.title, d.season);
    let tell = move |name: &str, units, m: &mut Model, tx: &mut Tx| m.settle_matches(id, vec![(name.to_owned(), units)], tx);
    let one = |v: &Unsure, said: &str| Sheet {
        ask: "Which episode is this?".into(),
        what: about(l, Some((m, t)), &icons::FOLDER, &head, said, std::slice::from_ref(&v.name), 1),
        body: vec![naming::which(m, l, id, &v.could_be, tell, &v.name)],
        never: None,
    };
    match d.videos.as_slice() {
        [v] if v.likely.len() < 2 => return one(v, &v.said),
        [v, rest @ ..] if d.alike => {
            let more = words::count(rest.len() as i64, "more video");
            return one(v, &format!("{} The same is true of {more} beside it, and what you say here is for all of them.", d.said));
        }
        _ => {}
    }
    let many = d.videos.len();
    // Those that somebody has to look at go first.
    let mut all: Vec<&Unsure> = d.videos.iter().collect();
    all.sort_by_key(|v| !v.likely.is_empty());
    let known: Vec<(String, Vec<u64>)> = all.iter().filter_map(|v| Some((v.name.clone(), m.taken_for(v)?))).collect();
    let open = m.hand.is_open("all-videos") || many <= AT_ONCE + 2;
    let shown = all.iter().take(if open { many } else { AT_ONCE }).map(|v| video(m, l, t, v));
    let list = col().key("videos").role("list").label("What each of them is").w_full().children(shown.collect::<Vec<_>>()).child(hair(l));
    let mut body = vec![list];
    if !open {
        let more = Button::new("all-videos", format!("Show all {}", words::thousands(many as i64)), Loud::Soft).small();
        body.push(row().w_full().child(more.go(l, |m: &mut Model| m.hand.turn("all-videos"))));
    }
    if known.is_empty() {
        body.push(l.soft("Press one to say which episode it is. You can stop at any time: what you have said is kept."));
    } else {
        let left = many - known.len();
        let words = match (left, known.len()) {
            (0, 2) => "Yes, both of them".to_owned(),
            (0, n) => format!("Yes, all {n}"),
            (_, 1) => "Take this one".to_owned(),
            (_, n) => format!("Take these {n}"),
        };
        let go = Button::new("main", words, Loud::Main)
            .full(!l.wide)
            .go(l, move |m: &mut Model, tx: &mut Tx| m.settle_matches(id, known.clone(), tx));
        let rest = (left > 0).then(|| {
            let one = if left == 1 { "The other one stays".to_owned() } else { format!("The other {left} stay") };
            l.small(format!("{one} in question. Press it to say what it is, now or another time."))
        });
        body.push(col().w_full().gap(10.0).child(row().w_full().child(go)).child_if(rest));
    }
    let all_as = |units: Vec<u64>| -> Vec<(String, Vec<u64>)> { d.videos.iter().map(|v| (v.name.clone(), units.clone())).collect() };
    let (own, alone) = (all_as(vec![UNLISTED]), all_as(vec![]));
    let unlisted = Button::new("unlisted", "None are in the list", Loud::Plain)
        .small()
        .label(format!("None of the {many} are in the list of episodes. They stay with the show under their own names"))
        .go(l, move |m: &mut Model, tx: &mut Tx| m.settle_matches(id, own.clone(), tx));
    let alone = Button::new("never", "Leave them all alone", Loud::Plain)
        .small()
        .label(format!("Leave all {many} alone. They stay where they are, and arrtery does not count them"))
        .go(l, move |m: &mut Model, tx: &mut Tx| m.settle_matches(id, alone.clone(), tx));
    let never = row().w_full().flex_wrap().gap(8.0).child(unlisted).child(alone);
    let likely = d.videos.iter().filter(|v| !v.likely.is_empty()).count();
    Sheet {
        ask: if likely * 2 > many { "Is this what they are?" } else { "Which episodes are these?" }.into(),
        what: about(
            l,
            Some((m, t)),
            &icons::FOLDER,
            &head,
            &format!("{} It is about {}.", d.said, words::count(many as i64, "video")),
            &[],
            0,
        ),
        body,
        never: Some(never),
    }
}

/// One of them: what it is called, what it would be, and behind a press all that it could be.
fn video(m: &Model, l: &Look, t: &TitleRef, v: &Unsure) -> El {
    let id = t.id;
    let key = format!("video-{}", v.name);
    let open = m.hand.is_open(&key);
    let chosen = m.hand.said.get(&v.name);
    // What somebody chose among all there are is not in the list of what it could be.
    let named: Vec<&UnitName> = match chosen {
        Some(units) => units.iter().filter_map(|u| v.likely.iter().chain(&v.could_be).find(|n| n.unit == *u)).collect(),
        None => v.likely.iter().collect(),
    };
    let all_of_it = m.title.get(&id).and_then(|t| t.value.as_ref());
    let (first, second) = match chosen {
        Some(units) if units.is_empty() => ("Left alone".to_owned(), "It is none of them".to_owned()),
        Some(units) if *units == [UNLISTED] => ("Not in the list".to_owned(), "It stays with the show under its own name".to_owned()),
        Some(units) if named.len() < units.len() => {
            let found = all_of_it.into_iter().flat_map(|t| &t.seasons).flat_map(|s| s.units.iter().map(move |u| (s.number, u)));
            let named: Vec<(u32, &Unit)> = found.filter(|(_, u)| units.contains(&u.id)).collect();
            let place = named.first().and_then(|(s, u)| Some(format!("{}, episode {}", words::capital(&season_of(Some(*s))?), u.episode?)));
            (words::listed(&named.iter().map(|(_, u)| u.title.clone()).collect::<Vec<_>>()), place.unwrap_or_default())
        }
        _ if named.is_empty() => ("Nobody can tell".to_owned(), "Press to say which one it is".to_owned()),
        _ => in_words(&named),
    };
    let unknown = chosen.is_none() && v.likely.is_empty();
    let file = short(&v.name, &t.title);
    let turn = key.clone();
    let face = row()
        .key("open")
        .role("button")
        .expanded(open)
        .label(format!("{file}: {first}. {second}"))
        .w_full()
        .min_h(56.0)
        .gap(12.0)
        .py(12.0)
        .items_center()
        .radius(10.0)
        .hover_fill(l.c.line.alpha(0.6))
        .focusable(true)
        .press_on_return()
        .press_scale(0.99)
        .motion(motion::TOUCH)
        .on_press(move |m: &mut Model| {
            m.naming = Default::default();
            m.hand.turn_only(&["video-"], &turn);
        })
        .child(
            col()
                .grow(1.0)
                .shrink()
                .gap(2.0)
                .child(l.small(file).wrap_anywhere())
                .child(if unknown { l.soft(first).wrap_anywhere() } else { l.strong(first).wrap_anywhere() })
                .children((!second.is_empty()).then(|| l.small(second))),
        )
        .child(
            sign(&icons::ONWARD, 18.0, l.c.soft).icon_rotation(if open { std::f32::consts::FRAC_PI_2 } else { 0.0 }).motion(motion::TOUCH),
        );
    let mut out = col().key(key).role("listitem").w_full().child(hair(l)).child(face);
    if open {
        let tell = move |name: &str, units, m: &mut Model, _: &mut Tx| m.choose_one(name, units);
        let inside = naming::which(m, l, id, &v.could_be, tell, &v.name);
        out = out.child(col().key("inside").w_full().pl(if l.wide { 32.0 } else { 16.0 }).pb(20.0).child(inside));
    }
    out
}
