//! The first day: how much of the folders is recognised, and the ones only the owner can name.

use super::questions::Sheet;
use super::shell::scroller;
use crate::api::asks::{self, Ruling};
use crate::api::types::*;
use crate::form::Maybe;
use crate::look::parts::{Button, Loud, dots, notice, poster, progress, sign, subject};
use crate::look::{Look, icons, motion, type_};
use crate::model::{Model, Route};
use crate::words;
use rune::{El, TextEdit, Transition, Tx, col, row, text};
use rune_kit::TextInput;

impl Model {
    /// The owner says what it is, or that it is none of arrtery's business. The next question comes at once, and this
    /// one comes back if the server says no.
    pub fn settle_unclear(&mut self, id: u64, is: &Ruling, tx: &mut Tx) {
        let Some(known) = &mut self.recognition.value else { return };
        let Some(it) = known.unclear.iter().find(|u| u.id == id) else { return };
        let (kind, folder) = (it.kind, it.folder.clone());
        let was = known.unclear.clone();
        let words = match is {
            Ruling::It(f) => format!("{} it is.", f.title),
            Ruling::Never => "Then arrtery leaves it alone.".into(),
            Ruling::NeverTheFolder => format!("Then arrtery leaves all of {} alone.", folder.as_deref().unwrap_or("it")),
        };
        known.unclear.retain(|u| u.id != id && !(*is == Ruling::NeverTheFolder && u.kind == kind && u.folder == folder));
        self.say(words, tx);
        self.look_up = TextEdit::default();
        self.finds.forget();
        self.tell(
            asks::recognise(id, is),
            |m, _, _| {
                // There may be more than were sent, and what is known has grown.
                m.load(asks::recognition(), |m| &mut m.recognition);
            },
            move |m| {
                if let Some(known) = &mut m.recognition.value {
                    known.unclear = was;
                }
            },
        );
    }

    /// Going through every video keeps a small machine busy, and tonight somebody may want to watch something on it.
    pub fn go_through(&mut self, on: bool, tx: &mut Tx) {
        self.say(if on { "arrtery goes through your folders." } else { "It rests until you say go on." }, tx);
        self.tell(asks::go_through(on), |m, _, _| m.load(asks::recognition(), |m| &mut m.recognition), |_| {});
    }
}

/// The front page while everything is gone through for the first time. It fills with posters as they are recognised.
pub fn first_day(m: &Model, l: &Look, known: &Recognition, trouble: Option<El>, now: i64) -> El {
    let part = known.known as f32 / known.of.max(1) as f32;
    let voice = format!("{} of {} recognised.", words::thousands(known.known as i64), words::thousands(known.of as i64));
    let mut health = m.health.value.iter().flat_map(|h| &h.connections).filter_map(|c| c.snag.as_ref());
    let above = known.snag.as_ref().is_some_and(|s| health.any(|h| h.said == s.said));
    let how_long = match (&known.snag, known.left_s) {
        // The notice at the top says why already, and leads to where it can be mended.
        (Some(_), _) if above => "It waits for that, and then goes on by itself.".into(),
        (Some(s), _) => {
            let until = s.until.map_or_else(String::new, |at| format!(" It goes on {}.", words::until(at, m.clock, now)));
            format!("{}{until}", s.said)
        }
        (None, Some(left)) => format!("{}. You can close this page.", words::capital(&words::left(left))),
        (None, None) if !known.odd.is_empty() && !known.busy => "It waits for your answer about the folders.".into(),
        (None, None) if known.busy => "This can take a while. You can close this page.".into(),
        (None, None) => "It goes on by itself.".into(),
    };
    let resting = known.snag.as_ref().is_some_and(|s| s.cause == Cause::Paused);
    let rest = (resting || known.busy).then(|| {
        Button::new("rest", if resting { "Go on" } else { "Pause" }, Loud::Soft)
            .small()
            .go(l, move |m: &mut Model, tx: &mut Tx| m.go_through(resting, tx))
    });
    let bar = if known.busy && known.snag.is_none() { progress } else { crate::look::parts::halted };
    let head = col()
        .w_full()
        .max_w(720.0)
        .gap(if l.wide { 18.0 } else { 14.0 })
        .child(l.small_strong(words::part_of_day(m.clock, now)))
        .child(l.voice(voice))
        .child(l.soft(
            "arrtery is looking at every video in your folders, to find out which film or episode it is. It moves and changes nothing.",
        ))
        .child(
            col()
                .w_full()
                .pt(6.0)
                .gap(10.0)
                .child(bar(l, "known", part, "Recognised so far"))
                .child(row().w_full().min_h(40.0).gap(12.0).items_center().child(l.small(how_long).grow(1.0).shrink()).child_if(rest)),
        );

    // A wall of posters, the newest first. They move over when another one comes.
    let gap = if l.wide { 18.0 } else { 10.0 };
    let least = if l.wide { 128.0 } else { 78.0 };
    let columns = ((l.inside() + gap) / (least + gap)).floor().max(3.0);
    let w = ((l.inside() - gap * (columns - 1.0)) / columns).floor();
    let mut wall = row().key("wall").role("list").label("Recognised last").w_full().flex_wrap().gap(gap);
    for t in &known.fresh {
        let id = t.id;
        wall = wall.child(
            col().key(id.to_string()).role("listitem").w(w).motion(motion::MOVE).transition(Transition::opacity()).child(
                rune::el()
                    .key("open")
                    .role("link")
                    .label(t.title.clone())
                    .focusable(true)
                    .radius(8.0)
                    .press_scale(0.97)
                    .on_press(move |m: &mut Model, tx: &mut Tx| m.go(Route::Title(id), tx))
                    .child(poster(&m.posters, l, t, w, w * 1.5, 8.0)),
            ),
        );
    }
    let page = col()
        .w_full()
        .px(l.margin())
        .pt(if l.wide { 56.0 } else { 28.0 })
        .gap(if l.wide { 40.0 } else { 28.0 })
        .child_if(super::choices::odd(m, l))
        .child_if(trouble)
        .child(head)
        .child_if(super::questions::way_in(m, l, &[]))
        .child(wall);
    scroller(l, page)
}

/// A folder nobody can name, as a question.
pub fn folder(m: &Model, l: &Look, it: &Unclear) -> Sheet {
    let (id, film) = (it.id, it.kind == Kind::Film);
    // What the videos are called often says it at once.
    let mut files: Vec<String> = it.files.iter().filter(|f| **f != it.name).cloned().collect();
    if !files.is_empty() && it.videos > it.files.len() as u64 {
        files.push(format!("and {} more", words::thousands((it.videos - it.files.len() as u64) as i64)));
    }
    let what = subject(
        l,
        sign(&icons::FOLDER, 28.0, l.c.soft),
        col()
            .gap(2.0)
            .child(l.strong(it.name.clone()))
            .child(l.small(format!("{}, {}", it.path, words::count(it.videos as i64, "video"))))
            .children((!files.is_empty()).then(|| {
                col()
                    .key("files")
                    .w_full()
                    .pt(6.0)
                    .gap(1.0)
                    .children(files.into_iter().map(|f| l.body(f).wrap_anywhere()).collect::<Vec<_>>())
            }))
            .child(l.body(it.said.clone()).pt(4.0)),
    );

    let gap = if l.wide { 24.0 } else { 14.0 };
    let inside = if l.wide { 720.0 } else { l.inside() };
    let tiles = |list: &[&Found], columns: usize| {
        let columns = if l.wide { 4 } else { columns };
        let w = ((inside - gap * (columns as f32 - 1.0)) / columns as f32).floor();
        let mut grid = col().role("list").label("Guesses").w_full().gap(20.0);
        for line in list.chunks(columns) {
            grid = grid.child(row().w_full().gap(gap).items_start().children(line.iter().map(|f| {
                let is = (*f).clone();
                guess(m, l, f, w, move |m: &mut Model, tx: &mut Tx| m.settle_unclear(id, &Ruling::It(is.clone()), tx))
            })));
        }
        grid
    };
    let guesses: Vec<&Found> = it.guesses.iter().collect();
    let mut page = col().w_full().gap(22.0);
    let typed = m.look_up.text.trim().chars().count() > 1;
    if !guesses.is_empty() && !typed {
        page = page.child(tiles(&guesses, if guesses.len() == 2 { 2 } else { 3 }));
    }
    page = page.child(search(m, l, if guesses.is_empty() { "Look it up" } else { "Something else? Look it up" }));
    if typed {
        page = match (&m.finds.value, &m.finds.failed) {
            (Some(finds), _) if finds.found.is_empty() && !finds.looking => {
                page.child(l.soft(format!("Nothing is called “{}”. Check the spelling, or try fewer words.", m.look_up.text.trim())))
            }
            (Some(finds), _) => {
                let (list, others): (Vec<&Found>, Vec<&Found>) = finds.found.iter().partition(|f| f.kind == it.kind);
                let list: Vec<&Found> = list.into_iter().take(12).collect();
                let page = if list.is_empty() { page } else { page.child(tiles(&list, 3)) };
                // A show among the films is known all right. It is in the wrong folder, or somebody mistyped.
                let page = page.child_if((list.is_empty() && !others.is_empty()).then(|| {
                    let (a, live) = if film { ("a show", "Shows live") } else { ("a film", "Films live") };
                    let named: Vec<String> = others.iter().take(3).map(|f| format!("\u{201c}{}\u{201d}", f.title)).collect();
                    let is = if named.len() == 1 { format!("is {a}") } else { format!("are {}s", a.trim_start_matches("a ")) };
                    l.body(format!("{} {is}. {live} in the other folder: move it there, and arrtery finds it.", words::listed(&named)))
                }));
                if finds.looking { page.child(dots(l.c.soft)) } else { page }
            }
            (None, Some(why)) => page.child(notice(l, "failed", None, &why.said())),
            (None, None) => page.child(row().role("status").label("Looking it up").h(40.0).items_center().child(dots(l.c.soft))),
        };
    }
    let never = Button::new("never", "Leave it alone", Loud::Plain)
        .small()
        .label(format!("Leave {} alone, it is none of arrtery's business", it.name))
        .go(l, move |m: &mut Model, tx: &mut Tx| m.settle_unclear(id, &Ruling::Never, tx));
    // Three hundred videos of somebody's own would be three hundred questions.
    let page = page.child_if(it.folder.as_ref().map(|folder| {
        col()
            .key("whole-folder")
            .w_full()
            .gap(10.0)
            .items_start()
            .child(l.small(format!(
                "There is more like this in \u{201c}{folder}\u{201d}. If it holds videos of your own, arrtery need not ask about any of them, now or later."
            )))
            .child(
                Button::new("never-folder", "Leave the whole folder alone", Loud::Soft)
                    .small()
                    .label(format!("Leave the whole folder alone: {folder}"))
                    .go(l, move |m: &mut Model, tx: &mut Tx| m.settle_unclear(id, &Ruling::NeverTheFolder, tx)),
            )
    }));
    Sheet { ask: if film { "Which film is this?" } else { "Which show is this?" }.into(), what, body: vec![page], never: Some(never) }
}

/// One answer, as the poster of it.
pub fn guess(m: &Model, l: &Look, f: &Found, w: f32, press: impl Fn(&mut Model, &mut Tx) + 'static) -> El {
    // What it is about helps to choose, where there is room to say it whole.
    let about = (w > 150.0).then(|| l.small(f.about.clone()));
    let title = f.as_title();
    let year = f.year.map(|y| y.to_string()).unwrap_or_default();
    col().key(format!("guess-{}", f.key())).w(w).role("listitem").child(
        col()
            .key("open")
            .role("button")
            .w(w)
            .gap(8.0)
            .radius(12.0)
            .focusable(true)
            .press_on_return()
            .press_scale(0.97)
            .motion(motion::TOUCH)
            .on_press(press)
            .child(poster(&m.posters, l, &title, w, w * 1.5, 12.0))
            .child(
                col()
                    .w_full()
                    .gap(1.0)
                    .child(text(f.title.clone()).font(type_::STRONG).color(l.c.ink).wrap_anywhere())
                    .child(l.small(year))
                    .child_if(about),
            ),
    )
}

pub fn search(m: &Model, l: &Look, words: &str) -> El {
    TextInput::new(&m.look_up)
        .label(words.to_owned())
        .placeholder(words.to_owned())
        .width(None)
        .text_style(type_::BODY)
        .leading_icon(&icons::SEARCH)
        .leading_icon_size(20.0)
        .on_edit(|m: &mut Model| &mut m.look_up)
        .on_change(|m: &mut Model, _: &mut Tx| m.typed_more())
        .build(&l.kit)
        .key("look-up")
}
