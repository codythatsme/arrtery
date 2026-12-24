use super::shell::scroller;
use crate::api::Failure;
use crate::api::types::*;
use crate::look::parts::{Button, Loud, calm, empty, hair, notice, poster};
use crate::look::{Look, type_};
use crate::model::{Model, Route};
use crate::words;
use rune::{El, Tx, col, row, text};

pub fn view(m: &Model, l: &Look, now: i64) -> El {
    let wants = m.wants.value.as_ref().map(|w| w.wants.as_slice()).unwrap_or_default();
    let unbuilt = m.wants.failed.as_ref().is_some_and(Failure::unbuilt);
    let voice = match wants {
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
    let mut page = col().w_full().max_w(720.0).gap(if l.wide { 40.0 } else { 28.0 }).child(l.voice(voice));
    if m.wants.value.is_none() && unbuilt {
        page = page.child(calm(
            l,
            "unbuilt",
            "This part of arrtery is not built yet",
            "What friends would like to see will wait here for your yes. There is nothing you need to do.",
        ));
    } else if m.wants.value.is_none()
        && let Some(why) = &m.wants.failed
    {
        page = page.child(notice(l, "failed", None, &why.said()));
    }
    if m.wants.value.is_some() && wants.is_empty() {
        page = page.child(empty(
            l,
            "When somebody asks, it shows up here",
            "Friends ask by adding things to a watchlist that arrtery is connected to.",
        ));
    }
    let mut list = col().w_full().gap(24.0);
    for (i, w) in wants.iter().enumerate() {
        if i > 0 {
            list = list.child(hair(l));
        }
        list = list.child(large(m, l, w, now));
    }
    scroller(l, col().w_full().px(l.margin()).pt(if l.wide { 56.0 } else { 28.0 }).child(page.child(list)))
}

fn buttons(l: &Look, w: &Want) -> El {
    let id = w.id;
    row()
        .gap(8.0)
        .child(
            Button::new("yes", "Yes", Loud::Main)
                .small()
                .label(format!("Yes to {}", w.title.title))
                .go(l, move |m: &mut Model, tx: &mut Tx| m.answer(id, true, tx)),
        )
        .child(
            Button::new("no", "No", Loud::Soft)
                .small()
                .label(format!("No to {}", w.title.title))
                .go(l, move |m: &mut Model, tx: &mut Tx| m.answer(id, false, tx)),
        )
}

/// A want in passing, on the front page.
pub fn want(m: &Model, l: &Look, w: &Want) -> El {
    let mut facts = vec![if w.title.kind == Kind::Film { "Film".to_owned() } else { "Show".to_owned() }];
    facts.extend(w.about_bytes.map(|b| format!("about {}", words::space(b))));
    row().key(format!("want-{}", w.id)).w_full().gap(16.0).items_center().child(poster(&m.posters, l, &w.title, 76.0, 114.0, 8.0)).child(
        col()
            .grow(1.0)
            .shrink()
            .gap(2.0)
            .child(l.small(format!("{} would like", w.who.name)))
            .child(text(w.title.title.clone()).font(type_::STRONG).color(l.c.ink).wrap_anywhere())
            .child(l.small(facts.join(", ")))
            .child(rune::el().h(8.0))
            .child(buttons(l, w)),
    )
}

fn large(m: &Model, l: &Look, w: &Want, now: i64) -> El {
    let id = w.title.id;
    let width = if l.wide { 132.0 } else { 104.0 };
    let art = rune::el()
        .key("open")
        .role("link")
        .label(format!("Open {}", w.title.title))
        .focusable(true)
        .radius(10.0)
        .press_scale(0.98)
        .on_press(move |m: &mut Model, tx: &mut Tx| m.go(Route::Title(id), tx))
        .child(poster(&m.posters, l, &w.title, width, width * 1.5, 10.0));
    let mut facts = vec![if w.title.kind == Kind::Film { "Film".to_owned() } else { "Show".to_owned() }];
    facts.extend(w.title.year.map(|y| y.to_string()));
    facts.extend(w.about_bytes.map(|b| format!("about {}", words::space(b))));
    row().key(format!("want-{}", w.id)).w_full().gap(if l.wide { 26.0 } else { 18.0 }).items_start().child(art).child(
        col()
            .grow(1.0)
            .shrink()
            .gap(6.0)
            .child(l.small(format!("{} asked {}", w.who.name, words::ago(w.at, m.clock, now))))
            .child(l.heading(w.title.title.clone()))
            .child(l.small(facts.join(" · ")))
            .child(text(w.about.clone()).font(type_::BODY).color(l.c.soft).wrap_anywhere().max_lines(if l.wide { 3 } else { 4 }))
            .child(rune::el().h(6.0))
            .child(buttons(l, w)),
    )
}
