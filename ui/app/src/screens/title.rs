use super::choices::look_and_size;
use super::page::{missing, top};
use super::shell::scroller;
use crate::api::asks::{self, Monitor};
use crate::api::types::*;
use crate::form::Maybe;
use crate::model::{Corner, Model, Route, Whose};
use crate::theme::parts::{Button, Loud, beat, chip, chips, glow, hair, notice, poster, progress, sign};
use crate::theme::{Theme, icons, motion, parts, type_};
use crate::words;
use rune::{El, Tx, col, el, row, text};

impl Model {
    /// How much of it they would like from now on. The screen moves at once, and moves back if the server says no.
    fn monitor(&mut self, id: u64, what: Monitor, tx: &mut Tx) {
        let Some(t) = self.title.get_mut(&id).and_then(|t| t.value.as_mut()) else { return };
        let was = t.monitor.clone();
        let (word, said) = match what {
            Monitor::All => ("all", "Added"),
            Monitor::New => ("new", "Saved"),
            Monitor::None => ("none", "Stopped"),
            Monitor::Season(_) => (was.as_str(), "Added"),
            Monitor::Unit(_) => (was.as_str(), "Added"),
            Monitor::Without(_) => (was.as_str(), "Stopped"),
        };
        t.monitor = word.to_owned();
        self.say(said, tx);
        let before = match what {
            Monitor::Without(unit) => self.unit_says(id, unit, Status::Unwanted, "Stopped").map(|u| (unit, u)),
            _ => None,
        };
        self.tell(
            asks::monitor(id, what),
            move |m, _, _| m.fetch_title(id),
            move |m| {
                if let Some(t) = m.title.get_mut(&id).and_then(|t| t.value.as_mut()) {
                    t.monitor = was;
                }
                if let Some((unit, was)) = before {
                    m.unit_was(id, unit, Some(was));
                }
            },
        );
    }

    fn monitor_early(&mut self, id: u64, tx: &mut Tx) {
        self.say("Searching", tx);
        self.tell(asks::monitor_early(id), move |m, _, _| m.fetch_title(id), |_| {});
    }

    /// The download that brings a unit right now.
    fn download_of(&self, unit: u64) -> Option<&Download> {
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

    /// Ends the download for a unit, and leaves it at that.
    fn stop(&mut self, id: u64, unit: u64, tx: &mut Tx) {
        let Some(download) = self.download_of(unit).map(|o| o.id.clone()) else {
            // It has come or gone meanwhile.
            self.fetch_title(id);
            return;
        };
        self.say("Stopped", tx);
        let was = self.unit_says(id, unit, Status::Unwanted, "Stopped");
        let key = format!("download-{download}");
        self.gone.insert(key.clone());
        let back = key.clone();
        self.tell(
            asks::drop_download(&download, false),
            move |m, _, _| {
                m.gone.remove(&key);
                m.fetch_title(id);
                m.load(asks::downloads(), |m| &mut m.downloads);
            },
            move |m| {
                m.gone.remove(&back);
                m.unit_was(id, unit, was);
            },
        );
    }

    fn another(&mut self, id: u64, unit: u64, here: bool, tx: &mut Tx) {
        let words = if here { "Searching" } else { "Trying another" };
        self.say(words, tx);
        // One that is here stays as it is until the other one has come.
        let was = if here { None } else { self.unit_says(id, unit, Status::Wanted, "Searching for another copy") };
        self.tell(asks::another(unit), move |m, _, _| m.fetch_title(id), move |m| m.unit_was(id, unit, was));
    }
}

pub fn view(m: &Model, l: &Theme, now: i64, id: u64) -> El {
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
        Kind::Show if t.minutes > 0 => format!("Show · {}", words::length(t.minutes)),
        Kind::Show => "Show".into(),
        _ => {
            if t.minutes > 0 {
                words::length(t.minutes)
            } else {
                "Film".into()
            }
        }
    });
    if !t.asked_by.is_empty() {
        facts.push(format!("requested by {}", words::listed(&t.asked_by)));
    }
    let lead = col().w_full().gap(10.0).child(l.voice(t.title.title.clone())).child(l.soft(facts.join(" · "))).child(tags(l, t));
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

fn tags(l: &Theme, t: &TitleDetail) -> El {
    let id = t.title.id;
    let names = t.tags.iter().map(|tag| tag.name.as_str()).collect::<Vec<_>>().join(" · ");
    let (label, shown) = if names.is_empty() { ("Add tags".into(), "Add tags".to_owned()) } else { (format!("Edit tags. {names}"), names) };
    row()
        .key("tags")
        .role("link")
        .label(label)
        .items_center()
        .gap(8.)
        .min_h(40.)
        .px(13.)
        .py(6.)
        .max_w_full()
        .w_fit()
        .radius(16.)
        .fill(l.c.raised)
        .border(1., l.c.line)
        .hover_fill(l.c.line)
        .focusable(true)
        .press_on_return()
        .on_press(move |m: &mut Model, tx: &mut Tx| m.go(Route::TitleTags(id), tx))
        .child(sign(&icons::TAG, 17., l.c.ink))
        .child(l.small_strong(shown).shrink().max_lines(2))
        .child(sign(&icons::ONWARD, 14., l.c.soft))
}

/// The poster a page is about.
pub fn art(m: &Model, l: &Theme, title: &TitleRef, w: f32) -> El {
    let shade = rune::Color::BLACK.alpha(if l.dark { 0.55 } else { 0.28 });
    el().radius(14.0).shadow(18.0, 48.0, shade).child(poster(&m.posters, l, title, w, w * 1.5, 14.0))
}

/// What concerns all of it, and is not needed every day.
fn more(l: &Theme, t: &TitleDetail) -> El {
    let id = t.title.id;
    let choice = look_and_size(Choice { resolution: t.quality.resolution, size: t.quality.size });
    let quality = if !t.quality.hold.is_empty() {
        "Downloads paused · review quality".to_owned()
    } else if !t.quality.allowed.is_empty() {
        format!("{choice} · allowed {}", t.quality.allowed.join(", "))
    } else if t.quality.own {
        format!("{choice} · custom")
    } else {
        choice
    };
    let files = (t.bytes > 0).then(|| words::space(t.bytes));
    let seen = t.here > 0 || t.unit.iter().chain(t.seasons.iter().flat_map(|s| &s.units)).any(|u| !u.watched_by.is_empty());
    let line = |key: &'static str, name: &str, second: Option<String>, to: Route| {
        let label = second.as_ref().map_or_else(|| name.to_owned(), |second| format!("{name}. {second}"));
        col().key(key).w_full().child(hair(l)).child(
            row()
                .key("open")
                .role("link")
                .label(label)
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
                .child(col().grow(1.0).shrink().gap(1.0).child(l.body(name)).child_if(second.map(|second| l.small(second))))
                .child(sign(&icons::ONWARD, 18.0, l.c.soft)),
        )
    };
    col()
        .key("more")
        .w_full()
        .max_w(TEXT)
        .child(line("quality", "Quality", Some(quality), Route::TitleQuality(id)))
        .child(line("languages", "Subtitles", Some(super::subtitles::in_short(t)), Route::TitleLanguages(id)))
        .child_if(seen.then(|| line("watched", "History", None, Route::Watching(Whose::Title(id)))))
        .child_if((!t.folders.is_empty()).then(|| {
            let words = if t.title.kind == Kind::Film { "Wrong film" } else { "Wrong show" };
            line("not-it", words, None, Route::TitleNotIt(id))
        }))
        .child(line("remove", "Remove", files, Route::TitleRemove(id)))
        .child(hair(l))
}

/// What can be done about one unit, as it stands now.
fn ways(m: &Model, l: &Theme, t: &TitleDetail, u: &Unit) -> El {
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
        if film { |m, id, _, tx| m.monitor(id, Monitor::All, tx) } else { |m, id, unit, tx| m.monitor(id, Monitor::Unit(unit), tx) };
    let choose = button("choose", "Choose copy", Loud::Soft, |m, id, unit, tx| m.go(Route::Copies(id, unit), tx));
    let mut out = row().key("ways").w_full().flex_wrap().gap(8.0);
    match u.status {
        Status::Unwanted => {
            out = out.child(button("get", "Get", Loud::Main, get)).child(choose);
        }
        // Some things can be had before the day they come out.
        Status::NotOut if film => {
            out = out.child(button("early", "Search now", Loud::Soft, |m, id, _, tx| m.monitor_early(id, tx))).child(choose);
        }
        Status::NotOut => {}
        Status::Wanted => {
            out = out.child(choose);
            out = out.child(button(
                "stop",
                "Stop",
                Loud::Soft,
                if film {
                    |m, id, _, tx| m.monitor(id, Monitor::None, tx)
                } else {
                    |m, id, unit, tx| m.monitor(id, Monitor::Without(unit), tx)
                },
            ));
        }
        Status::Ordered | Status::Fetching | Status::Filing => {
            out = out
                .child_if(m.download_of(unit).and_then(|o| super::activity::answer(m, l, o, &what)))
                .child(button("another", "Try another copy", Loud::Soft, |m, id, unit, tx| m.another(id, unit, false, tx)))
                .child(choose);
            if m.download_of(unit).is_some() {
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
                out = out.child(button("other", "Wrong episode", Loud::Soft, |m, _, unit, _| {
                    m.naming = Default::default();
                    m.hand.turn_only(&["other-"], &format!("other-{unit}"));
                }));
            }
        }
        // The file is out of sight because its folder is, so that is where to look.
        Status::Suspect => {
            out = out.child(button("folders", "Check folders", Loud::Soft, |m, _, _, tx| m.go(Route::Setting(Corner::Folders), tx)));
        }
        Status::Other => {}
    }
    out
}

/// What is unclear about this title. An upload is asked about here. For videos in the folders there is a page that has all of a
/// season at once, and this leads there.
fn unsure(m: &Model, l: &Theme, t: &TitleDetail) -> Option<El> {
    if let Some(u) = t.unsure.iter().flat_map(|d| &d.videos).find(|v| !v.name.contains('/')) {
        return Some(which(m, l, t.title.id, u));
    }
    let d = t.unsure.first()?;
    let many: usize = t.unsure.iter().map(|d| d.videos.len()).sum();
    let key = super::videos::key(t.title.id, d.season);
    let title = super::videos::unclear(many as u64);
    let said = words::count(many as i64, "video");
    Some(
        notice(l, "which", Some(title), &said)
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
fn which(m: &Model, l: &Theme, title: u64, u: &Unsure) -> El {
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
        .child(notice(l, "which", Some(super::videos::unclear(1)), &format!("{}\n{}", u.said, u.name)))
        .child(answers)
}

/// The episodes a video could be, a way to the others, and that it is none of them. What is chosen goes to `tell`, with the
/// name it is about.
pub fn which_episode(
    l: &Theme,
    could_be: &[UnitName],
    tell: impl Fn(&str, Vec<u64>, &mut Model, &mut Tx) + Clone + 'static,
    name: &str,
    others: Vec<El>,
) -> El {
    let press = |units: Vec<u64>| {
        let (name, tell) = (name.to_owned(), tell.clone());
        move |m: &mut Model, tx: &mut Tx| tell(&name, units.clone(), m, tx)
    };
    let mut all = Vec::new();
    for c in could_be {
        let label = words::label(&c.label);
        let here = c.here.then(|| "In library, keeps both".to_owned());
        let (first, second) = match (&c.title, here) {
            (Some(name), Some(here)) => (name.clone(), Some(words::side_by_side(&[label, here]))),
            (Some(name), None) => (name.clone(), Some(label)),
            (None, here) => (label, here),
        };
        all.push(parts::answer(l, format!("is-{}", c.unit), &first, second.as_deref(), press(vec![c.unit])));
    }
    all.extend(others);
    let none = if could_be.len() > 1 { "None of these" } else { "Something else" };
    all.push(parts::answer(l, "is-none", none, None, press(vec![])));
    parts::answers(l, "Episodes", all)
}

pub fn back(l: &Theme) -> El {
    parts::back(l, "Back to the library", |m: &mut Model, tx: &mut Tx| m.go(Route::Library, tx))
}

/// Where this title stands, in one line.
fn standing(m: &Model, l: &Theme, t: &TitleDetail, now: i64) -> El {
    // The day a film comes out stands nowhere else on its page.
    let out = t.unit.iter().filter(|_| t.status == Status::NotOut).find_map(|u| u.airs.as_deref());
    let said = t.said.clone().unwrap_or_else(|| match (t.status, t.title.kind) {
        (Status::NotOut, _) if out.is_some() => {
            format!("Out {}", words::on(out.unwrap_or_default(), m.clock, now))
        }
        (Status::Here, Kind::Show) => "Up to date".into(),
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
        let words = "Answer";
        Button::new("answer", words, Loud::Main)
            .small()
            .label(format!("{words}: {}", t.title.title))
            .go(l, move |m: &mut Model, tx: &mut Tx| m.go_ask(key.clone(), tx))
    } else if m.waits_for_folder(t) {
        let to_folders = Button::new("to-folders", "Check folders", Loud::Soft).small();
        to_folders.go(l, |m: &mut Model, tx: &mut Tx| m.go(Route::Setting(Corner::Folders), tx))
    } else {
        return line;
    };
    col().w_full().gap(14.0).child(line).child(row().w_full().child(answer))
}

/// Whoever has seen it knows better than its name: which episode this file really is.
fn another_episode(m: &Model, l: &Theme, t: &TitleDetail, u: &Unit) -> Option<El> {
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
            .child(l.strong("Choose episode"))
            .child(super::naming::all_of(m, l, id, tell, &file.path)),
    )
}

/// How sharp and how large. What nobody could measure is not said.
fn copy(file: &VideoFile) -> String {
    match file.resolution {
        crate::api::types::Resolution::Other => words::space(file.bytes),
        resolution => format!("{} · {}", words::resolution(resolution), words::space(file.bytes)),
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
fn facts(m: &Model, l: &Theme, unit: &Unit, now: i64) -> Option<El> {
    let mut lines: Vec<(&str, String)> = Vec::new();
    if let Some(file) = &unit.file {
        lines.push(("File", copy(file)));
        let sound = spoken(file);
        if !sound.is_empty() {
            lines.push(("Sound", words::listed(&sound)));
        }
        lines.push(("Path", file.path.clone()));
    } else if let Some(at) = unit.next_try {
        lines.push(("Next search", words::until(at, m.clock, now)));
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

fn film(m: &Model, l: &Theme, t: &TitleDetail, unit: &Unit, now: i64) -> El {
    col()
        .w_full()
        .gap(20.0)
        .child(ways(m, l, t, unit))
        .child_if(facts(m, l, unit, now))
        .child_if(super::subtitles::block(m, l, t, unit, now).map(|b| b.pt(12.0)))
}

fn show(m: &Model, l: &Theme, t: &TitleDetail, now: i64) -> El {
    // The season that has something going on, or the newest.
    let busy = t.seasons.iter().find(|s| s.units.iter().any(|u| matches!(u.status, Status::Fetching | Status::Filing | Status::Ordered)));
    // One that nobody can have yet is not where people go on.
    let begun = |s: &&Season| s.number > 0 && s.units.iter().any(|u| u.status != Status::NotOut);
    let newest = t.seasons.iter().filter(begun).max_by_key(|s| s.number).or_else(|| t.seasons.iter().max_by_key(|s| s.number));
    let Some(season) = m.season.and_then(|n| t.seasons.iter().find(|s| s.number == n)).or(busy).or(newest) else {
        return l.soft("No episodes yet");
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
            (true, 0) => "Get specials".to_owned(),
            (true, n) if by_days(n) => format!("Get {n}"),
            (true, n) => format!("Get season {n}"),
            (false, _) => format!("Get other {rest}"),
        };
        row().child(
            Button::new("get-season", words, Loud::Soft)
                .small()
                .go(l, move |m: &mut Model, tx: &mut Tx| m.monitor(id, Monitor::Season(number), tx)),
        )
    });
    let tally = format!("{} of {} here", season.here, season.of);
    col()
        .w_full()
        .gap(16.0)
        .pt(4.0)
        .child(what(l, t))
        .child(rune::el().h(8.0))
        .child(chips("Season", picks.collect::<Vec<_>>()))
        .child(l.small(tally))
        .child_if(rest)
        .child(list.child(hair(l)))
}

/// Asking for a show and stopping are one question: how much of it.
fn what(l: &Theme, t: &TitleDetail) -> El {
    let id = t.title.id;
    // Then none of the answers is chosen.
    let parts = !matches!(t.monitor.as_str(), "all" | "new" | "none");
    let answers = [("all", "All", Monitor::All), ("new", "New only", Monitor::New), ("none", "None", Monitor::None)]
        .into_iter()
        .filter(|(word, ..)| *word != "new" || !t.ended || t.monitor == "new")
        .map(|(word, words, what)| chip(l, word, words, t.monitor == word, move |m: &mut Model, tx: &mut Tx| m.monitor(id, what, tx)));
    col()
        .key("how-much")
        .w_full()
        .max_w(TEXT)
        .gap(10.0)
        .child(l.heading("Episodes to get"))
        .child(chips("Episodes to get", answers.collect::<Vec<_>>()))
        .child_if(parts.then(|| l.small(if t.monitor == "selected" { "Following imported selections" } else { "Requested parts only" })))
}

/// A show that is on every day is counted by the year, and its episodes go by their day.
fn by_days(season: u32) -> bool {
    season >= 1900
}

fn episode(m: &Model, l: &Theme, t: &TitleDetail, u: &Unit, now: i64, daily: bool) -> El {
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
        second.push(format!("Next search {}", words::until(at, m.clock, now)));
    }
    if !second.is_empty() {
        words_of = words_of.child(l.small(words::side_by_side(&second)));
    }
    if let (Status::Fetching, Some(got), Some(of)) = (u.status, u.got, u.bytes.filter(|b| *b > 0)) {
        words_of = words_of.child(el().h(5.0)).child(progress(l, "progress", got as f32 / of as f32, &format!("{} downloaded", u.title)));
    }
    let number = u.episode.filter(|_| !daily).map(|n| n.to_string()).unwrap_or_default();
    // What is said is what is seen, and where only a sign is seen, what it means.
    let label = format!(
        "{}{called}. {}{}",
        if number.is_empty() { String::new() } else { format!("Episode {number}, ") },
        if second.is_empty() { String::new() } else { format!("{}. ", second.join(". ")) },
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
