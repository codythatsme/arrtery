//! What can be decided about one title: how good it should look, which copy to take, and letting it go.

use super::choices::{look_and_size, weigh};
use super::hand::refused;
use super::page::{Page, missing, sheet, soon};
use crate::api::asks;
use crate::api::types::*;
use crate::form::Maybe;
use crate::look::parts::{Button, Loud, answer, answers, beat, chip, chips, dots, empty, hair, notice, sign};
use crate::look::{Look, icons};
use crate::model::{Model, Route};
use crate::words;
use rune::{El, Tx, col, row};

/// The page behind a title, or what stands in its place until the title is here.
pub fn view(m: &Model, l: &Look, now: i64) -> El {
    let page = match m.titled(&m.route) {
        None => {
            let failed = m.route.title().and_then(|id| m.title.get(&id)).and_then(|t| t.failed.as_ref());
            Page { key: "soon".into(), ask: String::new(), why: String::new(), body: missing(l, failed), main: None, skip: None }
        }
        Some(t) => match m.route {
            Route::TitleQuality(_) => quality(m, l, t),
            Route::TitleRemove(_) => remove(m, l, t),
            Route::TitleNotIt(_) => not_it(m, l, t),
            Route::Copies(_, unit) => copies(m, l, t, unit, now),
            _ => return col(),
        },
    };
    sheet(m, l, page, "Back to the title", |m: &mut Model, tx: &mut Tx| m.go_up(tx))
}

fn quality(m: &Model, l: &Look, t: &TitleDetail) -> Page {
    let id = t.title.id;
    let was = t.quality.own.then_some(Choice { look: t.quality.look, size: t.quality.size });
    let own = m.asking.own.unwrap_or(t.quality.own);
    let choice = m.asking.quality.unwrap_or(Choice { look: t.quality.look, size: t.quality.size });
    let new = own.then_some(choice);
    let body = match (&m.quality.value, m.usual(t.title.kind)) {
        (Some(q), Some(usual)) => {
            let all = if t.title.kind == Kind::Film { "films" } else { "shows" };
            let answers = [("usual", format!("Like all {all}"), false), ("own", "Only for this one".to_owned(), true)]
                .map(|(key, words, is)| chip(l, key, words, own == is, move |m: &mut Model| m.asking.own = Some(is)));
            let body = col().w_full().gap(24.0).child(chips("Which choice", answers));
            if own {
                body.child(weigh(l, q, "Just for this one", choice, None, |m: &mut Model, now| m.asking.quality = Some(now)))
            } else {
                body.child(l.soft(format!("{}. You change that for all of them in Settings.", look_and_size(usual))))
            }
        }
        _ => missing(l, m.quality.failed.as_ref()),
    };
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
        m.tell(asks::set_own_quality(id, new), done, |m| m.asking.busy = false);
    };
    Page {
        key: "quality".into(),
        ask: format!("How good should {} look?", t.title.title),
        why: "This is for what arrtery gets from now on. What is here stays, until you ask for another copy.".into(),
        body,
        main: Some(Button::new("main", "Save", Loud::Main).full(true).busy(m.asking.busy).off(new == was).go(l, keep).default_button()),
        skip: None,
    }
}

impl Model {
    fn remove_title(&mut self, id: u64, files_too: bool, tx: &mut Tx) {
        let Some(t) = self.title.get(&id).and_then(|t| t.value.as_ref()) else { return };
        if self.asking.busy {
            return;
        }
        let (name, had_files, from) = (t.title.title.clone(), t.bytes > 0, self.route.clone());
        self.asking.busy = true;
        self.say(format!("Removing {name}."), tx);
        let done = move |m: &mut Model, _, tx: &mut Tx| {
            m.asking.busy = false;
            let files = match (had_files, files_too) {
                (false, _) => "",
                (_, true) => " Its files are gone.",
                (_, false) => " Its files stay where they are.",
            };
            m.say(format!("{name} is removed.{files}"), tx);
            m.finds.forget();
            m.go_from(&from, Route::Library, tx);
            m.title.remove(&id);
        };
        self.tell(asks::remove_title(id, files_too), done, |m| m.asking.busy = false);
    }
}

fn remove(m: &Model, l: &Look, t: &TitleDetail) -> Page {
    let id = t.title.id;
    let film = t.title.kind == Kind::Film;
    let space = words::space(t.bytes);
    let mut body = col().w_full().gap(28.0);
    let busy = m.asking.busy;
    let forget = |words: &str, loud: Loud| {
        Button::new("keep", words, loud).full(!l.wide).busy(busy).go(l, move |m: &mut Model, tx: &mut Tx| m.remove_title(id, false, tx))
    };
    if t.bytes == 0 {
        body = body
            .child(l.body("arrtery stops looking for it and forgets it. You can always ask for it again."))
            .child(row().child(forget("Remove it", Loud::Main)));
    } else {
        let have = if film {
            format!("The film, {space}, stays where it is.")
        } else if t.here == 1 {
            format!("The one episode, {space}, stays where it is.")
        } else {
            format!("{}, {space}, stay where they are.", words::count(i64::from(t.here), "episode"))
        };
        let way = |title: &str, said: String, button: El| {
            col().w_full().gap(8.0).child(l.heading(title.to_owned())).child(l.soft(said)).child(row().w_full().pt(6.0).child(button))
        };
        body = body
            .child(way(
                "Keep the files",
                format!("arrtery forgets it and stops looking after it. {have}"),
                forget("Remove it, keep the files", Loud::Main),
            ))
            .child(hair(l));
        body = body.child(if m.asking.sure {
            let gone = if film {
                "The film would be gone for good.".to_owned()
            } else {
                format!("{} would be gone for good.", words::count(i64::from(t.here), "episode"))
            };
            col()
                .key("sure")
                .w_full()
                .gap(12.0)
                .pb(16.0)
                .child(notice(l, "warning", Some("Delete the files?"), &format!("{gone} There is no way back.")))
                .child(
                    row()
                        .w_full()
                        .flex_wrap()
                        .gap(8.0)
                        .child(
                            Button::new("yes", format!("Delete {space}"), Loud::Main)
                                .small()
                                .busy(busy)
                                .go(l, move |m: &mut Model, tx: &mut Tx| m.remove_title(id, true, tx)),
                        )
                        .child(Button::new("no", "Keep them", Loud::Soft).small().go(l, |m: &mut Model| m.asking.sure = false)),
                )
        } else {
            let ask = Button::new("delete", "Delete the files too", Loud::Soft).full(!l.wide).go(l, |m: &mut Model, tx: &mut Tx| {
                m.asking.sure = true;
                tx.focus_when_shown("no", false);
                tx.scroll_into_view("sure");
            });
            way("Delete the files too", format!("This frees {space}. There is no way back."), ask)
        });
    }
    Page { key: "remove".into(), ask: format!("Remove {}?", t.title.title), why: String::new(), body, main: None, skip: None }
}

impl Model {
    /// A folder is another film or show than arrtery took it for. The question what it is comes next, like any other.
    fn not_it(&mut self, id: u64, folder: &str) {
        if self.asking.busy {
            return;
        }
        self.asking.busy = true;
        let from = self.route.clone();
        let done = move |m: &mut Model, q: Asked, tx: &mut Tx| {
            m.asking.busy = false;
            m.say("Good to know. Then what is it?", tx);
            m.title.remove(&id);
            // The question is there before its page is, so that no other is asked in its place meanwhile.
            m.tell(
                asks::recognition(),
                move |m, all: Recognition, tx| {
                    m.recognition.value = Some(all);
                    if m.route == from {
                        m.go_ask(format!("folder-{}", q.id), tx);
                    }
                },
                |_| {},
            );
        };
        self.tell(asks::not_it(id, folder), done, |m| m.asking.busy = false);
    }
}

fn not_it(m: &Model, l: &Look, t: &TitleDetail) -> Page {
    let id = t.title.id;
    let film = t.title.kind == Kind::Film;
    let is = words::with_year(&t.title);
    let files = t.unit.iter().chain(t.seasons.iter().flat_map(|s| &s.units)).filter_map(|u| u.file.as_ref());
    let files: std::collections::BTreeSet<&str> = files.map(|f| f.path.as_str()).collect();
    let list = t.folders.iter().enumerate().map(|(i, f)| {
        let name = f.path.rsplit('/').next().unwrap_or(&f.path).to_owned();
        // Where they lie among others it is the first of them.
        let many = if f.videos > 1 && files.contains(f.path.as_str()) {
            format!("This and {} that {} with it", words::count(f.videos as i64 - 1, "video"), if f.videos == 2 { "goes" } else { "go" })
        } else {
            words::count(f.videos as i64, "video")
        };
        let second = format!("{many}. {}", f.path);
        let path = f.path.clone();
        answer(l, format!("folder-{i}"), &name, Some(&second), move |m: &mut Model| m.not_it(id, &path))
    });
    let body = if t.folders.is_empty() {
        empty(l, "There is nothing to choose.", "Whatever is here arrtery fetched as just this.")
    } else {
        let mut body = col().w_full().gap(20.0).child(answers(l, "Which one is something else?", list.collect::<Vec<_>>()));
        if m.asking.busy {
            body = body.child(dots(l.c.soft));
        }
        body.child(l.small("The files stay where they are and keep their names."))
    };
    let what = if film { "another film" } else { "another show" };
    let why = if t.folders.len() == 1 {
        format!("If this is {what}, press it. arrtery asks which one, and remembers what you say.")
    } else {
        format!("Press the one that is {what}. arrtery asks which one it is, and remembers what you say.")
    };
    Page { key: "not-it".into(), ask: format!("Not {is}?"), why, body, main: None, skip: None }
}

/// Every copy that was found of one unit, with why it is or is not the one, and a way to take it all the same.
fn copies(m: &Model, l: &Look, t: &TitleDetail, unit: u64, now: i64) -> Page {
    let season = t.seasons.iter().find(|s| s.units.iter().any(|u| u.id == unit));
    let it = t.unit.iter().chain(season.iter().flat_map(|s| &s.units)).find(|u| u.id == unit);
    let what = match (season, it.and_then(|u| u.episode)) {
        (Some(s), Some(n)) if s.number > 0 => format!("season {}, episode {n}", s.number),
        (Some(_), Some(n)) => format!("special {n}"),
        _ => t.title.title.clone(),
    };
    let mut body = col().w_full().gap(32.0);
    let mut why = "arrtery takes the best one by itself. Here you see what it sees, and can take another.".to_owned();
    match &m.offers.value {
        None => {
            body = body.child(match &m.offers.failed {
                Some(_) => missing(l, m.offers.failed.as_ref()),
                None => soon(l),
            });
        }
        Some(o) => {
            if let Some(snag) = &o.snag {
                body = body.child(notice(l, "snag", None, &snag.said));
            }
            if o.looking {
                body = body.child(
                    row()
                        .key("looking")
                        .role("status")
                        .w_full()
                        .gap(12.0)
                        .items_center()
                        .child(dots(l.c.soft))
                        .child(l.soft("Still looking").shrink()),
                );
            } else if let Some(at) = o.at {
                why = format!("{why} Looked {}.", words::ago(at, m.clock, now));
            }
            // Whoever takes another has to know what becomes of this one.
            if it.is_some_and(|u| u.file.is_some()) {
                why = format!("{why} The one you have is deleted once another has taken its place.");
            }
            if o.offers.is_empty() && !o.looking {
                let next = it.and_then(|u| u.next_try).map_or_else(
                    || "arrtery keeps looking.".to_owned(),
                    |at| format!("arrtery looks again {}.", words::until(at, m.clock, now)),
                );
                body = body.child(empty(l, "Nobody has it right now", &next));
            }
            // Beside one that is here or on its way, the best of the others is only that.
            let any = o.offers.iter().any(|x| matches!(x.verdict, Verdict::Coming | Verdict::Here));
            let best = if any { "The next best" } else { "The best one" };
            for (title, is) in [
                ("On its way", Verdict::Coming),
                ("What you have", Verdict::Here),
                (best, Verdict::Best),
                ("These would do", Verdict::Fine),
                ("Not these, and why", Verdict::No),
            ] {
                let some: Vec<&Offer> = o.offers.iter().filter(|x| x.verdict == is).collect();
                if some.is_empty() {
                    continue;
                }
                // Of what will not do there can be a hundred, and the first few say why.
                let shown = if m.hand.is_open(title) { some.len() } else { MOST };
                let mut list = col().key(title).role("list").label(title).w_full().child(l.heading(title).pb(6.0));
                for offer in some.iter().take(shown) {
                    list = list.child(hair(l)).child(one(m, l, t.title.id, unit, offer, now));
                }
                if some.len() > shown {
                    let more = Button::new("more", format!("All {}", some.len()), Loud::Soft).small();
                    list = list.child(hair(l)).child(row().pt(16.0).child(more.go(l, move |m: &mut Model| m.hand.turn(title))));
                }
                body = body.child(list);
            }
        }
    }
    Page { key: format!("copies-{unit}"), ask: format!("Copies of {what}."), why, body, main: None, skip: None }
}

/// How many of a kind are shown before somebody asks for the rest.
const MOST: usize = 6;

impl Model {
    /// This very copy. It counts as on its way at once, and is what it was if the server says no.
    fn take(&mut self, title: u64, unit: u64, id: &str, tx: &mut Tx) {
        if self.asking.taking.is_some() {
            return;
        }
        let Some(offers) = &mut self.offers.value else { return };
        let was = offers.offers.clone();
        let Some(it) = offers.offers.iter_mut().find(|o| o.id == id) else { return };
        (it.verdict, it.said) = (Verdict::Coming, "You chose this one. arrtery asks for it now.".into());
        self.asking.taking = Some(id.to_owned());
        let key = format!("offer-{id}");
        self.refused.remove(&key);
        self.say("Good. That one it is.", tx);
        let from = self.route.clone();
        self.api.send(asks::take_offer(unit, id), move |m, reply, tx| {
            m.look_out(&reply);
            m.asking.taking = None;
            match reply {
                Ok(_) => m.go_from(&from, Route::Title(title), tx),
                Err(why) => {
                    if let Some(offers) = m.offers.value.as_mut().filter(|o| o.unit == unit) {
                        offers.offers = was;
                    }
                    m.refused.insert(key, why.said());
                    m.say(why.said(), tx);
                }
            }
        });
    }
}

/// How sharp, how big, from where and how old it is, and why it is or is not the one. What it was posted as comes last.
fn one(m: &Model, l: &Look, title: u64, unit: u64, o: &Offer, now: i64) -> El {
    let look = o.look.map(|look| format!("{}, ", words::look(look))).unwrap_or_default();
    let head = format!("{look}{}", words::space(o.bytes));
    let place = match o.way.as_deref() {
        Some("torrent") => format!("{}, a torrent", o.source),
        Some(way) => format!("{}, {way}", o.source),
        None => o.source.clone(),
    };
    let from = match o.posted {
        Some(at) => format!("{place}, {}", words::ago(at, m.clock, now)),
        None => place,
    };
    let best = o.verdict == Verdict::Best;
    let (words, loud) = match o.verdict {
        Verdict::Best => ("Take this one", Loud::Main),
        Verdict::No => ("Take it anyway", Loud::Soft),
        _ => ("Take this one", Loud::Soft),
    };
    let id = o.id.clone();
    let take = matches!(o.verdict, Verdict::Best | Verdict::Fine | Verdict::No).then(|| {
        Button::new("take", words, loud)
            .small()
            .off(m.asking.taking.is_some())
            .label(format!("{words}: {head} from {}", o.source))
            .go(l, move |m: &mut Model, tx: &mut Tx| m.take(title, unit, &id, tx))
    });
    let mark = match o.verdict {
        Verdict::Best | Verdict::Here => Some(sign(&icons::CHECK, 22.0, l.c.ink)),
        Verdict::Coming => Some(beat(l)),
        _ => None,
    };
    let head = if best { l.heading(head) } else { l.strong(head) };
    let words = col()
        .grow(1.0)
        .shrink()
        // Under this there is no room beside the button, and it goes below.
        .min_w(260.0)
        .gap(3.0)
        .child(row().w_full().gap(8.0).items_center().child_if(mark).child(head.role("text").shrink()))
        .child(l.body(o.said.clone()))
        .child(l.small(from))
        .child(l.small(o.name.clone()))
        .child_if(refused(m, l, &format!("offer-{}", o.id)).map(|r| r.pt(6.0)));
    row().key(o.id.clone()).role("listitem").w_full().flex_wrap().gap(14.0).py(14.0).items_center().child(words).child_if(take)
}
