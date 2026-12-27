//! What keeps arrtery itself in good order: a backup each day, and whether there is a newer version.

use super::super::page::{Page, missing};
use super::{save, saved};
use crate::api::Failure;
use crate::api::asks;
use crate::api::types::*;
use crate::form::{Maybe, switch};
use crate::model::{Corner, Model, Route, to_field};
use crate::theme::Theme;
use crate::theme::parts::{Button, Field, Loud, facts, hair, notice, progress};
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
        Some(at) => words::capital(&words::ago(at, m.clock, now)),
        None => "None yet".into(),
    }
}

fn keep(m: &mut Model, tx: &mut Tx) {
    let Some(plan) = &m.desk.backups else { return };
    let Some(days) = plan.keep.text.trim().parse::<u64>().ok().filter(|n| (1..=365).contains(n)) else {
        let said = "1 to 365 days".to_owned();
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
                m.say("Backed up", tx);
            }
            Err(why) => m.draft.wrong = Some(why),
        }
    });
}

/// So many are shown. The rest is in the folder, for whoever wants to count.
const SHOWN: usize = 3;

pub fn backups(m: &Model, l: &Theme, now: i64) -> Page {
    let body = match (&m.backups.value, &m.desk.backups) {
        (Some(all), Some(plan)) => {
            let wrong = |field: &str| m.draft.wrong.as_ref().filter(|w| w.field() == Some(field)).map(Failure::said);
            let own = if all.named { "arrtery's own folder" } else { all.folder.as_str() };
            col()
                .w_full()
                .gap(28.0)
                .child_if(all.problem.as_ref().map(|s| notice(l, "problem", Some("Backup failed"), &s.said)))
                .child(there(m, l, all, now))
                .child(hair(l))
                .child(
                    Field::new("folder", "Folder", &plan.folder)
                        .placeholder(own)
                        .help("Holds your keys and passwords")
                        .wrong(wrong("folder"))
                        .address()
                        .build(l, |m| m.desk.backups.as_mut().map(|p| &mut p.folder), keep, None),
                )
                .child(Field::new("keep", "Days to keep", &plan.keep).wrong(wrong("keep")).address().build(
                    l,
                    |m| m.desk.backups.as_mut().map(|p| &mut p.keep),
                    keep,
                    None,
                ))
                .child(facts(l, vec![("Restore", "arrtery restore FILE".into())]))
        }
        _ => missing(l, m.backups.failed.as_ref()),
    };
    let changed = m.desk.backups.as_ref().is_some_and(|p| m.backups.value.as_ref().is_some_and(|was| p.changed(was)));
    Page {
        key: "backups".into(),
        ask: "Backups".into(),
        why: "Daily, without films and shows".into(),
        body,
        main: Some(save(l, m, changed, keep)),
        skip: None,
    }
}

/// The last few, and a way to one more.
fn there(m: &Model, l: &Theme, all: &Backups, now: i64) -> El {
    let mut list = col().key("there").w_full().gap(6.0).child(l.heading(if all.backups.is_empty() { "No backups yet" } else { "Latest" }));
    for b in all.backups.iter().take(SHOWN) {
        let when = words::capital(&words::ago(b.at, m.clock, now));
        list = list.child(col().key(b.name.clone()).w_full().py(4.0).gap(1.0).child(l.strong(when)).child(l.small(format!(
            "{} · {}",
            b.name,
            words::space(b.bytes)
        ))));
    }
    match all.backups.len().saturating_sub(SHOWN) {
        0 => {}
        n => list = list.child(l.small(format!("{n} older"))),
    }
    list.child(row().w_full().pt(8.0).child(Button::new("now", "Back up now", Loud::Soft).small().busy(m.desk.copying).go(l, make_one)))
}

// ---- newer versions

fn hear_of_them(m: &mut Model) {
    let Some(was) = m.updates.value.clone() else { return };
    let tell = !was.tell;
    m.updates.value = Some(Updates { tell, newest: None, problem: None, ..was.clone() });
    m.tell(asks::tell_of_updates(tell), |m, new, _| m.updates.value = Some(new), move |m| m.updates.value = Some(was));
}

fn update(m: &mut Model, tx: &mut Tx) {
    let Some(newest) = m.updates.value.as_ref().and_then(|u| u.newest.as_ref()) else { return };
    let ask = asks::update_to(&newest.version);
    m.desk.updating = true;
    m.tell(
        ask,
        |m, new, _| {
            m.desk.updating = false;
            m.updates.value = Some(new);
        },
        |m| m.desk.updating = false,
    );
    tx.announce("Updating", rune::LiveRegion::Polite);
}

/// How far that is, in a few words.
fn step(p: &UpdateProgress) -> String {
    match p.step {
        UpdateStep::Downloading => format!("Downloading {}%", p.percent.unwrap_or(0)),
        UpdateStep::Checking => "Checking".into(),
        UpdateStep::Waiting => format!("Waiting for {}", words::count(p.files.unwrap_or(1) as i64, "file")),
        UpdateStep::Restarting => "Restarting".into(),
        UpdateStep::Other => "Updating".into(),
    }
}

/// On the page about arrtery: a newer version, and whether to look for one.
pub fn updates(m: &Model, l: &Theme) -> El {
    let Some(u) = &m.updates.value else { return missing(l, m.updates.failed.as_ref()) };
    let newer = u.newest.as_ref().map(|n| {
        let link = n.link.clone();
        let notes = Button::new("news", "Release notes", Loud::Soft).small().go(l, move |_: &mut Model, tx: &mut Tx| {
            let _ = tx.open_url(&link);
        });
        let block = col().key("newer").w_full().gap(12.0).child(l.heading(format!("arrtery {} available", n.version)));
        if let Some(p) = &u.progress {
            // Its last word before it goes away does not always arrive.
            let said = if m.is_lost() { "Restarting".to_owned() } else { step(p) };
            let part = if p.step == UpdateStep::Downloading && !m.is_lost() { p.percent.unwrap_or(0) as f32 / 100.0 } else { 1.0 };
            return block.child(progress(l, "progress", part, "Update")).child(l.soft(said).key("step"));
        }
        let buttons = row().w_full().gap(10.0).flex_wrap();
        if u.can_update {
            block
                .child_if(u.failed.as_ref().map(|f| notice(l, "failed", Some("Update failed"), &f.said)))
                .child(buttons.child(Button::new("update", "Update", Loud::Main).small().busy(m.desk.updating).go(l, update)).child(notes))
        } else {
            block.child(l.soft(u.how.clone())).child(buttons.child(notes))
        }
    });
    let help = "Daily, from GitHub";
    col()
        .key("updates")
        .w_full()
        .gap(20.0)
        .child_if(newer)
        .child(switch(l, "tell", "Check for updates", help, u.tell, hear_of_them))
        .child_if(u.problem.as_ref().map(|s| l.small(s.said.clone())))
}

/// Which arrtery this is exactly, for somebody who reports that something is wrong.
pub fn build(m: &Model, l: &Theme) -> Option<El> {
    let state = m.server.value.as_ref()?;
    let b = state.build.as_ref()?;
    let from = b.commit.as_ref().map_or_else(|| "built by hand".to_owned(), |c| format!("made from {}", c.get(..12).unwrap_or(c)));
    let said = format!("arrtery {}, {from}\n{}\n{}", state.version, b.system, b.parts);
    let copied = said.clone();
    let copy = move |_: &mut Model, tx: &mut Tx| {
        tx.copy_then(copied.clone(), |m: &mut Model, went, tx| {
            m.say(if went.is_ok() { "Copied" } else { "Select and copy it yourself" }, tx);
        });
    };
    Some(
        col()
            .key("build")
            .w_full()
            .gap(10.0)
            .child(l.heading("Build"))
            .child(l.small(said).key("which").selectable(true))
            .child(row().w_full().child(Button::new("copy", "Copy", Loud::Soft).small().go(l, copy))),
    )
}
