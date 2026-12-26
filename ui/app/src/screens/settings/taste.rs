//! What suits this household, beyond look and size: languages, and words in a name.

use super::super::choices;
use super::super::page::{Page, missing};
use super::{ask_first, save, saved, sure};
use crate::api::Failure;
use crate::api::asks;
use crate::api::types::*;
use crate::form::{Maybe, switch};
use crate::look::Look;
use crate::look::parts::{Button, Field, Loud, chip, chips, hair};
use crate::model::{Corner, Model, Route, to_field};
use crate::words;
use rune::{El, TextEdit, Tx, col, row};

/// A folder can be out of sight for good, because its disk was replaced. Only the owner knows.
pub fn replaced(m: &Model, l: &Look) -> Option<El> {
    let root = m.health.value.as_ref()?.roots.iter().find(|r| r.snag.is_some() && !r.there)?;
    let (kind, what) = if root.id == "tv" { (Kind::Show, "shows") } else { (Kind::Film, "films") };
    m.folder(kind)?;
    let this = format!("anew-{what}");
    if m.desk.sure.as_ref() == Some(&this) {
        return Some(sure(
            l,
            &format!("Replace the disk at {}?", root.path),
            &format!("Missing {what} count as gone, and requested ones are downloaded again"),
            "Replace",
            "Cancel",
            move |m, _| {
                m.desk.sure = None;
                m.folder_anew(kind);
            },
        ));
    }
    let ask = Button::new("anew", format!("Disk with {what} replaced"), Loud::Soft).small();
    Some(row().w_full().child(ask.go(l, move |m: &mut Model, tx: &mut Tx| ask_first(m, &this, tx))))
}

/// Looking through the folders right now, and doing without films or without shows. One of the two has to stay.
pub fn folder_ways(m: &Model, l: &Look) -> Option<El> {
    let (tv, films) = (m.folder(Kind::Show).is_some(), m.folder(Kind::Film).is_some());
    if !tv && !films {
        return None;
    }
    let again = Button::new("again", "Scan now", Loud::Soft).small();
    let mut ways = row().w_full().flex_wrap().gap(8.0).child(again.go(l, |m: &mut Model, tx: &mut Tx| m.go_through(true, tx)));
    for (kind, what) in [(Kind::Show, "shows"), (Kind::Film, "films")] {
        if !tv || !films {
            break;
        }
        let folder = m.folder(kind)?;
        let this = format!("folder-{what}");
        if m.desk.sure.as_ref() == Some(&this) {
            let known = words::count(folder.videos as i64, "video");
            return Some(sure(
                l,
                &format!("Remove the {what} folder?"),
                &format!("{} · {known} · files stay", folder.path),
                "Remove",
                "Cancel",
                move |m, _| {
                    m.desk.sure = None;
                    m.set_folder(kind, None);
                },
            ));
        }
        ways = ways.child(Button::new(this.clone(), format!("Remove {what} folder"), Loud::Soft).small().go(
            l,
            move |m: &mut Model, tx: &mut Tx| {
                ask_first(m, &this, tx);
            },
        ));
    }
    Some(ways.key("folder-ways"))
}

/// `Advanced` as somebody types it.
pub struct Words {
    avoid: TextEdit,
    prefer: TextEdit,
    most: TextEdit,
    replace: bool,
}

fn split(typed: &str) -> Vec<String> {
    typed.split(',').map(str::trim).filter(|w| !w.is_empty()).map(str::to_owned).collect()
}

impl Words {
    pub fn of(was: &Advanced) -> Words {
        Words {
            avoid: TextEdit::new(was.avoid.join(", ")),
            prefer: TextEdit::new(was.prefer.join(", ")),
            most: TextEdit::new(was.most_gb_per_hour.map(words::plain_number).unwrap_or_default()),
            replace: was.replace_by_itself,
        }
    }
    /// What it says, or nothing when the number is none.
    fn read(&self) -> Option<Advanced> {
        let most = self.most.text.trim();
        let most_gb_per_hour = if most.is_empty() { None } else { Some(words::typed_number(most)?) };
        Some(Advanced {
            avoid: split(&self.avoid.text),
            prefer: split(&self.prefer.text),
            most_gb_per_hour,
            replace_by_itself: self.replace,
        })
    }
}

/// The line in Settings about it.
pub fn in_short(a: &Advanced) -> String {
    let mut out = Vec::new();
    if !a.avoid.is_empty() {
        out.push(format!("never {}", a.avoid.join(", ")));
    }
    if !a.prefer.is_empty() {
        out.push(format!("prefer {}", a.prefer.join(", ")));
    }
    out.extend(a.most_gb_per_hour.map(|gb| format!("at most {} GB an hour", words::plain_number(gb))));
    if a.replace_by_itself {
        out.push("automatic upgrades".into());
    }
    if out.is_empty() { "None".into() } else { words::capital(&words::side_by_side(&out)) }
}

fn keep(m: &mut Model, tx: &mut Tx) {
    let Some(words) = &m.desk.advanced else { return };
    let Some(new) = words.read() else {
        let said = "Enter a number, such as 12 or 4.5".to_owned();
        m.draft.wrong = Some(Failure::No { code: "number".into(), said, field: Some("most_gb_per_hour".into()) });
        to_field("most_gb_per_hour", tx);
        return;
    };
    m.draft.busy = true;
    m.draft.wrong = None;
    m.api.send(asks::set_advanced(&new), |m, reply, tx| {
        m.draft.busy = false;
        match reply {
            Ok(new) => {
                m.advanced.value = Some(new);
                if m.route == Route::Setting(Corner::Advanced) {
                    saved(m, tx);
                }
            }
            Err(why) => m.draft.wrong = Some(why),
        }
    });
}

pub fn advanced(m: &Model, l: &Look) -> Page {
    let body = match &m.desk.advanced {
        None => missing(l, m.advanced.failed.as_ref()),
        Some(w) => {
            let wrong = |field: &str| m.draft.wrong.as_ref().filter(|w| w.field() == Some(field)).map(Failure::said);
            col()
                .w_full()
                .gap(26.0)
                .child(
                    Field::new("avoid", "Avoid copies with these words", &w.avoid)
                        .help("Separated by commas")
                        .wrong(wrong("avoid"))
                        .address()
                        .build(l, |m| m.desk.advanced.as_mut().map(|w| &mut w.avoid), keep, None),
                )
                .child(Field::new("prefer", "Prefer copies with these words", &w.prefer).wrong(wrong("prefer")).address().build(
                    l,
                    |m| m.desk.advanced.as_mut().map(|w| &mut w.prefer),
                    keep,
                    None,
                ))
                .child(
                    Field::new("most_gb_per_hour", "Maximum GB per hour", &w.most)
                        .wrong(wrong("most_gb_per_hour"))
                        .address()
                        .build(l, |m| m.desk.advanced.as_mut().map(|w| &mut w.most), keep, None),
                )
                .child(hair(l))
                .child(switch(l, "replace", "Upgrade copies without asking", "", w.replace, |m: &mut Model| {
                    if let Some(w) = &mut m.desk.advanced {
                        w.replace = !w.replace;
                    }
                }))
        }
    };
    let was = m.advanced.value.as_ref();
    // A number that is none counts as a change, so that Save can say so.
    let changed = m.desk.advanced.as_ref().is_some_and(|w| was.is_some_and(|was| w.read().as_ref() != Some(was)));
    Page {
        key: "advanced".into(),
        ask: "More rules".into(),
        why: String::new(),
        body,
        main: Some(save(l, m, changed, keep)),
        skip: None,
    }
}

fn sound(m: &Model) -> Option<String> {
    m.desk.sound.clone().unwrap_or_else(|| m.languages.value.as_ref().and_then(|l| l.sound.clone()))
}

impl Model {
    /// What the languages they are choosing would mean, once they stop choosing.
    pub(crate) fn look_out_for_languages(&mut self) {
        if !matches!(self.route, Route::Setting(Corner::Languages)) {
            return;
        }
        if self.outlook.untouched() {
            let was = self.chosen_reading();
            return self.load(asks::outlook(&was.subtitles, was.foreign), |m| &mut m.outlook);
        }
        let turn = self.outlook.begin();
        self.api.later(0.4, move |m, _| {
            if !m.outlook.is_at(turn) {
                return;
            }
            let now = m.chosen_reading();
            m.api.send(asks::outlook(&now.subtitles, now.foreign), move |m, reply, _| {
                m.look_out(&reply);
                m.outlook.land(turn, reply);
            });
        });
    }
}

/// How many files lack one of these languages, and how long it takes until they have them. Nobody should be surprised.
fn outlook(m: &Model, l: &Look) -> Option<El> {
    let now = m.chosen_reading();
    // Then nothing is looked for among what is here.
    if now.subtitles.is_empty() || now.only_new {
        return None;
    }
    let o = m.outlook.value.as_ref()?;
    let mut said = vec![match o.files {
        0 => "Nothing missing".to_owned(),
        // A second language is a second one to fetch for each video, and the first number hardly moves for it.
        n if o.texts > n => {
            format!("{} missing in {}", words::count(o.texts as i64, "subtitle file"), words::count(n as i64, "video"))
        }
        n => format!("Missing in {}", words::count(n as i64, "video")),
    }];
    if !o.said.is_empty() {
        said.push(o.said.clone());
    }
    if o.unseen > 0 {
        said.push(format!("{} not checked yet", words::count(o.unseen as i64, "video")));
    }
    let faded = if m.outlook.asking { 0.5 } else { 1.0 };
    Some(l.soft(words::side_by_side(&said)).key("outlook").live_region(rune::LiveRegion::Polite).opacity(faded))
}

/// What most people never need: whom subtitles are for, and which files get them.
fn finer(m: &Model, l: &Look) -> El {
    let now = m.chosen_reading();
    let kinds = [(Deaf::Either, "Any"), (Deaf::Rather, "Prefer"), (Deaf::Never, "Never")]
        .map(|(is, words)| chip(l, format!("{is:?}"), words, now.deaf == is, move |m: &mut Model| m.draft.deaf = Some(is)));
    let (foreign, only_new) = (now.foreign, now.only_new);
    col()
        .key("finer")
        .w_full()
        .gap(26.0)
        .child(
            col()
                .w_full()
                .gap(14.0)
                .child(l.heading("Sound descriptions"))
                .child(chips("Sound descriptions", kinds)),
        )
        .child(switch(l, "foreign", "Foreign parts, too", "", foreign, move |m: &mut Model| {
            m.draft.foreign = Some(!foreign);
            m.look_out_for_languages();
        }))
        .child(switch(l, "only_new", "New files only", "", only_new, move |m: &mut Model| {
            m.draft.only_new = Some(!only_new)
        }))
}

pub fn languages(m: &Model, l: &Look) -> Page {
    let now = sound(m);
    let mut spoken = vec![chip(l, "original", "Original", now.is_none(), |m: &mut Model| m.desk.sound = Some(None))];
    // How a country speaks a language is no language of its own to whoever names a copy.
    spoken.extend(words::LANGUAGES.iter().filter(|(code, _)| !code.contains('-')).map(|(code, name)| {
        chip(l, format!("sound-{code}"), *name, now.as_deref() == Some(code), move |m: &mut Model| {
            m.desk.sound = Some(Some((*code).into()))
        })
    }));
    let was = m.languages.value.as_ref();
    let changed = was.is_some_and(|was| *was != Languages { sound: now.clone(), ..m.chosen_reading() });
    let more = if m.hand.is_open("finer") {
        finer(m, l)
    } else {
        row().child(Button::new("more", "More", Loud::Soft).small().go(l, |m: &mut Model| m.hand.turn("finer")))
    };
    let body = col()
        .w_full()
        .gap(36.0)
        .child(
            col()
                .w_full()
                .gap(14.0)
                .child(l.heading("Subtitles"))
                .child(choices::languages(m, l).key("which"))
                .child_if(outlook(m, l).filter(|_| !changed))
                .child(row().key("more").w_full().pt(if m.hand.is_open("finer") { 22.0 } else { 4.0 }).child(more)),
        )
        .child(hair(l))
        .child(col().w_full().gap(14.0).child(l.heading("Preferred audio")).child(chips("Preferred audio", spoken)));
    Page {
        key: "languages".into(),
        ask: "Languages".into(),
        why: String::new(),
        body,
        // What it means stands where it is saved: under forty languages nobody would see it.
        main: Some(col().w_full().gap(12.0).child_if(outlook(m, l).filter(|_| changed)).child(save(l, m, changed, |m, _| {
            let sound = sound(m);
            m.keep_languages(sound, saved);
        }))),
        skip: None,
    }
}
