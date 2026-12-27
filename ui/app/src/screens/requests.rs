//! What other people would like, for a thumb: approve, approve other than usual, or decline. And who they are.

use super::choices::{gb_of, weigh};
use super::hand::refused;
use super::page::missing;
use super::settings::people;
use super::shell::scroller;
use crate::api::Failure;
use crate::api::asks::{self, Only};
use crate::api::types::*;
use crate::form::Maybe;
use crate::model::{Corner, Model, Route};
use crate::theme::parts::{Button, Loud, chip, chips, hair, poster, sign};
use crate::theme::{Theme, icons, motion, type_};
use crate::words;
use rune::{El, Transition, Tx, col, el, row, text};

impl Model {
    /// What waits for a yes, without what was answered a moment ago.
    pub fn wanted(&self) -> impl Iterator<Item = &Request> {
        self.requests.value.iter().flat_map(|w| &w.requests).filter(|w| !self.gone.contains(&w.key()))
    }
    /// Yes or no to somebody's want, and with a yes perhaps another look and size than usual.
    pub fn answer(&mut self, id: u64, yes: bool, tx: &mut Tx) {
        let Some(request) = self.wanted().find(|w| w.id == id) else { return };
        let usual = self.usual(request.title.kind);
        let quality = self.hand.quality.get(&id).copied().filter(|q| Some(*q) != usual);
        let only = self.hand.only.get(&id).copied().filter(|_| yes);
        let said = if yes { "Approved" } else { "Declined" };
        self.settle::<Requests>(request.key(), said.into(), asks::answer_request(id, yes, quality, only), |_| {}, tx);
    }
    /// What it takes in the look and size it would get. The server says it for the usual ones.
    fn takes(&self, w: &Request) -> Option<u64> {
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

pub fn view(m: &Model, l: &Theme, now: i64) -> El {
    let requests: Vec<&Request> = m.wanted().collect();
    let unbuilt = m.requests.failed.as_ref().is_some_and(Failure::unbuilt);
    let voice = match requests.as_slice() {
        [] if m.requests.value.is_none() && !unbuilt => String::new(),
        [] => "No requests pending".into(),
        some => words::count(some.len() as i64, "request"),
    };
    let mut left = col().key("requests").w_full().max_w(720.0).gap(if l.wide { 36.0 } else { 28.0 });
    if m.requests.value.is_none() {
        left = left.child_if((!unbuilt).then(|| missing(l, m.requests.failed.as_ref())));
    } else if requests.is_empty() {
        // Until something is connected nobody can ask.
        if let Some(health) = &m.health.value {
            let connected = health.connections.iter().any(|c| c.role == Role::Requests);
            left = left.child(l.soft("People can request films and shows by adding them to a connected watchlist.").max_w(460.0));
            left = left.child_if((!connected).then(|| {
                let connect = Button::new("connect", "Connect watchlists", Loud::Main).small();
                row().w_full().child(connect.go(l, |m: &mut Model, tx: &mut Tx| m.go(Route::Setting(Corner::Connect(Role::Requests)), tx)))
            }));
        }
    } else {
        let mut list = col().role("list").label("Requests").w_full().gap(if l.wide { 32.0 } else { 26.0 });
        for (i, w) in requests.into_iter().enumerate() {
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

/// The people who ask, and whether they get it without being approved. It is what somebody wants to change right after
/// the third approval of the same person.
fn who(m: &Model, l: &Theme) -> Option<El> {
    let all = m.requesters.value.as_ref().filter(|r| !r.requesters.is_empty())?;
    Some(col().key("people").w_full().max_w(720.0).gap(16.0).child(l.heading("People")).child(people::rows(l, all, &|_| None)))
}

/// "Film", "Season 2".
fn sort_of(w: &Request) -> String {
    match (&w.label, w.title.kind) {
        (_, Kind::Film) => "Film".into(),
        (Some(label), _) => words::label(label),
        (None, _) if w.part == Extent::New => "New episodes".into(),
        (None, _) => "Show".into(),
    }
}

/// Of all of a show there is less to say yes to.
fn all_of_a_show(w: &Request) -> bool {
    w.title.kind == Kind::Show && w.part == Extent::All
}

/// A want in passing, on the front page.
pub fn request(m: &Model, l: &Theme, w: &Request) -> El {
    let id = w.id;
    let mut facts = vec![sort_of(w)];
    facts.extend(m.takes(w).map(|b| format!("About {}", words::space(b))));
    let name = words::in_full(&w.title, w.label.as_deref());
    let button = |key: &'static str, words: &'static str, loud: Loud, yes: bool| {
        Button::new(key, words, loud)
            .small()
            .label(format!("{words} {name}"))
            .go(l, move |m: &mut Model, tx: &mut Tx| m.answer(id, yes, tx))
    };
    row().key(w.key()).w_full().gap(16.0).items_center().child(poster(&m.posters, l, &w.title, 76.0, 114.0, 8.0)).child(
        col()
            .grow(1.0)
            .shrink()
            .gap(2.0)
            .child(l.small(w.who.name.clone()))
            .child(text(w.title.title.clone()).font(type_::STRONG).color(l.c.ink).wrap_anywhere())
            .child(l.small(facts.join(" · ")))
            .child_if(refused(m, l, &w.key()))
            .child(el().h(8.0))
            .child(row().w_full().flex_wrap().gap(8.0).child(button("yes", "Approve", Loud::Main, true)).child(button(
                "no",
                "Decline",
                Loud::Soft,
                false,
            ))),
    )
}

/// How much it takes and how much there is, in words. What does not fit is amber, and still the owner's to say.
fn room(m: &Model, l: &Theme, w: &Request) -> Option<El> {
    let takes = m.takes(w)?;
    let about = format!("About {}", words::space(takes));
    let Some(free) = m.folder(w.title.kind).and_then(|f| f.free_bytes) else { return Some(l.small(about)) };
    if takes > free {
        let said = text(format!("{about} · only {} free", words::space(free)));
        let said = said.font(type_::SMALL_STRONG).color(l.c.amber).wrap_anywhere().grow(1.0).shrink();
        return Some(row().key("room").w_full().gap(6.0).child(sign(&icons::NOTICE, 18.0, l.c.amber)).child(said));
    }
    Some(l.small(format!("{about} · {} free", words::space(free))).key("room"))
}

fn large(m: &Model, l: &Theme, w: &Request, now: i64) -> El {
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
        .child(l.small(format!("{} · {}", w.who.name, words::ago(w.at, m.clock, now))))
        .child(l.heading(w.title.title.clone()))
        .child(l.small(facts.join(" · ")))
        // How much approving it means.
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
            let choices = [("all", "All", None), ("new", "New only", Some(Only::New)), ("latest", "Latest season", Some(Only::Latest))];
            let some = choices.map(|(key, words, only)| {
                chip(l, key, words, on == only, move |m: &mut Model| match only {
                    Some(only) => drop(m.hand.only.insert(id, only)),
                    None => drop(m.hand.only.remove(&id)),
                })
            });
            under = under.child(col().key("much").w_full().gap(10.0).pt(4.0).child(l.heading("Episodes")).child(chips("Episodes", some)));
        }
        under = under.child(col().key("choice").w_full().pt(4.0).pb(8.0).transition(Transition::opacity()).child(weigh(
            l,
            q,
            "Quality",
            now,
            None,
            move |m: &mut Model, now| {
                m.hand.quality.insert(id, now);
            },
        )));
    }
    let wide = |b: El| if l.wide { b } else { b.grow(1.0) };
    let say = |key: &'static str, words: &'static str, loud: Loud, yes: bool| {
        let label = format!("{words} {name}");
        let button = Button::new(key, words, loud).label(label);
        wide(if l.wide { button.small() } else { button }.go(l, move |m: &mut Model, tx: &mut Tx| m.answer(id, yes, tx)))
    };
    let mut ways =
        row().key("ways").w_full().flex_wrap().gap(10.0).items_center().child(say("yes", "Approve", Loud::Main, true)).child(say(
            "no",
            "Decline",
            Loud::Soft,
            false,
        ));
    let other = (usual.is_some() && !open).then(|| {
        let words = if all_of_a_show(w) { "Episodes and quality" } else { "Quality" };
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
