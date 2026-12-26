use super::choices::look_and_size;
use super::page::{missing, top};
use super::shell::scroller;
use crate::api::asks::{self, HowMuch};
use crate::api::types::*;
use crate::form::Maybe;
use crate::look::parts::{Button, Loud, beat, chip, chips, glow, hair, notice, poster, progress, sign};
use crate::look::{Look, icons, motion, parts, type_};
use crate::model::{Corner, Model, Route, Whose};
use crate::words;
use rune::{El, Tx, col, el, row, text};

impl Model {
    /// How much of it they would like from now on. The screen moves at once, and moves back if the server says no.
    fn want(&mut self, id: u64, how_much: HowMuch, tx: &mut Tx) {
        let Some(t) = self.title.get_mut(&id).and_then(|t| t.value.as_mut()) else { return };
        let was = t.want.clone();
        let (word, said) = match how_much {
            HowMuch::All => ("all", "On the list.".to_owned()),
            HowMuch::New => ("new", "Only what comes out from now on.".into()),
            HowMuch::None => ("none", "arrtery stops looking. What is here stays.".into()),
            HowMuch::Season(n) => (was.as_str(), format!("Season {n} is on the list.")),
            HowMuch::Unit(_) => (was.as_str(), "On the list.".into()),
            HowMuch::Without(_) => (was.as_str(), "arrtery stops looking for this one.".into()),
        };
        t.want = word.to_owned();
        self.say(said, tx);
        let before = match how_much {
            HowMuch::Without(unit) => self.unit_says(id, unit, Status::Unwanted, "You let it go").map(|u| (unit, u)),
            _ => None,
        };
        self.tell(
            asks::want(id, how_much),
            move |m, _, _| m.fetch_title(id),
            move |m| {
                if let Some(t) = m.title.get_mut(&id).and_then(|t| t.value.as_mut()) {
                    t.want = was;
                }
                if let Some((unit, was)) = before {
                    m.unit_was(id, unit, Some(was));
                }
            },
        );
    }

    fn want_early(&mut self, id: u64, tx: &mut Tx) {
        self.say("arrtery looks for it from now on.", tx);
        self.tell(asks::want_early(id), move |m, _, _| m.fetch_title(id), |_| {});
    }

    /// The order that brings a unit right now.
    fn order_of(&self, unit: u64) -> Option<&Order> {
        self.moving().find(|o| o.unit == unit)
    }
    pub(super) fn unit_mut(&mut self, id: u64, unit: u64) -> Option<&mut Unit> {
        let t = self.title.get_mut(&id)?.value.as_mut()?;
        t.unit.iter_mut().chain(t.seasons.iter_mut().flat_map(|s| &mut s.units)).find(|u| u.id == unit)
    }
    /// What the page says of a unit from now on, until the server says how it is. The answer is how it was.
    fn unit_says(&mut self, id: u64, unit: u64, status: Status, said: &str) -> Option<Unit> {
        let u = self.unit_mut(id, unit)?;
        let was = u.clone();
        (u.status, u.said, u.next_try, u.got, u.bytes) = (status, Some(said.to_owned()), None, None, None);
        if let Some(t) = self.title.get_mut(&id).and_then(|t| t.value.as_mut()).filter(|t| t.unit.is_some()) {
            (t.status, t.said) = (status, Some(said.to_owned()));
        }
        Some(was)
    }
    fn unit_was(&mut self, id: u64, unit: u64, was: Option<Unit>) {
        let Some(was) = was else { return };
        if let Some(t) = self.title.get_mut(&id).and_then(|t| t.value.as_mut()).filter(|t| t.unit.is_some()) {
            (t.status, t.said) = (was.status, was.said.clone());
        }
        if let Some(u) = self.unit_mut(id, unit) {
            *u = was;
        }
    }

    /// Ends the order for a unit, and leaves it at that.
    fn stop(&mut self, id: u64, unit: u64, tx: &mut Tx) {
        let Some(order) = self.order_of(unit).map(|o| o.id.clone()) else {
            // It has come or gone meanwhile.
            self.fetch_title(id);
            return;
        };
        self.say("Stopped. Nothing you have is touched.", tx);
        let was = self.unit_says(id, unit, Status::Unwanted, "Stopped");
        let key = format!("order-{order}");
        self.gone.insert(key.clone());
        let back = key.clone();
        self.tell(
            asks::drop_order(&order, false),
            move |m, _, _| {
                m.gone.remove(&key);
                m.fetch_title(id);
                m.load(asks::orders(), |m| &mut m.orders);
            },
            move |m| {
                m.gone.remove(&back);
                m.unit_was(id, unit, was);
            },
        );
    }

    fn another(&mut self, id: u64, unit: u64, here: bool, tx: &mut Tx) {
        let words = if here { "Looking for another. The one you have stays until it is here." } else { "Trying another one." };
        self.say(words, tx);
        // One that is here stays as it is until the other one has come.
        let was = if here { None } else { self.unit_says(id, unit, Status::Wanted, "Looking for another copy") };
        self.tell(asks::another(unit), move |m, _, _| m.fetch_title(id), move |m| m.unit_was(id, unit, was));
    }
}

pub fn view(m: &Model, l: &Look, now: i64, id: u64) -> El {
    let slot = m.title.get(&id);
    let Some(t) = slot.and_then(|s| s.value.as_ref()) else {
        let failed = slot.and_then(|s| s.failed.as_ref());
        return scroller(
            l,
            col().w_full().px(l.margin()).pt(if l.wide { 28.0 } else { 4.0 }).gap(20.0).child(back(l)).child(missing(l, failed)),
        );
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
        Some(unit) => film(m, l, t, unit, now),
        None => show(m, l, t, now),
    };
    let unsure = unsure(m, l, t);

    let page = if l.wide {
        row()
            .w_full()
            .px(l.margin())
            .pt(48.0)
            .gap(56.0)
            .items_start()
            .child(col().w(300.0).gap(24.0).child(art(m, l, &t.title, 300.0)))
            .child(
                col()
                    .grow(1.0)
                    .flex_basis(0.0)
                    .shrink()
                    .gap(26.0)
                    .pt(6.0)
                    .child(lead)
                    .child(standing(m, l, t, now))
                    .child(about)
                    .child_if(unsure)
                    .child(body)
                    .child(more(l, t)),
            )
    } else {
        col()
            .w_full()
            .px(l.margin())
            .pt(4.0)
            .gap(22.0)
            .child(back(l))
            .child(row().w_full().justify_center().child(art(m, l, &t.title, 184.0)))
            .child(lead)
            .child(standing(m, l, t, now))
            .child(about)
            .child_if(unsure)
            .child(body)
            .child(more(l, t))
    };
    scroller(
        l,
        col().w_full().child(glow(l, &m.posters, Some(&t.title), if l.wide { 640.0 } else { 540.0 }).offset(0.0, -top(l))).child(page),
    )
}

/// The text, the question and the episodes end at the same line.
pub const TEXT: f32 = 720.0;

/// The poster a page is about.
pub fn art(m: &Model, l: &Look, title: &TitleRef, w: f32) -> El {
    let shade = rune::Color::BLACK.alpha(if l.dark { 0.55 } else { 0.28 });
    el().radius(14.0).shadow(18.0, 48.0, shade).child(poster(&m.posters, l, title, w, w * 1.5, 14.0))
}

/// What concerns all of it, and is not needed every day.
fn more(l: &Look, t: &TitleDetail) -> El {
    let id = t.title.id;
    let all = if t.title.kind == Kind::Film { "films" } else { "shows" };
    let choice = look_and_size(Choice { look: t.quality.look, size: t.quality.size });
    let quality = if t.quality.own { format!("{choice}, only for this one") } else { format!("{choice}, like all {all}") };
    let files =
        if t.bytes > 0 { format!("With or without its files, {}", words::space(t.bytes)) } else { "It has no files yet".to_owned() };
    let seen = t.here > 0 || t.unit.iter().chain(t.seasons.iter().flat_map(|s| &s.units)).any(|u| !u.watched_by.is_empty());
    let line = |key: &'static str, name: &str, second: String, to: Route| {
        col().key(key).w_full().child(hair(l)).child(
            row()
                .key("open")
                .role("link")
                .label(format!("{name}. {second}"))
                .w_full()
                .gap(12.0)
                .py(13.0)
                .items_center()
                .radius(10.0)
                .hover_fill(l.c.line.alpha(0.6))
                .focusable(true)
                .press_scale(0.99)
                .motion(motion::TOUCH)
                .on_press(move |m: &mut Model, tx: &mut Tx| m.go(to.clone(), tx))
                .child(col().grow(1.0).shrink().gap(1.0).child(l.body(name)).child(l.small(second)))
                .child(sign(&icons::ONWARD, 18.0, l.c.soft)),
        )
    };
    col()
        .key("more")
        .w_full()
        .max_w(TEXT)
        .child(line("quality", "How good it should look", quality, Route::TitleQuality(id)))
        .child(line("languages", "Which subtitles it should have", super::subtitles::in_short(t), Route::TitleLanguages(id)))
        .child_if(
            seen.then(|| line("watched", "Who watched it", "And when, and how far they got".into(), Route::Watching(Whose::Title(id)))),
        )
        .child_if((!t.folders.is_empty()).then(|| {
            let second = if t.title.kind == Kind::Film {
                "When arrtery took another film for this one"
            } else {
                "When arrtery took another show for this one"
            };
            line("not-it", "It is something else", second.into(), Route::TitleNotIt(id))
        }))
        .child(line("remove", "Remove it from the library", files, Route::TitleRemove(id)))
        .child(hair(l))
}

/// What can be done about one unit, as it stands now.
fn ways(m: &Model, l: &Look, t: &TitleDetail, u: &Unit) -> El {
    let (id, unit) = (t.title.id, u.id);
    let what = u.episode.map_or_else(|| t.title.title.clone(), |n| format!("episode {n}"));
    let button = |key: &'static str, words: &'static str, loud: Loud, press: fn(&mut Model, u64, u64, &mut Tx)| {
        Button::new(key, words, loud)
            .small()
            .label(format!("{words}: {what}"))
            .go(l, move |m: &mut Model, tx: &mut Tx| press(m, id, unit, tx))
    };
    let film = t.title.kind == Kind::Film;
    let get: fn(&mut Model, u64, u64, &mut Tx) =
        if film { |m, id, _, tx| m.want(id, HowMuch::All, tx) } else { |m, id, unit, tx| m.want(id, HowMuch::Unit(unit), tx) };
    let choose = button("choose", "Choose a copy myself", Loud::Soft, |m, id, unit, tx| m.go(Route::Copies(id, unit), tx));
    let mut out = row().key("ways").w_full().flex_wrap().gap(8.0);
    match u.status {
        Status::Unwanted => {
            out = out.child(button("get", if film { "Get this film" } else { "Get this one" }, Loud::Main, get)).child(choose);
        }
        // Some things can be had before the day they come out.
        Status::NotOut if film => {
            out = out.child(button("early", "Look for it already", Loud::Soft, |m, id, _, tx| m.want_early(id, tx))).child(choose);
        }
        Status::NotOut => {}
        Status::Wanted => {
            out = out.child(choose);
            out = out.child(button(
                "stop",
                "Stop looking",
                Loud::Soft,
                if film { |m, id, _, tx| m.want(id, HowMuch::None, tx) } else { |m, id, unit, tx| m.want(id, HowMuch::Without(unit), tx) },
            ));
        }
        Status::Ordered | Status::Fetching | Status::Filing => {
            out = out
                .child_if(m.order_of(unit).and_then(|o| super::activity::answer(m, l, o, &what)))
                .child(button("another", "Try another copy", Loud::Soft, |m, id, unit, tx| m.another(id, unit, false, tx)))
                .child(choose);
            if m.order_of(unit).is_some() {
                out = out.child(button("stop", "Stop", Loud::Soft, |m, id, unit, tx| m.stop(id, unit, tx)));
            }
        }
        // There is no other copy of what no list has, or nobody would know it.
        Status::Here => {
            if u.listed {
                out = out
                    .child(button("another", "Try another copy", Loud::Soft, |m, id, unit, tx| m.another(id, unit, true, tx)))
                    .child(choose);
            }
            if !film {
                out = out.child(button("other", "It is another episode", Loud::Soft, |m, _, unit, _| {
                    m.naming = Default::default();
                    m.hand.turn_only(&["other-"], &format!("other-{unit}"));
                }));
            }
        }
        // The file is out of sight because its folder is, so that is where to look.
        Status::Suspect => {
            out = out.child(button("folders", "Look at the folders", Loud::Soft, |m, _, _, tx| m.go(Route::Setting(Corner::Folders), tx)));
        }
        Status::Other => {}
    }
    out
}

/// What is unclear about this title. An upload is asked about here. For videos in the folders there is a page that has all of a
/// season at once, and this leads there.
fn unsure(m: &Model, l: &Look, t: &TitleDetail) -> Option<El> {
    if let Some(u) = t.unsure.iter().flat_map(|d| &d.videos).find(|v| !v.name.contains('/')) {
        return Some(which(m, l, t.title.id, u));
    }
    let d = t.unsure.first()?;
    let many: usize = t.unsure.iter().map(|d| d.videos.len()).sum();
    let key = super::videos::key(t.title.id, d.season);
    let title = if many == 1 {
        "One video needs a word from you".to_owned()
    } else {
        format!("{} videos need a word from you", words::capital(&words::number(many)))
    };
    let said = "They may be other episodes than their names say. The files stay where they are and keep their names.";
    let said =
        if many == 1 { "It may be another episode than its name says. The file stays where it is and keeps its name." } else { said };
    Some(
        notice(l, "which", Some(&title), said)
            .max_w(TEXT)
            .role("link")
            .label(format!("{title}. {said}"))
            .focusable(true)
            .press_scale(0.99)
            .motion(motion::TOUCH)
            .on_press(move |m: &mut Model, tx: &mut Tx| m.go_ask(key.clone(), tx))
            .child(col().self_center().child(sign(&icons::ONWARD, 18.0, l.c.ink))),
    )
}

/// A name that could mean several things, and the ways to say which. It is asked once, and the answer is kept.
///
/// Whoever remembers the story and not the number finds it by its name, so every answer has both.
fn which(m: &Model, l: &Look, title: u64, u: &Unsure) -> El {
    let answers = super::naming::which(
        m,
        l,
        title,
        &u.could_be,
        move |name, units, m, tx| m.settle_matches(title, vec![(name.to_owned(), units)], tx),
        &u.name,
    );
    col()
        .key("unsure")
        .w_full()
        .max_w(TEXT)
        .gap(12.0)
        .child(notice(
            l,
            "which",
            Some("Which episode is this?"),
            &format!("{}\n{}\nThe file stays where it is and keeps its name.", u.said, u.name),
        ))
        .child(answers)
}

/// The episodes a video could be, a way to the others, and that it is none of them. What is chosen goes to `tell`, with the
/// name it is about.
pub fn which_episode(
    l: &Look,
    could_be: &[UnitName],
    tell: impl Fn(&str, Vec<u64>, &mut Model, &mut Tx) + Clone + 'static,
    name: &str,
    others: Option<El>,
) -> El {
    let press = |units: Vec<u64>| {
        let (name, tell) = (name.to_owned(), tell.clone());
        move |m: &mut Model, tx: &mut Tx| tell(&name, units.clone(), m, tx)
    };
    let mut all = Vec::new();
    for c in could_be {
        let label = words::label(&c.label);
        let here = if c.here { "You have this one already, and keep both" } else { "Not here yet" };
        let (first, second) = match &c.title {
            Some(name) => (name.clone(), format!("{label}. {here}")),
            None => (label, here.to_owned()),
        };
        all.push(parts::answer(l, format!("is-{}", c.unit), &first, Some(&second), press(vec![c.unit])));
    }
    all.extend(others);
    let none = if could_be.len() > 1 { "None of these" } else { "Something else" };
    all.push(parts::answer(l, "is-none", none, Some("arrtery leaves it alone"), press(vec![])));
    parts::answers(l, "Which episode is this?", all)
}

pub fn back(l: &Look) -> El {
    parts::back(l, "Back to the library", |m: &mut Model, tx: &mut Tx| m.go(Route::Library, tx))
}

/// Where this title stands, in one line.
fn standing(m: &Model, l: &Look, t: &TitleDetail, now: i64) -> El {
    // The day a film comes out stands nowhere else on its page.
    let out = t.unit.iter().filter(|_| t.status == Status::NotOut).find_map(|u| u.airs.as_deref());
    let said = t.said.clone().unwrap_or_else(|| match (t.status, t.title.kind) {
        (Status::NotOut, _) if out.is_some() => {
            format!("Comes out {}. arrtery gets it as soon as it is there", words::on(out.unwrap_or_default(), m.clock, now))
        }
        (Status::Here, Kind::Show) if !t.unsure.is_empty() => {
            let one = t.unsure.iter().map(|d| d.videos.len()).sum::<usize>() == 1;
            format!("Every episode so far is here, and {} nobody can place", if one { "one video" } else { "some videos" })
        }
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
    let line = row().key("standing").role("status").w_full().gap(10.0).items_center().child(lead).child(l.strong(said).grow(1.0).shrink());
    let answer = if let Some(key) = m.question_about_folder(t).map(Question::key) {
        let words = "Say whether to fetch it";
        Button::new("answer", words, Loud::Main)
            .small()
            .label(format!("{words}: {}", t.title.title))
            .go(l, move |m: &mut Model, tx: &mut Tx| m.go_ask(key.clone(), tx))
    } else if m.waits_for_folder(t) {
        let to_folders = Button::new("to-folders", "Look at the folders", Loud::Soft).small();
        to_folders.go(l, |m: &mut Model, tx: &mut Tx| m.go(Route::Setting(Corner::Folders), tx))
    } else {
        return line;
    };
    col().w_full().gap(14.0).child(line).child(row().w_full().child(answer))
}

/// Whoever has seen it knows better than its name: which episode this file really is.
fn another_episode(m: &Model, l: &Look, t: &TitleDetail, u: &Unit) -> Option<El> {
    let file = u.file.as_ref().filter(|_| m.hand.is_open(&format!("other-{}", u.id)))?;
    let id = t.title.id;
    let tell = move |name: &str, units, m: &mut Model, tx: &mut Tx| {
        m.hand.open.retain(|k| !k.starts_with("other-"));
        m.settle_matches(id, vec![(name.to_owned(), units)], tx);
    };
    Some(
        col()
            .key("which-other")
            .w_full()
            .max_w(TEXT)
            .gap(10.0)
            .child(l.strong("Which episode is it?"))
            .child(super::naming::all_of(m, l, id, tell, &file.path)),
    )
}

/// How sharp and how large. What nobody could measure is not said.
fn copy(file: &VideoFile) -> String {
    match file.look {
        crate::api::types::Look::Other => words::space(file.bytes),
        look => format!("{}, {}", words::look(look), words::space(file.bytes)),
    }
}

/// The languages that can be heard in a file.
fn spoken(file: &VideoFile) -> Vec<String> {
    let mut names: Vec<String> = Vec::new();
    for t in file.tracks.iter().filter(|t| t.kind == TrackKind::Sound) {
        let name = words::language(&t.language);
        if !names.contains(&name) {
            names.push(name);
        }
    }
    names
}
/// What is really there of one unit, line by line, and who saw it.
fn facts(m: &Model, l: &Look, unit: &Unit, now: i64) -> Option<El> {
    let mut lines: Vec<(&str, String)> = Vec::new();
    if let Some(file) = &unit.file {
        lines.push(("Copy", copy(file)));
        let sound = spoken(file);
        if !sound.is_empty() {
            lines.push(("Sound", words::listed(&sound)));
        }
        lines.push(("Where", file.path.clone()));
    } else if let Some(at) = unit.next_try {
        lines.push(("Next look", words::until(at, m.clock, now)));
    }
    if !unit.watched_by.is_empty() {
        lines.push(("Watched by", words::listed(&unit.watched_by)));
    }
    if lines.is_empty() {
        return None;
    }
    let mut list = col().key("facts").w_full().max_w(TEXT);
    for (what, value) in lines {
        list = list.child(hair(l)).child(
            row()
                .key(what)
                .w_full()
                .gap(20.0)
                .py(11.0)
                .child(l.soft(what).w(if l.wide { 110.0 } else { 96.0 }))
                .child(l.body(value).grow(1.0).shrink()),
        );
    }
    Some(list.child(hair(l)))
}

fn film(m: &Model, l: &Look, t: &TitleDetail, unit: &Unit, now: i64) -> El {
    col()
        .w_full()
        .gap(20.0)
        .child(ways(m, l, t, unit))
        .child_if(facts(m, l, unit, now))
        .child_if(super::subtitles::block(m, l, t, unit, now).map(|b| b.pt(12.0)))
}

fn show(m: &Model, l: &Look, t: &TitleDetail, now: i64) -> El {
    // The season that has something going on, or the newest.
    let busy = t.seasons.iter().find(|s| s.units.iter().any(|u| matches!(u.status, Status::Fetching | Status::Filing | Status::Ordered)));
    // One that nobody can have yet is not where people go on.
    let begun = |s: &&Season| s.number > 0 && s.units.iter().any(|u| u.status != Status::NotOut);
    let newest = t.seasons.iter().filter(begun).max_by_key(|s| s.number).or_else(|| t.seasons.iter().max_by_key(|s| s.number));
    let Some(season) = m.season.and_then(|n| t.seasons.iter().find(|s| s.number == n)).or(busy).or(newest) else {
        return l.soft("No episodes are known yet.");
    };
    let mut seasons: Vec<&Season> = t.seasons.iter().collect();
    seasons.sort_by_key(|s| s.number);
    let picks = seasons.iter().map(|s| {
        let number = s.number;
        let words = match number {
            0 => "Specials".to_owned(),
            n if by_days(n) => n.to_string(),
            n => format!("Season {n}"),
        };
        chip(l, format!("season-{number}"), words, number == season.number, move |m: &mut Model| m.season = Some(number))
    });
    let mut list = col().key(format!("episodes-{}", season.number)).role("list").label("Episodes").w_full().max_w(TEXT);
    for unit in &season.units {
        list = list.child(hair(l)).child(episode(m, l, t, unit, now, by_days(season.number)));
    }
    // What nobody asked for, of the season on screen.
    let rest = season.units.iter().filter(|u| u.status == Status::Unwanted).count();
    let (id, number) = (t.title.id, season.number);
    let rest = (rest > 0).then(|| {
        let words = match (rest == season.units.len(), number) {
            (true, 0) => "Get the specials".to_owned(),
            (true, n) if by_days(n) => format!("Get {n}"),
            (true, n) => format!("Get season {n}"),
            (false, _) => format!("Get the other {rest}"),
        };
        row().child(
            Button::new("get-season", words, Loud::Soft)
                .small()
                .go(l, move |m: &mut Model, tx: &mut Tx| m.want(id, HowMuch::Season(number), tx)),
        )
    });
    let tally = if season.here == season.of {
        format!("All {} episodes are here", season.of)
    } else {
        format!("{} of {} episodes are here", season.here, season.of)
    };
    col()
        .w_full()
        .gap(16.0)
        .pt(4.0)
        .child(how_much(l, t))
        .child(rune::el().h(8.0))
        .child(chips("Season", picks.collect::<Vec<_>>()))
        .child(l.small(tally))
        .child_if(rest)
        .child(list.child(hair(l)))
}

/// Asking for a show and stopping are one question: how much of it.
fn how_much(l: &Look, t: &TitleDetail) -> El {
    let id = t.title.id;
    let said = match t.want.as_str() {
        "all" => "arrtery gets every episode, old and new.",
        "new" => "arrtery gets what comes out from now on, and leaves the rest.",
        "none" => "arrtery gets nothing by itself. What is here stays.",
        _ => "arrtery gets the parts that were asked for.",
    };
    let answers =
        [("all", "Everything", HowMuch::All), ("new", "Only new episodes", HowMuch::New), ("none", "Nothing more", HowMuch::None)]
            .into_iter()
            .filter(|(word, ..)| *word != "new" || !t.ended || t.want == "new")
            .map(|(word, words, how_much)| {
                chip(l, word, words, t.want == word, move |m: &mut Model, tx: &mut Tx| m.want(id, how_much, tx))
            });
    col()
        .key("how-much")
        .w_full()
        .max_w(TEXT)
        .gap(10.0)
        .child(l.heading("What arrtery gets"))
        .child(chips("How much of it", answers.collect::<Vec<_>>()))
        .child(l.small(said))
}

/// A show that is on every day is counted by the year, and its episodes go by their day.
fn by_days(season: u32) -> bool {
    season >= 1900
}

fn episode(m: &Model, l: &Look, t: &TitleDetail, u: &Unit, now: i64, daily: bool) -> El {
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
    // "Episode 33" says nothing that its day does not say better.
    let dated = u.airs.as_deref().filter(|_| daily).map(words::dated);
    let called = match &dated {
        Some(day) if u.title.starts_with("Episode ") => day.clone(),
        _ => u.title.clone(),
    };
    let mut words_of = col()
        .grow(1.0)
        .shrink()
        .gap(2.0)
        .child(text(called.clone()).font(type_::BODY).color(if quiet { l.c.soft } else { l.c.ink }).wrap_anywhere());
    let mut second: Vec<String> = dated.into_iter().filter(|day| *day != called).collect();
    if let Some(said) = &u.said {
        second.push(said.clone());
    } else if here && !u.watched_by.is_empty() {
        second.push(format!("Watched by {}", words::listed(&u.watched_by)));
    }
    if let Some(at) = u.next_try {
        second.push(format!("Next look {}", words::until(at, m.clock, now)));
    }
    if !second.is_empty() {
        words_of = words_of.child(l.small(words::sentences(&second)));
    }
    if let (Status::Fetching, Some(got), Some(of)) = (u.status, u.got, u.bytes.filter(|b| *b > 0)) {
        words_of = words_of.child(el().h(5.0)).child(progress(l, "progress", got as f32 / of as f32, &format!("{} downloaded", u.title)));
    }
    let number = u.episode.filter(|_| !daily).map(|n| n.to_string()).unwrap_or_default();
    // What is said is what is seen, and where only a sign is seen, what it means.
    let label = format!(
        "{}{called}. {}{}",
        if number.is_empty() { String::new() } else { format!("Episode {number}, ") },
        if second.is_empty() { String::new() } else { format!("{}. ", words::sentences(&second).trim_end_matches('.')) },
        day.filter(|_| u.status == Status::NotOut).unwrap_or_else(|| words::status(u.status).into())
    );
    // Everything about one episode is behind a press on it.
    let id = u.id;
    let open = m.asking.unit == Some(id);
    let mut face = row()
        .key("open")
        .label(label)
        .w_full()
        .gap(16.0)
        .py(13.0)
        .items_center()
        .radius(10.0)
        .children((!daily).then(|| text(number).font(type_::BODY.features("'tnum' 1")).color(l.c.soft).w(24.0)))
        .child(words_of)
        .child(right);
    let can = u.status != Status::NotOut && u.status != Status::Other;
    if can {
        face = face
            .role("button")
            .expanded(open)
            .focusable(true)
            .press_on_return()
            .hover_fill(l.c.line.alpha(0.5))
            .on_press(move |m: &mut Model| m.asking.unit = (!open).then_some(id))
            .child(
                sign(&icons::ONWARD, 16.0, l.c.soft)
                    .icon_rotation(if open { std::f32::consts::FRAC_PI_2 } else { 0.0 })
                    .motion(motion::TOUCH),
            );
    } else {
        face = face.role("group").child(el().w(16.0));
    }
    let mut out = col().key(format!("unit-{id}")).role("listitem").w_full().child(face);
    if open && can {
        let left = if l.wide { 40.0 } else { 0.0 };
        let inside = col().key("inside").w_full().pl(left).pb(20.0).gap(14.0).transition(rune::Transition::opacity());
        out = out.child(
            inside
                .child_if(facts(m, l, u, now))
                .child(ways(m, l, t, u))
                .child_if(another_episode(m, l, t, u))
                .child_if(super::subtitles::block(m, l, t, u, now).map(|b| b.pt(10.0))),
        );
    }
    out
}
