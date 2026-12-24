//! What suits this household, beyond look and size: languages, and words in a name.

use super::super::choices;
use super::super::page::{Page, missing};
use super::{save, saved, sure};
use crate::api::Failure;
use crate::api::asks;
use crate::api::types::*;
use crate::form::switch;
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
            &format!("Is what is in {} now all there is?", root.path),
            &format!(
                "Say yes only when you replaced the disk. arrtery then takes the {what} that are missing for gone, and gets those again that somebody asked for. If the disk is only unplugged or still starting, wait: it is noticed by itself."
            ),
            "Yes, the disk is new",
            "No, wait for it",
            move |m, _| {
                m.desk.sure = None;
                m.folder_anew(kind);
            },
        ));
    }
    let ask = Button::new("anew", format!("I replaced the disk with my {what}"), Loud::Soft).small();
    Some(row().w_full().child(ask.go(l, move |m: &mut Model| m.desk.sure = Some(this.clone()))))
}

/// Looking through the folders right now, and doing without films or without shows. One of the two has to stay.
pub fn folder_ways(m: &Model, l: &Look) -> Option<El> {
    let (tv, films) = (m.folder(Kind::Show).is_some(), m.folder(Kind::Film).is_some());
    if !tv && !films {
        return None;
    }
    let again = Button::new("again", "Look through them now", Loud::Soft).small();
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
                &format!("Stop looking after {what}?"),
                &format!("arrtery forgets the {known} in {} and gets no new {what}. The files stay where they are.", folder.path),
                &format!("Stop looking after {what}"),
                &format!("Keep looking after {what}"),
                move |m, _| {
                    m.desk.sure = None;
                    m.set_folder(kind, None);
                },
            ));
        }
        ways =
            ways.child(Button::new(this.clone(), format!("Stop looking after {what}"), Loud::Soft).small().go(l, move |m: &mut Model| {
                m.desk.sure = Some(this.clone());
            }));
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
        out.push(format!("Never {}", a.avoid.join(", ")));
    }
    if !a.prefer.is_empty() {
        out.push(format!("Rather {}", a.prefer.join(", ")));
    }
    out.extend(a.most_gb_per_hour.map(|gb| format!("At most {} GB an hour", words::plain_number(gb))));
    if a.replace_by_itself {
        out.push("Better copies replace worse ones".into());
    }
    if out.is_empty() { "Words to avoid, and a limit".into() } else { out.join(". ") }
}

fn keep(m: &mut Model, tx: &mut Tx) {
    let Some(words) = &m.desk.advanced else { return };
    let Some(new) = words.read() else {
        let said = "That is not a number. Something like 12 or 4.5 works.".to_owned();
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
                    Field::new("avoid", "Never take a copy with these words in its name", &w.avoid)
                        .help("Put a comma between them, such as: cam, upscaled")
                        .wrong(wrong("avoid"))
                        .address()
                        .build(l, |m| m.desk.advanced.as_mut().map(|w| &mut w.avoid), keep, None),
                )
                .child(
                    Field::new("prefer", "Rather take one with these", &w.prefer)
                        .help("Only between copies that are equally good.")
                        .wrong(wrong("prefer"))
                        .address()
                        .build(l, |m| m.desk.advanced.as_mut().map(|w| &mut w.prefer), keep, None),
                )
                .child(
                    Field::new("most_gb_per_hour", "The most an hour may take, in GB", &w.most)
                        .help("Leave it empty for no limit beyond the size you chose.")
                        .wrong(wrong("most_gb_per_hour"))
                        .address()
                        .build(l, |m| m.desk.advanced.as_mut().map(|w| &mut w.most), keep, None),
                )
                .child(hair(l))
                .child(switch(
                    l,
                    "replace",
                    "Replace a copy when a better one turns up",
                    "Better is only what is sharper, up to what you chose, or a repair of the same copy. Without this, arrtery asks you first.",
                    w.replace,
                    |m: &mut Model| {
                        if let Some(w) = &mut m.desk.advanced {
                            w.replace = !w.replace;
                        }
                    },
                ))
        }
    };
    let was = m.advanced.value.as_ref();
    // A number that is none counts as a change, so that Save can say so.
    let changed = m.desk.advanced.as_ref().is_some_and(|w| was.is_some_and(|was| w.read().as_ref() != Some(was)));
    Page {
        key: "advanced".into(),
        ask: "What else matters.".into(),
        why: "Most people never need this. arrtery already leaves broken and fake copies alone.".into(),
        body,
        main: Some(save(l, m, changed, keep)),
        skip: None,
    }
}

fn sound(m: &Model) -> Option<String> {
    m.desk.sound.clone().unwrap_or_else(|| m.languages.value.as_ref().and_then(|l| l.sound.clone()))
}

pub fn languages(m: &Model, l: &Look) -> Page {
    let now = sound(m);
    let mut spoken = vec![chip(l, "original", "As it was made", now.is_none(), |m: &mut Model| m.desk.sound = Some(None))];
    spoken.extend(words::LANGUAGES.iter().map(|(code, name)| {
        chip(l, format!("sound-{code}"), *name, now.as_deref() == Some(code), move |m: &mut Model| {
            m.desk.sound = Some(Some((*code).into()))
        })
    }));
    let was = m.languages.value.as_ref();
    let changed = was.is_some_and(|was| was.sound != now || was.subtitles != m.chosen_languages());
    let body = col()
        .w_full()
        .gap(36.0)
        .child(col().w_full().gap(14.0).child(l.heading("Subtitles in")).child(choices::languages(m, l)))
        .child(hair(l))
        .child(
            col()
                .w_full()
                .gap(14.0)
                .child(l.heading("Spoken in"))
                .child(l.soft("Copies that also speak this language go first."))
                .child(chips("Spoken language", spoken)),
        );
    Page {
        key: "languages".into(),
        ask: "Which languages you like.".into(),
        why: "arrtery adds subtitles to everything that does not have them yet. What is there already stays.".into(),
        body,
        main: Some(save(l, m, changed, |m, _| {
            let sound = sound(m);
            m.keep_languages(sound, saved);
        })),
        skip: None,
    }
}
