//! Asking for something: everything there is by a name, and one of those we do not have, with one clear way to ask.

use super::choices::{gb_of, look_and_size, weigh};
use super::page::missing;
use super::shell::scroller;
use super::title::{TEXT, art, back};
use crate::api::asks::{self, HowMuch};
use crate::api::types::*;
use crate::form::Maybe;
use crate::look::parts::{Button, Loud, chip, chips, dots, empty, glow, hair, leads, notice, poster, sign};
use crate::look::{Look, icons, motion, type_};
use crate::model::{Model, Route};
use crate::words;
use rune::{El, Tx, col, row, text};

/// What somebody is about to ask for, before they do.
#[derive(Default)]
pub struct Asking {
    pub how_much: Option<HowMuch>,
    /// A look and size other than usual, for this one only.
    pub quality: Option<Choice>,
    /// The choice of those is unfolded.
    pub open: bool,
    /// Whether one we have gets a look and size of its own.
    pub own: Option<bool>,
    pub busy: bool,
    /// The episode whose ways are unfolded.
    pub unit: Option<u64>,
    /// They pressed something that throws files away, and were asked whether they mean it.
    pub sure: bool,
    /// The offer they chose, while the server hears of it.
    pub taking: Option<String>,
    /// The language they look for subtitles in, when it is not the one that is missing.
    pub language: Option<String>,
    /// The languages this one should have, while they choose.
    pub languages: Option<Vec<String>>,
}

impl Model {
    /// The look and size a title of this kind gets.
    pub fn usual(&self, kind: Kind) -> Option<Choice> {
        self.quality.value.as_ref().map(|q| if kind == Kind::Show { q.tv } else { q.films })
    }

    fn ask_for(&mut self) {
        let Some(whole) = &self.found.value else { return };
        if self.asking.busy {
            return;
        }
        self.asking.busy = true;
        let (what, how_much) = (whole.found.clone(), self.asking.how_much.unwrap_or(HowMuch::All));
        let quality = self.asking.quality.filter(|q| Some(*q) != self.usual(what.kind));
        let (title, from) = (what.title.clone(), self.route.clone());
        self.tell(
            asks::ask_for(&what, how_much, quality),
            move |m, asked, tx| {
                m.asking.busy = false;
                m.finds.forget();
                m.say(format!("{title} is on the list."), tx);
                m.go_from(&from, Route::Title(asked.id), tx);
            },
            |m| m.asking.busy = false,
        );
    }
}

/// How tall what stands below a poster is, so that rows line up.
const UNDER: f32 = 68.0;

/// What else goes by those words and is not in the library, for whoever has more of their own on screen than fits: it would
/// only come after the last of them.
pub fn also(m: &Model, l: &Look) -> Option<El> {
    let shown = &m.titles.value.as_ref()?.titles;
    let others: Vec<&Found> = m.finds.value.iter().flat_map(|f| &f.found).filter(|f| f.id.is_none()).collect();
    if m.shelf.words.trim().is_empty() || shown.is_empty() || others.is_empty() {
        return None;
    }
    let mut names: Vec<String> = others.iter().take(3).map(|f| f.title.clone()).collect();
    if others.len() > names.len() {
        names.push(format!("{} more", words::thousands((others.len() - names.len()) as i64)));
    }
    let (are, show, words) = if others.len() == 1 { ("is", "it", "Hide it") } else { ("are", "them", "Hide them") };
    let first = m.hand.is_open(FIRST);
    let words = if first { words.to_owned() } else { format!("Show {show}") };
    Some(
        row()
            .key("also")
            .w_full()
            .max_w(720.0)
            .gap(16.0)
            .items_center()
            .child(l.soft(format!("{} {are} not in your library.", words::listed(&names))).grow(1.0).shrink())
            .child(Button::new("show", words, Loud::Soft).small().go(l, |m: &mut Model| m.hand.turn(FIRST))),
    )
}
/// Those stand before the library, because somebody wants to see them.
pub const FIRST: &str = "beyond-first";

/// Below the library: everything else there is by those words.
pub fn beyond(m: &Model, l: &Look, columns: usize, w: f32, gap: f32) -> Option<El> {
    let words = m.shelf.words.trim();
    if words.chars().count() < 2 {
        return None;
    }
    let mut out = col().key("beyond").w_full().gap(18.0);
    let head = |words: &str| l.heading(words.to_owned());
    let Some(finds) = &m.finds.value else {
        return Some(match &m.finds.failed {
            Some(why) => out.child(head("Everything there is")).child(notice(l, "find-failed", None, &why.said())),
            None => out.child(head("Everything there is")).child(looking(l)),
        });
    };
    out = out.child(head("Everything there is"));
    if let Some(snag) = &finds.snag {
        // Where it can be mended, when it is something of the owner's.
        out = out.child(match super::settings::whose_snag(m, snag) {
            Some((title, to)) => leads(l, "find-snag", &title, &snag.said, to),
            None => notice(l, "find-snag", None, &snag.said),
        });
    }
    // What we have is above already.
    let shown: Vec<&Found> =
        finds.found.iter().filter(|f| !m.titles.value.iter().flat_map(|t| &t.titles).any(|t| Some(t.title.id) == f.id)).collect();
    if shown.is_empty() && !finds.looking {
        if finds.snag.is_none() {
            let more = if finds.found.is_empty() { "Check the spelling, or try fewer words." } else { "You have it already." };
            let nothing = if m.titles.value.as_ref().is_some_and(|t| t.total > 0) { "Nothing else" } else { "Nothing" };
            out = out.child(empty(l, &format!("{nothing} is called \u{201c}{words}\u{201d}"), more));
        }
        return Some(out);
    }
    let mut grid = col().key("found").role("list").label("Everything there is").w_full().gap(gap);
    for line in shown.chunks(columns.max(1)) {
        grid = grid.child(row().w_full().gap(gap).items_start().children(line.iter().map(|f| tile(m, l, f, w)).collect::<Vec<_>>()));
    }
    out = out.child(grid);
    if finds.looking { Some(out.child(looking(l))) } else { Some(out) }
}

fn looking(l: &Look) -> El {
    row()
        .key("looking")
        .role("status")
        .h(40.0)
        .gap(12.0)
        .items_center()
        .child(dots(l.c.soft))
        .child(l.soft("Looking through everything there is").shrink())
}

/// Where a found one leads: to its page when we have it, else to what it is and how to ask.
fn leads_to(f: &Found) -> Route {
    f.id.map_or_else(|| Route::Found(f.kind, f.key()), Route::Title)
}

fn state_of(f: &Found) -> &'static str {
    match f.status {
        Some(Status::Here) => "In your library",
        Some(other) => words::status(other),
        None => "Not in your library",
    }
}

fn tile(m: &Model, l: &Look, f: &Found, w: f32) -> El {
    let title = f.as_title();
    let to = leads_to(f);
    let second = [f.year.map(|y| y.to_string()), Some(if f.kind == Kind::Film { "Film".to_owned() } else { "Show".to_owned() })];
    let second = second.into_iter().flatten().collect::<Vec<_>>().join(", ");
    let mut line = row().w_full().gap(5.0).items_center();
    if f.id.is_some() {
        line = line.child(sign(if f.status == Some(Status::Here) { &icons::CHECK } else { &icons::CLOCK }, 14.0, l.c.soft));
    }
    let said = if f.id.is_some() { state_of(f).to_owned() } else { second.clone() };
    let key = if f.id.is_some() { title.id.to_string() } else { format!("find-{}", f.key()) };
    col().key(key).w(w).min_h(w * 1.5 + UNDER).role("listitem").child(
        col()
            .key("open")
            .role("link")
            .label(format!("{}, {second}. {}", f.title, state_of(f)))
            .w(w)
            .gap(8.0)
            .radius(10.0)
            .focusable(true)
            .press_scale(0.98)
            .motion(motion::TOUCH)
            .on_press(move |m: &mut Model, tx: &mut Tx| m.go(to.clone(), tx))
            .child(poster(&m.posters, l, &title, w, w * 1.5, if l.wide { 10.0 } else { 8.0 }))
            .child(
                col()
                    .w_full()
                    .child(text(f.title.clone()).font(type_::SMALL_STRONG).color(l.c.ink).wrap_anywhere().max_lines(2))
                    .child(line.child(text(said).font(type_::SMALL).color(l.c.soft).truncate().grow(1.0))),
            ),
    )
}

/// One we do not have: what it is, and one clear way to ask.
pub fn found(m: &Model, l: &Look, now: i64) -> El {
    let Some(whole) = &m.found.value else {
        return scroller(
            l,
            col()
                .w_full()
                .px(l.margin())
                .pt(if l.wide { 28.0 } else { 4.0 })
                .gap(20.0)
                .child(back(l))
                .child(missing(l, m.found.failed.as_ref())),
        );
    };
    let f = &whole.found;
    let mut title = f.as_title();
    if title.poster.is_none() {
        // The list they came from may have had a picture of it already.
        let seen = m.finds.value.iter().flat_map(|all| &all.found).find(|it| it.kind == f.kind && it.key() == f.key());
        title.poster = seen.and_then(|it| it.poster.clone());
    }
    let episodes: u32 = whole.seasons.iter().filter(|s| s.number > 0).map(|s| s.units).sum();
    let mut facts: Vec<String> = f.year.iter().map(u32::to_string).collect();
    facts.push(if f.kind == Kind::Show { "Show".into() } else { "Film".into() });
    let long = (whole.minutes > 0).then(|| words::length(whole.minutes));
    let seasons = whole.seasons.iter().filter(|s| s.number > 0).count();
    if seasons > 0 {
        let of = long.map_or_else(String::new, |long| format!(" of {long}"));
        facts.push(format!("{}, {}{of}", words::count(seasons as i64, "season"), words::count(i64::from(episodes), "episode")));
    } else {
        facts.extend(long);
    }
    let lead = col().w_full().gap(10.0).child(l.voice(f.title.clone())).child(l.soft(facts.join(" · ")));
    // Somebody else may have asked for it meanwhile.
    let (ask, main) = match f.id {
        Some(id) => {
            let open = Button::new("main", "Open it", Loud::Main).full(!l.wide);
            (l.soft("This is on the list already."), open.go(l, move |m: &mut Model, tx: &mut Tx| m.go(Route::Title(id), tx)))
        }
        None => {
            let button = ask_button(m, l, whole);
            let main = match no_room(m, l, whole) {
                Some(full) => col().w_full().max_w(TEXT).gap(12.0).child(full).child(row().w_full().child(button)),
                None => button,
            };
            (asking(m, l, whole, now), main)
        }
    };
    let about = l.body(f.about.clone()).max_w(TEXT);
    // Beside the poster there is room for it. On a phone it stays under the thumb, however long the page is.
    let (beside, under) = if l.wide { (Some(row().child(main)), None) } else { (None, Some(main)) };
    let page = if l.wide {
        row()
            .w_full()
            .px(l.margin())
            .pt(48.0)
            .gap(56.0)
            .items_start()
            .child(col().w(300.0).child(art(m, l, &title, 300.0)))
            .child(col().grow(1.0).flex_basis(0.0).shrink().gap(26.0).pt(6.0).child(lead).child(about).child(ask).child_if(beside))
    } else {
        col()
            .w_full()
            .px(l.margin())
            .pt(4.0)
            .gap(22.0)
            .child(back(l))
            .child(row().w_full().justify_center().child(art(m, l, &title, 148.0)))
            .child(lead)
            .child(about)
            .child(ask)
    };
    let light = glow(l, &m.posters, Some(&title), if l.wide { 640.0 } else { 540.0 }).offset(0.0, -super::page::top(l));
    let page = scroller(l, col().w_full().child(light).child(page));
    let Some(main) = under else { return page };
    let foot = row().w_full().px(l.margin()).py(10.0).child(rune::el().grow(1.0).max_w(TEXT).child(main));
    col().w_full().h_full().child(page).child(hair(l)).child(foot)
}

/// How large what they are about to ask for will be, as far as anybody can tell.
fn how_large(m: &Model, whole: &FoundWhole) -> Option<u64> {
    let choice = m.asking.quality.or_else(|| m.usual(whole.found.kind))?;
    let gb = gb_of(m.quality.value.as_ref()?, choice).filter(|_| whole.minutes > 0)?;
    let units = match m.asking.how_much.unwrap_or(HowMuch::All) {
        _ if whole.found.kind != Kind::Show => 1,
        HowMuch::New => 1,
        HowMuch::Season(n) => whole.seasons.iter().find(|s| s.number == n).map_or(0, |s| s.units),
        _ => whole.seasons.iter().filter(|s| s.number > 0).map(|s| s.units).sum(),
    };
    (units > 0).then(|| (gb * 1e9 * f64::from(whole.minutes) / 60.0 * f64::from(units)) as u64)
}
/// It does not fit. That is said right above the button that asks for it.
fn no_room(m: &Model, l: &Look, whole: &FoundWhole) -> Option<El> {
    let free = m.folder(whole.found.kind)?.free_bytes?;
    let said = format!("Its disk has {} free. Make room there, ask for less of it, or choose a smaller size.", words::space(free));
    how_large(m, whole).filter(|bytes| *bytes > free).map(|_| notice(l, "full", Some("That does not fit"), &said))
}

fn ask_button(m: &Model, l: &Look, whole: &FoundWhole) -> El {
    let words = match (whole.found.kind, m.asking.how_much.unwrap_or(HowMuch::All)) {
        (Kind::Show, HowMuch::New) => "Get new episodes".to_owned(),
        (Kind::Show, HowMuch::Season(n)) => format!("Get season {n}"),
        (Kind::Show, _) => "Get all of it".into(),
        _ => "Get this film".into(),
    };
    Button::new("main", words, Loud::Main).full(!l.wide).busy(m.asking.busy).go(l, |m: &mut Model| m.ask_for()).default_button()
}

fn asking(m: &Model, l: &Look, whole: &FoundWhole, now: i64) -> El {
    let f = &whole.found;
    let mut out = col().key("ask").w_full().max_w(TEXT).gap(20.0).pt(4.0);
    let how_much = m.asking.how_much.unwrap_or(HowMuch::All);
    let seasons: Vec<&FoundSeason> = whole.seasons.iter().filter(|s| s.number > 0).collect();
    if f.kind == Kind::Show {
        let answer = |key: String, words: String, is: HowMuch| {
            chip(l, key, words, how_much == is, move |m: &mut Model| m.asking.how_much = Some(is))
        };
        let mut answers = vec![answer("all".into(), "Everything".into(), HowMuch::All)];
        if !whole.ended {
            answers.push(answer("new".into(), "Only new episodes".into(), HowMuch::New));
        }
        if seasons.len() > 1 {
            answers.extend(
                seasons.iter().map(|s| answer(format!("season-{}", s.number), format!("Season {}", s.number), HowMuch::Season(s.number))),
            );
        }
        out = out.child(col().w_full().gap(12.0).child(l.heading("How much of it?")).child(chips("How much of it", answers)));
    }
    if let (Some(q), Some(usual)) = (&m.quality.value, m.usual(f.kind)) {
        let choice = m.asking.quality.unwrap_or(usual);
        let mut said = format!("In {}.", look_and_size(choice));
        if let Some(bytes) = how_large(m, whole) {
            let each = if f.kind == Kind::Show && how_much == HowMuch::New { " an episode" } else { "" };
            said = format!("In {}, about {}{each}.", look_and_size(choice), words::space(bytes));
        }
        let mut line = row().w_full().gap(12.0).items_center().child(l.body(said).grow(1.0).shrink());
        if !m.asking.open {
            line = line.child(
                Button::new("change", "Change", Loud::Soft)
                    .small()
                    .label("Change how good it should look")
                    .go(l, |m: &mut Model| m.asking.open = true),
            );
        }
        out = out.child(line);
        if m.asking.open {
            out = out.child(weigh(l, q, "Just for this one", choice, None, |m: &mut Model, now| m.asking.quality = Some(now)));
        }
    }
    let today = m.clock.local(now);
    let today = format!("{:04}-{:02}-{:02}", today.year, today.month, today.day);
    // Its year alone would not say that there is nothing to fetch yet.
    let later = f
        .out
        .as_ref()
        .filter(|out| **out > today)
        .map(|day| l.soft(format!("It comes out {}. arrtery gets it as soon as it is there.", words::on(day, m.clock, now))));
    out.child_if(later)
}
