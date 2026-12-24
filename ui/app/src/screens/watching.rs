//! Who is watching, and what was watched: live on the front page, and by person, day and title on a page of its own.

use super::page::{missing, soon};
use super::shell::scroller;
use crate::api::asks;
use crate::api::types::*;
use crate::form::Maybe;
use crate::look::charts::{days, share};
use crate::look::parts::{Button, Loud, back, beat, chip, chips, empty, halted, poster, progress, sign};
use crate::look::{Look, icons, motion, type_};
use crate::model::{Model, Route, Whose};
use crate::words;
use rune::{El, Transition, Tx, col, el, row, text};

/// How far back the charts go. Four weeks have the same days in them, so one can be held against another.
const DAYS: u32 = 28;
/// How many titles have a bar before somebody asks for the rest.
const FEW: usize = 5;

impl Model {
    pub(crate) fn fetch_plays(&mut self, whose: Whose) {
        let (who, title) = match whose {
            Whose::All => (None, None),
            Whose::Person(id) => (Some(id), None),
            Whose::Title(id) => (None, Some(id)),
        };
        self.load(asks::plays(who, title, None), |m| &mut m.plays);
        if let Some(id) = title {
            // For its name, should nobody have watched it.
            self.fetch_title(id);
            return;
        }
        self.load(asks::play_totals(DAYS, who), |m| &mut m.totals);
        if who.is_some() && self.viewers.is_empty() {
            // They came by an address, and there are other people to look at.
            self.api.send(asks::play_totals(DAYS, None), |m, reply, _| {
                if let Ok(all) = reply {
                    m.viewers = all.people.into_iter().map(|p| p.who).collect();
                }
            });
        }
    }
    fn more_plays(&mut self, whose: Whose) {
        let Some(after) = self.plays.value.as_ref().and_then(|p| p.next.clone()) else { return };
        if self.plays.asking {
            return;
        }
        let (who, title) = match whose {
            Whose::All => (None, None),
            Whose::Person(id) => (Some(id), None),
            Whose::Title(id) => (None, Some(id)),
        };
        let turn = self.plays.begin();
        self.api.send(asks::plays(who, title, Some(&after)), move |m, reply, _| {
            m.look_out(&reply);
            let before = m.plays.value.as_ref().map(|p| p.plays.clone()).unwrap_or_default();
            let whole = reply.map(|mut page| {
                page.plays.retain(|new| before.iter().all(|old| old.id != new.id));
                // A page of nothing new would have us ask for ever.
                page.next = page.next.filter(|_| !page.plays.is_empty());
                page.plays = before.into_iter().chain(page.plays).collect();
                page
            });
            m.plays.land(turn, whole);
        });
    }
    /// Everybody who watched something, for choosing one of them.
    fn seen(&self) -> Vec<Person> {
        match (&self.totals.value, &self.route) {
            (Some(t), Route::Watching(Whose::All)) => t.people.iter().map(|p| p.who.clone()).collect(),
            _ => self.viewers.clone(),
        }
    }
}

// ---- who is watching now

/// How a stream gets to them, in words. Converting is hard work for the server, so it says why.
fn delivery(s: &Sitting) -> String {
    let what = match (s.video, s.sound) {
        (Delivery::Converted, Delivery::Converted) => "Picture and sound are converted",
        (Delivery::Converted, _) => "The picture is converted",
        (_, Delivery::Converted) => "The sound is converted",
        (Delivery::Remuxed, _) | (_, Delivery::Remuxed) => "Repacked on the way, and nothing is lost",
        _ => "Played as it is",
    };
    match &s.why {
        Some(why) => format!("{what}. {why}"),
        None => format!("{what}."),
    }
}

/// "Living room (Apple TV)" as people at home call it. What kind of thing it is stands with the rest.
fn room(player: &str) -> &str {
    player.split(" (").next().filter(|name| !name.is_empty()).unwrap_or(player)
}

/// Everybody who is watching, each with how far they are, where, and how it gets there.
pub fn now(m: &Model, l: &Look, now: i64, inside: f32) -> Option<El> {
    let all = m.now.value.as_ref().filter(|n| !n.sittings.is_empty())?;
    let gap = if l.wide { 40.0 } else { 26.0 };
    let columns = all.sittings.len().min((inside / 340.0) as usize).clamp(1, 3);
    let w = if columns == 1 { inside.min(720.0) } else { ((inside - gap * (columns as f32 - 1.0)) / columns as f32).floor() };
    let list = row().role("list").label("Watching now").w_full().flex_wrap().gap(gap).items_start();
    let list = list.children(all.sittings.iter().map(|s| sitting(m, l, s, now, w)).collect::<Vec<_>>());
    Some(col().key("watching").w_full().gap(18.0).child(l.heading("Watching now")).child(list))
}

fn sitting(m: &Model, l: &Look, s: &Sitting, now: i64, w: f32) -> El {
    let key = format!("sitting-{}", s.id);
    let open = m.hand.is_open(&key);
    // It goes on between two words from the server.
    let since = if s.paused { 0 } else { u64::try_from((now - m.now_at).clamp(0, 3600)).unwrap_or(0) * 1000 };
    let at = (s.at_ms + since).min(s.length_ms);
    let left = (s.length_ms - at).div_ceil(60_000);
    let state = match (s.paused, s.length_ms) {
        (true, _) => "Paused".to_owned(),
        (false, 0) => "Playing".into(),
        (false, _) => format!("{} left", words::length(left as u32)),
    };
    let part = at as f32 / s.length_ms.max(1) as f32;
    let name = words::in_full(&s.title, s.label.as_deref());
    let bar = if s.paused { halted } else { progress }(l, "progress", part, &format!("{name}, how far {} is", s.who.name));
    let mut line = row().w_full().gap(8.0).items_center();
    if !s.paused {
        line = line.child(beat(l));
    } else {
        line = line.child(sign(&icons::PAUSE, 14.0, l.c.soft));
    }
    let place = if s.away { format!("{}, away from home", room(&s.player)) } else { room(&s.player).to_owned() };
    let mut words = col()
        .grow(1.0)
        .shrink()
        .gap(3.0)
        .child(l.small(s.who.name.clone()))
        .child(text(s.title.title.clone()).font(type_::STRONG).color(l.c.ink).wrap_anywhere());
    if let Some(label) = &s.label {
        let label = words::label(label);
        words = words.child(l.small(s.unit_title.as_ref().map_or_else(|| label.clone(), |t| format!("{label} · {t}"))));
    }
    words = words
        .child(line.pt(2.0).child(l.small(format!("{state} · {place}")).grow(1.0).shrink()))
        .child(el().h(4.0))
        .child(bar)
        .child(el().h(4.0))
        .child(l.small(delivery(s)));
    let mine = key.clone();
    let face = row()
        .key("face")
        .role("button")
        .expanded(open)
        .w_full()
        .gap(16.0)
        .items_start()
        .radius(10.0)
        .focusable(true)
        .press_on_return()
        .press_scale(0.99)
        .motion(motion::TOUCH)
        .on_press(move |m: &mut Model| m.hand.turn(&mine))
        .child(poster(&m.posters, l, &s.title, 72.0, 108.0, 8.0))
        .child(words)
        .child(
            sign(&icons::ONWARD, 16.0, l.c.soft).icon_rotation(if open { std::f32::consts::FRAC_PI_2 } else { 0.0 }).motion(motion::TOUCH),
        );
    let mut out = col().key(key).role("listitem").w(w).child(face);
    if open {
        let subtitles = s.captions.as_ref().map_or_else(|| "No subtitles".to_owned(), |c| format!("{} subtitles", words::language(c)));
        let speed = (s.kbps > 0).then(|| format!("{} Mbit a second", words::plain_number(s.kbps as f64 / 1000.0)));
        let mut facts = col().key("facts").w_full().pl(88.0).pt(10.0).gap(3.0).transition(Transition::opacity());
        for fact in [Some(s.player.clone()), Some(subtitles), speed, (!s.address.is_empty()).then(|| format!("From {}", s.address))]
            .into_iter()
            .flatten()
        {
            facts = facts.child(l.small(fact));
        }
        // What was never in the library has no page here.
        if s.title.id > 0 {
            let id = s.title.id;
            let page = Button::new("page", "Open its page", Loud::Soft)
                .small()
                .label(format!("Open its page: {}", s.title.title))
                .go(l, move |m: &mut Model, tx: &mut Tx| m.go(Route::Title(id), tx));
            facts = facts.child(row().pt(8.0).child(page));
        }
        out = out.child(facts);
    }
    out
}

// ---- what was watched

/// "50 hours", and minutes when it is less than two of those.
fn long(minutes: u32) -> String {
    if minutes < 120 { words::length(minutes) } else { words::count(i64::from((minutes + 30) / 60), "hour") }
}

pub fn view(m: &Model, l: &Look, now: i64, whose: Whose) -> El {
    let page = |page: El| {
        let up = m.route.up();
        let words = if let Whose::Title(_) = whose { "Back to the title" } else { "Back to the front page" };
        let way = back(l, words, move |m: &mut Model, tx: &mut Tx| m.go(up.clone(), tx));
        let inside = if l.wide { 720.0 } else { l.inside() };
        let page = col().w(inside).gap(if l.wide { 40.0 } else { 32.0 }).child(col().w_full().gap(8.0).child(way).child(page));
        scroller(l, col().w_full().items_center().px(l.margin()).pt(if l.wide { 28.0 } else { 4.0 }).child(page))
    };
    let inside = if l.wide { 720.0 } else { l.inside() };
    let unbuilt = m.plays.failed.as_ref().is_some_and(crate::api::Failure::unbuilt);
    let none = m.plays.value.as_ref().is_some_and(|p| p.plays.is_empty());
    let named = |id: u64| m.seen().into_iter().find(|p| p.id == id).map(|p| p.name);
    let four = "in four weeks";
    let voice = match (whose, &m.totals.value) {
        _ if unbuilt => "This comes later.".into(),
        (Whose::Title(id), _) => m.title.get(&id).and_then(|t| t.value.as_ref()).map(|t| t.title.title.clone()).unwrap_or_default(),
        (_, None) => String::new(),
        (Whose::All, Some(_)) if none => "Nobody has watched anything yet.".into(),
        (Whose::All, Some(t)) if t.minutes == 0 => format!("Nothing was watched {four}."),
        (Whose::All, Some(t)) => format!("{} watched {four}.", words::capital(&long(t.minutes))),
        (Whose::Person(id), Some(t)) => {
            let who = named(id).unwrap_or_else(|| "They".into());
            if t.minutes == 0 { format!("{who} watched nothing {four}.") } else { format!("{who} watched {} {four}.", long(t.minutes)) }
        }
    };
    let mut out = col().w_full().gap(if l.wide { 44.0 } else { 36.0 }).child(l.voice(voice));
    if unbuilt {
        return page(out.child(l.soft("What was watched, and by whom, will show up here.")));
    }
    if none && whose == Whose::All {
        return page(
            out.child(l.soft("When somebody plays something from your library, it shows up here, with who it was and how far they got.")),
        );
    }
    let people = m.seen();
    if !matches!(whose, Whose::Title(_)) && people.len() > 1 {
        let to = |key: String, words: &str, to: Whose| {
            chip(l, key, words, whose == to, move |m: &mut Model, tx: &mut Tx| m.go(Route::Watching(to), tx))
        };
        let mut all = vec![to("all".into(), "Everybody", Whose::All)];
        all.extend(people.iter().map(|p| to(format!("who-{}", p.id), &p.name, Whose::Person(p.id))));
        out = out.child(chips("Whose", all));
    }
    if !matches!(whose, Whose::Title(_)) {
        out = match &m.totals.value {
            None => out.child(missing(l, m.totals.failed.as_ref())),
            Some(t) => out
                .child_if(days(l, &t.days, m.hand.day, inside).map(|c| section(l, "Hours a day", c)))
                .child_if((whose == Whose::All).then(|| by_person(l, t)).flatten())
                .child_if(by_title(m, l, t)),
        };
    }
    page(out.child(history(m, l, now, whose)))
}

fn section(l: &Look, words: &'static str, body: El) -> El {
    col().key(words).w_full().gap(14.0).child(l.heading(words)).child(body)
}

/// A bar that leads to more about the thing it is.
fn leading(l: &Look, key: String, label: String, face: El, to: Route) -> El {
    col().key(key).role("listitem").w_full().child(
        row()
            .key("open")
            .role("link")
            .label(label)
            .w_full()
            .py(9.0)
            .min_h(44.0)
            .radius(8.0)
            .items_center()
            .hover_fill(l.c.line.alpha(0.6))
            .focusable(true)
            .press_scale(0.99)
            .motion(motion::TOUCH)
            .on_press(move |m: &mut Model, tx: &mut Tx| m.go(to.clone(), tx))
            .child(face),
    )
}

/// With one person there is nothing to hold against each other.
fn by_person(l: &Look, t: &PlayTotals) -> Option<El> {
    let most = t.people.iter().map(|p| p.minutes).max().filter(|m| *m > 0)?;
    if t.people.len() < 2 {
        return None;
    }
    let mut list = col().role("list").label("By person").w_full();
    for p in &t.people {
        let much = words::length(p.minutes);
        let face = share(l, None, &p.who.name, &much, p.minutes as f32 / most as f32);
        list = list.child(leading(
            l,
            format!("person-{}", p.who.id),
            format!("{}: {much}", p.who.name),
            face,
            Route::Watching(Whose::Person(p.who.id)),
        ));
    }
    Some(section(l, "By person", list))
}

fn by_title(m: &Model, l: &Look, t: &PlayTotals) -> Option<El> {
    let most = t.titles.iter().map(|p| p.minutes).max().filter(|m| *m > 0)?;
    if t.titles.len() < 2 {
        return None;
    }
    let open = m.hand.is_open("titles");
    let shown = if open { t.titles.len() } else { FEW };
    let mut list = col().role("list").label("By title").w_full();
    for (i, it) in t.titles.iter().take(shown).enumerate() {
        let much = words::length(it.minutes);
        let art = match &it.title {
            Some(title) => poster(&m.posters, l, title, 32.0, 48.0, 5.0),
            None => el().size(32.0, 48.0).radius(5.0).fill(l.c.line).center().a11y_hidden().child(sign(&icons::SCREEN, 18.0, l.c.soft)),
        };
        let face = share(l, Some(art), &it.name, &much, it.minutes as f32 / most as f32);
        let label = format!("{}: {much}", it.name);
        list = list.child(match &it.title {
            Some(title) => leading(l, format!("title-{}", title.id), label, face, Route::Watching(Whose::Title(title.id))),
            None => col().key(format!("name-{i}")).role("listitem").label(label).w_full().py(9.0).child(face),
        });
    }
    let more = (t.titles.len() > shown).then(|| {
        let more = Button::new("more", format!("All {}", t.titles.len()), Loud::Soft).small();
        row().child(more.go(l, |m: &mut Model| m.hand.turn("titles")))
    });
    Some(section(l, "By title", list).child_if(more))
}

/// One sitting after the other, under the day it was.
fn history(m: &Model, l: &Look, now: i64, whose: Whose) -> El {
    let out = col().key("history").w_full().gap(20.0);
    let out = if let Whose::Title(_) = whose { out } else { out.child(l.heading("What was watched")) };
    let Some(all) = &m.plays.value else {
        return out.child(match m.plays.failed.as_ref() {
            None => soon(l),
            why => missing(l, why),
        });
    };
    if all.plays.is_empty() {
        return out.child(empty(l, "Not watched yet", "When somebody plays it, it shows up here."));
    }
    let mut out = out;
    let mut under = String::new();
    let mut list = col();
    for p in &all.plays {
        let day = words::day_of(p.at, m.clock, now);
        if day != under {
            if !under.is_empty() {
                out = out.child(std::mem::replace(&mut list, col()));
            }
            list = col().key(day.clone()).role("list").label(day.clone()).w_full().gap(4.0).child(l.small_strong(day.clone()).pb(2.0));
            under = day;
        }
        list = list.child(play(m, l, p, whose));
    }
    out = out.child(list);
    if all.next.is_some() {
        let more = Button::new("more", "Further back", Loud::Soft).small().busy(m.plays.asking);
        out = out.child(row().child(more.go(l, move |m: &mut Model| m.more_plays(whose))));
    }
    out
}

fn play(m: &Model, l: &Look, p: &Play, whose: Whose) -> El {
    let far = if p.watched { "to the end".to_owned() } else { format!("{:.0}% of it", (p.part * 100.0).clamp(0.0, 100.0)) };
    let mut facts = vec![words::time(p.at, m.clock), far, room(&p.player).to_owned()];
    // On the page of a film there is nothing to say but who it was.
    let only_who = matches!(whose, Whose::Title(_)) && p.label.is_none();
    if !matches!(whose, Whose::Person(_)) && !only_who {
        facts.insert(0, p.who.name.clone());
    }
    let mut lines = col().grow(1.0).shrink().gap(2.0);
    let label = p.label.as_deref().map(words::label);
    // On the page of one title, which episode it was says more than what it is called.
    let (first, second) = match (whose, label) {
        (Whose::Title(_), Some(label)) => (label, p.unit_title.clone()),
        (Whose::Title(_), None) => (p.who.name.clone(), None),
        (_, label) => {
            (p.name.clone(), label.map(|label| p.unit_title.as_ref().map_or_else(|| label.clone(), |t| format!("{label} · {t}"))))
        }
    };
    lines = lines.child(l.strong(first));
    if let Some(second) = second {
        lines = lines.child(l.small(second));
    }
    lines = lines.child(l.small(facts.join(" · ")));
    if let Some(why) = &p.why {
        lines = lines.child(l.small(format!("Converted. {why}")));
    }
    let art = match (&p.title, whose) {
        (_, Whose::Title(_)) => None,
        (Some(t), _) => Some(poster(&m.posters, l, t, 44.0, 66.0, 6.0)),
        (None, _) => {
            Some(el().size(44.0, 66.0).radius(6.0).fill(l.c.line).center().a11y_hidden().child(sign(&icons::SCREEN, 22.0, l.c.soft)))
        }
    };
    let line = row().key("open").w_full().gap(14.0).py(8.0).items_center().child_if(art).child(lines);
    let line = match (&p.title, whose) {
        (Some(t), Whose::All | Whose::Person(_)) => {
            let id = t.id;
            line.role("link")
                .radius(8.0)
                .hover_fill(l.c.line.alpha(0.6))
                .focusable(true)
                .on_press(move |m: &mut Model, tx: &mut Tx| m.go(Route::Title(id), tx))
        }
        _ => line,
    };
    col().key(format!("play-{}", p.id)).role("listitem").w_full().child(line)
}
