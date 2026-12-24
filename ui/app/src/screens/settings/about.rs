//! What this is, and whose work it stands on.

use super::super::page::Page;
use super::upkeep;
use crate::form::Maybe;
use crate::look::parts::{Button, Loud, hair, sign};
use crate::look::{Look, icons};
use crate::model::Model;
use rune::{El, Tx, col, icon, row};

/// Who, what for, on which terms, and where to read more. What a service wants said comes with its part, and goes first.
const THANKS: [(&str, &str, &str); 6] = [
    ("Bricolage Grotesque", "The letters, by Mathieu Triay. SIL Open Font License.", "https://github.com/ateliertriay/bricolage"),
    ("Rune", "Draws everything you see here. MIT.", "https://github.com/anomalyco/rune"),
    ("Blood", "The language the server is written in. MIT.", "https://github.com/anomalyco/blood"),
    ("SQLite", "Remembers everything. In the public domain.", "https://www.sqlite.org/"),
    ("curl", "Talks to the outside world. The curl licence.", "https://curl.se/"),
    ("Serde and wasm-bindgen", "Hold the app together. MIT and Apache 2.0.", "https://serde.rs/"),
];

pub fn view(m: &Model, l: &Look) -> Page {
    let version = m.server.value.as_ref().map_or_else(String::new, |s| s.version.clone());
    let mut list = col().w_full().role("list").label("With thanks to");
    let services = m
        .parts
        .value
        .iter()
        .flat_map(|p| &p.parts)
        .filter_map(|p| p.credit.as_ref().map(|c| (p.name.clone(), c.said.clone(), c.link.clone())));
    for (name, what, url) in services.chain(THANKS.map(|(name, what, url)| (name.into(), what.into(), url.into()))) {
        list = list.child(hair(l)).child(
            col().key(name.clone()).w_full().role("listitem").child(
                row()
                    .key("open")
                    .role("link")
                    .label(format!("{name}. {what}"))
                    .w_full()
                    .gap(14.0)
                    .py(14.0)
                    .items_center()
                    .radius(10.0)
                    .hover_fill(l.c.line.alpha(0.6))
                    .focusable(true)
                    .on_press(move |_: &mut Model, tx: &mut Tx| {
                        let _ = tx.open_url(&url);
                    })
                    .child(
                        col().grow(1.0).shrink().gap(if name == "TMDB" { 8.0 } else { 2.0 }).child(called(l, &name)).child(l.small(what)),
                    )
                    .child(sign(&icons::AWAY, 18.0, l.c.soft)),
            ),
        );
    }
    Page {
        key: "about".into(),
        ask: format!("arrtery {version}"),
        why: "It keeps a household’s films and shows present, playable and subtitled. It is free, and so is its source: MIT.".into(),
        body: col().w_full().gap(44.0).child(upkeep::updates(m, l)).child_if(upkeep::build(m, l)).child(
            col().w_full().gap(16.0).child(l.heading("With thanks to")).child(list.child(hair(l))).child(row().w_full().child(
                Button::new("licences", "Every licence, word for word", Loud::Plain).small().go(l, |m: &mut Model, tx: &mut Tx| {
                    let _ = tx.open_url(&m.api.address_of("licences.txt"));
                }),
            )),
        ),
        main: None,
        skip: None,
    }
}

/// TMDB asks for its logo, unchanged. Everybody else is happy with a name.
fn called(l: &Look, name: &str) -> El {
    if name != "TMDB" {
        return l.strong(name.to_owned());
    }
    const W: f32 = 124.0;
    const H: f32 = 18.0;
    // An icon is a square with the drawing across its middle.
    rune::el().w(W).h(H).clip_rounded(0.0).a11y_hidden().child(icon(&icons::TMDB, W).absolute(0.0, (H - W) / 2.0))
}
