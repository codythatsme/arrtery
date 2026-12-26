//! Saying what something is when its name does not: which film or show, and which episode of it. A finished download has
//! a page for that, and a question about an episode leads to all of them when none of the guesses is right.

use super::page::{missing, soon};
use super::shell::scroller;
use super::title::which_episode;
use super::unclear::{guess, search};
use crate::api::asks::{self, HowMuch};
use crate::api::types::*;
use crate::look::parts::{answer, answers, back, chip, chips, dots, notice, sign, subject};
use crate::look::{Look, icons};
use crate::model::{Model, Route};
use crate::words;
use rune::{El, TextEdit, Tx, col, row};

/// How far somebody is with it. It is over when they leave the page.
#[derive(Default)]
pub struct Naming {
    /// What they look for is filled in from the name.
    begun: bool,
    /// The film or show it is.
    pub title: Option<u64>,
    season: Option<u32>,
    busy: bool,
}

impl Model {
    /// The download this page is about.
    fn stray(&self) -> Option<&Stray> {
        let Route::Stray(id) = &self.route else { return None };
        self.strays.value.iter().flat_map(|s| &s.strays).find(|s| s.id == *id)
    }
    /// What the name looks like is looked for at once, as soon as it is known.
    pub(crate) fn begin_naming(&mut self) {
        if self.naming.begun {
            return;
        }
        let Some(guess) = self.stray().map(|s| s.guess.clone().unwrap_or_default()) else { return };
        self.naming.begun = true;
        self.look_up = TextEdit::new(guess);
        self.find();
    }
    /// They found it. One that arrtery does not have yet is taken in, and nothing more is fetched because of it.
    fn it_is(&mut self, f: &Found, tx: &mut Tx) {
        if self.naming.busy {
            return;
        }
        self.naming.busy = true;
        if let Some(id) = f.id {
            self.settle_on(id, f.kind, tx);
            return;
        }
        let (kind, from) = (f.kind, self.route.clone());
        self.tell(
            asks::ask_for(f, HowMuch::None, None),
            move |m, asked: Asked, tx| {
                if m.route == from {
                    m.settle_on(asked.id, kind, tx);
                }
            },
            |m| m.naming.busy = false,
        );
    }
    fn settle_on(&mut self, id: u64, kind: Kind, _: &mut Tx) {
        if kind != Kind::Film {
            self.naming.busy = false;
            self.any_of(id);
            return;
        }
        let from = self.route.clone();
        self.tell(
            asks::title(id),
            move |m, t: TitleDetail, tx| {
                m.naming.busy = false;
                let unit = t.unit.as_ref().map(|u| u.id);
                if let Some(unit) = unit.filter(|_| m.route == from) {
                    m.name_stray(vec![unit], tx);
                }
            },
            |m| m.naming.busy = false,
        );
    }
    /// From here on they choose among all episodes of this one.
    fn any_of(&mut self, title: u64) {
        self.naming.title = Some(title);
        self.fetch_title(title);
    }
    fn name_stray(&mut self, units: Vec<u64>, tx: &mut Tx) {
        let Some(it) = self.stray().map(|s| (s.id.clone(), s.key())) else { return };
        // It leaves the list there, and comes back with the reason when it cannot be put in its place.
        self.go(Route::Activity, tx);
        self.settle::<Strays>(it.1, "Putting it in its place.".into(), asks::name_stray(&it.0, &units), |_| {}, tx);
    }
}

pub fn view(m: &Model, l: &Look) -> El {
    let way = back(l, "Back", |m: &mut Model, tx: &mut Tx| {
        if !m.step_out() {
            m.go(Route::Activity, tx);
        }
    });
    let sheet = |page: El| {
        let wide = if l.wide { 720.0 } else { l.inside() };
        scroller(l, col().w_full().items_center().px(l.margin()).pt(if l.wide { 28.0 } else { 4.0 }).child(page.w(wide)))
    };
    let Some(it) = m.stray() else {
        let gone = m.strays.value.is_some();
        let page = col().gap(20.0).child(way);
        return sheet(if gone {
            page.child(l.voice("That is not there any more.")).child(l.soft("Somebody put it in its place already, or removed it."))
        } else {
            page.child(missing(l, m.strays.failed.as_ref()))
        });
    };
    let what = subject(
        l,
        sign(&icons::FETCH, 28.0, l.c.soft),
        col().gap(4.0).child(l.strong(it.name.clone())).child(l.small(format!("{}, in {}", words::space(it.bytes), it.grabber))),
    );
    let (ask, body) = match m.naming.title {
        Some(id) => {
            ("Which episode is it?", episodes(m, l, id, true, |_: &str, units, m: &mut Model, tx: &mut Tx| m.name_stray(units, tx), ""))
        }
        None => ("What is this?", look_up(m, l)),
    };
    sheet(
        col()
            .key(format!("naming-{}", m.naming.title.unwrap_or_default()))
            .gap(22.0)
            .child(way)
            .child(l.voice(ask))
            .child(what)
            .child(body)
            .child(l.small("The download stays where it is, and the copy in your library gets its proper name.")),
    )
}

/// Everything there is by the words they type, films and shows alike.
fn look_up(m: &Model, l: &Look) -> El {
    let gap = if l.wide { 24.0 } else { 14.0 };
    let inside = if l.wide { 720.0 } else { l.inside() };
    let columns = if l.wide { 4 } else { 3 };
    let w = ((inside - gap * (columns as f32 - 1.0)) / columns as f32).floor();
    let page = col().w_full().gap(22.0).child(search(m, l, "Which film or show is it?"));
    if m.look_up.text.trim().chars().count() < 2 {
        return page;
    }
    match (&m.finds.value, &m.finds.failed) {
        (Some(finds), _) if finds.found.is_empty() && !finds.looking => {
            page.child(l.soft(format!("Nothing is called “{}”. Check the spelling, or try fewer words.", m.look_up.text.trim())))
        }
        (Some(finds), _) => {
            let mut grid = col().role("list").label("Films and shows").w_full().gap(20.0);
            for line in finds.found.iter().take(12).collect::<Vec<_>>().chunks(columns) {
                grid = grid.child(row().w_full().gap(gap).items_start().children(line.iter().map(|f| {
                    let is = (*f).clone();
                    guess(m, l, f, w, move |m: &mut Model, tx: &mut Tx| m.it_is(&is, tx))
                })));
            }
            if finds.looking || m.naming.busy { page.child(grid).child(dots(l.c.soft)) } else { page.child(grid) }
        }
        (None, Some(why)) => page.child(notice(l, "failed", None, &why.said())),
        (None, None) => page.child(row().role("status").label("Looking it up").h(40.0).items_center().child(dots(l.c.soft))),
    }
}

/// The episodes something could be, and behind them all of the show.
pub fn which(
    m: &Model,
    l: &Look,
    title: u64,
    could_be: &[UnitName],
    tell: impl Fn(&str, Vec<u64>, &mut Model, &mut Tx) + Clone + 'static,
    name: &str,
) -> El {
    if m.naming.title == Some(title) {
        return episodes(m, l, title, false, tell, name);
    }
    let any = answer(l, "any", "Another episode", Some("Choose it from all there are"), move |m: &mut Model| m.any_of(title));
    // Only of a video that is here: what somebody posts is looked for by what the list has.
    let unlisted = name.contains('/').then(|| {
        let (name, tell) = (name.to_owned(), tell.clone());
        answer(l, "unlisted", "Not in the list", Some("It stays with the show under its own name"), move |m: &mut Model, tx: &mut Tx| {
            tell(&name, vec![asks::UNLISTED], m, tx)
        })
    });
    which_episode(l, could_be, tell, name, [Some(any), unlisted].into_iter().flatten().collect())
}

/// Every episode there is, without a guess in front.
pub fn all_of(m: &Model, l: &Look, title: u64, tell: impl Fn(&str, Vec<u64>, &mut Model, &mut Tx) + Clone + 'static, name: &str) -> El {
    episodes(m, l, title, false, tell, name)
}

/// All episodes of a show, a season at a time. `whole`: it may be all of a season.
fn episodes(
    m: &Model,
    l: &Look,
    title: u64,
    whole: bool,
    tell: impl Fn(&str, Vec<u64>, &mut Model, &mut Tx) + Clone + 'static,
    name: &str,
) -> El {
    let slot = m.title.get(&title);
    let Some(t) = slot.and_then(|s| s.value.as_ref()) else { return missing(l, slot.and_then(|s| s.failed.as_ref())) };
    // What no list has is a video of its own, and nothing that another could be.
    let mut seasons: Vec<&Season> = t.seasons.iter().filter(|s| s.units.is_empty() || s.units.iter().any(|u| u.listed)).collect();
    seasons.sort_by_key(|s| s.number);
    let first = seasons.iter().find(|s| s.number > 0).or(seasons.first());
    let Some(season) = m.naming.season.and_then(|n| seasons.iter().find(|s| s.number == n)).or(first) else {
        // It was taken in a moment ago, and somebody is being asked for its episodes.
        return col().w_full().gap(8.0).child(l.soft("Its episodes are being looked up.")).child(soon(l));
    };
    let called = |n: u32| match n {
        0 => "Specials".to_owned(),
        n if n >= 1900 => n.to_string(),
        n => format!("Season {n}"),
    };
    let picks = seasons.iter().map(|s| {
        let number = s.number;
        chip(l, format!("season-{number}"), called(number), number == season.number, move |m: &mut Model| m.naming.season = Some(number))
    });
    let press = |units: Vec<u64>| {
        let (name, tell) = (name.to_owned(), tell.clone());
        move |m: &mut Model, tx: &mut Tx| tell(&name, units.clone(), m, tx)
    };
    let mut all = Vec::new();
    if whole && season.units.len() > 1 {
        let out: Vec<u64> = season.units.iter().filter(|u| u.listed && u.status != Status::NotOut).map(|u| u.id).collect();
        let words =
            if season.number == 0 { "All of the specials".to_owned() } else { format!("All of {}", called(season.number).to_lowercase()) };
        all.push(answer(l, "whole", &words, Some(&words::count(out.len() as i64, "episode")), press(out)));
    }
    for u in season.units.iter().filter(|u| u.listed && u.status != Status::NotOut) {
        let place = match (u.episode, u.airs.as_deref()) {
            (_, Some(day)) if season.number >= 1900 => words::dated(day),
            (Some(n), _) => format!("Episode {n}"),
            (None, _) => called(season.number),
        };
        let here = if u.status == Status::Here { "You have this one already" } else { "Not here yet" };
        let (first, second) = if u.title == place { (place, here.to_owned()) } else { (u.title.clone(), format!("{place}. {here}")) };
        all.push(answer(l, format!("is-{}", u.id), &first, Some(&second), press(vec![u.id])));
    }
    col().key("episodes").w_full().gap(16.0).child(chips("Season", picks.collect::<Vec<_>>())).child(answers(
        l,
        "Which episode is it?",
        all,
    ))
}
