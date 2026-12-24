//! What keeps arrtery itself in good order: a backup each day, and whether there is a newer version.

use super::super::page::{Page, missing};
use super::{save, saved};
use crate::api::Failure;
use crate::api::asks;
use crate::api::types::*;
use crate::form::{Maybe, switch};
use crate::look::Look;
use crate::look::parts::{Button, Field, Loud, hair, notice};
use crate::model::{Corner, Model, Route, to_field};
use crate::words;
use rune::{El, TextEdit, Tx, col, row};

/// Where backups go and how many stay, as somebody types it.
pub struct Plan {
    folder: TextEdit,
    keep: TextEdit,
}

impl Plan {
    pub fn of(was: &Backups) -> Plan {
        Plan {
            folder: TextEdit::new(if was.named { was.folder.clone() } else { String::new() }),
            keep: TextEdit::new(was.keep.to_string()),
        }
    }
    fn folder(&self) -> Option<&str> {
        Some(self.folder.text.trim()).filter(|f| !f.is_empty())
    }
    fn changed(&self, was: &Backups) -> bool {
        self.folder() != was.named.then_some(was.folder.as_str()) || self.keep.text.trim() != was.keep.to_string()
    }
}

/// The line in Settings that leads there.
pub fn in_short(health: &BackupHealth, m: &Model, now: i64) -> String {
    match health.last {
        Some(at) => format!("One a day. The last: {}", words::ago(at, m.clock, now)),
        None => "One a day".into(),
    }
}

fn keep(m: &mut Model, tx: &mut Tx) {
    let Some(plan) = &m.desk.backups else { return };
    let Some(days) = plan.keep.text.trim().parse::<u64>().ok().filter(|n| (1..=365).contains(n)) else {
        let said = "A number of days between 1 and 365.".to_owned();
        m.draft.wrong = Some(Failure::No { code: "number".into(), said, field: Some("keep".into()) });
        to_field("keep", tx);
        return;
    };
    m.draft.busy = true;
    m.draft.wrong = None;
    m.api.send(asks::plan_backups(plan.folder(), days), |m, reply, tx| {
        m.draft.busy = false;
        match reply {
            Ok(new) => {
                m.desk.backups = Some(Plan::of(&new));
                m.backups.value = Some(new);
                if m.route == Route::Setting(Corner::Backups) {
                    saved(m, tx);
                }
            }
            Err(why) => {
                if let Some(field) = why.field() {
                    to_field(field, tx);
                }
                m.draft.wrong = Some(why);
            }
        }
    });
}

fn make_one(m: &mut Model, _: &mut Tx) {
    if m.desk.copying {
        return;
    }
    m.desk.copying = true;
    m.draft.wrong = None;
    m.api.send(asks::back_up_now(), |m, reply, tx| {
        m.desk.copying = false;
        match reply {
            Ok(new) => {
                m.backups.value = Some(new);
                m.say("There is a new backup.", tx);
            }
            Err(why) => m.draft.wrong = Some(why),
        }
    });
}

/// So many are shown. The rest is in the folder, for whoever wants to count.
const SHOWN: usize = 3;

pub fn backups(m: &Model, l: &Look, now: i64) -> Page {
    let body = match (&m.backups.value, &m.desk.backups) {
        (Some(all), Some(plan)) => {
            let wrong = |field: &str| m.draft.wrong.as_ref().filter(|w| w.field() == Some(field)).map(Failure::said);
            let own = if all.named { "arrtery's own folder" } else { all.folder.as_str() };
            col()
                .w_full()
                .gap(28.0)
                .child_if(all.snag.as_ref().map(|s| notice(l, "snag", Some("There is no new backup"), &s.said)))
                .child(there(m, l, all, now))
                .child(hair(l))
                .child(
                    Field::new("folder", "Where they go", &plan.folder)
                        .placeholder(own)
                        .help("Leave it empty for arrtery's own folder. One on another disk is better: when a disk breaks, everything on it is gone. Each backup has your keys and passwords in it, so take a folder that only you can read.")
                        .wrong(wrong("folder"))
                        .address()
                        .build(l, |m| m.desk.backups.as_mut().map(|p| &mut p.folder), keep, None),
                )
                .child(
                    Field::new("keep", "How many days they stay", &plan.keep)
                        .help("Older ones are deleted. What you make yourself stays.")
                        .wrong(wrong("keep"))
                        .address()
                        .build(l, |m| m.desk.backups.as_mut().map(|p| &mut p.keep), keep, None),
                )
                .child(l.small("To put one back, somebody has to be at the machine arrtery runs on: arrtery restore, and the name of the file."))
        }
        _ => missing(l, m.backups.failed.as_ref()),
    };
    let changed = m.desk.backups.as_ref().is_some_and(|p| m.backups.value.as_ref().is_some_and(|was| p.changed(was)));
    Page {
        key: "backups".into(),
        ask: "A copy every day.".into(),
        why: "Should this machine break, one file brings back everything arrtery knows: what you asked for, who watched what, and how it is all connected. Your films and shows are not in it.".into(),
        body,
        main: Some(save(l, m, changed, keep)),
        skip: None,
    }
}

/// The last few, and a way to one more.
fn there(m: &Model, l: &Look, all: &Backups, now: i64) -> El {
    let mut list = col().key("there").w_full().gap(6.0).child(l.heading("What there is"));
    for b in all.backups.iter().take(SHOWN) {
        let when = words::capital(&words::ago(b.at, m.clock, now));
        list = list.child(col().key(b.name.clone()).w_full().py(4.0).gap(1.0).child(l.strong(when)).child(l.small(format!(
            "{}, {}",
            b.name,
            words::space(b.bytes)
        ))));
    }
    match all.backups.len().saturating_sub(SHOWN) {
        0 => {}
        1 => list = list.child(l.small("And an older one.")),
        n => list = list.child(l.small(format!("And {} older ones.", words::number(n)))),
    }
    if all.backups.is_empty() {
        list = list.child(l.soft("None yet. The first one is made by itself in a moment."));
    }
    list.child(row().w_full().pt(8.0).child(Button::new("now", "Make one now", Loud::Soft).small().busy(m.desk.copying).go(l, make_one)))
}

// ---- newer versions

fn hear_of_them(m: &mut Model) {
    let Some(was) = m.updates.value.clone() else { return };
    let tell = !was.tell;
    m.updates.value = Some(Updates { tell, newest: None, snag: None, ..was.clone() });
    m.tell(asks::tell_of_updates(tell), |m, new, _| m.updates.value = Some(new), move |m| m.updates.value = Some(was));
}

/// On the page about arrtery: that there is a newer one, and whether to look.
pub fn updates(m: &Model, l: &Look) -> El {
    let Some(u) = &m.updates.value else { return missing(l, m.updates.failed.as_ref()) };
    let newer = u.newest.as_ref().map(|n| {
        let link = n.link.clone();
        col().key("newer").w_full().gap(8.0).child(l.heading(format!("arrtery {} is out", n.version))).child(l.soft(u.how.clone())).child(
            row().w_full().pt(4.0).child(Button::new("news", "What is new", Loud::Soft).small().go(
                l,
                move |_: &mut Model, tx: &mut Tx| {
                    let _ = tx.open_url(&link);
                },
            )),
        )
    });
    let help = "arrtery then asks GitHub once a day. GitHub sees that somebody at your address runs arrtery, and nothing else. Nothing is installed by itself.";
    col()
        .key("updates")
        .w_full()
        .gap(20.0)
        .child_if(newer)
        .child(switch(l, "tell", "Tell me when there is a newer version", help, u.tell, hear_of_them))
        .child_if(u.snag.as_ref().map(|s| l.small(s.said.clone())))
}

/// Which arrtery this is exactly, for somebody who reports that something is wrong.
pub fn build(m: &Model, l: &Look) -> Option<El> {
    let state = m.server.value.as_ref()?;
    let b = state.build.as_ref()?;
    let from = b.commit.as_ref().map_or_else(|| "built by hand".to_owned(), |c| format!("made from {}", c.get(..12).unwrap_or(c)));
    let said = format!("arrtery {}, {from}. {}. {}.", state.version, b.system, b.parts);
    let copied = said.clone();
    let copy = move |_: &mut Model, tx: &mut Tx| {
        tx.copy_then(copied.clone(), |m: &mut Model, went, tx| {
            m.say(if went.is_ok() { "Copied." } else { "This page may not copy. Select the words and copy them yourself." }, tx);
        });
    };
    Some(
        col()
            .key("build")
            .w_full()
            .gap(10.0)
            .child(l.heading("When something is wrong"))
            .child(l.soft("Say this along with what happened. There is nothing about you in it."))
            .child(l.small(said).key("which").selectable(true))
            .child(row().w_full().child(Button::new("copy", "Copy it", Loud::Soft).small().go(l, copy))),
    )
}
