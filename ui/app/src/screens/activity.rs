//! What is going on: what is on its way and why it is where it is, what is looked for, what nobody ordered, and the news.

use super::hand::refused;
use super::page::missing;
use super::questions;
use super::shell::scroller;
use crate::api::Failure;
use crate::api::asks::{self, Monitor};
use crate::api::types::*;
use crate::form::Maybe;
use crate::model::{Model, Route};
use crate::theme::parts::{Button, Loud, beat, facts, hair, halted, poster, progress, sign};
use crate::theme::{Theme, icons, motion, type_};
use crate::words;
use rune::{El, Transition, Tx, col, el, row, text};

/// How many of a long list are shown before somebody asks for the rest.
const FEW: usize = 3;
const NEWS: usize = 12;

impl Model {
    /// What is on its way, without what somebody just stopped.
    pub fn moving(&self) -> impl Iterator<Item = &Download> {
        self.downloads.value.iter().flat_map(|o| &o.now).filter(|o| !self.gone.contains(&o.key()))
    }
    /// What a download waits for the owner to say.
    pub fn question_about(&self, o: &Download) -> Option<&Question> {
        let id = o.question.as_deref()?;
        self.questions_open().find(|q| q.id == id)
    }
    /// Ends a download. `next`: and tries another copy.
    pub fn drop_download(&mut self, id: &str, next: bool, tx: &mut Tx) {
        let Some(download) = self.moving().find(|o| o.id == id) else { return };
        let key = download.key();
        let said = if next { "Trying another" } else { "Stopped" };
        self.settle::<Downloads>(key, said.into(), asks::drop_download(id, next), |_| {}, tx);
    }
    /// Stops looking for a film, from the list of what is looked for.
    fn stop_looking(&mut self, unit: u64, tx: &mut Tx) {
        let Some(n) = self.downloads.value.iter().flat_map(|o| &o.next).find(|n| n.unit == unit) else { return };
        let (key, title) = (n.key(), n.title.id);
        self.settle::<Downloads>(key, "Stopped".into(), asks::monitor(title, Monitor::None), |_| {}, tx);
    }
    /// A finished thing nobody ordered goes into the library, or is not shown again.
    pub fn settle_untracked_download(&mut self, id: &str, file: bool, tx: &mut Tx) {
        let Some(it) = self.untracked_downloads.value.iter().flat_map(|s| &s.untracked_downloads).find(|s| s.id == id) else { return };
        let said = if file { "Added" } else { "Ignored" };
        self.settle::<UntrackedDownloads>(it.key(), said.into(), asks::settle_untracked_download(id, file), |_| {}, tx);
    }
    /// The next piece of the news, further back.
    fn more_news(&mut self) {
        let Some(after) = self.news.value.as_ref().and_then(|n| n.next.clone()) else { return };
        if self.news.asking {
            return;
        }
        let turn = self.news.begin();
        self.api.send(asks::news(Some(&after)), move |m, reply, _| {
            m.look_out(&reply);
            let before = m.news.value.as_ref().map(|n| n.news.clone()).unwrap_or_default();
            let whole = reply.map(|mut page| {
                page.news.retain(|new| before.iter().all(|old| old.id != new.id));
                // A page of nothing new would have us ask for ever.
                page.next = page.next.filter(|_| !page.news.is_empty());
                page.news = before.into_iter().chain(page.news).collect();
                page
            });
            m.news.land(turn, whole);
        });
    }
}

pub fn view(m: &Model, l: &Theme, now: i64) -> El {
    let downloads = m.downloads.value.as_ref();
    let unbuilt = m.downloads.failed.as_ref().is_some_and(Failure::unbuilt);
    // Three heaps: what only the owner can help, what moves, and what waits for its turn.
    let (asking, rest): (Vec<&Download>, Vec<&Download>) = m.moving().partition(|o| m.question_about(o).is_some());
    let (moving, waiting): (Vec<&Download>, Vec<&Download>) = rest.into_iter().partition(|o| o.status != Status::Ordered);
    let voice = match (downloads.map(|_| moving.len() + waiting.len()), asking.len()) {
        (None, _) if !unbuilt => String::new(),
        (None, _) | (Some(0), 0) => "No active downloads".into(),
        (Some(0), n) => format!("{} waiting for you", words::thousands(n as i64)),
        (Some(n), _) => format!("{} on the way", words::thousands(n as i64)),
    };
    let only_asking = moving.is_empty() && waiting.is_empty();
    // What vanished all at once is one question about many of these, and stays one line.
    let here: Vec<String> =
        asking.iter().filter_map(|o| m.question_about(o)).filter(|q| q.kind != Doubt::Downloads).map(Question::key).collect();
    let list = |words: &'static str, rows: Vec<El>| {
        (!rows.is_empty()).then(|| col().key(words).role("list").label(words).w_full().gap(20.0).child(l.heading(words)).children(rows))
    };
    let looking: Vec<&NextUp> = downloads.iter().flat_map(|o| &o.next).filter(|n| !m.gone.contains(&n.key())).collect();
    let (trouble, ask, better, untracked_downloads) =
        (super::settings::trouble(m, l), questions::way_in(m, l, &here), better(m, l), untracked_downloads(m, l));
    let nothing = (downloads.is_some() || unbuilt)
        && asking.is_empty()
        && moving.is_empty()
        && waiting.is_empty()
        && looking.is_empty()
        && [&trouble, &ask, &better, &untracked_downloads].iter().all(|part| part.is_none());
    let mut left = col().key("left").grow(1.0).flex_basis(0.0).shrink().gap(44.0).child_if(trouble).child_if(ask);
    if downloads.is_none() {
        left = left.child_if((!unbuilt).then(|| missing(l, m.downloads.failed.as_ref())));
    }
    // What the page opens with needs no name of its own.
    let first = |key: &'static str, words: &'static str, rows: Vec<El>| {
        (!rows.is_empty()).then(|| col().key(key).role("list").label(words).w_full().gap(20.0).children(rows))
    };
    let asking: Vec<El> = asking.into_iter().map(|o| whole(m, l, o)).collect();
    left =
        left.child_if(if only_asking { first("Waiting for you", "Waiting for you", asking) } else { list("Waiting for you", asking) })
            .child_if(first("moving", "On its way", moving.into_iter().map(|o| whole(m, l, o)).collect()))
            .child_if(list("Queued", waiting.into_iter().map(|o| whole(m, l, o)).collect()))
            .child_if(list("Searching", looking.into_iter().map(|n| next(m, l, n, now)).collect()))
            .child_if(downloads.map(|o| o.more).filter(|n| *n > 0).map(|n| {
                l.small(format!("{} more title{}", words::thousands(n as i64), if n == 1 { "" } else { "s" })).key("more-looking")
            }))
            .child_if(better)
            .child_if(untracked_downloads);
    let news = news(m, l, now);
    let page = if nothing {
        // With nothing beside it the news would hang in half the page.
        col()
            .w_full()
            .max_w(720.0)
            .gap(20.0)
            .child_if(news.is_none().then(|| l.soft("Search for a film or show to start a download.")))
            .child_if(news)
    } else if l.wide {
        row().w_full().gap(72.0).items_start().child(left).child(col().grow(1.0).flex_basis(0.0).shrink().child_if(news))
    } else {
        // Growing from nothing only means something in a row.
        col().w_full().gap(44.0).child(left.flex_basis_frac(1.0).grow(0.0).h_fit()).child_if(news)
    };
    scroller(
        l,
        col()
            .w_full()
            .px(l.margin())
            .pt(if l.wide { 56.0 } else { 28.0 })
            .gap(if l.wide { 40.0 } else { 28.0 })
            .child(l.voice(voice))
            .child(page),
    )
}

// ---- one thing on its way

/// What it is, and how it is.
fn about(l: &Theme, o: &Download, whole: bool, asks: bool) -> El {
    let name = text(o.title.title.clone()).font(type_::STRONG).color(l.c.ink).truncate();
    col().grow(1.0).shrink().gap(3.0).child(name).child(state(l, o, whole, asks))
}

/// Which part of it this is, what is happening with it, and how far it is.
pub fn state(l: &Theme, o: &Download, whole: bool, asks: bool) -> El {
    let moving = matches!(o.status, Status::Fetching | Status::Filing);
    // What is in the way matters more than how long it would take without it.
    let mut said = match (&o.problem, o.left_s) {
        (Some(s), _) => s.said.clone(),
        (None, Some(left)) => words::capital(&words::left(left)),
        (None, None) => o.said.clone(),
    };
    // Once all of it is here it is checked, repaired and unpacked, and the words say which.
    if whole && o.status == Status::Fetching && o.problem.is_none() && o.got < o.bytes {
        said = format!("{said} · {} of {}", words::space(o.got), words::space(o.bytes));
        said.extend(o.rate.map(|rate| format!(" · {}", words::speed(rate))));
    }
    let trouble = asks || o.problem.as_ref().is_some_and(|s| s.cause != Cause::Turn);
    let mut out = col().w_full().gap(3.0);
    if let Some(label) = &o.label {
        out = out.child(l.small(words::label(label)));
    }
    let mut line = row().w_full().gap(8.0).items_center();
    if trouble {
        line = line.child(sign(&icons::NOTICE, 18.0, l.c.amber));
    } else if moving {
        line = line.child(beat(l));
    }
    out = out.child(line.child(l.small(said).grow(1.0).shrink()));
    if o.status == Status::Fetching && o.bytes > 0 {
        let bar = if trouble { halted } else { progress };
        out = out.child(el().h(5.0)).child(bar(l, "progress", o.got as f32 / o.bytes as f32, &format!("{} downloaded", o.title.title)));
    }
    out
}

/// A download in passing, on the front page.
pub fn passing(m: &Model, l: &Theme, o: &Download) -> El {
    let id = o.title.id;
    row()
        .key(o.key())
        .role("link")
        .w_full()
        .gap(16.0)
        .items_center()
        .radius(10.0)
        .focusable(true)
        .on_press(move |m: &mut Model, tx: &mut Tx| m.go(Route::Title(id), tx))
        .child(poster(&m.posters, l, &o.title, 52.0, 78.0, 7.0))
        .child(about(l, o, false, m.question_about(o).is_some()))
}

/// The face of a row that unfolds what can be done about it.
fn face(m: &Model, l: &Theme, key: &str, title: &TitleRef, words: El) -> El {
    let open = m.hand.is_open(key);
    let mine = key.to_owned();
    row()
        .key("face")
        .role("button")
        .expanded(open)
        .w_full()
        .gap(16.0)
        .items_center()
        .radius(10.0)
        .focusable(true)
        .press_on_return()
        .press_scale(0.99)
        .motion(motion::TOUCH)
        .on_press(move |m: &mut Model| m.hand.turn_only(&["download-", "next-"], &mine))
        .child(poster(&m.posters, l, title, 52.0, 78.0, 7.0))
        .child(words)
        .child(
            sign(&icons::ONWARD, 16.0, l.c.soft).icon_rotation(if open { std::f32::consts::FRAC_PI_2 } else { 0.0 }).motion(motion::TOUCH),
        )
}
/// What is under such a face: it lines up with the words beside the poster.
fn under(l: &Theme) -> El {
    col().key("under").w_full().pl(if l.wide { 68.0 } else { 0.0 }).pt(12.0).gap(12.0).transition(Transition::opacity())
}
fn page_of(l: &Theme, title: &TitleRef) -> El {
    let id = title.id;
    Button::new("page", "Open", Loud::Soft)
        .small()
        .label(format!("Open {}", title.title))
        .go(l, move |m: &mut Model, tx: &mut Tx| m.go(Route::Title(id), tx))
}
/// The way to what a download waits for, when only the owner can say it.
pub fn answer(m: &Model, l: &Theme, o: &Download, what: &str) -> Option<El> {
    let q = m.question_about(o)?;
    let words = match q.kind {
        Doubt::Password => "Enter password",
        Doubt::Spoilt => "Answer",
        Doubt::Downloads | Doubt::Unread => return None,
        _ => "Choose episode",
    };
    let key = q.key();
    let button = Button::new("answer", words, Loud::Main).small().label(format!("{words}: {what}"));
    Some(button.go(l, move |m: &mut Model, tx: &mut Tx| m.go_ask(key.clone(), tx)))
}
/// To the list of copies of a unit.
fn choose(l: &Theme, title: &TitleRef, unit: u64, what: &str) -> El {
    let id = title.id;
    Button::new("choose", "Choose copy", Loud::Soft)
        .small()
        .label(format!("Choose copy: {what}"))
        .go(l, move |m: &mut Model, tx: &mut Tx| m.go(Route::Copies(id, unit), tx))
}

fn whole(m: &Model, l: &Theme, o: &Download) -> El {
    let key = o.key();
    let what = words::in_full(&o.title, o.label.as_deref());
    let mut out = col().key(key.clone()).role("listitem").w_full().motion(motion::MOVE).transition(Transition::opacity());
    out = out.child(face(m, l, &key, &o.title, about(l, o, true, m.question_about(o).is_some())));
    // It waits for a word from the owner, so the way to say it is no press further.
    if let Some(answer) = answer(m, l, o, &what) {
        out = out.child(row().w_full().pl(68.0).pt(12.0).child(answer));
    }
    out = out.child_if(refused(m, l, &key).map(|r| r.pt(10.0)));
    if m.hand.is_open(&key) {
        let since = words::ago(o.since, m.clock, m.clock.read());
        let button = |key: &'static str, words: &'static str, next: bool| {
            let id = o.id.clone();
            Button::new(key, words, Loud::Soft)
                .small()
                .label(format!("{words}: {what}"))
                .go(l, move |m: &mut Model, tx: &mut Tx| m.drop_download(&id, next, tx))
        };
        out = out.child(
            under(l)
                .child(facts(l, [("Downloader", downloader(m, o)), ("Started", words::capital(&since)), ("Upload", o.name.clone())]))
                .child(
                    row()
                        .w_full()
                        .flex_wrap()
                        .gap(8.0)
                        .child(button("another", "Try another copy", true))
                        .child(choose(l, &o.title, o.unit, &what))
                        .child(button("stop", "Stop", false))
                        .child(page_of(l, &o.title)),
                ),
        );
    }
    out
}

/// Who fetches it.
fn downloader(m: &Model, o: &Download) -> String {
    let own = m.health.value.iter().flat_map(|h| &h.connections).any(|c| c.name == o.downloader && c.part == super::connecting::OWN);
    if own { "arrtery".into() } else { o.downloader.clone() }
}

fn next(m: &Model, l: &Theme, n: &NextUp, now: i64) -> El {
    let key = n.key();
    let what = words::in_full(&n.title, n.label.as_deref());
    let mut said = vec![n.said.clone()];
    said.extend(n.next_try.map(|at| format!("Next search {}", words::until(at, m.clock, now))));
    let said = words::side_by_side(&said);
    let mut words = col().grow(1.0).shrink().gap(3.0).child(text(n.title.title.clone()).font(type_::STRONG).color(l.c.ink).truncate());
    if let Some(label) = &n.label {
        words = words.child(l.small(words::label(label)));
    }
    let mut out = col().key(key.clone()).role("listitem").w_full().motion(motion::MOVE).transition(Transition::opacity());
    out = out.child(face(m, l, &key, &n.title, words.child(l.small(said)))).child_if(refused(m, l, &key).map(|r| r.pt(10.0)));
    if m.hand.is_open(&key) {
        let mut ways = row().w_full().flex_wrap().gap(8.0).child(choose(l, &n.title, n.unit, &what));
        // Of a show that would stop all of it. Its page has the choice.
        if n.title.kind == Kind::Film {
            let unit = n.unit;
            ways = ways.child(
                Button::new("stop", "Stop", Loud::Soft)
                    .small()
                    .label(format!("Stop: {what}"))
                    .go(l, move |m: &mut Model, tx: &mut Tx| m.stop_looking(unit, tx)),
            );
        }
        out = out.child(under(l).child(ways.child(page_of(l, &n.title))));
    }
    out
}

// ---- what could be better

impl Model {
    fn settle_suggestion(&mut self, id: u64, yes: bool, tx: &mut Tx) {
        let Some(it) = self.suggestions.value.iter().flat_map(|s| &s.suggestions).find(|s| s.id == id) else { return };
        let said = if yes { "Replacing" } else { "Kept" };
        self.settle::<Suggestions>(it.key(), said.into(), asks::settle_suggestion(id, yes), |_| {}, tx);
    }
}

/// "720p · 2.1 GB".
fn copied(c: &Copied) -> String {
    format!("{} · {}", words::resolution(c.resolution), words::space(c.bytes))
}

/// Copies that would be better than what is here. Nothing waits for these, so they are no question on the front page.
fn better(m: &Model, l: &Theme) -> Option<El> {
    let all: Vec<&Suggestion> = m.suggestions.value.iter().flat_map(|s| &s.suggestions).filter(|s| !m.gone.contains(&s.key())).collect();
    if all.is_empty() {
        return None;
    }
    let open = m.hand.is_open("better");
    let shown = if open { all.len() } else { FEW };
    let mut list = col().role("list").label("Better copies").w_full();
    for s in all.iter().take(shown) {
        let (id, key, what) = (s.id, s.key(), words::in_full(&s.title, s.label.as_deref()));
        let button = |key: &'static str, words: &'static str, loud: Loud, yes: bool| {
            Button::new(key, words, loud)
                .small()
                .label(format!("{words}: {what}"))
                .go(l, move |m: &mut Model, tx: &mut Tx| m.settle_suggestion(id, yes, tx))
        };
        let mut about = col().grow(1.0).shrink().gap(3.0).child(l.strong(s.title.title.clone()));
        if let Some(label) = &s.label {
            about = about.child(l.small(words::label(label)));
        }
        let mut lines = vec![("Now", copied(&s.now)), ("Instead", copied(&s.then))];
        // What is deleted is said before anybody presses.
        match s.goes.as_slice() {
            [] => {}
            [one] => lines.push(("Deletes", one.clone())),
            all => lines.push(("Deletes", words::count(all.len() as i64, "file"))),
        }
        about = about.child_if((!s.said.is_empty()).then(|| l.body(s.said.clone()))).child(facts(l, lines));
        list = list.child(hair(l)).child(
            col()
                .key(key.clone())
                .role("listitem")
                .w_full()
                .py(16.0)
                .gap(12.0)
                .motion(motion::MOVE)
                .transition(Transition::opacity())
                .child(row().w_full().gap(16.0).items_start().child(poster(&m.posters, l, &s.title, 52.0, 78.0, 7.0)).child(about))
                .child_if(refused(m, l, &key))
                .child(
                    row()
                        .w_full()
                        .pl(if l.wide { 68.0 } else { 0.0 })
                        .flex_wrap()
                        .gap(8.0)
                        .child(button("yes", "Replace", Loud::Main, true))
                        .child(button("no", "Keep", Loud::Soft, false)),
                ),
        );
    }
    let mut out = col().key("better").w_full().gap(18.0).child(l.heading("Better copies")).child(list.child(hair(l)));
    if all.len() > shown {
        let more = Button::new("more", format!("All {}", all.len()), Loud::Soft).small();
        out = out.child(row().child(more.go(l, |m: &mut Model| m.hand.turn("better"))));
    }
    Some(out)
}

// ---- what nobody ordered

/// Finished things somebody else put into a downloader. A few of them: there may be years of these.
fn untracked_downloads(m: &Model, l: &Theme) -> Option<El> {
    let all: Vec<&UntrackedDownload> =
        m.untracked_downloads.value.iter().flat_map(|s| &s.untracked_downloads).filter(|s| !m.gone.contains(&s.key())).collect();
    let first = all.first()?;
    let one = all.iter().all(|s| s.downloader == first.downloader);
    let head = if one { format!("Found in {}", first.downloader) } else { "Found in downloaders".into() };
    let open = m.hand.is_open("untracked_downloads");
    let shown = if open { all.len() } else { FEW };
    let mut out = col().key("untracked_downloads").w_full().gap(18.0).child(l.heading(head.clone()));
    let mut list = col().role("list").label(head).w_full();
    for it in all.iter().take(shown) {
        list = list.child(hair(l)).child(untracked_download(m, l, it));
    }
    out = out.child(list.child(hair(l)));
    if all.len() > shown {
        let more = Button::new("more", format!("All {}", all.len()), Loud::Soft).small();
        out = out.child(row().child(more.go(l, |m: &mut Model| m.hand.turn("untracked_downloads"))));
    }
    Some(out)
}

fn untracked_download(m: &Model, l: &Theme, s: &UntrackedDownload) -> El {
    let key = s.key();
    let what = s.title.as_ref().map_or_else(|| s.name.clone(), |t| words::in_full(t, s.label.as_deref()));
    let button = |key: &'static str, words: &'static str, file: bool| {
        let id = s.id.clone();
        Button::new(key, words, if file { Loud::Main } else { Loud::Soft })
            .small()
            .label(format!("{words}: {what}"))
            .go(l, move |m: &mut Model, tx: &mut Tx| m.settle_untracked_download(&id, file, tx))
    };
    let mut about = col().grow(1.0).shrink().gap(3.0);
    about = match &s.title {
        Some(t) => {
            about = about.child(l.strong(t.title.clone()));
            match &s.label {
                Some(label) => about.child(l.small(words::label(label))),
                None => about,
            }
        }
        None => about.child(l.strong(s.name.clone())),
    };
    about = about.child(l.body(s.said.clone())).child(l.small(words::space(s.bytes)));
    if s.title.is_some() {
        about = about.child(l.small(s.name.clone()));
    }
    let art = match &s.title {
        Some(t) => poster(&m.posters, l, t, 52.0, 78.0, 7.0),
        None => el().size(52.0, 52.0).center().child(sign(&icons::FOLDER, 28.0, l.c.soft)),
    };
    col()
        .key(key.clone())
        .role("listitem")
        .w_full()
        .py(16.0)
        .gap(12.0)
        .motion(motion::MOVE)
        .transition(Transition::opacity())
        .child(row().w_full().gap(16.0).items_start().child(art).child(about))
        .child_if(refused(m, l, &key))
        .child(
            row()
                .w_full()
                .pl(if l.wide { 68.0 } else { 0.0 })
                .flex_wrap()
                .gap(8.0)
                .child_if(s.can_file.then(|| button("file", "Add to library", true)))
                .child_if(s.title.is_none().then(|| {
                    let id = s.id.clone();
                    Button::new("open", "Identify", Loud::Main)
                        .small()
                        .label(format!("Identify: {what}"))
                        .go(l, move |m: &mut Model, tx: &mut Tx| m.go(Route::UntrackedDownload(id.clone()), tx))
                }))
                .child(button("forget", "Ignore", false)),
        )
}

// ---- the news

fn news(m: &Model, l: &Theme, now: i64) -> Option<El> {
    let all = match (&m.news.value, &m.news.failed) {
        (Some(all), _) => all,
        // When nothing here could be read, the other column says so.
        (None, Some(why)) if !why.unbuilt() && m.downloads.value.is_some() => {
            return Some(col().key("news").w_full().gap(16.0).child(l.heading("Recent")).child(missing(l, Some(why))));
        }
        _ => return None,
    };
    if all.news.is_empty() {
        return None;
    }
    let open = m.hand.is_open("news");
    let shown = if open { all.news.len() } else { NEWS };
    let mut out = col().key("news").w_full().gap(20.0).child(l.heading("Recent"));
    let mut under = String::new();
    let mut list = col();
    for item in all.news.iter().take(shown) {
        let day = words::day_of(item.at, m.clock, now);
        if day != under {
            if !under.is_empty() {
                out = out.child(std::mem::replace(&mut list, col()));
            }
            list = col().key(day.clone()).role("list").label(day.clone()).w_full().gap(2.0).child(l.small_strong(day.clone()).pb(4.0));
            under = day;
        }
        list = list.child(happened(m, l, item));
    }
    out = out.child(list);
    if all.news.len() > shown || all.next.is_some() {
        let more = Button::new("more", "Older", Loud::Soft).small().busy(m.news.asking && open);
        out = out.child(row().child(more.go(l, |m: &mut Model| {
            if m.hand.is_open("news") || m.news.value.as_ref().is_some_and(|n| n.news.len() <= NEWS) {
                m.more_news();
            }
            m.hand.open.insert("news".into());
        })));
    }
    Some(out)
}

/// One thing that happened: when, and what. Pressing it leads to what it is about.
fn happened(m: &Model, l: &Theme, item: &Item) -> El {
    let time = words::time(item.at, m.clock);
    let wide = if time.chars().count() > 5 { 66.0 } else { 44.0 };
    let line = row()
        .key("line")
        .w_full()
        .gap(12.0)
        .py(7.0)
        .items_start()
        .child(text(time).font(type_::SMALL.features("'tnum' 1")).color(l.c.soft).w(wide).pt(3.0).nowrap())
        .child(l.body(item.said.clone()).grow(1.0).shrink());
    let line = match item.title {
        Some(id) => line
            .role("link")
            .radius(8.0)
            .hover_fill(l.c.line.alpha(0.6))
            .focusable(true)
            .on_press(move |m: &mut Model, tx: &mut Tx| m.go(Route::Title(id), tx)),
        None => line,
    };
    col().key(format!("news-{}", item.id)).role("listitem").w_full().child(line)
}
