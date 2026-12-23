//! Presses the buttons, without a window, in front of the examples.

use arrtery_app::api::Failure;
use arrtery_app::api::asks::{Method, RawAsk};
use arrtery_app::api::events::Event;
use arrtery_app::api::types::*;
use arrtery_app::model::{Model, Route};
use arrtery_app::proof::{self, DESK, PHONE, Says, Stage, settle};
use rune::{Env, Runtime, TextEdit};

fn open(stage: &Stage, route: Route) -> Runtime<Model> {
    // As wide as a phone, and tall enough that nothing has to be scrolled to first.
    let mut rt = stage.app(route).headless_runtime((PHONE.0, 1600.0), Env::new(false, 1.0));
    settle(&mut rt);
    rt
}
fn press(rt: &mut Runtime<Model>, role: &str, name: &str) {
    rt.click_by_role(role, name);
    settle(rt);
}
fn sees(rt: &Runtime<Model>, words: &str) -> bool {
    rt.elements().iter().any(|e| !e.exiting && e.text.as_deref().is_some_and(|t| t.contains(words)))
}
#[track_caller]
fn see(rt: &Runtime<Model>, words: &str) {
    assert!(sees(rt, words), "{words:?} is not on screen:\n{}", proof::tree(rt));
}
fn sent(stage: &Stage, method: Method) -> Vec<RawAsk> {
    stage.asked.lock().unwrap().iter().filter(|a| a.method == method).cloned().collect()
}
fn asked(stage: &Stage, path: &str) -> usize {
    stage.asked.lock().unwrap().iter().filter(|a| a.path == path).count()
}
fn state(setup: Step, signed_in: bool) -> Says {
    Says::Body(200, serde_json::json!({"version": "0.1.0", "setup": setup, "signed_in": signed_in}).to_string())
}
fn no(status: u16, code: &str, said: &str) -> Says {
    Says::Body(status, serde_json::json!({"error": {"code": code, "said": said, "field": null}}).to_string())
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
    see(&rt, "Fill in your name first.");
    assert!(sent(&stage, Method::Post).is_empty(), "nothing is sent while something is missing");

    rt.update(|m, _| {
        m.sign_in.name = TextEdit::new(" Robin ");
        m.sign_in.password = TextEdit::new("nope");
    });
    press(&mut rt, "button", "Sign in");
    see(&rt, "That name and password do not go together.");
    assert_eq!(sent(&stage, Method::Post)[0].body.as_ref().unwrap()["name"], "Robin");

    stage.say("POST /api/session", Says::File("session.json"));
    stage.say("GET /api/state", state(Step::Done, true));
    press(&mut rt, "button", "Sign in");
    see(&rt, "Salt and Satellites is ready to watch.");
    assert!(rt.state.sign_in.password.text.is_empty(), "the password is not kept");
}

#[test]
fn an_answer_that_says_signed_out_leads_to_the_sign_in() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Home);
    stage.say("GET /api/titles", no(401, "signed_out", "Sign in first."));
    press(&mut rt, "link", "Library");
    see(&rt, "Good to see you.");
}

#[test]
fn yes_and_no_go_to_the_server_and_come_back_when_it_refuses() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Requests);
    press(&mut rt, "button", "Yes to Moth Season");
    see(&rt, "Moth Season is on the list.");
    see(&rt, "Noor asked for something.");
    let post = &sent(&stage, Method::Post)[0];
    assert_eq!((post.path.as_str(), &post.body.as_ref().unwrap()["do"]), ("/api/wants/71", &"approve".into()));

    stage.say("POST /api/wants/70", no(422, "full", "There is no room for this one."));
    press(&mut rt, "button", "No to The Night Gardeners");
    see(&rt, "There is no room for this one.");
    see(&rt, "Noor asked for something.");
}

#[test]
fn setup_carries_on_where_it_stopped() {
    let stage =
        Stage::new(&[("GET /api/state", state(Step::Grabber, true)), ("GET /api/connections", Says::Body(200, NOTHING_CONNECTED.into()))]);
    let mut rt = open(&stage, Route::Home);
    see(&rt, "5 of 7");
    see(&rt, "What does the downloading?");
    press(&mut rt, "button", "Back");
    see(&rt, "Where should arrtery look?");
    press(&mut rt, "button", "Do this later");
    see(&rt, "What does the downloading?");
    let posts = sent(&stage, Method::Post);
    assert_eq!(posts.len(), 1);
    assert_eq!(posts[0].body.as_ref().unwrap()["at"], "grabber", "going back does not make the server forget how far we were");
}

#[test]
fn a_connection_done_before_is_shown_and_can_be_changed_without_its_secret() {
    let stage = Stage::new(&[("GET /api/state", state(Step::Grabber, true))]);
    let mut rt = open(&stage, Route::Home);
    see(&rt, "SABnzbd is connected.");
    press(&mut rt, "button", "Change it");
    see(&rt, "Connect SABnzbd.");
    press(&mut rt, "button", "Connect");
    assert_eq!(sent(&stage, Method::Post)[0].body.as_ref().unwrap()["id"], 3, "a try can use the secret the server has");
    let put = &sent(&stage, Method::Put)[0];
    assert_eq!(put.path, "/api/connections/3");
    let settings = &put.body.as_ref().unwrap()["settings"];
    assert_eq!(settings["address"], "http://192.168.1.10:8080");
    assert!(settings.get("key").is_none(), "a secret left alone is left out: {settings}");
}

#[test]
fn a_connection_is_tried_before_it_is_kept() {
    let stage = Stage::new(&[
        ("GET /api/state", state(Step::Grabber, true)),
        ("GET /api/connections", Says::Body(200, NOTHING_CONNECTED.into())),
        ("POST /api/connections/try", Says::File("try.failed.json")),
    ]);
    let mut rt = open(&stage, Route::Home);
    rt.click("sabnzbd");
    settle(&mut rt);
    press(&mut rt, "button", "Connect");
    see(&rt, "Address is still empty.");
    assert!(sent(&stage, Method::Post).is_empty());

    let fill = |rt: &mut Runtime<Model>, key: &str, words: &str| {
        rt.update(|m, _| *m.form.as_mut().unwrap().text.get_mut(key).unwrap() = TextEdit::new(words))
    };
    fill(&mut rt, "address", "http://192.168.1.10:8080");
    fill(&mut rt, "key", "wrong");
    press(&mut rt, "button", "Connect");
    see(&rt, "SABnzbd answered, but it does not accept this key. Copy the API Key, not the NZB Key just below it.");
    assert_eq!(
        sent(&stage, Method::Post).iter().map(|p| p.path.as_str()).collect::<Vec<_>>(),
        ["/api/connections/try"],
        "a connection that fails is not kept"
    );

    stage.say("POST /api/connections/try", Says::File("try.json"));
    press(&mut rt, "button", "Connect");
    see(&rt, "arrtery can talk to SABnzbd 4.5.");
    let posts: Vec<_> = sent(&stage, Method::Post).into_iter().map(|p| p.path).collect();
    assert_eq!(posts, ["/api/connections/try", "/api/connections/try", "/api/connections"]);
    press(&mut rt, "button", "Continue");
    see(&rt, "How good should it look?");
}

#[test]
fn the_form_is_drawn_from_the_parts_own_settings() {
    let stage =
        Stage::new(&[("GET /api/state", state(Step::Grabber, true)), ("GET /api/connections", Says::Body(200, NOTHING_CONNECTED.into()))]);
    let mut rt = open(&stage, Route::Home);
    rt.click("sabnzbd");
    settle(&mut rt);
    assert!(!sees(&rt, "Category"), "what nobody has to touch is folded away");
    press(&mut rt, "button", "More choices");
    see(&rt, "Category");
    press(&mut rt, "radio", "Always first");
    rt.click("check");
    settle(&mut rt);
    let new = rt.state.form.as_ref().unwrap().connection();
    assert_eq!((new.settings["priority"].as_str(), new.settings["check"].as_str()), ("Always first", "false"));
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
    see(&rt, "Plex is connected.");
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
    see(&rt, "Your disk has room for about 230 hours.");
    see(&rt, "about 14 GB an hour");
    press(&mut rt, "button", "Continue");
    let put = sent(&stage, Method::Put).remove(0).body.unwrap();
    assert_eq!(put, serde_json::json!({"tv": {"look": "4k", "size": "standard"}, "films": {"look": "1080p", "size": "best"}}));
    see(&rt, "Which subtitles do you like to have?");
}

#[test]
fn no_subtitles_at_all_skips_where_they_come_from() {
    let stage = Stage::new(&[
        ("GET /api/state", state(Step::Subtitles, true)),
        ("GET /api/languages", Says::Body(200, r#"{"subtitles":["en"],"sound":null}"#.into())),
    ]);
    let mut rt = open(&stage, Route::Home);
    press(&mut rt, "checkbox", "English");
    stage.say("PUT /api/languages", Says::Body(200, r#"{"subtitles":[],"sound":null}"#.into()));
    press(&mut rt, "button", "Continue without subtitles");
    see(&rt, "That’s everything.");
}

/// What the server says changed is fetched again, and only that, and only when it is on screen.
#[test]
fn news_from_the_server_fetches_what_is_on_screen() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Activity);
    let changed = |what: &str| Some(Event { name: "changed".into(), data: format!(r#"{{"what":[{what}]}}"#) });
    let (orders, news, wants) = (asked(&stage, "/api/orders"), asked(&stage, "/api/news"), asked(&stage, "/api/wants?state=asked"));
    rt.update(|m, _| m.heard(changed(r#""orders","title:12""#)));
    settle(&mut rt);
    assert_eq!(asked(&stage, "/api/orders"), orders + 1);
    assert_eq!(asked(&stage, "/api/news"), news);
    assert_eq!(asked(&stage, "/api/titles/12"), 0);
    // The count beside Requests is on every screen.
    rt.update(|m, _| m.heard(changed(r#""wants""#)));
    settle(&mut rt);
    assert_eq!(asked(&stage, "/api/wants?state=asked"), wants + 1);
    // A line that opened again may have missed anything.
    rt.update(|m, _| m.heard(None));
    settle(&mut rt);
    assert_eq!(
        (asked(&stage, "/api/orders"), asked(&stage, "/api/news"), asked(&stage, "/api/wants?state=asked")),
        (orders + 2, news + 1, wants + 2)
    );
    // Rubbish changes nothing.
    rt.update(|m, _| m.heard(Some(Event { name: "changed".into(), data: "oops".into() })));
}

#[test]
fn who_is_watching_comes_with_the_event_itself() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Home);
    let before = asked(&stage, "/api/now");
    rt.update(|m, _| m.heard(Some(Event { name: "playing".into(), data: r#"{"sittings":[]}"#.into() })));
    settle(&mut rt);
    assert!(rt.state.now.value.as_ref().unwrap().sittings.is_empty());
    assert_eq!(asked(&stage, "/api/now"), before);
}

#[test]
fn a_failure_keeps_what_was_on_screen() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Library);
    see(&rt, "Paper Harbour");
    stage.say("GET /api/titles", Says::Nothing);
    rt.update(|m, _| m.fetch_titles());
    settle(&mut rt);
    see(&rt, "Paper Harbour");
    assert_eq!(rt.state.titles.failed, Some(Failure::Away));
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
                r#"{{"titles":[{{"id":{id},"kind":"film","title":"Another","year":2020,"poster":null,"status":"here","said":null,"here":1,"of":1,"added":0}}],"total":318,"next":{next}}}"#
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
    see(&rt, "All 8 episodes are here");
    see(&rt, "Fog Signal");
}
