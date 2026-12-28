use super::super::page::{Page, missing};
use super::{ask_first, sure};
use crate::api::asks::{self, Ask};
use crate::api::types::{Done, TagUse};
use crate::form::Maybe;
use crate::model::{Corner, Model, Route, to_field};
use crate::theme::Theme;
use crate::theme::parts::{Button, Field, Loud, hair};
use crate::words;
use rune::{El, TextEdit, Tx, col, row};

fn reset(m: &mut Model) {
    m.desk.editing_tag = None;
    m.desk.tag = TextEdit::default();
    m.desk.sure = None;
    m.draft.wrong = None;
}

fn change(m: &mut Model, ask: Ask<Done>, message: &'static str) {
    if m.draft.busy {
        return;
    }
    m.draft.busy = true;
    m.draft.wrong = None;
    m.api.send(ask, move |m, reply, tx| {
        m.look_out(&reply);
        if m.route != Route::Setting(Corner::Tags) {
            return;
        }
        m.draft.busy = false;
        match reply {
            Ok(_) => {
                reset(m);
                m.fetch_tags();
                m.say(message, tx);
            }
            Err(why) => {
                if why.field() == Some("name") {
                    to_field("name", tx);
                }
                m.draft.wrong = Some(why);
            }
        }
    });
}

fn save(m: &mut Model, _: &mut Tx) {
    let name = m.desk.tag.text.trim();
    if name.is_empty() || m.desk.sure.is_some() {
        return;
    }
    match m.desk.editing_tag {
        Some(id) => change(m, asks::rename_tag(id, name), "Tag renamed"),
        None => change(m, asks::create_tag(name), "Tag created"),
    }
}

fn editor(m: &Model, l: &Theme, tag: Option<&TagUse>) -> El {
    let wrong = m.draft.wrong.as_ref().filter(|w| w.field() == Some("name")).map(|w| w.said());
    let label = if tag.is_some() { "Tag name" } else { "New tag" };
    let field = Field::new("name", label, &m.desk.tag).wrong(wrong).build(l, |m| Some(&mut m.desk.tag), save, None);
    let name = m.desk.tag.text.trim();
    let action = if tag.is_some() { "Save" } else { "Create tag" };
    let mut buttons = row().w_full().flex_wrap().gap(8.).child(
        Button::new("save", action, Loud::Main)
            .small()
            .busy(m.draft.busy)
            .off(name.is_empty() || tag.is_some_and(|t| t.name == name) || m.desk.sure.is_some())
            .go(l, save),
    );
    if let Some(tag) = tag {
        let id = tag.id;
        if m.desk.sure.is_some() {
            let warning = if tag.titles == 0 {
                "This permanently deletes the tag.".to_owned()
            } else {
                let count = words::count(tag.titles as i64, "title");
                format!("This permanently removes the tag from {count}. All titles and files will stay.")
            };
            return sure(l, &format!("Delete “{}”?", tag.name), &warning, "Delete tag", "Cancel", move |m, _| {
                change(m, asks::delete_tag(id), "Tag deleted")
            });
        }
        buttons = buttons.child(Button::new("cancel", "Cancel", Loud::Soft).small().off(m.draft.busy).go(l, reset)).child(
            Button::new("delete", "Delete", Loud::Plain)
                .small()
                .off(m.draft.busy)
                .go(l, |m: &mut Model, tx: &mut Tx| ask_first(m, "tag", tx)),
        );
    }
    col().w_full().gap(12.).child(field).child(buttons)
}

pub(super) fn view(m: &Model, l: &Theme) -> Page {
    let mut body = col().w_full().gap(20.);
    if let Some(list) = &m.tags.value {
        let editing = list.tags.iter().find(|t| Some(t.id) == m.desk.editing_tag);
        if m.desk.editing_tag.is_none() {
            body = body.child(editor(m, l, None).key("create"));
        } else if editing.is_none() {
            body = body.child(l.soft("This tag was deleted.")).child(Button::new("cancel", "Close", Loud::Soft).small().go(l, reset));
        }
        let mut rows = col().key("tag-list").w_full();
        for tag in &list.tags {
            let id = tag.id;
            let name = tag.name.clone();
            let mut line = col().key(format!("tag-{id}")).w_full().py(12.);
            if Some(id) == m.desk.editing_tag {
                line = line.child(editor(m, l, Some(tag)));
            } else {
                let edit = Button::new("edit", "Edit", Loud::Soft).small().label(format!("Edit {name}")).off(m.draft.busy).go(
                    l,
                    move |m: &mut Model, tx: &mut Tx| {
                        reset(m);
                        m.desk.editing_tag = Some(id);
                        m.desk.tag = TextEdit::new(name.clone());
                        to_field("name", tx);
                    },
                );
                let count = words::count(tag.titles as i64, "title");
                line = line.child(
                    row()
                        .w_full()
                        .items_center()
                        .gap(12.)
                        .child(col().grow(1.).shrink().gap(2.).child(l.strong(tag.name.clone())).child(l.small(count)))
                        .child_if(editing.is_none().then_some(edit)),
                );
            }
            rows = rows.child(hair(l).key(format!("line-{id}"))).child(line);
        }
        body = body.child(rows);
    } else {
        body = body.child(missing(l, m.tags.failed.as_ref()));
    }
    Page {
        key: "tags".into(),
        ask: "Tags".into(),
        why: "Add tags to films and shows to filter your library. Tags don’t affect downloads.".into(),
        body,
        main: None,
        skip: None,
    }
}
