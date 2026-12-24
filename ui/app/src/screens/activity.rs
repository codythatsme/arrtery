use super::shell::scroller;
use crate::api::Failure;
use crate::api::types::*;
use crate::form::Maybe;
use crate::look::parts::{calm, empty, hair, notice, poster};
use crate::look::{Look, type_};
use crate::model::{Model, Route};
use crate::words;
use rune::{El, Tx, col, row, text};

pub fn view(m: &Model, l: &Look, now: i64) -> El {
    let orders = m.orders.value.as_ref();
    let unbuilt = m.orders.failed.as_ref().is_some_and(Failure::unbuilt);
    let voice = match orders.map(|o| o.now.len()) {
        None if unbuilt => "Nothing is on its way.".into(),
        None => String::new(),
        Some(0) => "Nothing is on its way right now.".into(),
        Some(1) => "One thing is on its way.".into(),
        Some(n) => format!("{} things are on their way.", words::number(n)),
    };
    let mut left = col().grow(1.0).flex_basis(0.0).shrink().gap(44.0).child_if(super::settings::trouble(m, l));
    if orders.is_none() && unbuilt {
        left = left.child(calm(
            l,
            "unbuilt",
            "Downloading is not built yet",
            "arrtery looks after what you have. What it fetches will show up here.",
        ));
    } else if orders.is_none()
        && let Some(why) = &m.orders.failed
    {
        left = left.child(notice(l, "failed", None, &why.said()));
    }
    if let Some(o) = orders {
        if !o.now.is_empty() {
            let mut list = col().w_full().gap(22.0);
            for order in &o.now {
                list = list.child(super::home::order(m, l, order));
            }
            left = left.child(list);
        }
        if !o.next.is_empty() {
            let mut list = col().key("next").w_full().gap(18.0).child(l.heading("Still looking"));
            for n in &o.next {
                list = list.child(next(m, l, n, now));
            }
            left = left.child(list);
        }
        if o.now.is_empty() && o.next.is_empty() {
            left = left.child(empty(l, "All caught up", "When you ask for something, you can follow it here."));
        }
    }
    let news = m.news.value.as_ref().map(|n| {
        let mut list = col().key("news").w_full().gap(4.0).child(l.heading("What happened"));
        for (i, item) in n.news.iter().enumerate() {
            if i > 0 {
                list = list.child(hair(l));
            }
            list = list.child(
                col()
                    .key(format!("news-{}", item.id))
                    .w_full()
                    .py(12.0)
                    .gap(2.0)
                    .child(l.body(item.said.clone()))
                    .child(l.small(words::capital(&words::ago(item.at, m.clock, now)))),
            );
        }
        list
    });
    let page = if l.wide {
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

fn next(m: &Model, l: &Look, n: &NextUp, now: i64) -> El {
    let id = n.title.id;
    let mut said = vec![n.said.clone()];
    said.extend(n.next_try.map(|at| format!("Next look {}", words::until(at, m.clock, now))));
    let said = words::sentences(&said);
    let mut words = col().grow(1.0).shrink().gap(3.0).child(text(n.title.title.clone()).font(type_::STRONG).color(l.c.ink).truncate());
    if let Some(label) = &n.label {
        words = words.child(l.small(words::label(label)));
    }
    row()
        .key(format!("next-{}", n.unit))
        .role("link")
        .w_full()
        .gap(16.0)
        .items_center()
        .radius(10.0)
        .focusable(true)
        .on_press(move |m: &mut Model, tx: &mut Tx| m.go(Route::Title(id), tx))
        .child(poster(&m.posters, l, &n.title, 52.0, 78.0, 7.0))
        .child(words.child(l.small(said)))
}
