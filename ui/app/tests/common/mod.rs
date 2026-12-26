//! What every test of the screens needs: opening the app in front of the examples, pressing, typing and looking.
#![allow(dead_code)]

use arrtery_app::api::asks::{Method, RawAsk};
use arrtery_app::api::events::Event;
use arrtery_app::model::{Model, Route, to_field};
use arrtery_app::proof::{self, PHONE, Says, Stage, settle};
use rune::{ElementInfo, Env, Key, KeyEvent, Mods, Runtime};

pub fn open(stage: &Stage, route: Route) -> Runtime<Model> {
    // As wide as a phone, and tall enough that nothing has to be scrolled to first.
    let mut rt = stage.app(route).headless_runtime((PHONE.0, 3000.0), Env::new(false, 1.0));
    settle(&mut rt);
    rt
}
pub fn press(rt: &mut Runtime<Model>, role: &str, name: &str) {
    rt.click_by_role(role, name);
    settle(rt);
}
pub fn press_in(rt: &mut Runtime<Model>, scope: &str, role: &str, name: &str) {
    rt.click_by_role_in(scope, role, name);
    settle(rt);
}
/// For names that go on with something that is not what the test is about.
#[track_caller]
pub fn press_starting(rt: &mut Runtime<Model>, role: &str, start: &str) {
    let name = rt
        .elements()
        .iter()
        .filter(|e| e.role == role && !e.exiting)
        .find_map(|e| e.accessible_name.clone().filter(|n| n.starts_with(start)));
    let name = name.unwrap_or_else(|| panic!("no {role} is called {start:?}…:\n{}", proof::tree(rt)));
    press(rt, role, &name);
}
pub fn sees(rt: &Runtime<Model>, words: &str) -> bool {
    rt.elements().iter().any(|e| !e.exiting && e.text.as_deref().is_some_and(|t| t.contains(words)))
}
#[track_caller]
pub fn see(rt: &Runtime<Model>, words: &str) {
    assert!(sees(rt, words), "{words:?} is not on screen:\n{}", proof::tree(rt));
}
fn names(rt: &Runtime<Model>) -> Vec<String> {
    rt.elements().into_iter().filter_map(|e| e.accessible_name).collect()
}
fn named(rt: &Runtime<Model>, name: &str) -> ElementInfo {
    rt.elements()
        .into_iter()
        .find(|e| e.accessible_name.as_deref() == Some(name))
        .unwrap_or_else(|| panic!("nothing is called {name:?}: {:#?}", names(rt)))
}
pub fn disabled(rt: &Runtime<Model>, name: &str) -> bool {
    named(rt, name).disabled
}
pub fn sent(stage: &Stage, method: Method) -> Vec<RawAsk> {
    stage.asked.lock().unwrap().iter().filter(|a| a.method == method).cloned().collect()
}
pub fn asked(stage: &Stage, path: &str) -> usize {
    stage.asked.lock().unwrap().iter().filter(|a| a.path == path).count()
}
pub fn no(status: u16, code: &str, said: &str) -> Says {
    Says::Body(status, serde_json::json!({"error": {"code": code, "said": said, "field": null}}).to_string())
}
pub fn example(name: &str) -> serde_json::Value {
    serde_json::from_str(&std::fs::read_to_string(proof::contract().join(name)).unwrap()).unwrap()
}
pub fn changed(what: &str) -> Option<Event> {
    Some(Event { name: "changed".into(), data: format!(r#"{{"what":[{what}]}}"#) })
}
/// Types into the field `name` as a person does, after what is there.
pub fn type_into(rt: &mut Runtime<Model>, name: &str, words: &str) {
    let field = name.to_owned();
    rt.update(move |_, tx| to_field(&field, tx));
    settle(rt);
    key(rt, Key::End);
    for letter in words.chars() {
        key(rt, Key::Text(letter.into()));
    }
    settle(rt);
}
pub fn clear(rt: &mut Runtime<Model>, name: &str) {
    type_into(rt, name, "");
    for _ in 0..40 {
        key(rt, Key::Backspace);
    }
    settle(rt);
}
pub fn key(rt: &mut Runtime<Model>, key: Key) {
    rt.key(KeyEvent { key, mods: Mods::default() });
}
/// What has the keyboard, by its name, or by that of the box it is in.
pub fn focus(rt: &Runtime<Model>) -> String {
    let all = rt.elements();
    let mut at = all.iter().position(|e| e.focused);
    while let Some(i) = at {
        if let Some(name) = all[i].accessible_name.clone().or_else(|| all[i].text.clone()).filter(|n| !n.is_empty()) {
            return name;
        }
        at = all[i].parent;
    }
    String::new()
}
