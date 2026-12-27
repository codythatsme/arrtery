//! Who is watching, and what was watched: live on the front page, and by person, day and title on a page of its own.

use super::page::{missing, soon};
use super::shell::scroller;
use crate::api::asks;
use crate::api::types::*;
use crate::form::Maybe;
use crate::model::{Model, Route, Whose};
use crate::theme::charts::{days, share};
use crate::theme::parts::{Button, Loud, back, beat, chip, chips, empty, facts, halted, poster, progress, sign};
use crate::theme::{Theme, icons, motion, type_};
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
        self.load(asks::people(), |m| &mut m.people);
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
}

// ---- who is watching now

/// How a stream gets to them, in words. Converting is hard work for the server, so it says why.
fn delivery(video: Delivery, sound: Delivery, why: Option<&str>) -> String {
    let what = match (video, sound) {
        (Delivery::Converted, Delivery::Converted) => "Converting picture and sound",
        (Delivery::Converted, _) => "Converting picture",
        (_, Delivery::Converted) => "Converting sound",
        (Delivery::Remuxed, _) | (_, Delivery::Remuxed) => "Repacking",
        _ => "Original",
    };
    why.map_or_else(|| what.to_owned(), |why| format!("{what} · {why}"))
}

/// "Living room (Apple TV)" as people at home call it. What kind of thing it is stands with the rest.
fn room(player: &str) -> &str {
    player.split(" (").next().filter(|name| !name.is_empty()).unwrap_or(player)
}

/// Everybody who is watching, each with how far they are, where, and how it gets there.
pub fn now(m: &Model, l: &Theme, now: i64, inside: f32) -> Option<El> {
    let all = m.now.value.as_ref().filter(|n| !n.playbacks.is_empty())?;
    let gap = if l.wide { 40.0 } else { 26.0 };
    let columns = all.playbacks.len().min((inside / 340.0) as usize).clamp(1, 3);
    let w = if columns == 1 { inside.min(720.0) } else { ((inside - gap * (columns as f32 - 1.0)) / columns as f32).floor() };
    let list = row().role("list").label("Watching now").w_full().flex_wrap().gap(gap).items_start();
    let list = list.children(all.playbacks.iter().map(|s| playback(m, l, s, now, w)).collect::<Vec<_>>());
    Some(col().key("watching").w_full().gap(18.0).child(l.heading("Watching now")).child(list))
}

fn playback(m: &Model, l: &Theme, s: &Playback, now: i64, w: f32) -> El {
    let key = format!("playback-{}", s.id);
    let open = m.hand.is_open(&key);
    // It goes on between two words from the server.
    let since = if s.paused { 0 } else { u64::try_from((now - m.now_at).clamp(0, 3600)).unwrap_or(0) * 1000 };
    let at = (s.at_ms + since).min(s.length_ms);
    let left = (s.length_ms - at).div_ceil(60_000);
    let state = match (s.paused, s.length_ms) {
        (true, 0) => "Paused".to_owned(),
        (true, _) => format!("Paused · {} left", words::length(left as u32)),
        (false, 0) => "Playing".into(),
        (false, _) => format!("{} left", words::length(left as u32)),
    };
    let part = at as f32 / s.length_ms.max(1) as f32;
    let bar = if s.paused { halted } else { progress }(l, "progress", part, "Watched");
    let mut line = row().w_full().gap(8.0).items_center();
    if !s.paused {
        line = line.child(beat(l));
    } else {
        line = line.child(sign(&icons::PAUSE, 14.0, l.c.soft));
    }
    let place = if s.away { format!("{} · away from home", room(&s.player)) } else { room(&s.player).to_owned() };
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
        // The words above say how far it is, to whoever listens.
        .child(bar.a11y_hidden());
    // Played as it is goes without saying, until somebody wants to know everything.
    if open || (s.video, s.sound) != (Delivery::Direct, Delivery::Direct) {
        // Three lines say enough in passing. All of it is there when it is unfolded.
        let how = l.small(delivery(s.video, s.sound, s.why.as_deref())).max_lines(if open { 12 } else { 3 });
        words = words.child(el().h(4.0)).child(how);
    }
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
        let subtitles = s.captions.as_ref().map_or_else(|| "None".to_owned(), |c| words::language(c));
        let mut lines = vec![("Player", s.player.clone()), ("Subtitles", subtitles)];
        lines.extend((s.kbps > 0).then(|| ("Speed", format!("{} Mbit/s", words::plain_number(s.kbps as f64 / 1000.0)))));
        lines.extend((!s.address.is_empty()).then(|| ("Address", s.address.clone())));
        let mut under = col().key("under").w_full().pl(88.0).pt(10.0).gap(3.0).transition(Transition::opacity());
        under = under.child(facts(l, lines));
        // What was never in the library has no page here.
        if s.title.id > 0 {
            let id = s.title.id;
            let page = Button::new("page", "Open", Loud::Soft)
                .small()
                .label(format!("Open {}", s.title.title))
                .go(l, move |m: &mut Model, tx: &mut Tx| m.go(Route::Title(id), tx));
            under = under.child(row().pt(8.0).child(page));
        }
        out = out.child(under);
    }
    out
}

// ---- what was watched

/// "50 hours", and minutes when it is less than two of those.
fn long(minutes: u32) -> String {
    if minutes < 120 { words::length(minutes) } else { words::count(i64::from((minutes + 30) / 60), "hour") }
}

pub fn view(m: &Model, l: &Theme, now: i64, whose: Whose) -> El {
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
    let people = m.people.value.as_ref().map(|p| p.people.as_slice()).unwrap_or_default();
    let named = |id: u64| people.iter().find(|p| p.id == id).map(|p| p.name.clone());
    let voice = match whose {
        Whose::Title(id) => m.title.get(&id).and_then(|t| t.value.as_ref()).map(|t| t.title.title.clone()).unwrap_or_default(),
        Whose::Person(id) => named(id).unwrap_or_else(|| "History".into()),
        Whose::All => "History".into(),
    };
    let much = match (whose, &m.totals.value) {
        _ if unbuilt => Some("Nothing watched yet".to_owned()),
        (Whose::Title(_), _) | (_, None) => None,
        (Whose::All, Some(_)) if none => {
            Some("Nothing watched yet. History starts when someone plays a film or episode on your media server.".into())
        }
        (_, Some(t)) if t.minutes == 0 => Some("Nothing in four weeks".into()),
        (_, Some(t)) => Some(format!("{} in four weeks", long(t.minutes))),
    };
    let head = col().w_full().gap(8.0).child(l.voice(voice)).child_if(much.map(|much| l.soft(much)));
    let mut out = col().w_full().gap(if l.wide { 44.0 } else { 36.0 }).child(head);
    if unbuilt || none && whose == Whose::All {
        return page(out);
    }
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
    // When neither could be read, once is enough.
    if m.totals.value.is_none() && m.totals.failed.is_some() && m.plays.value.is_none() && !matches!(whose, Whose::Title(_)) {
        return page(out);
    }
    page(out.child(history(m, l, now, whose)))
}

fn section(l: &Theme, words: &'static str, body: El) -> El {
    col().key(words).w_full().gap(14.0).child(l.heading(words)).child(body)
}

/// A bar that leads to more about the thing it is.
fn leading(l: &Theme, key: String, label: String, face: El, to: Route) -> El {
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
fn by_person(l: &Theme, t: &PlayTotals) -> Option<El> {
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

fn by_title(m: &Model, l: &Theme, t: &PlayTotals) -> Option<El> {
    let most = t.titles.iter().map(|p| p.minutes).max().filter(|m| *m > 0)?;
    if t.titles.len() < 2 {
        return None;
    }
    let open = m.hand.is_open("titles");
    let shown = if open { t.titles.len() } else { FEW };
    let mut list = col().role("list").label("By title").w_full();
    for (i, it) in t.titles.iter().take(shown).enumerate() {
        let much = words::length(it.minutes);
        let (id, name) = (it.title.id, &it.title.title);
        let face = share(l, Some(poster(&m.posters, l, &it.title, 32.0, 48.0, 5.0)), name, &much, it.minutes as f32 / most as f32);
        let label = format!("{name}: {much}");
        list = list.child(if id > 0 {
            leading(l, format!("title-{id}"), label, face, Route::Watching(Whose::Title(id)))
        } else {
            col().key(format!("name-{i}")).role("listitem").label(label).w_full().py(9.0).child(face)
        });
    }
    let more = (t.titles.len() > shown).then(|| {
        let more = Button::new("more", format!("All {}", t.titles.len()), Loud::Soft).small();
        row().child(more.go(l, |m: &mut Model| m.hand.turn("titles")))
    });
    Some(section(l, "By title", list).child_if(more))
}

/// One playback after the other, under the day it was.
fn history(m: &Model, l: &Theme, now: i64, whose: Whose) -> El {
    let out = col().key("history").w_full().gap(20.0);
    let out = if let Whose::Title(_) = whose { out } else { out.child(l.heading("Watched")) };
    let Some(all) = &m.plays.value else {
        return out.child(match m.plays.failed.as_ref() {
            None => soon(l),
            why => missing(l, why),
        });
    };
    if all.plays.is_empty() {
        return out.child(empty(l, "Not watched yet"));
    }
    let mut out = out;
    let mut under = String::new();
    let mut list = col();
    for p in &all.plays {
        let day = words::day_of(p.began, m.clock, now);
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
        let more = Button::new("more", "Older", Loud::Soft).small().busy(m.plays.asking);
        out = out.child(row().child(more.go(l, move |m: &mut Model| m.more_plays(whose))));
    }
    out
}

fn play(m: &Model, l: &Theme, p: &Play, whose: Whose) -> El {
    let far = match (p.ended, p.finished, p.percent) {
        (None, ..) => "watching now".to_owned(),
        (_, true, _) => "finished".into(),
        (_, _, Some(percent)) => format!("{percent}%"),
        (_, _, None) => String::new(),
    };
    let mut facts = vec![p.who.name.clone(), words::time(p.began, m.clock), far, room(&p.player).to_owned()];
    // On the page of a film there is nothing to say but who it was.
    if matches!(whose, Whose::Person(_)) || matches!(whose, Whose::Title(_)) && p.label.is_none() {
        facts.remove(0);
    }
    facts.retain(|fact| !fact.is_empty());
    let label = p.label.as_deref().map(words::label);
    // On the page of one title, which episode it was says more than what it is called.
    let (first, second) = match (whose, label) {
        (Whose::Title(_), Some(label)) => (label, p.unit_title.clone()),
        (Whose::Title(_), None) => (p.who.name.clone(), None),
        (_, None) => (p.title.title.clone(), None),
        (_, Some(label)) => {
            (p.title.title.clone(), Some(p.unit_title.as_ref().map_or_else(|| label.clone(), |t| format!("{label} · {t}"))))
        }
    };
    let mut lines = col().grow(1.0).shrink().gap(2.0).child(l.strong(first));
    if let Some(second) = second {
        lines = lines.child(l.small(second));
    }
    lines = lines.child(l.small(facts.join(" · ")));
    // Only what was hard work is worth a line afterwards.
    if let (Some(video), Some(sound)) = (p.video, p.sound)
        && [video, sound].contains(&Delivery::Converted)
    {
        lines = lines.child(l.small(delivery(video, sound, p.why.as_deref())));
    }
    let mut line = row().key("open").w_full().gap(14.0).py(8.0).items_center();
    if !matches!(whose, Whose::Title(_)) {
        line = line.child(poster(&m.posters, l, &p.title, 44.0, 66.0, 6.0));
        // What was never in the library has no page here.
        if p.title.id > 0 {
            let id = p.title.id;
            line = line
                .role("link")
                .radius(8.0)
                .hover_fill(l.c.line.alpha(0.6))
                .focusable(true)
                .on_press(move |m: &mut Model, tx: &mut Tx| m.go(Route::Title(id), tx));
        }
    }
    col().key(format!("play-{}", p.id)).role("listitem").w_full().child(line.child(lines))
}
