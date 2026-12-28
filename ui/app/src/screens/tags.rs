//! A title's selections are local until Save, including any tags just typed.
use super::page::{Page, missing};
use crate::api::asks;
use crate::api::types::TitleDetail;
use crate::form::Maybe;
use crate::model::{Model, Route};
use crate::theme::parts::{Button, Field, Loud, hair, sign};
use crate::theme::{Theme, icons};
use rune::{El, TextEdit, Tx, col, row};

fn selected(m: &Model, t: &TitleDetail, id: u64) -> bool {
    m.asking.tag_choices.get(&id).copied().unwrap_or_else(|| t.tags.iter().any(|tag| tag.id == id))
}

fn invalid(name: &str) -> bool {
    name.len() > 160 || name.chars().any(char::is_control)
}

fn add(m: &mut Model, _: &mut Tx) {
    let name = m.asking.tag_name.text.trim();
    if name.is_empty() || invalid(name) || m.asking.busy {
        return;
    }
    let key = name.to_lowercase();
    if let Some(tag) = m.tags.value.iter().flat_map(|l| &l.tags).find(|tag| tag.name.to_lowercase() == key) {
        m.asking.tag_choices.insert(tag.id, true);
    } else if !m.asking.new_tags.iter().any(|s| s.to_lowercase() == key) {
        m.asking.new_tags.push(name.to_owned());
    }
    m.asking.tag_name = TextEdit::default();
}

fn option(l: &Theme, key: String, name: &str, on: bool, press: impl Fn(&mut Model) + 'static) -> El {
    let mark = row()
        .size(23., 23.)
        .radius(6.)
        .center()
        .fill(if on { l.c.ink } else { l.c.bg })
        .border(1., if on { l.c.ink } else { l.c.edge })
        .child_if(on.then(|| sign(&icons::CHECK, 18., l.c.bg)));
    row()
        .key(key)
        .role("checkbox")
        .checked(on)
        .label(name.to_owned())
        .w_full()
        .min_h(52.)
        .py(10.)
        .gap(12.)
        .items_center()
        .hover_fill(l.c.line.alpha(0.5))
        .focusable(true)
        .press_on_return()
        .on_press(press)
        .child(mark)
        .child(l.body(name).grow(1.).shrink())
}

fn save(m: &mut Model, _: &mut Tx) {
    let Some(t) = m.titled(&m.route) else { return };
    let Some(list) = &m.tags.value else { return };
    if m.asking.busy {
        return;
    }
    let id = t.title.id;
    let ids: Vec<_> = list.tags.iter().filter(|tag| selected(m, t, tag.id)).map(|tag| tag.id).collect();
    let ask = asks::set_tags(id, &ids, &m.asking.new_tags);
    m.asking.busy = true;
    m.tell(
        ask,
        move |m, _, tx| {
            if m.route == Route::TitleTags(id) {
                m.say("Tags saved", tx);
                m.go_up(tx);
            }
        },
        move |m| {
            if m.route == Route::TitleTags(id) {
                m.asking.busy = false;
                m.fetch_tags();
                m.fetch_title(id);
            }
        },
    );
}

pub(super) fn assign(m: &Model, l: &Theme, t: &TitleDetail) -> Page {
    let mut body = col().w_full().gap(18.);
    let mut main = None;
    if let Some(list) = &m.tags.value {
        let name = m.asking.tag_name.text.trim();
        let query = name.to_lowercase();
        let invalid = invalid(name);
        let field = Field::new("tag-name", "Find or create a tag", &m.asking.tag_name)
            .wrong(invalid.then(|| "Enter a shorter name on one line.".into()))
            .build(l, |m| Some(&mut m.asking.tag_name), add, None);
        let mut input = col().key("tag-input").w_full().gap(10.).child(field);
        if !name.is_empty() {
            input = input.child(
                row().child(Button::new("add", "Add tag", Loud::Soft).small().glyph(&icons::PLUS).off(invalid || m.asking.busy).go(l, add)),
            );
        }
        body = body.child(input);
        let mut options = col().key("tag-list").w_full();
        for (i, new) in m.asking.new_tags.iter().enumerate() {
            if new.to_lowercase().contains(&query) {
                options = options.child(hair(l).key(format!("new-line-{i}"))).child(option(l, format!("new-{i}"), new, true, move |m| {
                    if !m.asking.busy && i < m.asking.new_tags.len() {
                        m.asking.new_tags.remove(i);
                    }
                }));
            }
        }
        let mut changed = !m.asking.new_tags.is_empty();
        for tag in &list.tags {
            let id = tag.id;
            let on = selected(m, t, id);
            changed |= on != t.tags.iter().any(|tag| tag.id == id);
            if !tag.name.to_lowercase().contains(&query) {
                continue;
            }
            options = options.child(hair(l).key(format!("line-{id}"))).child(option(l, format!("tag-{id}"), &tag.name, on, move |m| {
                if m.asking.busy {
                    return;
                }
                m.asking.tag_choices.insert(id, !on);
                m.asking.tag_name = TextEdit::default();
            }));
        }
        body = body.child(options);
        main =
            Some(Button::new("main", "Save tags", Loud::Main).full(true).busy(m.asking.busy).off(!changed || !name.is_empty()).go(l, save));
    } else {
        body = body.child(missing(l, m.tags.failed.as_ref()));
    }
    Page { key: "tags".into(), ask: "Tags".into(), why: t.title.title.clone(), body, main, skip: None }
}
