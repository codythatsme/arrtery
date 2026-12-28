use super::shell::{TOP, tell_the_bar};
use crate::api::asks::View;
use crate::api::types::*;
use crate::form::Maybe;
use crate::model::{Corner, Model, Route};
use crate::theme::parts::{Button, Loud, chip, chips, leads, notice, poster, sign};
use crate::theme::{Theme, icons, type_};
use crate::words;
use rune::{El, ScrollSpec, Tx, col, row, text};
use rune_kit::TextInput;
use std::borrow::Cow;

pub fn view(m: &Model, l: &Theme) -> El {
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

    let named = m.shelf.words.trim();
    let missing = named.is_empty() && m.shelf.view == View::Missing;
    let count = m.titles.value.as_ref().filter(|t| t.total > 0).map(|t| {
        let thing = match m.shelf.kind {
            Some(Kind::Film) => "film",
            Some(Kind::Show) => "show",
            _ => "title",
        };
        match (named.is_empty(), missing) {
            (false, _) => format!("{} in your library", words::thousands(t.total as i64)),
            (true, true) => format!("{} missing", words::count(t.total as i64, thing)),
            // What was only asked for is no part of anybody's collection yet.
            (true, false) if t.here == 0 => format!("No {thing}s"),
            (true, false) => words::count(t.here as i64, thing),
        }
    });
    let to_come = m.titles.value.as_ref().filter(|_| named.is_empty() && !missing).map_or(0, |t| t.total - t.here.min(t.total));
    let to_come = (to_come > 0).then(|| l.soft(format!("{} missing", words::thousands(to_come as i64))));
    let nothing = m.titles.value.as_ref().is_some_and(|t| t.total == 0);
    let unknown = m.titles.value.as_ref().map_or(0, |t| t.unknown);
    // One folder that waits for a word says nothing about other words. Only while the first look goes on may anything be there.
    let beginning = m.recognition.value.as_ref().is_some_and(|r| r.first);
    let may_be_it = unknown > 0 && (beginning || m.titles.value.as_ref().is_some_and(|t| !t.unnamed.is_empty()));
    let voice = count.unwrap_or_else(|| match (nothing, named.is_empty()) {
        (true, _) if m.shelf.tag.is_some() => "No matching titles".into(),
        (true, true) if missing => "Nothing missing".into(),
        (true, true) if m.shelf.kind == Some(Kind::Film) => "No films yet".into(),
        (true, true) if m.shelf.kind == Some(Kind::Show) => "No shows yet".into(),
        (true, true) => "Your library is empty.".into(),
        // Something may well lie there and not have a name yet. Nobody should fetch it twice for that.
        (true, false) if may_be_it => "Not recognised yet".into(),
        (true, false) => "Not in your library".into(),
        _ => "Library".into(),
    });
    let voice = col().key("count").w_full().gap(8.0).child(l.voice(voice)).child_if(to_come);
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
    let search = search.build(&l.kit).key(crate::theme::SEARCH);
    let kinds = chips(
        "Kind",
        [("All", None), ("Films", Some(Kind::Film)), ("Shows", Some(Kind::Show))]
            .map(|(words, kind)| chip(l, words, words, m.shelf.kind == kind, move |m: &mut Model| m.shelve(kind))),
    );
    // Whoever has nothing yet has nothing to sort either.
    let sorts = (!nothing || m.shelf.view != View::Name).then(|| {
        chips(
            "Sort",
            [("Name", View::Name), ("Newest", View::Newest), ("Year", View::Year), ("Missing", View::Missing)]
                .map(|(words, view)| chip(l, words, words, m.shelf.view == view, move |m: &mut Model| m.sort_by(view))),
        )
    });
    let mut filters = row().w_full().items_center().flex_wrap().gap(10.).child(kinds.w_fit());
    let open = m.hand.is_open("tags");
    if m.tags.value.as_ref().is_some_and(|t| !t.tags.is_empty()) || m.shelf.tag.is_some() {
        let button = Button::new("tags", "Tags", if open { Loud::Main } else { Loud::Soft })
            .small()
            .glyph(&icons::TAG)
            .go(l, |m: &mut Model| m.hand.turn("tags"))
            .expanded(open);
        filters = filters.child(button);
        if let Some(id) = m.shelf.tag {
            let name = m.tags.value.iter().flat_map(|all| &all.tags).find(|t| t.id == id).map_or("Tag", |t| t.name.as_str());
            filters = filters.child(
                Button::new("clear-tag", name, Loud::Main)
                    .small()
                    .glyph(&icons::CLOSE)
                    .label(format!("Clear tag filter. {name}"))
                    .go(l, |m: &mut Model| m.filter_tag(None))
                    .max_w_full(),
            );
        }
    }
    let picker = open.then(|| tag_picker(m, l));
    let head = if l.wide {
        col()
            .w_full()
            .gap(22.0)
            .child(voice)
            .child(
                row().w_full().items_center().gap(24.0).child(col().w(320.0).child(search)).child(filters.grow(1.).flex_basis(0.).shrink()),
            )
            .child_if(picker)
            .child_if(sorts)
    } else {
        col().w_full().gap(16.0).child(voice).child(search).child(filters).child_if(picker).child_if(sorts)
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
            if nothing && named.is_empty() && !missing && m.shelf.kind.is_none() && m.shelf.tag.is_none() {
                page = page.child(l.soft("Search for a film or show to add, or choose your media folders in Settings.").max_w(460.0));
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

fn tag_picker(m: &Model, l: &Theme) -> El {
    let mut panel = row().key("tag-list").role("group").label("Filter by tag").w_full().items_center().flex_wrap().gap(8.);
    for tag in m.tags.value.iter().flat_map(|list| &list.tags) {
        let id = tag.id;
        let on = Some(id) == m.shelf.tag;
        panel = panel.child(
            Button::new(format!("tag-{id}"), &tag.name, if on { Loud::Main } else { Loud::Soft })
                .small()
                .go(l, move |m: &mut Model| m.filter_tag((!on).then_some(id)))
                .max_w_full(),
        );
    }
    panel.child(
        Button::new("manage-tags", "Manage tags", Loud::Plain)
            .small()
            .go(l, |m: &mut Model, tx: &mut Tx| m.go(Route::Setting(Corner::Tags), tx)),
    )
}

/// What lies in the folders under these words, and has no name yet: where that can be mended, or how far it is.
fn unnamed(m: &Model, l: &Theme) -> Option<El> {
    let titles = m.titles.value.as_ref()?;
    let to = super::settings::why_unnamed(m, m.shelf.kind);
    let there: Vec<String> = titles.unnamed.iter().map(|n| format!("\u{201c}{n}\u{201d}")).collect();
    let title = match there.as_slice() {
        [] if titles.total > 0 => return None,
        [] => format!("{} not recognised", words::count(titles.unknown as i64, "video")),
        some => words::listed(some),
    };
    let said = match &to {
        Some((_, why)) => why.clone(),
        None if there.is_empty() => String::new(),
        None => "Not recognised".into(),
    };
    Some(leads(l, "unnamed", &title, &said, to.map_or(Route::Home, |(route, _)| route)))
}

fn card(m: &Model, l: &Theme, c: &Card, w: f32) -> El {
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
            line = line.child(crate::theme::parts::beat(l));
        }
        let colour = if c.status == Status::Suspect { l.c.amber } else { l.c.soft };
        words_of = words_of.child(line.child(text(words::status(c.status)).font(type_::SMALL).color(colour).truncate().grow(1.0)));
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
            .motion(crate::theme::motion::TOUCH)
            .on_press(move |m: &mut Model, tx: &mut Tx| m.go(Route::Title(id), tx))
            .child(art)
            .child(words_of),
    )
}
