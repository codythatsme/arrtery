use super::shell::{TOP, tell_the_bar};
use crate::api::asks::View;
use crate::api::types::*;
use crate::form::Maybe;
use crate::look::parts::{chip, chips, empty, leads, notice, poster, sign};
use crate::look::{Look, icons, type_};
use crate::model::{Model, Route};
use crate::words;
use rune::{El, ScrollSpec, Tx, col, row, text};
use rune_kit::TextInput;
use std::borrow::Cow;

pub fn view(m: &Model, l: &Look) -> El {
    let gap = if l.wide { 24.0 } else { 12.0 };
    let inside = l.inside();
    let least = if l.wide {
        168.0
    } else if l.width > 600.0 {
        140.0
    } else {
        104.0
    };
    let columns = ((inside + gap) / (least + gap)).floor().max(2.0);
    let w = ((inside - gap * (columns - 1.0)) / columns).floor();
    let words_h = 68.0;

    let count = m.titles.value.as_ref().filter(|t| t.total > 0).map(|t| {
        let thing = match m.shelf.kind {
            Some(Kind::Film) => "film",
            Some(Kind::Show) => "show",
            _ => "title",
        };
        let named = m.shelf.words.trim();
        let some = words::count(t.total as i64, thing);
        if named.is_empty() && m.shelf.view == View::Missing {
            format!("{some} {} not all here yet.", if t.total == 1 { "is" } else { "are" })
        } else if named.is_empty() {
            // What was only asked for is no part of anybody's collection yet.
            let here = format!("{} {} in your library.", words::count(t.here as i64, thing), if t.here == 1 { "is" } else { "are" });
            match t.total - t.here.min(t.total) {
                0 => here,
                1 => format!("{here} One more was asked for."),
                more => format!("{here} {} more were asked for.", words::thousands(more as i64)),
            }
        } else {
            format!("{some} {} \u{201c}{named}\u{201d}.", if t.total == 1 { "matches" } else { "match" })
        }
    });
    let nothing = m.titles.value.as_ref().is_some_and(|t| t.total == 0);
    let named = m.shelf.words.trim();
    let unknown = m.titles.value.as_ref().map_or(0, |t| t.unknown);
    // One folder that waits for a word says nothing about other words. Only while the first look goes on may anything be there.
    let beginning = m.recognition.value.as_ref().is_some_and(|r| r.first);
    let may_be_it = unknown > 0 && (beginning || m.titles.value.as_ref().is_some_and(|t| !t.unnamed.is_empty()));
    let voice = count.unwrap_or_else(|| match (nothing, named.is_empty()) {
        (true, true) if m.shelf.view == View::Missing => "Nothing is missing.".into(),
        (true, true) => "Your library is empty.".into(),
        // Something may well lie there and not have a name yet. Nobody should fetch it twice for that.
        (true, false) if may_be_it => format!(
            "arrtery does not know all your {} yet.",
            match m.shelf.kind {
                Some(Kind::Film) => "films",
                Some(Kind::Show) => "shows",
                _ => "films and shows",
            }
        ),
        (true, false) => format!("\u{201c}{named}\u{201d} is not in your library."),
        _ => "Your library".into(),
    });
    let mut search = TextInput::new(&m.search)
        .label("Search for a film or show")
        .placeholder("Search")
        .width(None)
        .text_style(type_::BODY)
        .height(44.0)
        .leading_icon(&icons::SEARCH)
        .leading_icon_size(20.0)
        .on_edit(|m: &mut Model| &mut m.search)
        .on_change(|m: &mut Model, _: &mut Tx| {
            m.look_for();
        });
    if !m.search.text.is_empty() {
        let clear = |m: &mut Model| {
            m.search = rune::TextEdit::default();
            m.look_for();
        };
        search = search.trailing(
            rune::el()
                .key("clear")
                .role("button")
                .label("Clear the search")
                .size(36.0, 36.0)
                .radius(18.0)
                .center()
                .focusable(true)
                .press_on_return()
                .hover_fill(l.c.line.alpha(0.6))
                .on_press(clear)
                .child(sign(&icons::CLOSE, 20.0, l.c.ink)),
        );
    }
    let search = search.build(&l.kit);
    let kinds = chips(
        "Which kind",
        [("All", None), ("Films", Some(Kind::Film)), ("Shows", Some(Kind::Show))]
            .map(|(words, kind)| chip(l, words, words, m.shelf.kind == kind, move |m: &mut Model| m.shelve(kind))),
    );
    // Whoever has nothing yet has nothing to sort either.
    let sorts = (!nothing || m.shelf.view != View::Name).then(|| {
        chips(
            "Which first",
            [("By name", View::Name), ("Newest here", View::Newest), ("By year", View::Year), ("Still missing", View::Missing)]
                .map(|(words, view)| chip(l, words, words, m.shelf.view == view, move |m: &mut Model| m.sort_by(view))),
        )
    });
    let head = if l.wide {
        col()
            .w_full()
            .gap(22.0)
            .child(l.voice(voice))
            .child(row().w_full().items_center().gap(24.0).child(col().w(320.0).child(search)).child(kinds.w_fit()))
            .child_if(sorts)
    } else {
        col().w_full().gap(16.0).child(l.voice(voice)).child(search).child(kinds).child_if(sorts)
    };

    let mut page = col().w_full().px(l.margin()).pt(if l.wide { TOP + 40.0 } else { l.safe[0] + 28.0 }).pb(48.0).gap(28.0).child(head);
    // Where there are more of our own than two lines, what else there is would come too late.
    let many = m.titles.value.as_ref().is_some_and(|t| t.next.is_some() || t.titles.len() > 2 * columns as usize);
    let first = many && m.hand.is_open(super::asking::FIRST);
    if many {
        page = page.child_if(super::asking::also(m, l));
    }
    if first {
        page = page.child_if(super::asking::beyond(m, l, columns as usize, w, gap));
    }
    match &m.titles.value {
        Some(t) if t.titles.is_empty() => {
            if named.is_empty() && m.shelf.view == View::Name {
                page = page.child(empty(
                    l,
                    "Search for something to begin",
                    "What you ask for, and what is already in your folders, shows up here.",
                ));
            }
        }
        Some(t) => {
            page = page.child(col().key("grid").w_full().role("list").label("Titles").gap(gap).virtual_grid(
                t.titles.len(),
                (w, w * 1.5 + words_h),
                |m: &Model, i| {
                    Cow::Owned(
                        m.titles
                            .value
                            .as_ref()
                            .and_then(|t| t.titles.get(i))
                            .map_or_else(|| format!("gone-{i}"), |c| c.title.id.to_string()),
                    )
                },
                {
                    let l = l.clone();
                    move |m: &Model, i| m.titles.value.as_ref().and_then(|t| t.titles.get(i)).map_or_else(col, |c| card(m, &l, c, w))
                },
            ));
        }
        None => {
            if let Some(why) = &m.titles.failed {
                page = page.child(notice(l, "failed", None, &why.said()));
            }
        }
    }
    if may_be_it && !named.is_empty() {
        page = page.child_if(unnamed(m, l));
    }
    // Only when all of the library that matches is on screen: else nobody would ever see the end of it.
    if !first && m.titles.value.as_ref().is_some_and(|t| t.next.is_none()) {
        page = page.child_if(super::asking::beyond(m, l, columns as usize, w, gap));
    }
    tell_the_bar(col().key("scroll").w_full().grow(1.0).min_h(0.0).scroll(ScrollSpec::default()))
        .on_far_from_bottom(900.0, |m: &mut Model, far| {
            if !far {
                m.more_titles();
            }
        })
        .child(page)
}

/// What lies in the folders under these words, and has no name yet: where that can be mended, or how far it is.
fn unnamed(m: &Model, l: &Look) -> Option<El> {
    let titles = m.titles.value.as_ref()?;
    let to = super::settings::why_unnamed(m, m.shelf.kind);
    let there: Vec<String> = titles.unnamed.iter().map(|n| format!("\u{201c}{n}\u{201d}")).collect();
    let title = match there.as_slice() {
        [] if titles.total > 0 => return None,
        [] => format!(
            "{} in your folders {} no name yet",
            words::count(titles.unknown as i64, "video"),
            if titles.unknown == 1 { "has" } else { "have" }
        ),
        some => format!("{} {} in your folders", words::listed(some), if some.len() == 1 { "is" } else { "are" }),
    };
    let said = match &to {
        Some((_, why)) => why.clone(),
        None if m.recognition.value.as_ref().is_some_and(|r| r.first) => {
            "arrtery has not found out yet what that is. The front page says how far it is.".into()
        }
        None => "arrtery cannot tell what that is. Only you can.".into(),
    };
    Some(leads(l, "unnamed", &title, &said, to.map_or(Route::Home, |(route, _)| route)))
}

fn card(m: &Model, l: &Look, c: &Card, w: f32) -> El {
    let id = c.title.id;
    let here = c.status == Status::Here;
    let moving = matches!(c.status, Status::Fetching | Status::Filing);
    let art = poster(&m.posters, l, &c.title, w, w * 1.5, if l.wide { 10.0 } else { 8.0 });
    // What is not here yet stands back a little.
    let art = if here || moving { art } else { art.layer_opacity(0.45) };
    // Two films may have one name, and then the year is what tells them apart.
    let twin = |t: &TitleRef| t.id != id && t.title.eq_ignore_ascii_case(&c.title.title);
    let twins = m.titles.value.as_ref().is_some_and(|t| t.titles.iter().any(|x| twin(&x.title)));
    let name = if twins { words::with_year(&c.title) } else { c.title.title.clone() };
    let mut words_of = col().w_full().child(text(name).font(type_::SMALL_STRONG).color(l.c.ink).wrap_anywhere().max_lines(2));
    // Ready is what a library is for, so it goes without saying. Everything else says so.
    if !here {
        let mut line = row().w_full().gap(6.0).items_center();
        if moving {
            line = line.child(crate::look::parts::beat(l));
        }
        let (words, colour) = if c.status == Status::Suspect { ("Out of sight", l.c.amber) } else { (words::status(c.status), l.c.soft) };
        words_of = words_of.child(line.child(text(words).font(type_::SMALL).color(colour).truncate().grow(1.0)));
    }
    col().w(w).role("listitem").child(
        col()
            .key("open")
            .role("link")
            .description(c.said.clone().unwrap_or_default())
            .w(w)
            .gap(8.0)
            .radius(10.0)
            .focusable(true)
            .press_scale(0.98)
            .motion(crate::look::motion::TOUCH)
            .on_press(move |m: &mut Model, tx: &mut Tx| m.go(Route::Title(id), tx))
            .child(art)
            .child(words_of),
    )
}
