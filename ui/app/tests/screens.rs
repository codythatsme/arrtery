//! Presses the buttons, without a window, in front of the examples.

mod common;

use arrtery_app::api::Failure;
use arrtery_app::api::asks::Method;
use arrtery_app::api::events::Event;
use arrtery_app::api::types::*;
use arrtery_app::model::{Model, Route};
use arrtery_app::proof::{self, DESK, PHONE, Says, Stage, settle};
use common::*;
use rune::{Env, Key, Runtime, TextEdit};

fn state(setup: Step, signed_in: bool) -> Says {
    Says::Body(200, serde_json::json!({"version": "0.1.0", "setup": setup, "signed_in": signed_in, "build": null}).to_string())
}
const NOTHING_CONNECTED: &str = r#"{"connections":[]}"#;

/// The same checks as `arrtery-proof`, without drawing, and at the sizes nobody looks at: a small phone, a
/// tablet, a half window and a large screen.
#[test]
fn every_screen_is_in_order() {
    let mut wrong = Vec::new();
    for scene in proof::scenes() {
        for size in [PHONE, DESK, (320.0, 568.0), (768.0, 1024.0), (880.0, 700.0), (1920.0, 1080.0)] {
            let mut rt = scene.app().headless_runtime(size, Env::new(true, 1.0));
            scene.play(&mut rt);
            wrong.extend(proof::faults(&rt).into_iter().map(|f| format!("{} at {}: {f}", scene.name, size.0)));
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}

/// A checker that never complains proves nothing.
#[test]
fn the_checks_find_what_they_look_for() {
    fn bad(_: &Model, _: &mut rune::Cx<Model>) -> rune::El {
        use rune::{col, el, row, text};
        let ink = rune::Color::srgb(0xeeeeee);
        col()
            .w_full()
            .h_full()
            .fill(rune::Color::WHITE)
            .child(text("a sentence much too long for the room it has been given here").w(80.0).truncate())
            .child(row().w_full().child(text("a line that runs on and on past the side of the window without ever wrapping")))
            .child(text("hardly there").color(ink))
            .child(el().key("nameless").role("button").focusable(true).size(48.0, 48.0).on_press(|_: &mut Model| {}))
            .child(el().key("tiny").role("button").label("Tiny").focusable(true).size(20.0, 20.0).on_press(|_: &mut Model| {}))
    }
    let stage = Stage::new(&[]);
    let mut spec = arrtery_app::spec();
    spec.view = bad;
    let app = rune::App::new(spec);
    let handle = app.handle();
    let line = arrtery_app::api::Line::Canned(std::sync::Arc::new(|_| None));
    let mut rt = app
        .init(move || {
            Model::new(
                arrtery_app::api::Api::new(handle, line),
                arrtery_app::words::Clock::Held(proof::NOW, 0),
                Default::default(),
                Route::Home,
            )
        })
        .headless_runtime(PHONE, Env::new(false, 1.0));
    rt.frame(0.0);
    rt.frame(0.1);
    let faults = proof::faults(&rt).join("\n");
    for find in ["cut short", "past the side", "low-text-contrast", "unnamed-control", "small to press", "no main part"] {
        assert!(faults.contains(find), "nothing about {find:?} in:\n{faults}");
    }
    drop(stage);
}

#[test]
fn signing_in_says_what_is_wrong_and_then_opens_the_app() {
    let stage = Stage::new(&[
        ("GET /api/state", state(Step::Done, false)),
        ("POST /api/session", Says::Body(401, std::fs::read_to_string(proof::contract().join("error.json")).unwrap())),
    ]);
    let mut rt = open(&stage, Route::Home);
    press(&mut rt, "button", "Sign in");
    see(&rt, "Enter your name.");
    assert_eq!(focus(&rt), "Name", "the keyboard is where something is missing");
    assert!(sent(&stage, Method::Post).is_empty(), "nothing is sent while something is missing");

    rt.update(|m, _| {
        m.sign_in.name = TextEdit::new(" Robin ");
        m.sign_in.password = TextEdit::new("nope");
    });
    press(&mut rt, "button", "Sign in");
    see(&rt, "Wrong name or password");
    assert_eq!(sent(&stage, Method::Post)[0].body.as_ref().unwrap()["name"], "Robin");

    stage.say("POST /api/session", Says::File("session.json"));
    stage.say("GET /api/state", state(Step::Done, true));
    press(&mut rt, "button", "Sign in");
    see(&rt, "Salt and Satellites");
    assert!(!sees(&rt, "Ready to watch"));
    assert!(rt.state.sign_in.password.text.is_empty(), "the password is not kept");
}

#[test]
fn an_answer_that_says_signed_out_leads_to_the_sign_in() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Home);
    stage.say("GET /api/titles", no(401, "signed_out", "Not signed in"));
    press(&mut rt, "link", "Library");
    see(&rt, "Sign in");
}

#[test]
fn yes_and_no_go_to_the_server_and_come_back_when_it_refuses() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Requests);
    press(&mut rt, "button", "Approve Moth Season");
    see(&rt, "Approved");
    see(&rt, "1 request");
    let post = &sent(&stage, Method::Post)[0];
    assert_eq!((post.path.as_str(), &post.body.as_ref().unwrap()["do"]), ("/api/requests/71", &"approve".into()));

    stage.say("POST /api/requests/70", no(422, "full", "Not enough room"));
    press(&mut rt, "button", "Decline The Night Gardeners, season 1");
    see(&rt, "Not enough room");
    see(&rt, "Noor · 2 hours ago");
}

#[test]
fn setup_cards_reverse_direction_on_back() {
    let stage = Stage::new(&[
        ("GET /api/state", state(Step::Downloader, true)),
        ("GET /api/connections", Says::Body(200, NOTHING_CONNECTED.into())),
    ]);
    let mut rt = stage.app(Route::Home).headless_runtime(PHONE, Env::new(false, 1.));
    settle(&mut rt);
    for back in [false, true] {
        let top = rt.elements().into_iter().find(|e| e.key.as_deref() == Some(arrtery_app::theme::VOICE)).unwrap().rect[1];
        rt.click_by_role("button", if back { "Back" } else { "Skip" });
        // Midway through the animation, the two titles straddle their resting place.
        for _ in 0..3 {
            rt.frame(1. / 60.);
        }
        let heading = |exiting| {
            rt.elements().into_iter().find(|e| e.key.as_deref() == Some(arrtery_app::theme::VOICE) && e.exiting == exiting).unwrap().rect[1]
        };
        let (leaving, entering) = (heading(true), heading(false));
        assert!(
            if back { leaving > top && entering < top } else { leaving < top && entering > top },
            "Back {back}, leaving at {leaving}, entering at {entering}, resting at {top}"
        );
        settle(&mut rt);
    }
}

#[test]
fn the_step_list_reopens_a_failed_connection_without_advancing_setup() {
    for size in [PHONE, DESK] {
        let stage = Stage::new(&[
            ("GET /api/state", state(Step::Downloader, true)),
            ("GET /api/connections", Says::Body(200, NOTHING_CONNECTED.into())),
        ]);
        let mut rt = stage.app(Route::Home).headless_runtime(size, Env::new(false, 1.));
        settle(&mut rt);
        rt.click("sabnzbd");
        settle(&mut rt);
        type_into(&mut rt, "address", "http://media.example:8080");
        press(&mut rt, "button", "Connect");
        assert!(rt.state.form.as_ref().unwrap().failed.is_some());
        if size == PHONE {
            press(&mut rt, "button", "Step 5 of 7, 1 error");
            press(&mut rt, "button", "Close");
            assert!(!rt.state.setup.show_steps);
            press(&mut rt, "button", "Step 5 of 7, 1 error");
        }
        for name in ["Sign-in", "Quality", "Review"] {
            let button = rt
                .elements()
                .into_iter()
                .find(|e| e.role == "button" && e.accessible_name.as_deref().is_some_and(|n| n.starts_with(name)))
                .unwrap();
            assert!(!button.focusable, "{name} must stay locked");
        }
        press_starting(&mut rt, "button", "Folders");
        see(&rt, "Choose folders");
        if size == PHONE {
            press(&mut rt, "button", "Step 2 of 7, 1 error");
        }
        press(&mut rt, "button", "Downloader, needs attention");
        let form = rt.state.form.as_ref().unwrap();
        assert!(form.failed.is_some());
        assert_eq!(form.text["address"].text, "http://media.example:8080");
        assert!(!rt.state.setup.show_steps);
        assert!(sent(&stage, Method::Post).is_empty());
    }
}

#[test]
fn review_returns_to_the_summary_after_editing_one_answer() {
    let scene = proof::scenes().into_iter().find(|s| s.name == "setup-8-done").unwrap();
    let mut rt = scene.app().headless_runtime(PHONE, Env::new(false, 1.));
    scene.play(&mut rt);
    press_starting(&mut rt, "button", "Folders");
    see(&rt, "Choose folders");
    press(&mut rt, "button", "Review");
    see(&rt, "Ready");
    press_starting(&mut rt, "button", "Quality");
    press_in(&mut rt, "Shows", "radio", "720p");
    press(&mut rt, "button", "Step 6 of 7, All steps");
    let review = rt.elements().into_iter().find(|e| e.accessible_name.as_deref() == Some("Review") && e.role == "button").unwrap();
    assert!(!review.focusable, "save the new quality before returning to Review");
    press(&mut rt, "button", "Close");
    press(&mut rt, "button", "Continue");
    see(&rt, "Ready");
}

#[test]
fn setup_carries_on_where_it_stopped() {
    let stage = Stage::new(&[
        ("GET /api/state", state(Step::Downloader, true)),
        ("GET /api/connections", Says::Body(200, NOTHING_CONNECTED.into())),
    ]);
    let mut rt = open(&stage, Route::Home);
    see(&rt, "5 of 7");
    see(&rt, "Downloader");
    press(&mut rt, "button", "Back");
    see(&rt, "Search sites");
    press(&mut rt, "button", "Skip");
    see(&rt, "Downloader");
    let posts = sent(&stage, Method::Post);
    assert_eq!(posts.len(), 1);
    assert_eq!(posts[0].body.as_ref().unwrap()["at"], "downloader", "going back does not make the server forget how far we were");
}

#[test]
fn a_connection_done_before_is_shown_and_can_be_changed_without_its_secret() {
    let stage = Stage::new(&[("GET /api/state", state(Step::Downloader, true))]);
    let mut rt = open(&stage, Route::Home);
    see(&rt, "Connected");
    press(&mut rt, "button", "Change");
    see(&rt, "SABnzbd");
    press(&mut rt, "button", "Connect");
    assert_eq!(sent(&stage, Method::Post)[0].body.as_ref().unwrap()["id"], 3, "a try can use the secret the server has");
    let put = &sent(&stage, Method::Put)[0];
    assert_eq!(put.path, "/api/connections/3");
    let settings = &put.body.as_ref().unwrap()["settings"];
    assert_eq!(settings["address"], "http://192.0.2.10:8080");
    assert!(settings.get("key").is_none(), "a secret left alone is left out: {settings}");
}

#[test]
fn a_connection_is_tried_before_it_is_kept() {
    let stage = Stage::new(&[
        ("GET /api/state", state(Step::Downloader, true)),
        ("GET /api/connections", Says::Body(200, NOTHING_CONNECTED.into())),
        ("POST /api/connections/try", Says::File("try.failed.json")),
    ]);
    let mut rt = open(&stage, Route::Home);
    rt.click("sabnzbd");
    settle(&mut rt);
    press(&mut rt, "button", "Connect");
    see(&rt, "Enter address");
    assert!(sent(&stage, Method::Post).is_empty());

    let fill = |rt: &mut Runtime<Model>, key: &str, words: &str| {
        rt.update(|m, _| *m.form.as_mut().unwrap().text.get_mut(key).unwrap() = TextEdit::new(words))
    };
    fill(&mut rt, "address", "http://192.0.2.10:8080");
    fill(&mut rt, "key", "wrong");
    press(&mut rt, "button", "Connect");
    see(&rt, "SABnzbd rejects this API key. Find it under Config, General.");
    // What is in a secret box is not told by its name either, so it is known by where it is.
    assert!(rt.elements().iter().any(|e| e.focused && e.path.contains("/key/box/")), "the keyboard is where it is wrong");
    assert_eq!(
        sent(&stage, Method::Post).iter().map(|p| p.path.as_str()).collect::<Vec<_>>(),
        ["/api/connections/try"],
        "a connection that fails is not kept"
    );

    stage.say("POST /api/connections/try", Says::File("try.json"));
    press(&mut rt, "button", "Connect");
    see(&rt, "Connected");
    let posts: Vec<_> = sent(&stage, Method::Post).into_iter().map(|p| p.path).collect();
    assert_eq!(posts, ["/api/connections/try", "/api/connections/try", "/api/connections"]);
    press(&mut rt, "button", "Continue");
    see(&rt, "Quality");
}

#[test]
fn the_form_is_drawn_from_the_parts_own_settings() {
    let stage = Stage::new(&[
        ("GET /api/state", state(Step::Downloader, true)),
        ("GET /api/connections", Says::Body(200, NOTHING_CONNECTED.into())),
    ]);
    let mut rt = open(&stage, Route::Home);
    rt.click("sabnzbd");
    settle(&mut rt);
    assert!(!sees(&rt, "Category"), "what nobody has to touch is folded away");
    press(&mut rt, "button", "More");
    see(&rt, "Category");
    press(&mut rt, "radio", "Always first");
    let new = rt.state.form.as_ref().unwrap().connection();
    assert_eq!(new.settings["priority"].as_str(), "first");
    // A switch, which is another part's. One that nobody touches is off.
    rt.update(|m, _| {
        m.choose_part("plex.watchlist");
        let form = m.form.as_mut().unwrap();
        (form.by_hand, form.more) = (true, true);
    });
    settle(&mut rt);
    assert_eq!(rt.state.form.as_ref().unwrap().connection().settings["alone"].as_str(), "false");
    rt.click("alone");
    settle(&mut rt);
    assert_eq!(rt.state.form.as_ref().unwrap().connection().settings["alone"].as_str(), "true");
}

#[test]
fn signing_in_elsewhere_keeps_the_ticket_and_never_sees_the_secret() {
    let stage = Stage::new(&[
        ("GET /api/state", state(Step::MediaServer, true)),
        ("GET /api/connections", Says::Body(200, NOTHING_CONNECTED.into())),
        ("POST /api/connections/door/t-5d0c2f", Says::File("door.waiting.json")),
    ]);
    let mut rt = open(&stage, Route::Home);
    rt.click("plex");
    settle(&mut rt);
    press(&mut rt, "button", "Sign in with Plex");
    see(&rt, "Waiting for Plex");
    rt.update(|m, _| arrtery_app::form::look_through(m, "t-5d0c2f".into()));
    settle(&mut rt);
    see(&rt, "Waiting for Plex");
    stage.say("POST /api/connections/door/t-5d0c2f", Says::File("door.passed.json"));
    rt.update(|m, _| arrtery_app::form::look_through(m, "t-5d0c2f".into()));
    settle(&mut rt);
    see(&rt, "Connected");
    let kept = sent(&stage, Method::Post).into_iter().find(|p| p.path == "/api/connections").unwrap().body.unwrap();
    assert_eq!(kept["ticket"], "t-5d0c2f");
    assert!(kept["settings"].get("token").is_none(), "{kept}");
}

#[test]
fn look_and_size_are_shown_in_gigabytes_and_kept() {
    let stage = Stage::new(&[("GET /api/state", state(Step::Quality, true))]);
    let mut rt = open(&stage, Route::Home);
    see(&rt, "about 3 GB an hour");
    rt.click_by_role_in("Shows", "radio", "4K");
    settle(&mut rt);
    see(&rt, "about 9 GB an hour");
    // Both are on one disk, which can be filled only once.
    see(&rt, "Room for about 230 hours of shows or 150 hours of films");
    see(&rt, "Resolution");
    see(&rt, "File size");
    see(&rt, "about 14 GB an hour");
    press(&mut rt, "button", "Continue");
    let put = sent(&stage, Method::Put).remove(0).body.unwrap();
    assert_eq!(
        put,
        serde_json::json!({
            "tv": {"resolution": "4k", "size": "standard"},
            "films": {"resolution": "1080p", "size": "best"},
            "exclude": {"full_disc": false, "remux": false, "three_d": false},
            "resume_scores": 0
        })
    );
    see(&rt, "Subtitles");
}

#[test]
fn setup_shows_three_languages_and_keeps_extra_choices_visible() {
    let mut languages = example("languages.json");
    languages["subtitles"] = serde_json::json!(["en"]);
    let stage =
        Stage::new(&[("GET /api/state", state(Step::Subtitles, true)), ("GET /api/languages", Says::Body(200, languages.to_string()))]);
    let mut rt = open(&stage, Route::Home);
    let count = |rt: &Runtime<Model>| rt.elements().iter().filter(|e| !e.exiting && e.role == "checkbox").count();
    assert_eq!(count(&rt), 3);
    for name in ["English", "Spanish", "French"] {
        see(&rt, name);
    }
    press(&mut rt, "checkbox", "Spanish");
    press(&mut rt, "button", "More languages");
    assert_eq!(count(&rt), arrtery_app::words::LANGUAGES.len());
    press(&mut rt, "checkbox", "Dutch");
    press(&mut rt, "checkbox", "Japanese");
    press(&mut rt, "button", "Fewer languages");
    see(&rt, "Japanese");
    assert!(!sees(&rt, "German"));
    press(&mut rt, "checkbox", "Dutch");
    assert!(!sees(&rt, "Dutch"));
    assert_eq!(rt.state.chosen_languages(), ["en", "es", "ja"]);
    press(&mut rt, "button", "More languages");
    press(&mut rt, "button", "Continue");
    let put = sent(&stage, Method::Put).remove(0).body.unwrap();
    assert_eq!(put["subtitles"], serde_json::json!(["en", "es", "ja"]));
    press(&mut rt, "button", "Back");
    see(&rt, "More languages");
    see(&rt, "Japanese");
}

#[test]
fn no_subtitles_at_all_skips_where_they_come_from() {
    let stage = Stage::new(&[
        ("GET /api/state", state(Step::Subtitles, true)),
        (
            "GET /api/languages",
            Says::Body(200, r#"{"subtitles":["en"],"sound":null,"sdh":"either","foreign":false,"only_new":false}"#.into()),
        ),
    ]);
    let mut rt = open(&stage, Route::Home);
    press(&mut rt, "checkbox", "English");
    stage.say(
        "PUT /api/languages",
        Says::Body(200, r#"{"subtitles":[],"sound":null,"sdh":"either","foreign":false,"only_new":false}"#.into()),
    );
    press(&mut rt, "button", "Continue");
    see(&rt, "Ready");
}

/// What the server says changed is fetched again, and only that, and only when it is on screen.
#[test]
fn news_from_the_server_fetches_what_is_on_screen() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Activity);
    let (downloads, news, requests) =
        (asked(&stage, "/api/downloads"), asked(&stage, "/api/news"), asked(&stage, "/api/requests?state=asked"));
    rt.update(|m, _| m.heard(changed(r#""downloads","title:12""#)));
    settle(&mut rt);
    assert_eq!(asked(&stage, "/api/downloads"), downloads + 1);
    assert_eq!(asked(&stage, "/api/news"), news);
    assert_eq!(asked(&stage, "/api/titles/12"), 0);
    // The count beside Requests is on every screen.
    rt.update(|m, _| m.heard(changed(r#""requests""#)));
    settle(&mut rt);
    assert_eq!(asked(&stage, "/api/requests?state=asked"), requests + 1);
    // A line that opened again may have missed anything.
    rt.update(|m, _| m.heard(None));
    settle(&mut rt);
    assert_eq!(
        (asked(&stage, "/api/downloads"), asked(&stage, "/api/news"), asked(&stage, "/api/requests?state=asked")),
        (downloads + 2, news + 1, requests + 2)
    );
    // Rubbish changes nothing.
    rt.update(|m, _| m.heard(Some(Event { name: "changed".into(), data: "oops".into() })));
}

#[test]
fn who_is_watching_comes_with_the_event_itself() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Home);
    let before = asked(&stage, "/api/now");
    rt.update(|m, _| m.heard(Some(Event { name: "playing".into(), data: r#"{"playbacks":[]}"#.into() })));
    settle(&mut rt);
    assert!(rt.state.now.value.as_ref().unwrap().playbacks.is_empty());
    assert_eq!(asked(&stage, "/api/now"), before);
}

#[test]
fn title_tags_only_change_on_save_and_new_names_are_added_once() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Title(12));
    see(&rt, "Family · Weekend");
    press_starting(&mut rt, "link", "Edit tags");
    assert!(disabled(&rt, "Save tags"));
    press(&mut rt, "checkbox", "Weekend");
    press(&mut rt, "checkbox", "Rainy days");
    for name in ["Meadow", "meadow"] {
        type_into(&mut rt, "tag-name", name);
        press(&mut rt, "button", "Add tag");
    }
    assert!(sent(&stage, Method::Put).is_empty());
    assert!(sent(&stage, Method::Post).is_empty());
    press(&mut rt, "button", "Save tags");
    let asked = sent(&stage, Method::Put);
    assert_eq!(asked[0].path, "/api/titles/12/tags");
    assert_eq!(asked[0].body, Some(serde_json::json!({"tags":[2,3],"create":["Meadow"]})));
    assert_eq!(rt.state.route, Route::Title(12));
}

#[test]
fn editing_tags_keeps_other_changes_and_drops_deleted_tags() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::TitleTags(12));
    press(&mut rt, "checkbox", "Weekend");
    press(&mut rt, "checkbox", "Rainy days");
    let mut list = example("tags.json");
    list["tags"].as_array_mut().unwrap().remove(0);
    list["tags"].as_array_mut().unwrap().push(serde_json::json!({"id":4,"name":"Road trips","titles":1}));
    let mut title = example("title.json");
    title["tags"] = serde_json::json!([{"id":4,"name":"Road trips"},{"id":1,"name":"Weekend"}]);
    stage.say("GET /api/tags", Says::Body(200, list.to_string()));
    stage.say("GET /api/titles/12", Says::Body(200, title.to_string()));
    rt.update(|m, _| m.heard(changed(r#""tags""#)));
    settle(&mut rt);
    press(&mut rt, "button", "Save tags");
    assert_eq!(sent(&stage, Method::Put)[0].body, Some(serde_json::json!({"tags":[3,4],"create":[]})));
}

#[test]
fn tags_filter_the_library_and_clear_when_deleted_in_another_window() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Library);
    press(&mut rt, "button", "Tags");
    press(&mut rt, "button", "Family");
    press(&mut rt, "radio", "Shows");
    press(&mut rt, "radio", "Year");
    rt.update(|m, _| {
        m.search = TextEdit::new("Sea");
        m.look_for();
        m.find();
    });
    settle(&mut rt);
    assert!(asked(&stage, "/api/titles?kind=show&words=Sea&tag=2&sort=year") > 0);
    assert_eq!(asked(&stage, "/api/find?words=Sea&kind=show"), 0);
    assert!(!sees(&rt, "Other titles"));
    press_starting(&mut rt, "button", "Clear tag filter");
    assert_eq!(rt.state.shelf.tag, None);
    press(&mut rt, "button", "Tags");
    press(&mut rt, "button", "Weekend");
    stage.say("GET /api/tags", Says::Body(200, r#"{"tags":[]}"#.into()));
    rt.update(|m, _| m.heard(changed(r#""tags""#)));
    settle(&mut rt);
    assert_eq!(rt.state.shelf.tag, None);
    assert!(asked(&stage, "/api/titles?kind=show&words=Sea&sort=year") >= 2);
}

#[test]
fn settings_tags_show_counts_and_ask_before_deleting() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Settings);
    press_starting(&mut rt, "link", "Tags");
    see(&rt, "2 titles");
    type_into(&mut rt, "name", "Garden");
    press(&mut rt, "button", "Create tag");
    assert_eq!(sent(&stage, Method::Post)[0].body, Some(serde_json::json!({"name":"Garden"})));
    press(&mut rt, "button", "Edit Family");
    clear(&mut rt, "name");
    type_into(&mut rt, "name", "Friends");
    press(&mut rt, "button", "Save");
    assert_eq!(sent(&stage, Method::Put)[0].path, "/api/tags/2");
    assert_eq!(sent(&stage, Method::Put)[0].body, Some(serde_json::json!({"name":"Friends"})));
    press(&mut rt, "button", "Edit Weekend");
    press(&mut rt, "button", "Delete");
    press(&mut rt, "button", "Cancel");
    assert!(sent(&stage, Method::Delete).is_empty());
    press(&mut rt, "button", "Delete");
    press(&mut rt, "button", "Delete tag");
    assert_eq!(sent(&stage, Method::Delete)[0].path, "/api/tags/1");
}

#[test]
fn a_failure_keeps_what_was_on_screen_and_says_so() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Library);
    see(&rt, "Paper Harbour");
    stage.say("GET /api/titles", Says::Nothing);
    rt.update(|m, _| m.fetch_titles());
    settle(&mut rt);
    see(&rt, "Paper Harbour");
    assert_eq!(rt.state.titles.failed, Some(Failure::Away));
    see(&rt, "Some information could not be updated");
    // What was found for other words is not what they looked for.
    rt.update(|m, _| {
        m.shelf.words = "zebra".into();
        m.fetch_titles();
    });
    settle(&mut rt);
    assert!(!sees(&rt, "Paper Harbour"));
    see(&rt, "arrtery is not responding");
    stage.say("GET /api/titles", Says::File("titles.json"));
    rt.update(|m, _| {
        m.shelf.words.clear();
        m.fetch_titles();
    });
    settle(&mut rt);
    see(&rt, "Paper Harbour");
    assert!(!sees(&rt, "could not be loaded"));
}

#[test]
fn a_server_that_is_gone_is_said_on_every_screen_until_it_is_back() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Home);
    rt.update(|m, _| m.heard(Some(Event::lost())));
    settle(&mut rt);
    assert!(!sees(&rt, "Lost connection"), "a restart takes a moment, and nobody has to hear of it");
    rt.update(|m, _| m.still_lost());
    settle(&mut rt);
    see(&rt, "Lost connection to arrtery at 19:40. Retrying…");
    see(&rt, "Salt and Satellites");
    assert!(!sees(&rt, "Ready to watch"));
    press(&mut rt, "link", "Settings");
    see(&rt, "Lost connection to arrtery at 19:40. Retrying…");
    rt.update(|m, _| m.heard(None));
    settle(&mut rt);
    assert!(!sees(&rt, "Lost connection"));
}

#[test]
fn a_sign_out_that_did_not_work_says_so() {
    let stage = Stage::new(&[("DELETE /api/session", Says::Nothing)]);
    let mut rt = open(&stage, Route::Settings);
    press(&mut rt, "button", "Sign out");
    see(&rt, "Still signed in. arrtery is not responding");
}

#[test]
fn trouble_with_a_download_is_said_before_how_long_it_takes() {
    let stage = Stage::new(&[("GET /api/downloads", Says::Body(200, proof::full_disk()))]);
    let rt = open(&stage, Route::Activity);
    see(&rt, "Disk for shows is full");
    assert!(!sees(&rt, "4 minutes left"));
}

#[test]
fn a_question_about_a_name_can_be_answered() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Title(12));
    see(&rt, "Episode unclear");
    stage.say("POST /api/titles/12/match", no(422, "gone", "That upload is gone."));
    // Whoever remembers the story and not the number finds it by its name.
    see(&rt, "Return Passage");
    press_starting(&mut rt, "button", "None of these");
    see(&rt, "That upload is gone.");
    see(&rt, "Episode unclear");
    stage.say("POST /api/titles/12/match", Says::File("done.json"));
    let mut settled: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(proof::contract().join("title.json")).unwrap()).unwrap();
    settled["unsure"] = serde_json::json!([]);
    stage.say("GET /api/titles/12", Says::Body(200, settled.to_string()));
    press(&mut rt, "button", "Return Passage. Season 2, episode 1 · In library, keeps both");
    assert!(!sees(&rt, "Episode unclear"));
    let bodies: Vec<_> = sent(&stage, Method::Post).into_iter().map(|p| p.body.unwrap()).collect();
    assert_eq!((&bodies[0]["never"], &bodies[1]["units"]), (&true.into(), &serde_json::json!([1210])));
}

#[test]
fn by_keyboard_the_way_out_comes_first_and_a_new_screen_begins_at_its_first_words() {
    let stage = Stage::new(&[]);
    let mut rt = stage.app(Route::Library).headless_runtime(DESK, Env::new(false, 1.0));
    settle(&mut rt);
    let mut names = Vec::new();
    for _ in 0..7 {
        key(&mut rt, Key::Tab);
        settle(&mut rt);
        names.push(focus(&rt));
    }
    assert_eq!(names[..6], ["arrtery, home", "Home", "Library", "Requests, 2 waiting", "Activity", "Settings"], "{names:?}");
    // Into a title and back: the next Tab goes on from where they were.
    while !focus(&rt).starts_with("The Lantern Keepers") {
        key(&mut rt, Key::Tab);
        settle(&mut rt);
    }
    key(&mut rt, Key::Enter);
    settle(&mut rt);
    assert_eq!(focus(&rt), "The Lantern Keepers");
    assert_eq!(rt.state.tab_name(), "The Lantern Keepers · arrtery");
    rt.update(|m, _| m.turn_to(Route::Library));
    settle(&mut rt);
    assert!(focus(&rt).starts_with("The Lantern Keepers"), "{}", focus(&rt));
    assert_eq!(rt.state.tab_name(), "Library · arrtery");
}

#[test]
fn in_setup_each_question_has_the_keyboard_when_it_comes() {
    let stage =
        Stage::new(&[("GET /api/state", state(Step::Folders, true)), ("GET /api/connections", Says::Body(200, NOTHING_CONNECTED.into()))]);
    let mut rt = open(&stage, Route::Home);
    press_starting(&mut rt, "button", "Change the folder for shows");
    assert_eq!(focus(&rt), "Shows folder");
    key(&mut rt, Key::Tab);
    settle(&mut rt);
    stage.say("GET /api/browse", Says::Body(200, r#"{"path":"/media/tv","up":"/media","folders":[]}"#.into()));
    rt.update(|m, _| m.pick(Kind::Show, Some("/media/tv".into())));
    settle(&mut rt);
    assert_eq!(focus(&rt), "Shows folder", "another folder is another question");
    press(&mut rt, "button", "Use /media/tv");
    press(&mut rt, "button", "Continue");
    assert_eq!(focus(&rt), "Media server");
    assert_eq!(rt.state.tab_name(), "Setting up, 3 of 7 · arrtery");
}

#[test]
fn choosing_a_folder_begins_where_the_other_one_is() {
    let looked = |stage: &Stage| {
        let asked = stage.asked.lock().unwrap();
        asked.iter().rev().find(|a| a.path.starts_with("/api/browse")).map(|a| a.path.clone()).unwrap_or_default()
    };
    let begin = |folders: &str| {
        let stage = Stage::new(&[
            ("GET /api/state", state(Step::Folders, true)),
            ("GET /api/folders", Says::Body(200, folders.into())),
            ("GET /api/connections", Says::Body(200, NOTHING_CONNECTED.into())),
        ]);
        let mut rt = open(&stage, Route::Home);
        rt.update(|m, _| m.pick(Kind::Film, None));
        settle(&mut rt);
        (stage, rt)
    };
    let (stage, _) = begin(r#"{"tv":null,"films":null}"#);
    assert_eq!(looked(&stage), "/api/browse?path=", "the server says where");
    let tv = r#"{"path":"/srv/media/tv","there":true,"writable":true,"free_bytes":null,"videos":3,"said":null,"counting":false}"#;
    let (stage, mut rt) = begin(&format!(r#"{{"tv":{tv},"films":null}}"#));
    assert_eq!(looked(&stage), "/api/browse?path=%2Fsrv%2Fmedia", "beside the other one");
    // The disk it was on is gone. That must not be the end of choosing another.
    let gone = r#"{"error":{"code":"nothing","said":"No folder /srv/media/tv"}}"#;
    stage.say("GET /api/browse", Says::Body(404, gone.into()));
    rt.update(|m, _| m.pick(Kind::Show, None));
    settle(&mut rt);
    assert_eq!(looked(&stage), "/api/browse?path=");
}

/// Whichever of the two answers comes last.
#[test]
fn after_a_reload_what_was_connected_is_known() {
    let stage = Stage::new(&[("GET /api/state", state(Step::MediaServer, true)), ("GET /api/parts", Says::Nothing)]);
    let mut rt = open(&stage, Route::Home);
    see(&rt, "Media server");
    stage.say("GET /api/parts", Says::File("parts.json"));
    rt.update(|m, _| m.setup_begin(Step::MediaServer));
    settle(&mut rt);
    see(&rt, "Connected");
}

#[test]
fn back_from_a_form_leads_to_the_list_it_was_chosen_from() {
    let stage =
        Stage::new(&[("GET /api/state", state(Step::Source, true)), ("GET /api/connections", Says::Body(200, NOTHING_CONNECTED.into()))]);
    let mut rt = open(&stage, Route::Home);
    see(&rt, "Search sites");
    rt.click("newznab");
    settle(&mut rt);
    see(&rt, "Newznab site");
    press(&mut rt, "button", "Back");
    see(&rt, "Search sites");
}

/// The bar of a desk has a ground of its own as soon as something is under it.
#[test]
fn the_navigation_can_be_read_over_whatever_is_under_it() {
    for route in [Route::Library, Route::Home, Route::Title(12)] {
        let stage = Stage::new(&[]);
        let mut rt = stage.app(route.clone()).headless_runtime(DESK, Env::new(false, 1.0));
        settle(&mut rt);
        assert!(!rt.state.under_bar);
        rt.wheel(640.0, 500.0, -170.0);
        settle(&mut rt);
        assert!(rt.state.under_bar, "{route:?}");
        rt.wheel(640.0, 500.0, 400.0);
        settle(&mut rt);
        assert!(!rt.state.under_bar, "{route:?}");
    }
}

#[test]
fn the_library_goes_on_until_there_is_no_more() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Library);
    let first = rt.state.titles.value.as_ref().unwrap().titles.len();
    let page = |id: u64, next: &str| {
        Says::Body(
            200,
            format!(
                r#"{{"titles":[{{"id":{id},"kind":"film","title":"Another","year":2020,"poster":null,"status":"here","said":null,"here":1,"of":1,"added":0}}],"total":318,"here":318,"next":{next},"unknown":0,"unnamed":[]}}"#
            ),
        )
    };
    stage.say("GET /api/titles", page(900, "null"));
    rt.update(|m, _| m.more_titles());
    settle(&mut rt);
    let titles = rt.state.titles.value.as_ref().unwrap();
    assert_eq!((titles.titles.len(), titles.next.as_deref()), (first + 1, None));
    let pages = stage.asked.lock().unwrap().iter().filter(|a| a.path.starts_with("/api/titles?after=")).count();
    rt.update(|m, _| m.more_titles());
    settle(&mut rt);
    assert_eq!(
        stage.asked.lock().unwrap().iter().filter(|a| a.path.starts_with("/api/titles?after=")).count(),
        pages,
        "nothing is asked past the end"
    );
}

#[test]
fn a_season_can_be_chosen_and_the_busy_one_comes_first() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Title(12));
    see(&rt, "A Ship Without Lights");
    press(&mut rt, "radio", "Season 1");
    see(&rt, "9 of 9 here");
    see(&rt, "Fog Signal");
}

fn import_actions(stage: &Stage) -> Vec<String> {
    sent(stage, Method::Post)
        .into_iter()
        .filter(|a| a.path == "/api/setup/import")
        .map(|a| a.body.unwrap()["action"].as_str().unwrap().to_owned())
        .collect()
}

#[test]
fn import_discovers_the_address_inline_and_only_reads_after_the_key_is_entered() {
    let mut result = example("import.json");
    result["addresses"] = serde_json::json!(["http://media.example:8989"]);
    let stage = Stage::new(&[
        ("GET /api/state", state(Step::Folders, true)),
        ("GET /api/folders", Says::File("folders.empty.json")),
        ("POST /api/setup/import", Says::Body(200, result.to_string())),
        ("PUT /api/dry-run", Says::File("dry-run.on.json")),
    ]);
    let mut rt = open(&stage, Route::Home);
    press(&mut rt, "radio", "Import");
    press_starting(&mut rt, "button", "Import from Sonarr");
    see(&rt, "Folders");
    see(&rt, "http://media.example:8989");
    assert!(!sees(&rt, "Find apps") && !sees(&rt, "Connect Sonarr"));
    assert!(disabled(&rt, "Connect"));
    assert_eq!(import_actions(&stage), ["find", "discard"]);
    assert!(sent(&stage, Method::Put).is_empty());
    type_into(&mut rt, "key", "example");
    press(&mut rt, "button", "Connect");
    assert_eq!(sent(&stage, Method::Post)[2].body.as_ref().unwrap()["address"], "http://media.example:8989");
    see(&rt, "/media/tv");
    assert!(!sees(&rt, "Folder on this server"));
    stage.say("PUT /api/folders", no(422, "not_there", "Folder missing"));
    press(&mut rt, "button", "Use 1 show");
    assert_eq!(sent(&stage, Method::Put)[1].body.as_ref().unwrap()["tv"], "/media/tv");
    see(&rt, "Folder missing");
    see(&rt, "Folder on this server");
    clear(&mut rt, "local");
    type_into(&mut rt, "local", "/mnt/shows");
    let mut mapped = example("folders.json");
    mapped["tv"]["path"] = "/mnt/shows".into();
    stage.say("PUT /api/folders", Says::Body(200, mapped.to_string()));
    press(&mut rt, "button", "Use 1 show");
    see(&rt, "1 show from Sonarr");
    see(&rt, "1 tracked · 12 episodes on file");
    see(&rt, "/mnt/shows");
    assert_eq!(sent(&stage, Method::Put)[2].body.as_ref().unwrap()["tv"], "/mnt/shows");
    press_starting(&mut rt, "button", "Import from Radarr");
    let post = sent(&stage, Method::Post);
    let find = post[3].body.as_ref().unwrap();
    assert_eq!(find["app"], "radarr");
    assert_eq!(find["address"], "media.example");
    assert_eq!(find["key"], "");
    press(&mut rt, "button", "Cancel");
    see(&rt, "1 show from Sonarr");
}

#[test]
fn import_discovery_can_be_cancelled_without_entering_credentials() {
    let mut reading = example("import.json");
    reading["state"] = "reading".into();
    let stage =
        Stage::new(&[("GET /api/state", state(Step::Folders, true)), ("POST /api/setup/import", Says::Body(200, reading.to_string()))]);
    let mut rt = open(&stage, Route::Home);
    press(&mut rt, "radio", "Import");
    press_starting(&mut rt, "button", "Import from Radarr");
    see(&rt, "Looking for Radarr");
    assert!(!sees(&rt, "API key") && !sees(&rt, "Radarr address"));
    press(&mut rt, "button", "Cancel");
    see(&rt, "Import from Radarr");
    assert_eq!(import_actions(&stage).last().unwrap(), "discard");
    assert!(!rt.state.setup.imports.any());
}

#[test]
fn import_quality_names_the_affected_profile_on_the_quality_step() {
    let mut rt = import_screen("import-quality");
    see(&rt, "Review Web HD");
    see(&rt, "Custom format scores aren’t supported");
    press_starting(&mut rt, "switch", "Full discs");
    press(&mut rt, "button", "Review rules");
    see(&rt, "Unmatched rules");
    see(&rt, "Keep 1 paused");
    press_starting(&mut rt, "switch", "Use resolution only");
    press(&mut rt, "button", "Keep choices");
    assert!(!sees(&rt, "Review Web HD"));
    assert!(rt.state.draft.exclude.unwrap().full_disc);
}

#[test]
fn subtitles_connects_on_the_same_form_and_editing_requires_another_check() {
    let mut tried = example("try.json");
    tried["hints"] = serde_json::json!([]);
    let connection =
        example("connections.json")["connections"].as_array().unwrap().iter().find(|c| c["part"] == "opensubtitles").unwrap().clone();
    let stage = Stage::new(&[
        ("GET /api/state", state(Step::Subtitles, true)),
        ("GET /api/connections", Says::Body(200, NOTHING_CONNECTED.into())),
        ("POST /api/connections/try", Says::Body(200, tried.to_string())),
        ("POST /api/connections", Says::Body(200, connection.to_string())),
    ]);
    let mut rt = open(&stage, Route::Home);
    rt.update(|m, _| m.setup_keep_languages());
    settle(&mut rt);
    press_starting(&mut rt, "button", "OpenSubtitles");
    let place = rt.state.setup_place();
    press(&mut rt, "button", "Connect");
    see(&rt, "Enter name");
    type_into(&mut rt, "name", "robin");
    type_into(&mut rt, "password", "example");
    press(&mut rt, "button", "Connect");
    assert_eq!(rt.state.setup_place(), place);
    see(&rt, "Connected");
    see(&rt, "Password");
    see(&rt, "Continue");
    assert!(rt.state.form.as_ref().unwrap().text["password"].text.is_empty());
    type_into(&mut rt, "name", "2");
    assert!(!sees(&rt, "Connected") && !sees(&rt, "Continue"));
    see(&rt, "Connect");
}

#[test]
fn import_preview_and_back_do_not_accept_a_library_or_site() {
    let stage = Stage::new(&[
        ("GET /api/state", state(Step::Folders, true)),
        ("GET /api/connections", Says::Body(200, NOTHING_CONNECTED.into())),
        ("POST /api/setup/import", Says::File("import.json")),
    ]);
    let mut rt = open(&stage, Route::Home);
    press(&mut rt, "radio", "Import");
    press_starting(&mut rt, "button", "Import from Sonarr");
    see(&rt, "Couldn’t find Sonarr");
    type_into(&mut rt, "address", "media.example:8989");
    type_into(&mut rt, "key", "example");
    press(&mut rt, "button", "Connect");
    see(&rt, "1 show from Sonarr");
    press(&mut rt, "button", "Back");
    assert!(!rt.state.setup.imports.any());
    assert_eq!(import_actions(&stage), ["find", "discard", "read"]);
    assert!(sent(&stage, Method::Put).is_empty());
    rt.update(|m, _| m.setup_open(Step::Source));
    settle(&mut rt);
    press(&mut rt, "button", "Import from Prowlarr");
    type_into(&mut rt, "address", "media.example:9696");
    type_into(&mut rt, "key", "example");
    press(&mut rt, "button", "Connect");
    press(&mut rt, "button", "Back");
    assert!(!rt.state.setup.imports.any());
    assert!(sent(&stage, Method::Put).is_empty());
}

#[test]
fn import_review_starts_without_a_backlog_and_preserves_an_explicit_choice() {
    let scene = proof::scenes().into_iter().find(|s| s.name == "import-tracking").unwrap();
    let mut rt = scene.app().headless_runtime((PHONE.0, 2000.), Env::new(false, 1.));
    scene.play(&mut rt);
    see(&rt, "0 of 3 selected");
    see(&rt, "Quality rules pause downloads for 1 tracked show, even in dry run.");
    see(&rt, "3 missing episodes across 1 show");
    press_starting(&mut rt, "button", "Review shows");
    press_starting(&mut rt, "button", "Harbour Lights");
    see(&rt, "Season 5");
    press_starting(&mut rt, "switch", "Get 3 missing episodes");
    press(&mut rt, "button", "Keep selection");
    press(&mut rt, "button", "Back to tracking");
    see(&rt, "3 of 3 selected");
    see(&rt, "3 missing episodes selected");
    assert!(!sees(&rt, "Requests off"));
}

#[test]
fn import_turns_on_dry_run_before_folders_and_applies_only_after_review() {
    let stage = Stage::new(&[
        ("GET /api/state", state(Step::Folders, true)),
        ("GET /api/connections", Says::Body(200, NOTHING_CONNECTED.into())),
        ("PUT /api/dry-run", Says::File("dry-run.on.json")),
        ("POST /api/setup/import", Says::File("import.json")),
    ]);
    let mut rt = open(&stage, Route::Home);
    press(&mut rt, "radio", "Import");
    press_starting(&mut rt, "button", "Import from Sonarr");
    see(&rt, "Couldn’t find Sonarr");
    type_into(&mut rt, "address", "media.example:8989");
    type_into(&mut rt, "key", "example");
    press(&mut rt, "button", "Connect");
    press(&mut rt, "button", "Use 1 show");
    let puts = sent(&stage, Method::Put);
    assert_eq!(puts.iter().map(|a| a.path.as_str()).collect::<Vec<_>>(), ["/api/dry-run", "/api/folders"]);
    assert!(rt.state.setup.imports.any());
    see(&rt, "Step 2 of 8");
    rt.update(|m, _| m.setup_open(Step::Done));
    settle(&mut rt);
    see(&rt, "Step 8 of 8");
    see(&rt, "0 of 3 selected");
    press(&mut rt, "button", "Keep tracking choices");
    press(&mut rt, "button", "Review, All steps");
    press(&mut rt, "button", "Tracking");
    see(&rt, "0 of 3 selected");
    press(&mut rt, "button", "Keep tracking choices");
    assert_eq!(import_actions(&stage), ["find", "discard", "read"]);
    press(&mut rt, "button", "Open in dry run");
    assert_eq!(import_actions(&stage), ["find", "discard", "read"]);
    press(&mut rt, "button", "Keep 1 paused");
    press(&mut rt, "button", "Open in dry run");
    let applies = sent(&stage, Method::Post).into_iter().filter(|a| a.path == "/api/setup/import").collect::<Vec<_>>();
    assert_eq!(import_actions(&stage), ["find", "discard", "read", "apply"]);
    let body = applies.last().unwrap().body.as_ref().unwrap();
    assert_eq!(body["action"], "apply");
    assert_eq!(
        body["choices"][0],
        serde_json::json!({
            "ticket":"example","root":"/media/tv","local":"/media/tv","quality":true,"tracking":true,"upcoming":true,
            "missing":[],"paused":[],"stop_future":[],"relaxed":[],"links":[]
        })
    );
}

fn import_screen(name: &str) -> Runtime<Model> {
    let scene = proof::scenes().into_iter().find(|s| s.name == name).unwrap();
    let mut rt = scene.app().headless_runtime((PHONE.0, 2400.), Env::new(false, 1.));
    scene.play(&mut rt);
    rt
}

#[test]
fn import_distinguishes_observed_omissions_from_other_settings_and_updates_the_folder_counts() {
    let mut rt = import_screen("import-library");
    see(&rt, "Importing");
    assert!(!sees(&rt, "Not importing"));
    see(&rt, "Harbour Lights");
    see(&rt, "Tags on 1 show");
    see(&rt, "For filtering the library only");
    assert!(!sees(&rt, "downloader") && !sees(&rt, "blocklists"));
    press(&mut rt, "button", "Other settings left in Sonarr");
    see(&rt, "Excluded if configured");
    see(&rt, "blocklists");
    press(&mut rt, "button", "Other settings left in Sonarr");
    assert!(!sees(&rt, "blocklists"));
    press(&mut rt, "radio", "Skip tracking");
    see(&rt, "Tags on 1 show");
    see(&rt, "Not importing");
    see(&rt, "Tracking off");
    assert!(!sees(&rt, "1 tracked"));
    let mut rt = import_screen("import-exclusions");
    see(&rt, "Tags on 2 films");
    assert!(!sees(&rt, "Unavailable tags"));
    see(&rt, "2 tracked · 1 untracked");
    see(&rt, "2 films on file · 1 without a file");
    see(&rt, "1 film in other folders");
    press(&mut rt, "radio", "/archive");
    see(&rt, "Unavailable tags on 1 film");
    assert!(!sees(&rt, "Tags on 2 films"));
    see(&rt, "1 film from Radarr");
    see(&rt, "3 films in other folders");
    see(&rt, "1 tracked · 0 untracked");
    see(&rt, "1 film on file");
    assert!(!sees(&rt, "without a file"));
}

#[test]
fn import_shows_each_quality_rule_and_changes_the_pause_only_for_the_selected_preference() {
    let mut rt = import_screen("import-rules");
    see(&rt, "Web HD · 1 show");
    see(&rt, "Minimum score · 50");
    see(&rt, "Dual audio · 100");
    see(&rt, "Hardcoded subtitles · -500");
    see(&rt, "WEB releases only");
    see(&rt, "Custom format rules");
    see(&rt, "Downloads paused for 1 show");
    see(&rt, "Dry run skips download decisions");
    press_starting(&mut rt, "switch", "Use resolution only");
    assert!(!sees(&rt, "Downloads paused for"));
    assert!(!sees(&rt, "Dry run skips download decisions"));
    see(&rt, "These rules won’t apply");
    press_starting(&mut rt, "switch", "Use resolution only");
    see(&rt, "Downloads paused for 1 show");
    press_starting(&mut rt, "switch", "Use Sonarr preferences");
    see(&rt, "Library defaults apply");
    see(&rt, "Downloads won’t pause");
    assert!(!sees(&rt, "Downloads paused for"));
    let rt = import_screen("import-film-rules");
    for resolution in ["SD only", "720p only", "1080p only", "4K only"] {
        see(&rt, resolution);
    }
}

#[test]
fn import_sites_sends_only_the_missing_site_key_with_its_preview_index() {
    let mut preview = example("import.json");
    preview["links"] = serde_json::json!([
        {"name":"North","address":"https://north.example","part":"newznab","user":"","category":"","needs_key":false},
        {"name":"South","address":"https://south.example","part":"newznab","user":"","category":"","needs_key":true},
    ]);
    let stage = Stage::new(&[
        ("GET /api/state", state(Step::Source, true)),
        ("GET /api/connections", Says::Body(200, NOTHING_CONNECTED.into())),
        ("PUT /api/dry-run", Says::File("dry-run.on.json")),
        ("POST /api/setup/import", Says::Body(200, preview.to_string())),
    ]);
    let mut rt = open(&stage, Route::Home);
    press(&mut rt, "button", "Import from Prowlarr");
    see(&rt, "Couldn’t find Prowlarr");
    type_into(&mut rt, "address", "media.example:9696");
    type_into(&mut rt, "key", "mock-manager");
    press(&mut rt, "button", "Connect");
    assert!(disabled(&rt, "Use 2 sites"));
    assert!(!sees(&rt, "North API key"));
    see(&rt, "South API key");
    type_into(&mut rt, "secret-link-Prowlarr-1", "mock-site");
    press(&mut rt, "button", "Use 2 sites");
    rt.update(|m, _| m.setup_open(Step::Done));
    settle(&mut rt);
    press(&mut rt, "button", "Open in dry run");
    let posts = sent(&stage, Method::Post);
    let apply = posts.iter().find_map(|a| a.body.as_ref().filter(|b| b["action"] == "apply")).unwrap();
    assert!(!apply.to_string().contains("mock-manager"));
    assert_eq!(
        apply["choices"][0]["links"],
        serde_json::json!([
            {"index":0,"key":"","address":"","folder":""},
            {"index":1,"key":"mock-site","address":"","folder":""}
        ])
    );
}

#[test]
fn import_keeps_disabled_sites_separate_from_unticked_sites_and_downloader_settings() {
    let mut rt = import_screen("import-sites");
    see(&rt, "6 sites from Prowlarr");
    see(&rt, "Direct site addresses and API keys");
    for label in ["Northern Lights", "Paper Kite", "Tidepool", "Ember Bay", "Reel Garden", "Cedar NZB", "Disabled in Prowlarr"] {
        see(&rt, label);
    }
    assert_eq!(rt.elements().iter().filter(|e| e.text.as_deref() == Some("Arrtery can’t search these sites directly")).count(), 1);
    assert!(!sees(&rt, "Not selected"));
    press(&mut rt, "button", "Edit selection");
    press_starting(&mut rt, "switch", "Northern Lights");
    press(&mut rt, "button", "Done");
    see(&rt, "Not selected");
    see(&rt, "Disabled in Prowlarr");
    see(&rt, "Use 2 sites");
    assert!(!sees(&rt, "Cookies"));
    press(&mut rt, "button", "Other settings left in Prowlarr");
    see(&rt, "Cookies and proxy settings");
    let mut rt = import_screen("import-sites-edit");
    see(&rt, "Northern Lights API key");
    assert!(disabled(&rt, "Use 2 sites"));
    type_into(&mut rt, "secret-link-Prowlarr-0", "example");
    assert!(!disabled(&rt, "Use 2 sites"));
    press_starting(&mut rt, "switch", "Northern Lights");
    press_starting(&mut rt, "switch", "Paper Kite");
    press(&mut rt, "button", "Done");
    see(&rt, "No sites selected");
    see(&rt, "Not selected");
    assert!(disabled(&rt, "Use 0 sites"));
    assert!(!sees(&rt, "Northern Lights API key"));
    let mut rt = import_screen("import-downloader");
    see(&rt, "Disabled in Sonarr");
    see(&rt, "Harbour Queue");
    see(&rt, "saved API key");
    assert!(!sees(&rt, "Cedar NZB"));
    press(&mut rt, "button", "Edit selection");
    type_into(&mut rt, "host-link-Sonarr-0", "media.example");
    see(&rt, "New address, new API key");
    assert!(!sees(&rt, "saved API key"));
}

#[test]
fn import_details_follow_tracking_choices_and_exclude_unconfirmed_connections() {
    let mut rt = import_screen("import-tracking");
    see(&rt, "New seasons for 1 show");
    see(&rt, "1 episode exception");
    press_starting(&mut rt, "switch", "Follow upcoming releases");
    see(&rt, "Upcoming episodes off");
    assert!(!sees(&rt, "New seasons for 1 show"));
    rt.update(|m, _| m.setup_open(Step::Done));
    settle(&mut rt);
    press(&mut rt, "button", "Keep tracking choices");
    press_starting(&mut rt, "button", "Import details");
    see(&rt, "Upcoming episodes off");
    see(&rt, "Requests off");
    see(&rt, "3 missing episodes across 1 show");
    see(&rt, "The show is included");
    assert!(!sees(&rt, "Prowlarr") && !sees(&rt, "SABnzbd"));
    press(&mut rt, "button", "Back to review");
    see(&rt, "Open in dry run");
    let mut rt = import_screen("import-ready");
    press_starting(&mut rt, "button", "Import details");
    see(&rt, "Northern Lights");
    see(&rt, "Ember Bay");
    see(&rt, "Disabled in Prowlarr");
    see(&rt, "Harbour Queue");
    assert!(!sees(&rt, "Edit selection"));
    see(&rt, "Direct search sites");
    see(&rt, "SABnzbd from Sonarr");
    see(&rt, "1080p only");
    see(&rt, "Downloads paused for 1 show");
}

#[test]
fn import_discards_a_hidden_replacement_when_the_downloader_returns_to_its_original_address() {
    let stage = Stage::new(&[
        ("GET /api/state", state(Step::Downloader, true)),
        ("GET /api/connections", Says::Body(200, NOTHING_CONNECTED.into())),
        ("PUT /api/dry-run", Says::File("dry-run.on.json")),
        ("POST /api/setup/import", Says::File("import.json")),
    ]);
    let mut rt = open(&stage, Route::Home);
    press_starting(&mut rt, "button", "Import from Sonarr");
    see(&rt, "Couldn’t find Sonarr");
    type_into(&mut rt, "address", "media.example:8989");
    type_into(&mut rt, "key", "example");
    press(&mut rt, "button", "Connect");
    press_starting(&mut rt, "switch", "SABnzbd");
    type_into(&mut rt, "host-link-Sonarr-0", "media.example");
    type_into(&mut rt, "secret-link-Sonarr-0", "unused");
    clear(&mut rt, "host-link-Sonarr-0");
    see(&rt, "saved API key");
    press(&mut rt, "button", "Use downloader");
    rt.update(|m, _| m.setup_open(Step::Done));
    settle(&mut rt);
    press(&mut rt, "button", "Open in dry run");
    let applies = sent(&stage, Method::Post).into_iter().filter(|a| a.path == "/api/setup/import").collect::<Vec<_>>();
    assert_eq!(import_actions(&stage), ["find", "discard", "read", "apply"]);
    let link = &applies.last().unwrap().body.as_ref().unwrap()["choices"][0]["links"][0];
    assert!(link["address"] == "" && link["key"] == "");
}

#[test]
fn import_pages_large_libraries_and_skipped_names_without_changing_the_selection() {
    let mut preview = example("import.json");
    preview["titles"] = (1..=28)
        .map(|id| {
            let mut title = preview["titles"][0].clone();
            title["name"] = format!("Voyage {id}").into();
            title["id"] = id.into();
            title
        })
        .collect();
    preview["omissions"] = serde_json::json!([{"kind":"title","reason":"Missing identifier",
        "names":["Garden","Mountain","Wind","Twilight","Breeze","Short","Long"]}]);
    let stage = Stage::new(&[
        ("GET /api/state", state(Step::Folders, true)),
        ("GET /api/connections", Says::Body(200, NOTHING_CONNECTED.into())),
        ("POST /api/setup/import", Says::Body(200, preview.to_string())),
    ]);
    let mut rt = open(&stage, Route::Home);
    press(&mut rt, "radio", "Import");
    press_starting(&mut rt, "button", "Import from Sonarr");
    type_into(&mut rt, "address", "media.example:8989");
    type_into(&mut rt, "key", "example");
    press(&mut rt, "button", "Connect");
    see(&rt, "Voyage 6");
    assert!(!sees(&rt, "Voyage 7"));
    press(&mut rt, "button", "View all 28");
    see(&rt, "Voyage 25");
    press(&mut rt, "button", "Next");
    see(&rt, "Voyage 28");
    see(&rt, "26–28 of 28");
    press(&mut rt, "button", "Previous");
    see(&rt, "Voyage 25");
    press(&mut rt, "button", "Show fewer");
    see(&rt, "Missing identifier");
    assert!(!sees(&rt, "Long"));
    press(&mut rt, "button", "View all 7");
    see(&rt, "Long");
    see(&rt, "Use 28 shows");
}

#[test]
fn import_explains_every_skipped_site_even_when_none_can_transfer() {
    let mut preview = example("import.json");
    preview["links"] = serde_json::json!([]);
    preview["omissions"] = serde_json::json!([
        {"kind":"site","reason":"Arrtery can’t search these sites directly","names":["Tide"]},
        {"kind":"site","reason":"Disabled","names":["Cedar NZB"]},
    ]);
    let stage = Stage::new(&[
        ("GET /api/state", state(Step::Source, true)),
        ("GET /api/connections", Says::Body(200, NOTHING_CONNECTED.into())),
        ("POST /api/setup/import", Says::Body(200, preview.to_string())),
    ]);
    let mut rt = open(&stage, Route::Home);
    press(&mut rt, "button", "Import from Prowlarr");
    type_into(&mut rt, "address", "media.example:9696");
    type_into(&mut rt, "key", "example");
    press(&mut rt, "button", "Connect");
    see(&rt, "2 sites from Prowlarr");
    see(&rt, "Arrtery can’t search this site directly");
    see(&rt, "Tide");
    see(&rt, "Disabled in Prowlarr");
    see(&rt, "Cedar NZB");
    assert!(!sees(&rt, "Edit selection") && !sees(&rt, "Use 0 sites"));
    press(&mut rt, "button", "Set up manually");
    assert_eq!(import_actions(&stage).last().unwrap(), "discard");
    see(&rt, "Import from Prowlarr");
    assert!(!rt.state.setup.imports.any());
}
