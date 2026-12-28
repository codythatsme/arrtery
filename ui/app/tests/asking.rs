//! Recognising, finding, asking and choosing, without a window, in front of the examples.

mod common;

use arrtery_app::api::asks::Method;
use arrtery_app::api::types::Kind;
use arrtery_app::model::{Model, Route};
use arrtery_app::proof::{Says, Stage, settle};
use common::*;
use rune::{Runtime, TextEdit};
use serde_json::json;

fn search(rt: &mut Runtime<Model>, words: &str) {
    let words = words.to_owned();
    rt.update(move |m, _| {
        m.search = TextEdit::new(words);
        m.look_for();
        // Nothing waits in front of the examples, so this is the moment after they stopped typing.
        m.find();
    });
    settle(rt);
}
const NOTHING: &str = r#"{"titles":[],"total":0,"here":0,"next":null,"unknown":0,"unnamed":[]}"#;

#[test]
fn the_first_day_says_how_far_it_is_and_shows_what_was_recognised() {
    let stage = Stage::new(&[("GET /api/recognition", Says::File("recognition.first.json"))]);
    let mut rt = open(&stage, Route::Home);
    see(&rt, "412 of 1,596 videos recognised");
    see(&rt, "14 minutes left");
    let mut pending = example("recognition.first.json");
    pending["pending_titles"] = 32.into();
    pending["left_s"] = json!(null);
    stage.say("GET /api/recognition", Says::Body(200, pending.to_string()));
    rt.update(|m, _| m.heard(changed(r#""recognition""#)));
    settle(&mut rt);
    see(&rt, "Looking up details for 32 titles");
    assert!(!sees(&rt, "minutes left"));
    press(&mut rt, "button", "Pause");
    assert_eq!(sent(&stage, Method::Post)[0].body.as_ref().unwrap(), &json!({"do": "stop"}));
    let posters = |rt: &Runtime<Model>| rt.elements().iter().filter(|e| e.path.contains("/wall/") && e.role == "listitem").count();
    let before = posters(&rt);
    assert!(before > 5);

    let mut more = example("recognition.first.json");
    more["known"] = 640.into();
    let mut new = more["fresh"][0].clone();
    new["id"] = 900.into();
    new["title"] = "Another One".into();
    more["fresh"].as_array_mut().unwrap().insert(0, new);
    stage.say("GET /api/recognition", Says::Body(200, more.to_string()));
    rt.update(|m, _| m.heard(changed(r#""recognition""#)));
    settle(&mut rt);
    see(&rt, "640 of 1,596 videos recognised");
    see(&rt, "14 minutes left");
    assert!(!sees(&rt, "Looking up details"));
    assert_eq!(posters(&rt), before + 1);

    stage.say("GET /api/recognition", Says::File("recognition.json"));
    rt.update(|m, _| m.heard(changed(r#""recognition""#)));
    settle(&mut rt);
    see(&rt, "Salt and Satellites");
    assert!(!sees(&rt, "Ready to watch"));
}

#[test]
fn what_was_there_before_arrtery_came_is_not_called_new() {
    let mut home = example("overview.json");
    for f in home["fresh"].as_array_mut().unwrap() {
        f["found"] = true.into();
    }
    let mut known = example("recognition.json");
    let title = home["fresh"][1]["title"].clone();
    known["episodes"] = json!([{ "title": title, "season": 2, "videos": 1 }]);
    known["titles"] = 1.into();
    let stage = Stage::new(&[
        ("GET /api/overview", Says::Body(200, home.to_string())),
        ("GET /api/recognition", Says::Body(200, known.to_string())),
    ]);
    let mut rt = open(&stage, Route::Home);
    assert!(rt.elements().iter().any(|e| e.role == "list" && e.accessible_name.as_deref() == Some("From your library")));
    assert!(!sees(&rt, "Ready to watch") && !rt.elements().iter().any(|e| e.text.as_deref() == Some("New")));
    // A video that does not say which episode it is would otherwise never be heard of.
    press(&mut rt, "link", "Episode unclear. Season 2 of Kitchen for Strangers · 1 video");
    assert_eq!(rt.state.route, Route::Questions);
}

/// Three hundred clips of somebody's own are one answer, and not three hundred.
#[test]
fn a_whole_folder_is_left_alone_with_one_word() {
    let stage = Stage::new(&[]);
    let mut known = example("recognition.first.json");
    let one = known["unclear"].as_array().unwrap().iter().find(|u| u["folder"] == "Home videos").unwrap().clone();
    let clips: Vec<serde_json::Value> = (0..3)
        .map(|i| {
            let mut c = one.clone();
            c["id"] = (40 + i).into();
            c["name"] = format!("clip {i}.mp4").into();
            c
        })
        .collect();
    known["unclear"] = clips.into();
    known["more"] = 0.into();
    stage.say("GET /api/recognition", Says::Body(200, known.to_string()));
    let mut rt = open(&stage, Route::Questions);
    see(&rt, "clip 0.mp4");
    known["unclear"] = json!([]);
    stage.say("GET /api/recognition", Says::Body(200, known.to_string()));
    press(&mut rt, "button", "Ignore all in \u{201c}Home videos\u{201d}");
    assert_eq!(sent(&stage, Method::Post).last().unwrap().body.as_ref().unwrap(), &json!({"never": true, "folder": true}));
    for i in 0..3 {
        assert!(!sees(&rt, &format!("clip {i}.mp4")));
    }
}

#[test]
fn unclear_folders_are_asked_about_one_at_a_time() {
    let stage = Stage::new(&[("GET /api/recognition", Says::File("recognition.first.json"))]);
    let mut rt = open(&stage, Route::Home);
    press_starting(&mut rt, "link", "9 unidentified titles");
    see(&rt, "Harbour Nine");
    see(&rt, "/media/films/Harbour Nine · 1 video");
    // What the server says next has one question fewer.
    let mut rest = example("recognition.first.json");
    rest["unclear"].as_array_mut().unwrap().remove(0);
    stage.say("GET /api/recognition", Says::Body(200, rest.to_string()));
    press_starting(&mut rt, "button", "Harbour Nine 2017");
    let post = sent(&stage, Method::Post).remove(0);
    assert_eq!(
        (post.path.as_str(), post.body.unwrap()),
        ("/api/recognition/3", json!({"kind": "film", "ids": [{"key": "tmdb", "value": "9000050"}]}))
    );
    see(&rt, "Saved");
    see(&rt, "The Glass Parish");
    assert_eq!(focus(&rt), "Unidentified title", "the next question has the keyboard");

    press(&mut rt, "button", "Later");
    see(&rt, "slow thndr");
    assert_eq!(sent(&stage, Method::Post).len(), 1, "putting it off is nobody's business but ours");

    stage.say("POST /api/recognition/9", no(503, "busy", "Not right now."));
    press_starting(&mut rt, "button", "Ignore slow thndr");
    see(&rt, "Not right now.");
    see(&rt, "slow thndr");
    assert_eq!(sent(&stage, Method::Post)[1].body.as_ref().unwrap(), &json!({"never": true}));
}

#[test]
fn what_nobody_guessed_can_be_looked_up() {
    let stage = Stage::new(&[("GET /api/recognition", Says::File("recognition.first.json"))]);
    let mut rt = open(&stage, Route::Questions);
    rt.update(|m, _| {
        m.look_up = TextEdit::new("moon");
        m.find();
    });
    settle(&mut rt);
    assert_eq!(asked(&stage, "/api/find?words=moon"), 1);
    press_starting(&mut rt, "button", "Grandmother Versus the Moon");
    assert_eq!(sent(&stage, Method::Post)[0].body.as_ref().unwrap()["ids"][0]["value"], "9000041");
    assert!(rt.state.look_up.text.is_empty(), "the next question starts anew");
}

#[test]
fn a_search_leads_on_to_everything_there_is_and_to_asking_for_it() {
    // The picture of one can come later than what is known about it.
    let mut bare = example("found.json");
    bare["poster"] = serde_json::Value::Null;
    let stage = Stage::new(&[
        ("GET /api/titles", Says::Body(200, NOTHING.into())),
        ("GET /api/find/show/tvmaze%3A900044", Says::Body(200, bare.to_string())),
    ]);
    let mut rt = open(&stage, Route::Library);
    search(&mut rt, "moth");
    see(&rt, "Not in your library");
    see(&rt, "Other titles");
    // One we have says so, and leads to its own page.
    assert!(rt.elements().iter().any(|e| e.accessible_name.as_deref() == Some("The Lantern Keepers, 2024, Show. On its way")));
    press_starting(&mut rt, "link", "The Moth Department, 2025, Show. Not in your library");
    assert_eq!(rt.state.route, Route::Found(Kind::Show, "tvmaze:900044".into()));
    see(&rt, "2 seasons, 16 episodes of 49 min");
    assert_eq!(
        rt.elements().iter().filter(|e| e.text.as_deref() == Some("The Moth Department")).count(),
        1,
        "no poster is drawn from its name"
    );
    see(&rt, "1080p, standard · about 39 GB");
    press(&mut rt, "radio", "Season 2");
    see(&rt, "1080p, standard · about 20 GB");
    press(&mut rt, "button", "Change quality");
    press(&mut rt, "radio", "4K");
    press(&mut rt, "radio", "Small");
    stage.say("POST /api/titles", no(503, "busy", "Not right now."));
    press(&mut rt, "button", "Get The Moth Department");
    see(&rt, "Not right now.");
    stage.say("POST /api/titles", Says::File("asked.json"));
    press(&mut rt, "button", "Get The Moth Department");
    assert_eq!(
        sent(&stage, Method::Post).pop().unwrap().body.unwrap(),
        json!({"kind": "show", "ids": [{"key": "tvmaze", "value": "900044"}], "monitor": "season", "season": 2, "quality": {"resolution": "4k", "size": "small"}})
    );
    see(&rt, "Added");
    assert_eq!(rt.state.route, Route::Title(31));
}

#[test]
fn a_film_is_asked_for_with_one_press_and_the_usual_look() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Found(Kind::Film, "tmdb:9000041".into()));
    see(&rt, "1080p, best · about 21 GB");
    press(&mut rt, "button", "Get Grandmother Versus the Moon");
    let body = sent(&stage, Method::Post).remove(0).body.unwrap();
    assert_eq!(
        body,
        json!({"kind": "film", "ids": [{"key": "tmdb", "value": "9000041"}], "monitor": "all"}),
        "what is as usual is not said"
    );
}

#[test]
fn what_was_found_for_other_words_is_never_shown() {
    let stage = Stage::new(&[("GET /api/titles", Says::Body(200, NOTHING.into()))]);
    let mut rt = open(&stage, Route::Library);
    search(&mut rt, "moth");
    see(&rt, "The Moth Department");
    stage.say("GET /api/find", Says::Body(200, r#"{"looking":true,"found":[],"problem":null}"#.into()));
    search(&mut rt, "moths");
    assert!(!sees(&rt, "The Moth Department"));
    see(&rt, "Searching");
    stage.say("GET /api/find", Says::Nothing);
    search(&mut rt, "mothss");
    see(&rt, "arrtery is not responding");
    // One letter is no question, and nobody outside is asked about it.
    let before = stage.asked.lock().unwrap().iter().filter(|a| a.path.starts_with("/api/find")).count();
    search(&mut rt, "m");
    assert_eq!(stage.asked.lock().unwrap().iter().filter(|a| a.path.starts_with("/api/find")).count(), before);
    assert!(!sees(&rt, "Other titles"));
}

/// Whether the radio button with this name is the chosen one.
fn chosen(rt: &Runtime<Model>, name: &str) -> bool {
    let tree = rt.accessibility_tree();
    let (_, it) = tree.nodes.iter().find(|(_, n)| n.label() == Some(name)).unwrap_or_else(|| panic!("nothing is called {name:?}"));
    format!("{:?}", it.toggled()) == "Some(True)"
}

#[test]
fn how_much_of_a_show_is_one_choice_and_goes_back_when_refused() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Title(12));
    assert!(chosen(&rt, "All"));
    stage.say("POST /api/titles/12/monitor", no(503, "busy", "Not right now."));
    press(&mut rt, "radio", "None");
    see(&rt, "Not right now.");
    assert!(chosen(&rt, "All"));
    stage.say("POST /api/titles/12/monitor", Says::File("done.json"));
    press(&mut rt, "radio", "New only");
    assert_eq!(sent(&stage, Method::Post).pop().unwrap().body.unwrap(), json!({"monitor": "new"}));
}

#[test]
fn a_season_nobody_asked_for_can_be_asked_for() {
    let mut title = example("title.json");
    for unit in title["seasons"][1]["units"].as_array_mut().unwrap() {
        unit["status"] = "unwanted".into();
        unit["file"] = serde_json::Value::Null;
    }
    let stage = Stage::new(&[("GET /api/titles/12", Says::Body(200, title.to_string()))]);
    let mut rt = open(&stage, Route::Title(12));
    press(&mut rt, "radio", "Season 1");
    press(&mut rt, "button", "Get season 1");
    assert_eq!(sent(&stage, Method::Post)[0].body.as_ref().unwrap(), &json!({"monitor": "season", "season": 1}));
}

#[test]
fn an_episode_unfolds_to_what_can_be_done_with_it() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Title(12));
    assert!(!sees(&rt, "Try another copy"));
    press_starting(&mut rt, "button", "Episode 4, Undertow");
    see(&rt, "1080p · 2.5 GB");
    see(&rt, "S02E04 - Undertow.mkv");
    press(&mut rt, "button", "Try another copy: episode 4");
    see(&rt, "Searching");
    assert_eq!(sent(&stage, Method::Post)[0].path, "/api/units/1213/another");
    // The one that is being fetched can be stopped as well.
    press_starting(&mut rt, "button", "Episode 5, A Ship Without Lights");
    assert!(!sees(&rt, "Undertow.mkv"), "one at a time");
    press(&mut rt, "button", "Stop: episode 5");
    assert_eq!(sent(&stage, Method::Delete)[0].path, "/api/downloads/o7f3a?then=stop");
}

/// Somebody with three hundred films that match sees at once that there is one more, and need not scroll past all of theirs.
#[test]
fn what_else_there_is_is_named_before_the_library_ends() {
    let mut page = example("titles.json");
    let one = page["titles"][0].clone();
    page["titles"] = (0..60)
        .map(|i| {
            let mut card = one.clone();
            (card["id"], card["title"]) = ((2000 + i).into(), format!("Moth number {i}").into());
            card
        })
        .collect();
    (page["total"], page["next"]) = (300.into(), "2059-60".into());
    let stage = Stage::new(&[("GET /api/titles", Says::Body(200, page.to_string()))]);
    let mut rt = open(&stage, Route::Library);
    rt.update(|m, _| {
        m.search = TextEdit::new("moth");
        m.look_for();
        m.find();
    });
    settle(&mut rt);
    see(&rt, "300 in your library");
    see(&rt, "Not in your library: The Moth Department, Grandmother Versus the Moon");
    assert!(!sees(&rt, "Other titles"));
    press(&mut rt, "button", "Show other titles");
    see(&rt, "Other titles");
    press_starting(&mut rt, "link", "The Moth Department, 2025");
    assert_eq!(rt.state.route, Route::Found(Kind::Show, "tvmaze:900044".into()));
}

/// One episode that nobody has can be left out without giving up the show.
#[test]
fn looking_for_one_episode_can_be_stopped() {
    let mut show = example("title.json");
    let unit = &mut show["seasons"][0]["units"][3];
    (unit["status"], unit["said"], unit["file"]) = ("wanted".into(), "Nobody has it.".into(), serde_json::Value::Null);
    let stage = Stage::new(&[("GET /api/titles/12", Says::Body(200, show.to_string()))]);
    let mut rt = open(&stage, Route::Title(12));
    press_starting(&mut rt, "button", "Episode 4, Undertow");
    press(&mut rt, "button", "Stop: episode 4");
    let put = sent(&stage, Method::Post).remove(0);
    assert_eq!((put.path.as_str(), put.body.unwrap()), ("/api/titles/12/monitor", json!({"monitor": "none", "unit": 1213})));
    see(&rt, "Stopped");
}

#[test]
fn a_copy_can_be_chosen_by_hand_and_each_says_why() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Title(31));
    press(&mut rt, "button", "Choose copy: Moth Season");
    see(&rt, "Moth Season · searched just now");
    see(&rt, "Cam recording");
    see(&rt, "Slightly smaller");
    let at = |words: &str| rt.elements().iter().find(|e| e.text.as_deref() == Some(words)).unwrap().rect[1];
    assert!(at("Best") < at("Acceptable") && at("Acceptable") < at("Rejected"));
    stage.say("POST /api/downloads", no(409, "taken", "That upload is gone."));
    press(&mut rt, "button", "Take: 1080p · 2.9 GB from Lantern Index");
    see(&rt, "That upload is gone.");
    stage.say("POST /api/downloads", Says::File("done.json"));
    press(&mut rt, "button", "Take: 1080p · 2.9 GB from Lantern Index");
    assert_eq!(sent(&stage, Method::Post).pop().unwrap().body.unwrap(), json!({"unit": 3100, "offer": "f1b"}));
    assert_eq!(rt.state.route, Route::Title(31));
}

#[test]
fn copies_come_in_as_they_are_found() {
    let stage = Stage::new(&[(
        "GET /api/units/3100/offers",
        Says::Body(200, r#"{"unit":3100,"looking":true,"at":null,"offers":[],"problem":null}"#.into()),
    )]);
    let mut rt = open(&stage, Route::Copies(31, 3100));
    see(&rt, "Searching");
    stage.say("GET /api/units/3100/offers", Says::File("offers.json"));
    rt.update(|m, _| m.heard(changed(r#""offers:3100""#)));
    settle(&mut rt);
    see(&rt, "Best");
    assert!(!sees(&rt, "Searching"));
}

#[test]
fn one_title_can_have_a_look_of_its_own_and_the_usual_again() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Title(31));
    press_starting(&mut rt, "link", "Quality. 1080p, standard · custom");
    assert!(disabled(&rt, "Save"));
    press(&mut rt, "radio", "720p");
    press(&mut rt, "button", "Save");
    let put = sent(&stage, Method::Put).remove(0);
    assert_eq!(
        (put.path.as_str(), put.body.unwrap()),
        ("/api/titles/31/quality", json!({"own": {"resolution": "720p", "size": "standard"}}))
    );
    press_starting(&mut rt, "link", "Quality");
    press(&mut rt, "radio", "Default");
    press(&mut rt, "button", "Save");
    assert_eq!(sent(&stage, Method::Put).pop().unwrap().body.unwrap(), json!({"own": null}));
}

#[test]
fn removing_keeps_the_files_unless_they_say_twice_that_they_should_go() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Title(12));
    press_starting(&mut rt, "link", "Remove. 30 GB");
    see(&rt, "13 episodes · 30 GB");
    press(&mut rt, "button", "Remove and delete files");
    see(&rt, "Delete files?");
    assert_eq!(focus(&rt), "Cancel", "the harmless answer has the keyboard");
    assert!(sent(&stage, Method::Delete).is_empty());
    press(&mut rt, "button", "Cancel");
    press(&mut rt, "button", "Remove, keep files");
    assert_eq!(sent(&stage, Method::Delete)[0].path, "/api/titles/12?files=keep");
    see(&rt, "Removed");
    assert_eq!(rt.state.route, Route::Library);

    let mut rt = open(&stage, Route::TitleRemove(12));
    press(&mut rt, "button", "Remove and delete files");
    press(&mut rt, "button", "Delete");
    assert_eq!(sent(&stage, Method::Delete)[1].path, "/api/titles/12?files=delete");
}

/// A poster drawn from a title keeps its words whole, however long they are.
#[test]
fn a_drawn_poster_breaks_no_word() {
    for word in ["Grandmother", "Commonwealth", "\u{41f}\u{43e}\u{441}\u{43b}\u{435}\u{434}\u{43d}\u{438}\u{439}"] {
        let mut finds = example("find.json");
        finds["found"].as_array_mut().unwrap().truncate(1);
        finds["found"][0]["poster"] = serde_json::Value::Null;
        finds["found"][0]["title"] = word.into();
        let stage =
            Stage::new(&[("GET /api/titles", Says::Body(200, NOTHING.into())), ("GET /api/find", Says::Body(200, finds.to_string()))]);
        let mut rt = open(&stage, Route::Library);
        search(&mut rt, "moth");
        // It is there twice, on the poster and below it. On one line neither is taller than twenty points.
        let tall: Vec<f32> = rt.elements().iter().filter(|e| e.text.as_deref() == Some(word)).map(|e| e.rect[3]).collect();
        assert!(tall.len() == 2 && tall.iter().all(|h| *h < 21.0), "{word}: {tall:?}");
    }
}

/// An answer can take a while, and by then they may be somewhere else.
#[test]
fn an_answer_that_comes_late_pulls_nobody_back() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::TitleRemove(12));
    // Pressed, and gone before the answer is here.
    rt.click_by_role("button", "Remove, keep files");
    rt.update(|m, _| m.turn_to(Route::Requests));
    settle(&mut rt);
    see(&rt, "Removed");
    assert_eq!(rt.state.route, Route::Requests);
}

/// Whichever way they left it, what was begun on one title is not carried to the next.
#[test]
fn a_choice_begun_on_one_title_is_not_made_for_another() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::TitleRemove(12));
    press(&mut rt, "button", "Remove and delete files");
    rt.update(|m, _| m.turn_to(Route::TitleRemove(14)));
    settle(&mut rt);
    assert!(!sees(&rt, "Delete files?"));
}
