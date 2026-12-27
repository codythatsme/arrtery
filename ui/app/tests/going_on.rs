//! What is going on: downloads, what nobody ordered, questions, requests, who watches and what was watched. A press answers
//! at once on screen, and what the server will not have comes back with the reason.

mod common;

use arrtery_app::api::asks::Method;
use arrtery_app::api::types::*;
use arrtery_app::model::{Corner, Model, Route, Whose};
use arrtery_app::proof::{self, NOW, PHONE, Says, Stage, settle};
use common::*;
use rune::{Env, Key, Runtime, TextEdit};
use serde_json::{Value, json};

fn with(name: &str, change: impl Fn(&mut Value)) -> Says {
    let mut it = example(name);
    change(&mut it);
    Says::Body(200, it.to_string())
}
/// Only this one of the questions in the examples.
fn question(n: usize) -> Says {
    with("questions.json", |q| q["questions"] = json!([q["questions"][n]]))
}
/// The screen as it is between a press and the answer to it: nothing has come back yet.
fn between(rt: &mut Runtime<Model>, role: &str, name: &str) {
    rt.click_by_role(role, name);
}
/// What a screen reader is told that something called `name` is at.
fn told(rt: &Runtime<Model>, name: &str) -> String {
    let tree = rt.accessibility_tree();
    let (_, it) = tree.nodes.iter().find(|(_, n)| n.label() == Some(name)).unwrap_or_else(|| panic!("nothing is called {name:?}"));
    it.value().unwrap_or_default().to_owned()
}
fn body(stage: &Stage, method: Method) -> (String, Value) {
    let last = sent(stage, method).pop().expect("something was sent");
    (last.path, last.body.unwrap_or(Value::Null))
}

// ---- downloads

#[test]
fn stopping_a_download_answers_at_once_and_comes_back_with_the_reason() {
    let stage = Stage::new(&[("DELETE /api/downloads/o7f39", no(409, "filing", "Already filing"))]);
    let mut rt = open(&stage, Route::Activity);
    see(&rt, "3 on the way");
    assert!(!sees(&rt, "Try another copy"), "what can be done is behind a press");
    press_starting(&mut rt, "button", "Tin Orchard Season 1, episode 3");
    see(&rt, "Tin.Orchard.S01E03.1080p.WEB.H264-EXAMPLE");
    let before = rt.state.moving().count();
    between(&mut rt, "button", "Stop: Tin Orchard, season 1, episode 3");
    assert_eq!(rt.state.moving().count(), before - 1, "gone before anybody answered");
    assert!(rt.state.toast.as_deref().is_some_and(|t| t.starts_with("Stopped")));
    settle(&mut rt);
    assert_eq!(rt.state.moving().count(), before, "and here again");
    // Beside it, and not only in a word that goes by itself.
    rt.update(|m, _| m.toast = None);
    settle(&mut rt);
    see(&rt, "Already filing");
    // Somewhere else and back, it is old news.
    press(&mut rt, "link", "Library");
    press(&mut rt, "link", "Activity");
    assert!(!sees(&rt, "Already filing"));
}

#[test]
fn another_copy_is_asked_for_and_the_row_stays_away() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Activity);
    press_starting(&mut rt, "button", "The Lantern Keepers Season 2, episode 5");
    press(&mut rt, "button", "Try another copy: The Lantern Keepers, season 2, episode 5");
    assert_eq!(body(&stage, Method::Delete).0, "/api/downloads/o7f3a?then=next");
    see(&rt, "2 on the way");
    see(&rt, "Trying another");
}

#[test]
fn whoever_presses_twice_asks_once() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Activity);
    rt.update(|m, tx| {
        m.drop_download("o7f3a", false, tx);
        m.drop_download("o7f3a", false, tx);
    });
    settle(&mut rt);
    assert_eq!(sent(&stage, Method::Delete).len(), 1);
}

#[test]
fn a_film_that_is_looked_for_can_be_given_up_and_an_episode_leads_to_its_show() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Activity);
    press_starting(&mut rt, "button", "Tin Orchard Season 1, episode 4");
    assert!(!sees(&rt, "Stop"), "that would stop all of the show");
    see(&rt, "Choose copy");
    press_starting(&mut rt, "button", "Everything Maud Buried");
    press(&mut rt, "button", "Stop: Everything Maud Buried");
    assert_eq!(body(&stage, Method::Post), ("/api/titles/18/monitor".into(), json!({"monitor": "none"})));
    assert!(!sees(&rt, "Everything Maud Buried"));
}

#[test]
fn a_download_that_waits_for_a_word_says_so_and_leads_to_that_question() {
    let stage = Stage::new(&[
        ("GET /api/questions", Says::File("questions.json")),
        (
            "GET /api/downloads",
            with("downloads.json", |o| {
                o["now"][0]["question"] = "e38-f5120".into();
                o["now"][0]["status"] = "ordered".into();
            }),
        ),
    ]);
    let mut rt = open(&stage, Route::Activity);
    see(&rt, "Waiting for you");
    // The other three are one line, and the one that stands here is not told twice.
    press_starting(&mut rt, "link", "6 items to review. Enter the password to unpack");
    see(&rt, "Encrypted download");
    press(&mut rt, "link", "Activity");
    press_starting(&mut rt, "button", "Choose episode");
    see(&rt, "Episode unclear");
    assert_eq!(rt.state.route, Route::Questions);
}

#[test]
fn a_server_without_questions_or_untracked_downloads_is_no_trouble() {
    let old = || no(404, "not_built", "This part of arrtery is not built yet.");
    let stage = Stage::new(&[
        ("GET /api/questions", old()),
        ("GET /api/untracked-downloads", old()),
        ("GET /api/plays", old()),
        ("GET /api/plays/totals", old()),
    ]);
    let mut rt = open(&stage, Route::Activity);
    see(&rt, "3 on the way");
    assert!(!sees(&rt, "not built yet") && !sees(&rt, "could not be loaded"));
    press(&mut rt, "link", "Home");
    assert!(!sees(&rt, "not built yet") && !sees(&rt, "could not be loaded"));
    rt.update(|m, _| m.turn_to(Route::Questions));
    settle(&mut rt);
    see(&rt, "Review complete");
    rt.update(|m, _| m.turn_to(Route::Watching(Whose::All)));
    settle(&mut rt);
    see(&rt, "Nothing watched yet");
}

/// Ten downloads that vanished together are one question, not ten.
#[test]
fn what_vanished_is_said_once() {
    let downloads = with("downloads.json", |o| {
        for it in o["now"].as_array_mut().unwrap() {
            it["question"] = "d3".into();
            it["status"] = "ordered".into();
            it["said"] = "Vanished from SABnzbd".into();
            it["problem"] = Value::Null;
            it["left_s"] = Value::Null;
        }
    });
    let stage = Stage::new(&[("GET /api/questions", question(2)), ("GET /api/downloads", downloads)]);
    let mut rt = open(&stage, Route::Activity);
    see(&rt, "3 waiting for you");
    let ways = |rt: &Runtime<Model>| rt.elements().iter().filter(|e| e.role == "button" && e.key.as_deref() == Some("answer")).count();
    assert_eq!(ways(&rt), 0);
    press_starting(&mut rt, "link", "Missing downloads. SABnzbd");
    see(&rt, "Missing downloads");
}

#[test]
fn the_page_of_a_title_asks_for_its_password_as_well() {
    let downloads = with("downloads.json", |o| {
        o["now"][0]["question"] = "p41".into();
        o["now"][0]["status"] = "ordered".into();
    });
    let title = with("title.json", |t| t["seasons"][0]["units"][4]["status"] = "ordered".into());
    let stage = Stage::new(&[("GET /api/questions", question(0)), ("GET /api/downloads", downloads), ("GET /api/titles/12", title)]);
    let mut rt = open(&stage, Route::Title(12));
    press_starting(&mut rt, "button", "Episode 5, A Ship Without Lights");
    press(&mut rt, "button", "Enter password: episode 5");
    see(&rt, "Encrypted download");
}

/// What they said about folders that cannot be read is not for ever. The page of a film that waits for one leads to where the
/// folders are, and there the other answer is.
#[test]
fn whoever_said_to_wait_for_a_folder_may_think_otherwise() {
    let waits = |f: &mut serde_json::Value| f["said"] = "Folder “Kids” is unreadable".into();
    let stage = Stage::new(&[
        ("GET /api/titles/31", with("title.wanted.json", waits)),
        ("GET /api/questions", Says::File("questions.none.json")),
        ("GET /api/folders", Says::File("folders.unread.json")),
        ("POST /api/questions/bfilms", Says::File("done.json")),
    ]);
    let mut rt = open(&stage, Route::Title(31));
    press(&mut rt, "button", "Check folders");
    assert_eq!(rt.state.route, Route::Setting(Corner::Folders));
    see(&rt, "Cannot read “Kids”");
    stage.say("GET /api/folders", with("folders.unread.json", |f| f["films"]["unread"]["go_on"] = true.into()));
    press(&mut rt, "button", "Get anyway: Films");
    assert_eq!(body(&stage, Method::Post), ("/api/questions/bfilms".into(), json!({"go_on": true})));
    // And back again.
    press(&mut rt, "button", "Wait until readable: Films");
    assert_eq!(body(&stage, Method::Post), ("/api/questions/bfilms".into(), json!({"go_on": false})));
}

/// A film may lie in a folder that nobody can look into, and its page leads to the question about that.
#[test]
fn the_page_of_a_title_asks_whether_to_fetch_what_may_be_there_already() {
    let said = "Folder “Kids” is unreadable, needs your answer";
    let film = with("title.wanted.json", |t| (t["said"], t["unit"]["said"]) = (said.into(), said.into()));
    let stage = Stage::new(&[
        ("GET /api/questions", question(6)),
        ("GET /api/titles/31", film),
        ("POST /api/questions/bfilms", Says::File("done.json")),
    ]);
    let mut rt = open(&stage, Route::Title(31));
    see(&rt, said);
    press(&mut rt, "button", "Answer: Moth Season");
    press_starting(&mut rt, "button", "Wait until readable");
    assert_eq!(body(&stage, Method::Post), ("/api/questions/bfilms".into(), json!({"go_on": false})));
    see(&rt, "Waiting");
}

// ---- what nobody ordered

#[test]
fn what_nobody_ordered_goes_into_the_library_or_is_forgotten() {
    let stage = Stage::new(&[("POST /api/untracked-downloads/3-SABnzbd_nzo_j1k2l3", no(503, "away", "SABnzbd is not responding."))]);
    let mut rt = open(&stage, Route::Activity);
    see(&rt, "Found in SABnzbd");
    press(&mut rt, "button", "Add to library: Low Tide Radio, season 3, episode 1");
    assert_eq!(body(&stage, Method::Post), ("/api/untracked-downloads/3-SABnzbd_nzo_d4e5f6".into(), json!({"do": "file"})));
    see(&rt, "Added");
    assert!(!sees(&rt, "Not in library"));
    // What we have, and what is no film, has no place in the library.
    let names: Vec<String> = rt.elements().iter().filter_map(|e| e.accessible_name.clone()).collect();
    assert!(!names.iter().any(|n| n.starts_with("Add to library")));
    press(&mut rt, "button", "Ignore: Nine Quiet Miles");
    see(&rt, "SABnzbd is not responding.");
    see(&rt, "Already in library");
    press(&mut rt, "button", "Ignore: backup-photos-2019");
    assert_eq!(body(&stage, Method::Post).1, json!({"do": "forget"}));
    see(&rt, "Ignored");
}

/// Its name says nothing, so somebody says which show it is and which episode.
#[test]
fn a_download_nobody_can_name_is_given_a_title_and_an_episode() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Activity);
    press(&mut rt, "button", "Identify: backup-photos-2019");
    see(&rt, "Not recognised");
    assert!(asked(&stage, "/api/find?words=backup%20photos%202019") > 0, "what the name looks like is looked for at once");
    rt.update(|m, _| {
        m.look_up = TextEdit::new("tide");
        m.find();
    });
    settle(&mut rt);
    // One that is in the library already, and has a page.
    rt.click("guess-tvmaze:900012");
    settle(&mut rt);
    see(&rt, "Choose episode");
    press(&mut rt, "radio", "Season 2");
    press_starting(&mut rt, "button", "Undertow. Episode 4 · In library");
    assert_eq!(
        body(&stage, Method::Post),
        ("/api/untracked-downloads/3-SABnzbd_nzo_g7h8i9".into(), json!({"do": "file", "units": [1213]}))
    );
    assert_eq!(rt.state.route, Route::Activity);
    assert!(!sees(&rt, "backup-photos-2019"));
}

/// One that arrtery does not have is taken in for it, and nothing else is fetched because of that.
#[test]
fn a_download_can_be_a_film_that_nobody_asked_for() {
    let stage = Stage::new(&[
        ("GET /api/titles/31", Says::File("title.film.json")),
        ("POST /api/untracked-downloads/3-SABnzbd_nzo_g7h8i9", no(409, "here", "Already in library")),
    ]);
    let mut rt = open(&stage, Route::UntrackedDownload("3-SABnzbd_nzo_g7h8i9".into()));
    rt.click("guess-tmdb:9000041");
    settle(&mut rt);
    let posts = sent(&stage, Method::Post);
    assert_eq!((posts[0].path.as_str(), &posts[0].body.as_ref().unwrap()["monitor"]), ("/api/titles", &json!("none")));
    assert_eq!(posts[1].path, "/api/untracked-downloads/3-SABnzbd_nzo_g7h8i9");
    // It comes back with the reason.
    see(&rt, "Already in library");
    see(&rt, "backup-photos-2019");
}

#[test]
fn a_question_about_an_episode_leads_to_all_of_them() {
    let stage = Stage::new(&[("GET /api/questions", question(1)), ("GET /api/titles/24", Says::File("title.json"))]);
    let mut rt = open(&stage, Route::Questions);
    see(&rt, "Episode unclear");
    press_starting(&mut rt, "button", "Another episode");
    press(&mut rt, "radio", "Season 2");
    press_starting(&mut rt, "button", "Undertow. Episode 4 · In library");
    assert_eq!(body(&stage, Method::Post).1, json!({"units": [1213]}));
}

/// A video that no list has is an answer too, for one of them and for all.
#[test]
fn a_video_may_be_in_no_list() {
    let known = with("recognition.first.json", |r| (r["unclear"], r["more"], r["first"]) = (json!([]), 0.into(), false.into()));
    let stage = Stage::new(&[
        ("GET /api/titles/24", Says::File("title.unsure.json")),
        ("GET /api/recognition", known),
        ("POST /api/titles/24/match", Says::File("done.json")),
    ]);
    let mut rt = open(&stage, Route::Questions);
    press_starting(&mut rt, "button", "S02E01 - A Word Before Dinner: Unknown");
    press_starting(&mut rt, "button", "Not in the list");
    see(&rt, "It stays with the show under its own name");
    rt.click("main");
    settle(&mut rt);
    let (_, one) = body(&stage, Method::Post);
    let said =
        one["all"].as_array().unwrap().iter().find(|x| x["name"].as_str().unwrap().contains("A Word Before Dinner")).unwrap().clone();
    assert_eq!(said["unlisted"], json!(true));

    let mut rt = open(&stage, Route::Questions);
    rt.click("unlisted");
    settle(&mut rt);
    let all = sent(&stage, Method::Post).last().unwrap().body.clone().unwrap();
    assert!(all["all"].as_array().unwrap().iter().all(|x| x["unlisted"] == json!(true)));
}

#[test]
fn years_of_other_downloads_are_no_wall() {
    let many = with("untracked-downloads.json", |s| {
        let one = s["untracked_downloads"][0].clone();
        s["untracked_downloads"] = (0..212)
            .map(|i| {
                let mut it = one.clone();
                it["id"] = format!("3-n{i}").into();
                it
            })
            .collect();
    });
    let stage = Stage::new(&[("GET /api/untracked-downloads", many)]);
    let mut rt = open(&stage, Route::Activity);
    let shown = |rt: &Runtime<Model>| {
        rt.elements().iter().filter(|e| e.accessible_name.as_deref().is_some_and(|n| n.starts_with("Ignore:")) && !e.exiting).count()
    };
    assert_eq!(shown(&rt), 3);
    press(&mut rt, "button", "All 212");
    assert_eq!(shown(&rt), 212);
}

#[test]
fn a_better_copy_is_a_yes_or_no_and_no_alarm() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Home);
    assert!(!sees(&rt, " question") && !sees(&rt, "Better copies"));
    press(&mut rt, "link", "Activity");
    see(&rt, "2.1 GB");
    see(&rt, "4.7 GB");
    press(&mut rt, "button", "Replace: Nine Quiet Miles");
    assert_eq!(body(&stage, Method::Post), ("/api/suggestions/4".into(), json!({"do": "yes"})));
    see(&rt, "Replacing");
    assert!(!sees(&rt, "Better copies"));
}

// ---- the news

#[test]
fn the_news_goes_back_as_far_as_there_is_any() {
    let page = |id: u64, next: Value| {
        Says::Body(
            200,
            json!({"news": [{"id": id, "at": NOW - 40 * 86_400, "kind": "filed", "said": "Old and good.", "title": null}], "next": next})
                .to_string(),
        )
    };
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Activity);
    see(&rt, "Yesterday");
    press_starting(&mut rt, "link", "16:25 Tin Orchard, season 1, episode 4: copy failed");
    assert_eq!(rt.state.route, Route::Title(17));
    press(&mut rt, "link", "Activity");
    stage.say("GET /api/news", page(12, Value::Null));
    press(&mut rt, "button", "Older");
    assert_eq!(asked(&stage, "/api/news?after=894"), 1);
    see(&rt, "Old and good.");
    see(&rt, "Salt and Satellites: ready to watch");
    see(&rt, "14 November");
    assert!(!sees(&rt, "Older"));
}

// ---- questions

#[test]
fn a_password_is_tried_and_kept_when_it_did_not_get_there() {
    let stage = Stage::new(&[("GET /api/questions", question(0)), ("POST /api/questions/p41", Says::Nothing)]);
    let mut rt = open(&stage, Route::Home);
    press(&mut rt, "link", "Encrypted download. Enter the password to unpack “Everything Maud Buried”.");
    press(&mut rt, "button", "Try");
    assert!(sent(&stage, Method::Post).is_empty(), "nothing is no password");
    assert_eq!(focus(&rt), "Password");
    type_into(&mut rt, "password", "tide 42");
    press(&mut rt, "button", "Try");
    assert_eq!(body(&stage, Method::Post), ("/api/questions/p41".into(), json!({"password": "tide 42"})));
    see(&rt, "arrtery is not responding");
    assert_eq!(rt.state.hand.word.text, "tide 42", "nobody types it twice");
    stage.say("POST /api/questions/p41", Says::File("done.json"));
    press(&mut rt, "button", "Try");
    see(&rt, "Review complete");
}

#[test]
fn whoever_does_not_know_the_password_gets_another_copy() {
    let stage = Stage::new(&[("GET /api/questions", question(0))]);
    let mut rt = open(&stage, Route::Questions);
    press(&mut rt, "button", "Try another copy");
    assert_eq!(body(&stage, Method::Delete).0, "/api/downloads/o41?then=next");
    see(&rt, "Trying another");
}

#[test]
fn what_vanished_all_at_once_is_asked_about_and_says_what_each_answer_does() {
    let stage =
        Stage::new(&[("GET /api/questions", Says::File("questions.json")), ("POST /api/questions/ffilms", Says::File("done.json"))]);
    let mut rt = open(&stage, Route::Questions);
    see(&rt, "7 left");
    press(&mut rt, "button", "Later");
    see(&rt, "Episode unclear");
    see(&rt, "6 left");
    press(&mut rt, "button", "The Long Table. Season 1, episode 7");
    assert_eq!(body(&stage, Method::Post), ("/api/questions/e38-f5120".into(), json!({"units": [2705]})));
    see(&rt, "Missing downloads");
    assert_eq!(focus(&rt), "Missing downloads", "the next question has the keyboard");
    see(&rt, "Glasshouse.Nine.S01E06.1080p.WEB.H264-EXAMPLE");
    see(&rt, "2 more");
    press_starting(&mut rt, "button", "I removed them");
    assert_eq!(body(&stage, Method::Post), ("/api/questions/d3".into(), json!({"removed": true})));
    see(&rt, "Missing files");
    see(&rt, "Saved");
    press_starting(&mut rt, "button", "Wait for them");
    assert_eq!(body(&stage, Method::Post), ("/api/questions/ffilms".into(), json!({"removed": false})));
    see(&rt, "Moth Season (2026)");
    press_starting(&mut rt, "button", "Something else");
    assert_eq!(body(&stage, Method::Post), ("/api/questions/n7".into(), json!({"never": true})));
    // So many copies were no good that only the owner can say whether to go on.
    see(&rt, "Failed downloads");
    see(&rt, "Little.Giants.of.Ferrow.2025.1080p.WEB.H264-NOBODY");
    press_starting(&mut rt, "button", "Stop");
    assert_eq!(body(&stage, Method::Post), ("/api/questions/w22".into(), json!({"go_on": false})));
    // What was asked for may be in folders that nobody can look into.
    see(&rt, "Folders unreadable");
    see(&rt, "Drama/4K");
    press_starting(&mut rt, "button", "Get anyway");
    assert_eq!(body(&stage, Method::Post), ("/api/questions/bfilms".into(), json!({"go_on": true})));
    // The one that was put off is still there for another time.
    see(&rt, "Saved for later");
    stage.say("GET /api/questions", question(0));
    press(&mut rt, "button", "Done");
    press_starting(&mut rt, "link", "Encrypted download. Enter the password to unpack “Everything Maud Buried”.");
    see(&rt, "Encrypted download");
}

/// A video in the folders, a folder and a download are asked about in one place, however many addresses they come from.
#[test]
fn everything_that_is_asked_is_in_one_place() {
    let mut recognition = example("recognition.first.json");
    recognition["first"] = false.into();
    recognition["unclear"].as_array_mut().unwrap().truncate(1);
    recognition["more"] = 0.into();
    recognition["episodes"] = json!([{"title": example("overview.json")["fresh"][5]["title"], "season": null, "videos": 1}]);
    recognition["titles"] = 2.into();
    let show = with("title.json", |t| t["unsure"][0]["videos"][0]["name"] = "The Lantern Keepers (2024)/extra night.mkv".into());
    let stage = Stage::new(&[
        ("GET /api/questions", question(0)),
        ("GET /api/recognition", Says::Body(200, recognition.to_string())),
        ("GET /api/titles/12", show),
    ]);
    let mut rt = open(&stage, Route::Home);
    assert_eq!(asked(&stage, "/api/titles/12"), 0, "the front page does not need to know that");
    press(&mut rt, "link", "3 items to review. Enter the password to unpack “Everything Maud Buried”.");
    press(&mut rt, "button", "Try another copy");
    see(&rt, "Unidentified title");
    let mut fewer = recognition.clone();
    fewer["unclear"] = json!([]);
    stage.say("GET /api/recognition", Says::Body(200, fewer.to_string()));
    press_starting(&mut rt, "button", "Ignore Harbour Nine");
    see(&rt, "Episode unclear");
    see(&rt, "The Lantern Keepers (2024)/extra night.mkv");
    press_starting(&mut rt, "button", "Wick and Wire");
    assert_eq!(
        body(&stage, Method::Post),
        ("/api/titles/12/match".into(), json!({"name": "The Lantern Keepers (2024)/extra night.mkv", "units": [1215]}))
    );
}

/// Forty videos of one season are one question, with what arrtery would say already in it.
#[test]
fn a_season_of_videos_is_one_answer() {
    let stage = Stage::new(&[
        ("GET /api/titles/24", Says::File("title.unsure.json")),
        (
            "GET /api/recognition",
            with("recognition.first.json", |r| (r["unclear"], r["more"], r["first"]) = (json!([]), 0.into(), false.into())),
        ),
    ]);
    let mut rt = open(&stage, Route::Home);
    // Eleven videos, two titles.
    press_starting(&mut rt, "link", "2 shows with unidentified episodes. Season 2 of Kitchen for Strangers");
    see(&rt, "Episodes unclear");
    see(&rt, "Season 2 of Kitchen for Strangers");
    see(&rt, "3 left");
    // The one that nobody can tell stands first, and is the only thing there is to do.
    press(&mut rt, "button", "S02E01 - A Word Before Dinner: Unknown");
    press_starting(&mut rt, "button", "Last Orders. Season 2, episode 8");
    see(&rt, "Last Orders");
    // Another one is something else than arrtery thinks.
    press_starting(&mut rt, "button", "S02E05 - Rain Soup: A Pot of Rain");
    press_starting(&mut rt, "button", "None of these");
    see(&rt, "Ignored");
    assert_eq!(asked(&stage, "/api/titles/24/match"), 0, "nothing is sent before they say yes");
    stage.say(
        "GET /api/recognition",
        with("recognition.first.json", |r| {
            (r["unclear"], r["more"], r["first"]) = (json!([]), 0.into(), false.into());
            r["episodes"].as_array_mut().unwrap().remove(0);
        }),
    );
    stage.say("GET /api/titles/24", with("title.unsure.json", |t| _ = t["unsure"].as_array_mut().unwrap().remove(0)));
    press(&mut rt, "button", "Confirm all");
    let (path, said) = body(&stage, Method::Post);
    assert_eq!((path.as_str(), said["all"].as_array().unwrap().len()), ("/api/titles/24/match", 8));
    let of = |name: &str| said["all"].as_array().unwrap().iter().find(|a| a["name"].as_str().unwrap().contains(name)).unwrap().clone();
    assert_eq!((&of("S02E01")["units"], &of("S02E02")["units"], &of("S02E05")["never"]), (&json!([2427]), &json!([2420]), &json!(true)));
    // The next season, of which nobody can say anything: one press at a time.
    see(&rt, "Season 1 of Kitchen for Strangers");
    see(&rt, "2 left");
    press_starting(&mut rt, "button", "dinner final cut 2: Unknown");
    press_starting(&mut rt, "button", "The Broken Oven");
    press(&mut rt, "button", "Confirm 1");
    assert_eq!(body(&stage, Method::Post).1, json!({"name": "Kitchen for Strangers/Season 01/dinner final cut 2.mkv", "units": [2412]}));
}

#[test]
fn some_of_a_season_can_wait_and_a_no_brings_it_back() {
    let stage = Stage::new(&[
        ("GET /api/titles/24", Says::File("title.unsure.json")),
        (
            "GET /api/recognition",
            with("recognition.first.json", |r| (r["unclear"], r["more"], r["first"]) = (json!([]), 0.into(), false.into())),
        ),
        ("POST /api/titles/24/match", no(400, "bad_input", "Not episodes of this title")),
    ]);
    let mut rt = open(&stage, Route::Questions);
    press(&mut rt, "button", "Confirm 7");
    see(&rt, "Season 2 of Kitchen for Strangers");
    see(&rt, "Not episodes of this title");
    press(&mut rt, "button", "Later");
    see(&rt, "Season 1 of Kitchen for Strangers");
    // How a season is counted is one question, whichever of its videos it is asked about.
    let alike = with("title.unsure.json", |t| {
        t["unsure"][0]["alike"] = true.into();
        t["unsure"][0]["said"] = "Episode number is ambiguous".into();
        for v in t["unsure"][0]["videos"].as_array_mut().unwrap() {
            v["likely"] = json!([]);
        }
    });
    let stage = Stage::new(&[
        ("GET /api/titles/24", alike),
        (
            "GET /api/recognition",
            with("recognition.first.json", |r| (r["unclear"], r["more"], r["first"]) = (json!([]), 0.into(), false.into())),
        ),
    ]);
    let rt = open(&stage, Route::Questions);
    see(&rt, "Episode unclear");
    see(&rt, "Applies to 7 more videos");
}

/// What no list has is there, says so, and nobody can ask for another copy of it.
#[test]
fn a_video_that_no_list_has_is_shown_under_its_season() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Title(12));
    press(&mut rt, "radio", "Season 1");
    see(&rt, "The Reunion");
    see(&rt, "Not in the episode list");
    press_starting(&mut rt, "button", "Episode 9, The Reunion");
    assert!(!sees(&rt, "Try another copy") && !sees(&rt, "Choose copy"));
    press(&mut rt, "button", "Wrong episode: episode 9");
    assert!(!sees(&rt, "Episode 9 · In library"), "it is nothing that another could be");
    press_in(&mut rt, "which-other", "radio", "Season 2");
    let name = "/media/tv/The Lantern Keepers (2024)/Season 01/The Lantern Keepers (2024) - S01E09 - The Reunion.mkv";
    press_starting(&mut rt, "button", "Undertow. Episode 4 · In library");
    assert_eq!(body(&stage, Method::Post), ("/api/titles/12/match".into(), json!({"name": name, "units": [1213]})));
}

// ---- requests

#[test]
fn a_yes_can_be_smaller_or_sharper_than_usual() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Requests);
    see(&rt, "About 6.2 GB · 2.1 TB free");
    press(&mut rt, "button", "Quality: Moth Season");
    press_in(&mut rt, "Quality", "radio", "Small");
    // Usual is the best 1080p, 14 GB an hour. Small takes 1.3.
    see(&rt, "About 576 MB · 2.1 TB free");
    press(&mut rt, "button", "Approve Moth Season");
    assert_eq!(body(&stage, Method::Post), ("/api/requests/71".into(), json!({"do": "approve", "resolution": "1080p", "size": "small"})));
    see(&rt, "Approved");
    press(&mut rt, "button", "Decline The Night Gardeners, season 1");
    assert_eq!(body(&stage, Method::Post).1, json!({"do": "decline"}));
    see(&rt, "No requests pending");
}

#[test]
fn a_yes_to_a_show_of_years_says_how_long_it_is_and_can_be_to_less_of_it() {
    let stage = Stage::new(&[("GET /api/requests", Says::File("requests.long.json"))]);
    let mut rt = open(&stage, Route::Requests);
    see(&rt, "19 seasons, 456 episodes");
    press(&mut rt, "button", "Episodes and quality: The Night Gardeners");
    see(&rt, "About 932 GB");
    press_in(&mut rt, "much", "radio", "Latest season");
    assert!(!sees(&rt, "About 932 GB"), "that is what all of it takes");
    press(&mut rt, "button", "Approve The Night Gardeners");
    assert_eq!(body(&stage, Method::Post), ("/api/requests/69".into(), json!({"do": "approve", "only": "latest"})));
    see(&rt, "Approved");
}

#[test]
fn what_does_not_fit_is_said_and_still_the_owners_to_decide() {
    let stage = Stage::new(&[("GET /api/folders", with("folders.json", |f| f["tv"]["free_bytes"] = 17_000_000_000_u64.into()))]);
    let mut rt = open(&stage, Route::Requests);
    see(&rt, "About 19 GB · only 17 GB free");
    press(&mut rt, "button", "Approve The Night Gardeners, season 1");
    assert_eq!(body(&stage, Method::Post).1, json!({"do": "approve"}));
}

#[test]
fn a_person_can_be_trusted_right_where_they_ask() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Requests);
    press_in(&mut rt, "person-3", "radio", "Always approve");
    assert_eq!(body(&stage, Method::Put), ("/api/requesters/3".into(), json!({"approve": "always"})));
    see(&rt, "Saved");
}

// ---- who is watching, and what was watched

#[test]
fn who_is_watching_says_how_far_where_and_how_and_keeps_addresses_behind_a_press() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Home);
    see(&rt, "21 min left · Living room");
    see(&rt, "Paused · 44 min left · Tablet · away from home");
    see(&rt, "Converting picture · unsupported video format");
    assert!(!sees(&rt, "192.0.2.14") && !sees(&rt, "198.51.100.7"));
    press_starting(&mut rt, "button", "Noor A Field Guide to Thunder");
    see(&rt, "198.51.100.7");
    see(&rt, "Tablet (Safari)");
    assert!(!sees(&rt, "192.0.2.14"));
    // Ten minutes after the server's last word they are ten minutes further, and whoever paused is not.
    rt.update(|m, _| m.now_at = NOW - 600);
    settle(&mut rt);
    see(&rt, "11 min left · Living room");
    see(&rt, "Paused · 44 min left · Tablet · away from home");
}

#[test]
fn nothing_going_on_is_said_as_a_good_thing() {
    let stage = Stage::new(&[
        ("GET /api/now", Says::Body(200, r#"{"playbacks":[]}"#.into())),
        ("GET /api/downloads", Says::Body(200, r#"{"now":[],"next":[],"more":0}"#.into())),
        ("GET /api/requests", Says::Body(200, r#"{"requests":[]}"#.into())),
        ("GET /api/overview", with("overview.json", |o| o["fresh"] = json!([]))),
    ]);
    let rt = open(&stage, Route::Home);
    see(&rt, "221 films · 97 shows");
    assert!(!sees(&rt, "Watching now") && !sees(&rt, "On its way"));
}

#[test]
fn the_days_of_a_chart_are_walked_through_with_the_arrow_keys() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Home);
    press(&mut rt, "button", "History");
    see(&rt, "50 hours in four weeks");
    see(&rt, "Most: 4 h 6 min on Saturday 5 December");
    while focus(&rt) != "Hours watched each day" {
        key(&mut rt, Key::Tab);
        settle(&mut rt);
    }
    let value = |rt: &Runtime<Model>| told(rt, "Hours watched each day");
    assert_eq!(value(&rt), "Thursday 24 December: 1 h 23 min");
    key(&mut rt, Key::Left);
    settle(&mut rt);
    key(&mut rt, Key::Left);
    settle(&mut rt);
    assert_eq!(value(&rt), "Tuesday 22 December: 3 h 52 min");
    see(&rt, "Tuesday 22 December: 3 h 52 min");
    for _ in 0..40 {
        key(&mut rt, Key::Left);
    }
    settle(&mut rt);
    assert_eq!(value(&rt), "Friday 27 November: 1 h", "and no further than the first");
}

#[test]
fn a_finger_on_the_chart_says_what_it_points_at() {
    let stage = Stage::new(&[]);
    let mut rt = stage.app(Route::Watching(Whose::All)).headless_runtime(PHONE, Env::new(false, 1.0));
    settle(&mut rt);
    // In the middle of it.
    press(&mut rt, "slider", "Hours watched each day");
    see(&rt, "Saturday 12 December: nothing");
}

#[test]
fn history_is_kept_by_person_and_by_title() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Watching(Whose::All));
    see(&rt, "Sam · 18:05 · finished · Living room");
    see(&rt, "Noor · 17:10 · 63% · Tablet");
    see(&rt, "The Long Way to the Pier");
    press(&mut rt, "radio", "Sam");
    assert_eq!((asked(&stage, "/api/plays?who=2"), asked(&stage, "/api/plays/totals?days=28&who=2")), (1, 1));
    see(&rt, "50 hours in four weeks");
    assert!(!sees(&rt, "By person"));
    see(&rt, "Robin");
    press(&mut rt, "button", "Older");
    assert_eq!(asked(&stage, "/api/plays?who=2&after=1797969600-5507"), 1);
    press_starting(&mut rt, "link", "Paper Harbour: 10 h 12 min");
    assert_eq!(rt.state.route, Route::Watching(Whose::Title(13)));
    assert_eq!(asked(&stage, "/api/plays?title=13"), 1);
    press(&mut rt, "button", "Back to the title");
    assert_eq!(rt.state.route, Route::Title(13));
}

// ---- a title, and choosing a copy

#[test]
fn the_page_of_a_title_says_what_is_in_the_file_and_where_it_is() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Title(14));
    for words in [
        "1080p · 25 GB",
        "In the video · pictures",
        "From arrtery",
        "/media/films/Salt and Satellites (2025)/Salt and Satellites (2025) - 1080p.mkv",
        "Robin",
    ] {
        see(&rt, words);
    }
    press_starting(&mut rt, "link", "History");
    assert_eq!(rt.state.route, Route::Watching(Whose::Title(14)));
    // Nobody has looked into this one yet, which is not the same as nothing being in it.
    stage.say("GET /api/titles/14", with("title.film.json", |t| t["unit"]["file"]["tracks"] = json!([])));
    press(&mut rt, "button", "Back to the title");
    see(&rt, "1080p · 25 GB");
    see(&rt, "Not checked yet");
    assert!(!sees(&rt, "Sound"));
}

#[test]
fn an_episode_that_is_stopped_says_so_at_once_and_goes_on_if_it_could_not_be() {
    let stage = Stage::new(&[("DELETE /api/downloads/o7f3a", Says::Nothing)]);
    let mut rt = open(&stage, Route::Title(12));
    press_starting(&mut rt, "button", "Episode 5, A Ship Without Lights");
    between(&mut rt, "button", "Stop: episode 5");
    let status = |rt: &Runtime<Model>| {
        let t = rt.state.title[&12].value.as_ref().unwrap();
        t.seasons.iter().flat_map(|s| &s.units).find(|u| u.id == 1214).unwrap().status
    };
    assert_eq!(status(&rt), Status::Unwanted);
    settle(&mut rt);
    assert_eq!(status(&rt), Status::Fetching);
    see(&rt, "arrtery is not responding");
}

#[test]
fn a_copy_that_is_chosen_is_on_its_way_at_once() {
    let stage = Stage::new(&[("POST /api/downloads", no(409, "gone", "No longer available"))]);
    let mut rt = open(&stage, Route::Copies(31, 3100));
    see(&rt, "Best");
    between(&mut rt, "button", "Take: 1080p · 2.9 GB from Lantern Index");
    let verdict = |rt: &Runtime<Model>| rt.state.offers.value.as_ref().unwrap().offers.iter().find(|o| o.id == "f1b").unwrap().verdict;
    assert_eq!(verdict(&rt), Verdict::Coming);
    settle(&mut rt);
    assert_eq!(verdict(&rt), Verdict::Fine);
    see(&rt, "No longer available");
    stage.say("POST /api/downloads", Says::File("done.json"));
    press(&mut rt, "button", "Take anyway: 4K · 18 GB from Example Index");
    assert_eq!(body(&stage, Method::Post), ("/api/downloads".into(), json!({"unit": 3100, "offer": "f1d"})));
    assert_eq!(rt.state.route, Route::Title(31));
}

#[test]
fn a_hundred_copies_that_will_not_do_are_folded() {
    let many = with("offers.json", |o| {
        let one = o["offers"][3].clone();
        for i in 0..100 {
            let mut it = one.clone();
            it["id"] = format!("n{i}").into();
            o["offers"].as_array_mut().unwrap().push(it);
        }
    });
    let stage = Stage::new(&[("GET /api/units/3100/offers", many)]);
    let mut rt = open(&stage, Route::Copies(31, 3100));
    let anyway = |rt: &Runtime<Model>| rt.elements().iter().filter(|e| e.text.as_deref() == Some("Take anyway")).count();
    assert_eq!(anyway(&rt), 6);
    press(&mut rt, "button", "All 103");
    assert_eq!(anyway(&rt), 103);
}

#[test]
fn a_film_that_is_not_out_can_be_looked_for_already() {
    let later = with("title.wanted.json", |t| {
        t["status"] = "not_out".into();
        t["unit"]["status"] = "not_out".into();
        t["unit"]["airs"] = "2027-01-08".into();
        t["said"] = Value::Null;
    });
    let stage = Stage::new(&[("GET /api/titles/31", later)]);
    let mut rt = open(&stage, Route::Title(31));
    see(&rt, "Out on 8 January");
    press(&mut rt, "button", "Search now: Moth Season");
    assert_eq!(body(&stage, Method::Post), ("/api/titles/31/monitor".into(), json!({"monitor": "all", "early": true})));
}

// ---- news from the server

#[test]
fn each_of_the_new_words_fetches_what_is_on_screen() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Activity);
    let count = |stage: &Stage| ["/api/questions", "/api/untracked-downloads", "/api/plays"].map(|path| asked(stage, path));
    assert_eq!(count(&stage), [1, 1, 0]);
    rt.update(|m, _| m.heard(changed(r#""questions","untracked_downloads","plays""#)));
    settle(&mut rt);
    assert_eq!(count(&stage), [2, 2, 0]);
    rt.update(|m, _| m.turn_to(Route::Watching(Whose::All)));
    settle(&mut rt);
    rt.update(|m, _| m.heard(changed(r#""questions","untracked_downloads","plays""#)));
    settle(&mut rt);
    assert_eq!(count(&stage), [2, 2, 2]);
}

/// An answer that was on its way when somebody pressed was given before they did.
#[test]
fn what_was_answered_does_not_come_back_with_an_older_answer() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Requests);
    rt.update(|m, tx| {
        m.answer(71, true, tx);
        m.heard(changed(r#""requests""#));
    });
    rt.frame(1.0 / 60.0);
    assert!(rt.state.wanted().all(|w| w.id != 71));
    assert_eq!(proof::faults(&rt), Vec::<String>::new());
    rt.update(|m, _| m.search = TextEdit::default());
}

#[test]
fn by_keyboard_the_next_one_is_at_hand_when_one_is_answered() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Requests);
    while focus(&rt) != "Approve Moth Season" {
        key(&mut rt, Key::Tab);
        settle(&mut rt);
    }
    key(&mut rt, Key::Enter);
    settle(&mut rt);
    assert_eq!(focus(&rt), "Open The Night Gardeners");
}

#[test]
fn nobody_is_said_to_wait_only_when_nobody_does() {
    let quiet = |questions: Says| {
        Stage::new(&[
            ("GET /api/now", Says::Body(200, r#"{"playbacks":[]}"#.into())),
            ("GET /api/downloads", Says::Body(200, r#"{"now":[],"next":[],"more":0}"#.into())),
            ("GET /api/requests", Says::Body(200, r#"{"requests":[]}"#.into())),
            ("GET /api/questions", questions),
        ])
    };
    let rt = open(&quiet(Says::File("questions.none.json")), Route::Home);
    assert!(!sees(&rt, "Encrypted download") && !sees(&rt, "to review"));
    let rt = open(&quiet(question(0)), Route::Home);
    see(&rt, "Encrypted download");
    see(&rt, "Enter the password to unpack “Everything Maud Buried”.");
}

#[test]
fn what_comes_out_soon_is_on_the_readers_own_day() {
    // An evening in New York, which is after midnight here. The page of the show goes on calling it by its own day.
    let overview = with("overview.json", |o| {
        o["soon"] = json!([o["soon"][0]]);
        o["soon"][0]["day"] = "2026-12-24".into();
        o["soon"][0]["at"] = 1_798_164_000.into();
    });
    let rt = open(&Stage::new(&[("GET /api/overview", overview)]), Route::Home);
    see(&rt, "Upcoming releases");
    see(&rt, "Tomorrow");
}

#[test]
fn a_folder_without_a_name_is_asked_about_on_activity_and_goes_when_it_is_answered() {
    let stage = Stage::new(&[("GET /api/recognition", with("recognition.first.json", |r| r["first"] = false.into()))]);
    let mut rt = open(&stage, Route::Activity);
    see(&rt, "9 unidentified titles");
    stage.say("GET /api/recognition", Says::File("recognition.json"));
    rt.update(|m, _| m.heard(changed(r#""recognition""#)));
    settle(&mut rt);
    assert!(!sees(&rt, "unidentified title"));
}

#[test]
fn what_would_be_deleted_for_a_better_copy_is_said_before_anybody_presses() {
    let rt = open(&Stage::new(&[]), Route::Activity);
    see(&rt, "Deletes");
    see(&rt, "Nine Quiet Miles (2023) - 720p.mkv");
}

#[test]
fn more_that_is_looked_for_is_said() {
    let rt = open(&Stage::new(&[]), Route::Activity);
    see(&rt, "3 more titles");
}

// ---- the library

fn titles(change: impl Fn(&mut Value)) -> Says {
    with("titles.json", change)
}
#[test]
fn a_folder_that_waits_for_a_word_says_nothing_about_other_words() {
    let none = |unnamed: Value| {
        titles(move |t| {
            (t["titles"], t["total"], t["next"], t["unknown"]) = (json!([]), 0.into(), Value::Null, 1.into());
            t["unnamed"] = unnamed.clone();
        })
    };
    let look = |stage: &Stage| {
        let mut rt = open(stage, Route::Library);
        rt.update(|m, _| {
            m.search = TextEdit::new("tidewater");
            m.look_for();
        });
        settle(&mut rt);
        rt
    };
    let rt = look(&Stage::new(&[("GET /api/titles", none(json!([])))]));
    see(&rt, "Not in your library");
    assert!(!sees(&rt, "Not recognised yet"));
    // One that the words fit may be it.
    let rt = look(&Stage::new(&[("GET /api/titles", none(json!(["Tidewater something"])))]));
    see(&rt, "Not recognised yet");
    // And on the first day anything may be anywhere.
    let first = ("GET /api/recognition", Says::File("recognition.first.json"));
    see(&look(&Stage::new(&[("GET /api/titles", none(json!([]))), first])), "Not recognised yet");
}
#[test]
fn two_titles_of_one_name_have_their_years() {
    let stage = Stage::new(&[(
        "GET /api/titles",
        titles(|t| {
            let mut other = t["titles"][0].clone();
            (other["id"], other["year"]) = (999.into(), 1974.into());
            t["titles"].as_array_mut().unwrap().insert(1, other);
        }),
    )]);
    let rt = open(&stage, Route::Library);
    for words in ["The Lantern Keepers (2024)", "The Lantern Keepers (1974)", "Paper Harbour"] {
        see(&rt, words);
    }
    assert!(!sees(&rt, "Paper Harbour (2022)"));
}
#[test]
fn a_show_opens_at_the_last_season_that_somebody_can_have() {
    let title = with("title.json", |t| {
        let mut next = t["seasons"][0].clone();
        next["number"] = 9.into();
        for u in next["units"].as_array_mut().unwrap() {
            u["status"] = "not_out".into();
        }
        for s in t["seasons"].as_array_mut().unwrap() {
            for u in s["units"].as_array_mut().unwrap() {
                u["status"] = "here".into();
            }
        }
        t["seasons"].as_array_mut().unwrap().insert(0, next);
    });
    let rt = open(&Stage::new(&[("GET /api/titles/12", title)]), Route::Title(12));
    see(&rt, "Season 9");
    assert!(!sees(&rt, "Get season 9"));
    assert!(sees(&rt, "A Ship Without Lights"));
}

/// Videos of a title that lie among others go together, and the page says how many that are.
#[test]
fn several_loose_videos_are_one_thing_to_press() {
    let loose = with("title.json", |t| {
        let first = t["seasons"][0]["units"][0]["file"]["path"].clone();
        t["folders"] = json!([{"path": first, "videos": 4}]);
    });
    let stage = Stage::new(&[("GET /api/titles/12", loose)]);
    let mut rt = open(&stage, Route::TitleNotIt(12));
    see(&rt, "With 3 more videos");
    press_starting(&mut rt, "button", "The Lantern Keepers (2024) - S02E01");
    assert!(body(&stage, Method::Post).1["path"].as_str().unwrap().ends_with("S02E01 - Return Passage.mkv"));
}

#[test]
fn an_empty_home_screen_leads_to_the_search() {
    let nothing = with("overview.json", |o| {
        o["films"]["count"] = json!(0);
        o["shows"]["count"] = json!(0);
        o["fresh"] = json!([]);
    });
    let stage = Stage::new(&[
        ("GET /api/overview", nothing),
        ("GET /api/downloads", Says::Body(200, r#"{"now":[],"next":[],"more":0}"#.into())),
        ("GET /api/now", Says::Body(200, r#"{"playbacks":[]}"#.into())),
    ]);
    let mut rt = open(&stage, Route::Home);
    see(&rt, "Nothing here yet.");
    see(&rt, "Films and shows appear here");
    assert!(!sees(&rt, "Thursday evening"));
    press(&mut rt, "button", "Search for a film or show");
    assert_eq!(rt.state.route, Route::Library);
    key(&mut rt, Key::Text("m".into()));
    settle(&mut rt);
    assert_eq!(rt.state.search.text, "m", "the search box has the keyboard");
    // By the bar, the library begins at its heading.
    press(&mut rt, "link", "Home");
    press(&mut rt, "link", "Library");
    key(&mut rt, Key::Text("o".into()));
    assert_eq!(rt.state.search.text, "m");
}

#[test]
fn a_home_screen_with_titles_has_no_search_button() {
    let rt = open(&Stage::new(&[]), Route::Home);
    assert!(!sees(&rt, "Search"));
}
