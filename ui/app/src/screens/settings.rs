use super::shell::scroller;
use crate::api::types::*;
use crate::look::parts::{Button, Loud, hair, sign};
use crate::look::{Look, icons, type_};
use crate::model::Model;
use crate::words;
use rune::{El, col, row, text};

pub fn view(m: &Model, l: &Look, now: i64) -> El {
    let health = m.health.value.as_ref();
    let snags = |h: &Health| {
        let of = |name: &str, snag: &Option<Snag>| snag.clone().map(|s| (name.to_owned(), s));
        let connected = h.connections.iter().filter_map(|c| of(&c.name, &c.snag)).filter(|(_, s)| words::needs_you(s.cause));
        // A folder that is away comes back by itself or not at all, so somebody has to look.
        connected.chain(h.roots.iter().filter_map(|r| of(&words::root(&r.id, &r.path), &r.snag))).count()
    };
    let waits = health.and_then(|h| h.connections.iter().find(|c| c.snag.as_ref().is_some_and(|s| !words::needs_you(s.cause))));
    let voice = match (health, health.map_or(0, snags)) {
        (None, _) => "Settings".to_owned(),
        (_, 0) => match waits.map(|c| (&c.name, c.snag.as_ref().and_then(|s| s.until))) {
            None => "Everything works.".into(),
            Some((name, Some(at))) => format!("Everything works. {name} goes on {}.", words::until(at, m.clock, now)),
            Some((name, None)) => format!("Everything works. {name} goes on by itself."),
        },
        (_, 1) => "One thing needs a look.".into(),
        (_, n) => format!("{n} things need a look."),
    };

    let mut connected = col().w_full().child(l.heading("Connected"));
    for c in health.into_iter().flat_map(|h| &h.connections) {
        let job = match c.role {
            Role::MediaServer => "Plays your library",
            Role::Source => "Where arrtery looks",
            Role::Grabber => "Downloads",
            Role::Requests => "What friends ask for",
            Role::Subtitles => "Subtitles",
            Role::Notifier => "Tells you things",
            Role::Catalogue => "Names and posters",
            Role::Other => "Something newer than this app",
        };
        connected = connected.child(line(l, &format!("connection-{}", c.id), &c.name, job, c.snag.as_ref(), m, now)).child(hair(l));
    }
    let mut folders = col().w_full().child(l.heading("Folders"));
    for r in health.into_iter().flat_map(|h| &h.roots) {
        let second = r.free_bytes.map_or_else(|| r.path.clone(), |b| format!("{}, {} free", r.path, words::space(b)));
        folders = folders
            .child(line(l, &format!("root-{}", r.id), &words::root(&r.id, &r.path), &second, r.snag.as_ref(), m, now))
            .child(hair(l));
    }
    let mut taste = col().w_full().child(l.heading("What arrtery looks for"));
    if let Some(q) = &m.quality.value {
        for (kind, c) in [("Shows", q.tv), ("Films", q.films)] {
            let gb = q
                .choices
                .iter()
                .find(|x| x.look == c.look && x.size == c.size)
                .map(|x| format!(", {}", words::an_hour(x.gb_per_hour)))
                .unwrap_or_default();
            taste = taste
                .child(line(l, kind, kind, &format!("{}, {}{gb}", words::look(c.look), words::size(c.size).to_lowercase()), None, m, now))
                .child(hair(l));
        }
    }
    if let Some(languages) = &m.languages.value {
        let names: Vec<String> = languages.subtitles.iter().map(|c| words::language(c)).collect();
        taste = taste
            .child(line(
                l,
                "subtitles",
                "Subtitles",
                &if names.is_empty() { "None".to_owned() } else { words::listed(&names) },
                None,
                m,
                now,
            ))
            .child(hair(l));
    }
    let version = m.server.value.as_ref().map(|s| format!("arrtery {}", s.version)).unwrap_or_default();
    let out = row()
        .w_full()
        .items_center()
        .justify_between()
        .gap(16.0)
        .child(l.small(version))
        .child(Button::new("sign-out", "Sign out", Loud::Soft).small().go(l, |m: &mut Model| m.sign_out()));
    let page = if l.wide {
        row()
            .w_full()
            .gap(72.0)
            .items_start()
            .child(col().grow(1.0).flex_basis(0.0).shrink().child(connected))
            .child(col().grow(1.0).flex_basis(0.0).shrink().gap(44.0).child(folders).child(taste).child(out))
    } else {
        col().w_full().gap(40.0).child(connected).child(folders).child(taste).child(out)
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

fn line(l: &Look, key: &str, name: &str, second: &str, snag: Option<&Snag>, m: &Model, now: i64) -> El {
    let mut words_of = col().grow(1.0).shrink().gap(2.0).child(text(name.to_owned()).font(type_::STRONG).color(l.c.ink).wrap_anywhere());
    words_of = match snag {
        None => words_of.child(l.small(second.to_owned())),
        Some(s) => {
            let said = words_of.child(text(s.said.clone()).font(type_::SMALL).color(l.c.ink).wrap_anywhere());
            match s.until {
                Some(at) => said.child(l.small(format!("Tries again {}", words::until(at, m.clock, now)))),
                None => said,
            }
        }
    };
    let mut row = row().key(key.to_owned()).w_full().gap(14.0).py(14.0).items_center().child(words_of);
    if let Some(s) = snag {
        row =
            row.child(if words::needs_you(s.cause) { sign(&icons::NOTICE, 22.0, l.c.amber) } else { sign(&icons::CLOCK, 22.0, l.c.soft) });
    }
    row
}
