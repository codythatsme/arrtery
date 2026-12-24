//! What other people would like, for a thumb: yes, yes but other than usual, or no. And who they are.

use super::choices::{gb_of, look_and_size, weigh};
use super::hand::refused;
use super::page::missing;
use super::settings::people;
use super::shell::scroller;
use crate::api::Failure;
use crate::api::asks::{self, Only};
use crate::api::types::*;
use crate::form::Maybe;
use crate::look::parts::{Button, Loud, calm, chip, chips, empty, hair, poster, sign};
use crate::look::{Look, icons, motion, type_};
use crate::model::{Model, Route};
use crate::words;
use rune::{El, Transition, Tx, col, el, row, text};

impl Model {
    /// What waits for a yes, without what was answered a moment ago.
    pub fn wanted(&self) -> impl Iterator<Item = &Want> {
        self.wants.value.iter().flat_map(|w| &w.wants).filter(|w| !self.gone.contains(&w.key()))
    }
    /// Yes or no to somebody's want, and with a yes perhaps another look and size than usual.
    pub fn answer(&mut self, id: u64, yes: bool, tx: &mut Tx) {
        let Some(want) = self.wanted().find(|w| w.id == id) else { return };
        let usual = self.usual(want.title.kind);
        let quality = self.hand.quality.get(&id).copied().filter(|q| Some(*q) != usual);
        let what = words::in_full(&want.title, want.label.as_deref());
        let only = self.hand.only.get(&id).copied().filter(|_| yes);
        let part = match only {
            Some(Only::New) => ": new episodes only",
            Some(Only::Latest) => ": the latest season",
            None => "",
        };
        let said = match (yes, quality) {
            (true, Some(q)) => format!("{what} is on the list{part}, in {}.", look_and_size(q)),
            (true, None) => format!("{what} is on the list{part}."),
            (false, _) => format!("Said no to {what}."),
        };
        self.settle::<Wants>(want.key(), said, asks::answer_want(id, yes, quality, only), |_| {}, tx);
    }
    /// What it takes in the look and size it would get. The server says it for the usual ones.
    fn takes(&self, w: &Want) -> Option<u64> {
        // The number is about all of it.
        if self.hand.only.contains_key(&w.id) {
            return None;
        }
        let bytes = w.about_bytes?;
        let (Some(q), Some(usual)) = (&self.quality.value, self.usual(w.title.kind)) else { return Some(bytes) };
        let Some(own) = self.hand.quality.get(&w.id) else { return Some(bytes) };
        let part = gb_of(q, *own)? / gb_of(q, usual).filter(|gb| *gb > 0.0)?;
        Some((bytes as f64 * part) as u64)
    }
}

pub fn view(m: &Model, l: &Look, now: i64) -> El {
    let wants: Vec<&Want> = m.wanted().collect();
    let unbuilt = m.wants.failed.as_ref().is_some_and(Failure::unbuilt);
    let voice = match wants.as_slice() {
        [] if unbuilt => "Requests come later.".into(),
        [] if m.wants.value.is_none() => String::new(),
        [] => "Nobody is waiting for an answer.".into(),
        [one] => format!("{} asked for something.", one.who.name),
        many => {
            let mut who: Vec<String> = Vec::new();
            for w in many {
                if !who.contains(&w.who.name) {
                    who.push(w.who.name.clone());
                }
            }
            if who.len() > 3 {
                format!("{} people asked for something.", who.len())
            } else {
                format!("{} asked for something.", words::listed(&who))
            }
        }
    };
    let mut left = col().key("wants").w_full().max_w(720.0).gap(if l.wide { 36.0 } else { 28.0 });
    if m.wants.value.is_none() {
        left = left.child(if unbuilt {
            calm(
                l,
                "unbuilt",
                "This part of arrtery is not built yet",
                "What friends would like to see will wait here for your yes. There is nothing you need to do.",
            )
        } else {
            missing(l, m.wants.failed.as_ref())
        });
    } else if wants.is_empty() {
        left = left.child(empty(
            l,
            "When somebody asks, it shows up here",
            "Friends ask by adding things to a watchlist that arrtery is connected to.",
        ));
    } else {
        let mut list = col().role("list").label("Waiting for your yes").w_full().gap(if l.wide { 32.0 } else { 26.0 });
        for (i, w) in wants.into_iter().enumerate() {
            if i > 0 {
                list = list.child(hair(l));
            }
            list = list.child(large(m, l, w, now));
        }
        left = left.child(list);
    }
    let who = who(m, l);
    let page = if l.wide {
        row()
            .w_full()
            .gap(72.0)
            .items_start()
            .child(left.grow(3.0).flex_basis(0.0).shrink())
            .child_if(who.map(|w| w.grow(2.0).flex_basis(0.0).shrink()))
    } else {
        col().w_full().gap(52.0).child(left).child_if(who)
    };
    let whole = col().w_full().px(l.margin()).pt(if l.wide { 56.0 } else { 28.0 }).gap(if l.wide { 40.0 } else { 28.0 });
    scroller(l, whole.child(l.voice(voice)).child(page))
}

/// The people who ask, and whether they get it without a yes. It is what somebody wants to change right after the third
/// yes to the same person.
fn who(m: &Model, l: &Look) -> Option<El> {
    let all = m.requesters.value.as_ref().filter(|r| !r.requesters.is_empty())?;
    let why = "What they ask for waits here for your yes. For people you trust, arrtery can take it as said.";
    Some(
        col()
            .key("people")
            .w_full()
            .max_w(720.0)
            .gap(16.0)
            .child(col().w_full().gap(4.0).child(l.heading("Who may ask")).child(l.small(why)))
            .child(people::rows(l, all, &|_| None)),
    )
}

/// "Film", "Season 2 of a show".
fn sort_of(w: &Want) -> String {
    match (&w.label, w.title.kind) {
        (_, Kind::Film) => "Film".into(),
        (Some(label), _) => words::label(label),
        (None, _) if w.part == Extent::New => "Show, new episodes".into(),
        (None, _) => "Show, all of it".into(),
    }
}

/// Of all of a show there is less to say yes to.
fn all_of_a_show(w: &Want) -> bool {
    w.title.kind == Kind::Show && w.part == Extent::All
}

/// A want in passing, on the front page.
pub fn want(m: &Model, l: &Look, w: &Want) -> El {
    let id = w.id;
    let mut facts = vec![sort_of(w)];
    facts.extend(m.takes(w).map(|b| format!("about {}", words::space(b))));
    let name = words::in_full(&w.title, w.label.as_deref());
    let button = |key: &'static str, words: &'static str, loud: Loud, yes: bool| {
        Button::new(key, words, loud)
            .small()
            .label(format!("{words} to {name}"))
            .go(l, move |m: &mut Model, tx: &mut Tx| m.answer(id, yes, tx))
    };
    row().key(w.key()).w_full().gap(16.0).items_center().child(poster(&m.posters, l, &w.title, 76.0, 114.0, 8.0)).child(
        col()
            .grow(1.0)
            .shrink()
            .gap(2.0)
            .child(l.small(format!("{} would like", w.who.name)))
            .child(text(w.title.title.clone()).font(type_::STRONG).color(l.c.ink).wrap_anywhere())
            .child(l.small(facts.join(", ")))
            .child_if(refused(m, l, &w.key()))
            .child(el().h(8.0))
            .child(row().gap(8.0).child(button("yes", "Yes", Loud::Main, true)).child(button("no", "No", Loud::Soft, false))),
    )
}

/// How much it takes and how much there is, in words. What does not fit is amber, and still the owner's to say.
fn room(m: &Model, l: &Look, w: &Want) -> Option<El> {
    let takes = m.takes(w)?;
    let about = format!("About {}", words::space(takes));
    let Some(free) = m.folder(w.title.kind).and_then(|f| f.free_bytes) else { return Some(l.small(about)) };
    if takes > free {
        let said = text(format!("{about}, and only {} free", words::space(free)));
        let said = said.font(type_::SMALL_STRONG).color(l.c.amber).wrap_anywhere().grow(1.0).shrink();
        return Some(row().key("room").w_full().gap(6.0).child(sign(&icons::NOTICE, 18.0, l.c.amber)).child(said));
    }
    Some(l.small(format!("{about} · {} free", words::space(free))).key("room"))
}

fn large(m: &Model, l: &Look, w: &Want, now: i64) -> El {
    let (id, title, key) = (w.id, w.title.id, w.key());
    let name = words::in_full(&w.title, w.label.as_deref());
    let width = if l.wide { 132.0 } else { 104.0 };
    let art = el()
        .key("open")
        .role("link")
        .label(format!("Open {}", w.title.title))
        .focusable(true)
        .radius(10.0)
        .press_scale(0.98)
        .on_press(move |m: &mut Model, tx: &mut Tx| m.go(Route::Title(title), tx))
        .child(poster(&m.posters, l, &w.title, width, width * 1.5, 10.0));
    let mut facts = vec![sort_of(w)];
    facts.extend(w.title.year.map(|y| y.to_string()));
    let mut about = col()
        .grow(1.0)
        .shrink()
        .gap(6.0)
        .child(l.small(format!("{} asked {}", w.who.name, words::ago(w.at, m.clock, now))))
        .child(l.heading(w.title.title.clone()))
        .child(l.small(facts.join(" · ")))
        // How much a yes to it means.
        .child_if(w.much.clone().map(|much| l.small_strong(much)))
        .child(text(w.about.clone()).font(type_::BODY).color(l.c.soft).wrap_anywhere().max_lines(if l.wide { 3 } else { 4 }))
        .child_if(room(m, l, w));

    let mut out = col().key(key.clone()).role("listitem").w_full().gap(16.0).motion(motion::MOVE).transition(Transition::opacity());
    // What there is to press stands under the words on a desk, and has the whole width under a thumb.
    let mut under = col().key("under").w_full().gap(12.0).pt(if l.wide { 10.0 } else { 0.0 }).child_if(refused(m, l, &key));
    let choice = format!("{key}-quality");
    let open = m.hand.is_open(&choice);
    let usual = m.usual(w.title.kind);
    if let (true, Some(q), Some(usual)) = (open, &m.quality.value, usual) {
        let now = m.hand.quality.get(&id).copied().unwrap_or(usual);
        if all_of_a_show(w) {
            let on = m.hand.only.get(&id).copied();
            let choices = [
                ("all", "Everything", None),
                ("new", "Only new episodes", Some(Only::New)),
                ("latest", "Only the latest season", Some(Only::Latest)),
            ];
            let some = choices.map(|(key, words, only)| {
                chip(l, key, words, on == only, move |m: &mut Model| match only {
                    Some(only) => drop(m.hand.only.insert(id, only)),
                    None => drop(m.hand.only.remove(&id)),
                })
            });
            under = under.child(
                col().key("much").w_full().gap(10.0).pt(4.0).child(l.heading("How much of it")).child(chips("How much of it", some)),
            );
        }
        under = under.child(col().key("choice").w_full().pt(4.0).pb(8.0).transition(Transition::opacity()).child(weigh(
            l,
            q,
            "Just for this one",
            now,
            None,
            move |m: &mut Model, now| {
                m.hand.quality.insert(id, now);
            },
        )));
    }
    let own = m.hand.quality.get(&id).copied().filter(|q| Some(*q) != usual);
    let mut yes = vec!["Yes".to_owned()];
    yes.extend(m.hand.only.get(&id).map(|only| if *only == Only::New { "only new episodes".into() } else { "the latest season".into() }));
    yes.extend(own.map(|q| format!("in {}", look_and_size(q))));
    let yes = yes.join(", ");
    let wide = |b: El| if l.wide { b } else { b.grow(1.0) };
    let say = |key: &'static str, words: String, loud: Loud, yes: bool| {
        let label = format!("{words} to {name}");
        let button = Button::new(key, words, loud).label(label);
        wide(if l.wide { button.small() } else { button }.go(l, move |m: &mut Model, tx: &mut Tx| m.answer(id, yes, tx)))
    };
    let mut ways = row().key("ways").w_full().flex_wrap().gap(10.0).items_center().child(say("yes", yes, Loud::Main, true)).child(say(
        "no",
        "No".into(),
        Loud::Soft,
        false,
    ));
    let other = (usual.is_some() && !open).then(|| {
        let words = if all_of_a_show(w) { "Less of it, smaller or sharper" } else { "Smaller or sharper" };
        Button::new("other", words, Loud::Plain).small().label(format!("{words}: {name}")).go(l, move |m: &mut Model| m.hand.turn(&choice))
    });
    if l.wide {
        ways = ways.child_if(other);
        under = under.child(ways);
    } else {
        under = under.child(ways).child_if(other.map(|o| row().key("more").w_full().justify_center().child(o)));
    }
    if l.wide {
        about = about.child(under);
        return out.child(row().w_full().gap(26.0).items_start().child(art).child(about));
    }
    out = out.child(row().w_full().gap(18.0).items_start().child(art).child(about));
    out.child(under)
}
