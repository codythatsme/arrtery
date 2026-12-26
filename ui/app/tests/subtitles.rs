//! Subtitles: what a file has, what it lacks and why, choosing them yourself, and what another language would mean.

mod common;

use arrtery_app::api::asks::Method;
use arrtery_app::model::{Corner, Route};
use arrtery_app::proof::{Says, Stage};
use common::*;
use serde_json::json;

fn with(name: &str, change: impl Fn(&mut serde_json::Value)) -> Says {
    let mut it = example(name);
    change(&mut it);
    Says::Body(200, it.to_string())
}

#[test]
fn an_episode_says_what_it_lacks_and_why_and_somebody_can_look_now() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Title(12));
    press_starting(&mut rt, "button", "Episode 4, Undertow");
    see(&rt, "Dutch");
    see(&rt, "Missing · None at OpenSubtitles yet · next search at");
    press(&mut rt, "button", "Search now for subtitles: episode 4");
    let all = sent(&stage, Method::Post);
    let ask = all.last().unwrap();
    assert_eq!((ask.path.as_str(), ask.body.clone()), ("/api/units/1213/subtitles", Some(json!({"do": "look"}))));
}

#[test]
fn a_look_shows_at_once_and_is_taken_back_when_it_cannot_be() {
    let stage = Stage::new(&[("POST /api/units/1213/subtitles", Says::Nothing)]);
    let mut rt = open(&stage, Route::Title(12));
    press_starting(&mut rt, "button", "Episode 4, Undertow");
    rt.click_by_role("button", "Search now for subtitles: episode 4");
    see(&rt, "Searching");
    arrtery_app::proof::settle(&mut rt);
    see(&rt, "None at OpenSubtitles yet");
}

#[test]
fn wrong_ones_leave_at_once_and_come_back_with_the_reason() {
    let stage = Stage::new(&[("POST /api/tracks/238", no(422, "not_ours", "Somebody has changed them since."))]);
    let mut rt = open(&stage, Route::Title(14));
    rt.click_by_role("button", "Replace Dutch");
    assert!(!sees(&rt, "From arrtery"));
    arrtery_app::proof::settle(&mut rt);
    see(&rt, "From arrtery");
    see(&rt, "Somebody has changed them since.");
}

#[test]
fn nobody_can_take_away_what_somebody_else_put_there() {
    let stage = Stage::new(&[("GET /api/titles/14", with("title.film.json", |t| t["unit"]["file"]["tracks"][2]["ours"] = json!(false)))]);
    let rt = open(&stage, Route::Title(14));
    see(&rt, "Separate file");
    assert!(!sees(&rt, "Replace"));
}

#[test]
fn choosing_shows_why_and_names_whoever_they_are_from() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Title(14));
    press(&mut rt, "button", "Choose subtitles: Salt and Satellites");
    assert_eq!(rt.state.route, Route::Subtitles(14, 1400));
    for words in
        ["In library", "For this kind of copy", "For the extended cut", "Subtitles provided by OpenSubtitles.com"]
    {
        see(&rt, words);
    }
    // Another language is another question.
    press(&mut rt, "button", "Other languages");
    press(&mut rt, "radio", "Finnish");
    assert_eq!(asked(&stage, "/api/units/1400/subtitles?language=fi"), 1);
    press(&mut rt, "button", "Take: Salt.and.Satellites.2025.1080p.BluRay.x265-LANTERN");
    let all = sent(&stage, Method::Post);
    assert_eq!(all.last().unwrap().body, Some(json!({"do": "take", "id": "f3b", "language": "nl"})));
    assert_eq!(rt.state.route, Route::Title(14));
}

#[test]
fn without_a_site_the_page_leads_to_where_one_is_added() {
    let health = with("health.json", |h| h["connections"].as_array_mut().unwrap().retain(|c| c["role"] != "subtitles"));
    let stage = Stage::new(&[("GET /api/health", health)]);
    let mut rt = open(&stage, Route::Title(14));
    press(&mut rt, "button", "Connect subtitles");
    assert!(matches!(rt.state.route, Route::Setting(Corner::Connect(_))));
}

#[test]
fn one_title_in_languages_of_its_own() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Title(14));
    press_starting(&mut rt, "link", "Subtitles. English and Dutch");
    see(&rt, "English and Dutch");
    assert!(disabled(&rt, "Save"));
    press(&mut rt, "radio", "Custom");
    press(&mut rt, "checkbox", "Dutch");
    press(&mut rt, "button", "Save");
    let put = sent(&stage, Method::Put);
    assert_eq!((put[0].path.as_str(), put[0].body.clone()), ("/api/titles/14/languages", Some(json!({"own": ["en"]}))));
    assert_eq!(rt.state.route, Route::Title(14));
}

#[test]
fn another_language_says_what_it_means_before_anybody_saves_it() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Setting(Corner::Languages));
    see(&rt, "2,310 subtitle files missing in 1,240 videos · takes about 5 months at 20 a day");
    press(&mut rt, "button", "More");
    press(&mut rt, "radio", "Prefer");
    press_starting(&mut rt, "switch", "New files only");
    assert!(!sees(&rt, "missing in"), "nothing that is here is looked for then");
    press(&mut rt, "button", "Save");
    let put = sent(&stage, Method::Put);
    let body = put[0].body.clone().unwrap();
    assert_eq!(
        (body["deaf"].clone(), body["only_new"].clone(), body["subtitles"].clone()),
        (json!("rather"), json!(true), json!(["en", "nl"]))
    );
}
