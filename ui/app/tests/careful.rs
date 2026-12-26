//! What somebody new trips over: a button that says it did something, words that blame the wrong thing, and a way back
//! that is none.

mod common;

use arrtery_app::api::asks::Method;
use arrtery_app::api::types::*;
use arrtery_app::model::{Corner, Model, Route};
use arrtery_app::proof::{DESK, PHONE, Says, Stage, settle};
use arrtery_app::words;
use common::*;
use rune::{Env, Key, Runtime, TextEdit};
use serde_json::{Value, json};

fn state(setup: Step, signed_in: bool) -> Says {
    Says::Body(200, json!({"version": "0.1.0", "setup": setup, "signed_in": signed_in, "build": null}).to_string())
}
/// The examples, but arrtery brings no keys of its own.
fn keyless() -> Vec<(&'static str, Says)> {
    let mut parts = example("parts.json");
    for part in parts["parts"].as_array_mut().unwrap() {
        match part["id"].as_str().unwrap() {
            "tmdb" => part["settings"][0]["needed"] = true.into(),
            "opensubtitles" => {
                part["not_yet"] = "Not yet: OpenSubtitles gives every program a key, and arrtery does not have its own so far.".into()
            }
            _ => {}
        }
    }
    let tmdb = json!({"id": 8, "part": "tmdb", "name": "TMDB", "role": "catalogue", "settings": {}, "snag": null});
    vec![
        ("GET /api/parts", Says::Body(200, parts.to_string())),
        ("GET /api/connections", Says::Body(200, json!({"connections": [tmdb]}).to_string())),
    ]
}
fn known(change: impl Fn(&mut Value)) -> Says {
    let mut it = example("recognition.json");
    change(&mut it);
    Says::Body(200, it.to_string())
}

/// What is in a secret box is told to nobody, so this looks at how wide it is drawn: dots are all alike, letters are not.
#[test]
fn show_shows_what_was_typed() {
    let wide = |words: &str, shown: bool| {
        let stage = Stage::new(&[("GET /api/state", state(Step::Owner, false))]);
        let mut rt = open(&stage, Route::Home);
        type_into(&mut rt, "password", "ii");
        if shown {
            press(&mut rt, "button", "Show a password");
            see(&rt, "Hide");
        }
        // Also what is typed after that.
        type_into(&mut rt, "password", words);
        rt.elements().iter().find(|e| e.focused).and_then(|e| e.caret).expect("a caret in the box")[0]
    };
    assert_eq!(wide("iiii", false), wide("WWWW", false), "hidden, nobody can tell what it is");
    assert!(wide("WWWW", true) > wide("iiii", true) + 20.0, "shown, it can be read");
}

#[test]
fn a_refused_password_keeps_the_keyboard() {
    let weak = r#"{"error":{"code":"weak_password","said":"Everybody tries that one first.","field":"password"}}"#;
    let stage = Stage::new(&[("GET /api/state", state(Step::Owner, false)), ("POST /api/setup/owner", Says::Body(422, weak.into()))]);
    let mut rt = open(&stage, Route::Home);
    type_into(&mut rt, "name", "Robin");
    type_into(&mut rt, "password", "password1");
    press(&mut rt, "button", "Start");
    see(&rt, "Everybody tries that one first.");
    assert!(rt.elements().iter().any(|e| e.focused && e.path.contains("/password/box/")), "{}", focus(&rt));
}

#[test]
fn whoever_comes_second_can_sign_in() {
    let taken = no(409, "taken", "This arrtery has an owner already. Sign in instead.");
    let stage = Stage::new(&[("GET /api/state", state(Step::Owner, false)), ("POST /api/setup/owner", taken)]);
    let mut rt = open(&stage, Route::Home);
    type_into(&mut rt, "name", "Robin");
    type_into(&mut rt, "password", "a sentence nobody knows");
    stage.say("GET /api/state", state(Step::Folders, false));
    press(&mut rt, "button", "Start");
    see(&rt, "Good to see you.");
    see(&rt, "This arrtery has an owner already. Sign in instead.");
    assert_eq!((rt.state.sign_in.name.text.as_str(), rt.state.sign_in.password.text.as_str()), ("Robin", ""));
}

#[test]
fn what_went_wrong_is_said_above_the_button_that_was_pressed() {
    let stage = Stage::new(&[
        ("GET /api/state", state(Step::Grabber, true)),
        ("GET /api/connections", Says::Body(200, r#"{"connections":[]}"#.into())),
        ("POST /api/connections/try", Says::Nothing),
    ]);
    let mut rt = stage.app(Route::Home).headless_runtime(PHONE, Env::new(false, 1.0));
    settle(&mut rt);
    rt.click("sabnzbd");
    settle(&mut rt);
    press(&mut rt, "button", "More choices");
    rt.update(|m, _| {
        for (key, words) in [("address", "http://192.0.2.10:8080"), ("key", "k")] {
            *m.form.as_mut().unwrap().text.get_mut(key).unwrap() = TextEdit::new(words);
        }
    });
    settle(&mut rt);
    press(&mut rt, "button", "Connect");
    let at =
        |fits: &dyn Fn(&str) -> bool| rt.elements().into_iter().rfind(|e| e.text.as_deref().is_some_and(fits)).expect("on screen").rect;
    let (said, button) = (at(&|t| t.contains("arrtery is not answering")), at(&|t| t == "Connect"));
    assert!(said[1] > 0.0 && said[1] + said[3] <= button[1] && button[1] < PHONE.1, "{said:?} above {button:?}, both on screen");
}

/// The path may be long, and the button lies over the end of the page.
#[test]
fn what_is_wrong_with_a_folder_is_not_hidden_behind_the_button() {
    let long = "/srv/".to_owned() + &"a very long name of a folder/".repeat(9);
    let mut folders = example("folders.json");
    for which in ["tv", "films"] {
        folders[which]["path"] = format!("{long}{which}").into();
    }
    let said = format!("{long}films is inside {long}tv, so every film would be taken for a show. Choose two folders side by side.");
    let wrong = json!({"error": {"code": "inside", "said": said, "field": "films"}}).to_string();
    for (route, setup) in [(Route::Home, Step::Folders), (Route::Setting(Corner::Folders), Step::Done)] {
        let stage = Stage::new(&[
            ("GET /api/state", state(setup, true)),
            ("GET /api/folders", Says::Body(200, folders.to_string())),
            ("PUT /api/folders", Says::Body(422, wrong.clone())),
        ]);
        let mut rt = stage.app(route).headless_runtime(PHONE, Env::new(false, 1.0));
        settle(&mut rt);
        rt.update(|m, _| m.set_folder(Kind::Film, Some("/srv/films".into())));
        settle(&mut rt);
        let all = rt.elements();
        let e = all.iter().find(|e| e.text.as_deref().is_some_and(|t| t.contains("Choose two folders side by side"))).unwrap();
        // All of it, or as much as there is room for: its end is what says what to do.
        let (end, seen) = (e.rect[1] + e.rect[3], e.visible[1] + e.visible[3]);
        assert!(seen >= end - 1.0, "{setup:?}: ends at {end} and is seen up to {seen}");
    }
}

#[test]
fn two_folders_can_change_places_in_one_go() {
    let same = r#"{"error":{"code":"same_folder","said":"Shows and films need a folder each.","field":"films"}}"#;
    let stage = Stage::new(&[("PUT /api/folders", Says::Body(422, same.into()))]);
    let mut rt = open(&stage, Route::Setting(Corner::Folders));
    let tv = rt.state.folders.value.as_ref().unwrap().tv.as_ref().unwrap().path.clone();
    let films = rt.state.folders.value.as_ref().unwrap().films.as_ref().unwrap().path.clone();
    let chosen = tv.clone();
    rt.update(move |m, _| m.set_folder(Kind::Film, Some(chosen)));
    settle(&mut rt);
    see(&rt, "Shows and films need a folder each.");
    stage.say("PUT /api/folders", Says::File("folders.json"));
    press(&mut rt, "button", "Swap the two");
    assert_eq!(sent(&stage, Method::Put).pop().unwrap().body.unwrap(), json!({"tv": films, "films": tv}));
    assert!(!sees(&rt, "Swap the two"));
}

#[test]
fn whoever_begins_with_nothing_makes_both_folders_with_one_press() {
    let empty = r#"{"path":"/srv/media","up":"/srv","folders":[]}"#;
    let made =
        r#"{"path":"/srv/media","up":"/srv","folders":[{"name":"films","path":"/srv/media/films"},{"name":"tv","path":"/srv/media/tv"}]}"#;
    let stage = Stage::new(&[
        ("GET /api/state", state(Step::Folders, true)),
        ("GET /api/folders", Says::File("folders.empty.json")),
        ("GET /api/browse", Says::Body(200, empty.into())),
        ("POST /api/browse", no(422, "not_allowed", "arrtery may not put anything into /srv/media.")),
    ]);
    let mut rt = open(&stage, Route::Home);
    press(&mut rt, "button", "Choose the folder for shows");
    see(&rt, "No folders in here yet.");
    press(&mut rt, "button", "Make \u{201c}films\u{201d} and \u{201c}tv\u{201d} here");
    see(&rt, "arrtery may not put anything into /srv/media.");
    stage.say("POST /api/browse", Says::Body(200, made.into()));
    press(&mut rt, "button", "Make \u{201c}films\u{201d} and \u{201c}tv\u{201d} here");
    assert_eq!(sent(&stage, Method::Post).pop().unwrap().body.unwrap(), json!({"path": "/srv/media", "names": ["films", "tv"]}));
    assert_eq!(sent(&stage, Method::Put).pop().unwrap().body.unwrap(), json!({"tv": "/srv/media/tv", "films": "/srv/media/films"}));
    see(&rt, "Where do your shows and films live?");
}

#[test]
fn a_folder_is_made_where_somebody_looks_and_they_are_in_it_then() {
    let stage = Stage::new(&[
        ("GET /api/state", state(Step::Folders, true)),
        ("POST /api/browse", Says::Body(200, r#"{"path":"/media","up":"/","folders":[{"name":"series","path":"/media/series"}]}"#.into())),
    ]);
    let mut rt = open(&stage, Route::Home);
    press(&mut rt, "button", "Change the folder for shows");
    // They have folders already, so nobody offers to make both.
    assert!(!sees(&rt, "Starting with nothing?"));
    press(&mut rt, "button", "Make a folder here");
    press(&mut rt, "button", "Make it");
    assert!(sent(&stage, Method::Post).is_empty(), "one without a name is not made");
    type_into(&mut rt, "new-folder", " series ");
    press(&mut rt, "button", "Make it");
    assert_eq!(sent(&stage, Method::Post).pop().unwrap().body.unwrap(), json!({"path": "/media", "names": ["series"]}));
    assert_eq!(asked(&stage, "/api/browse?path=%2Fmedia%2Fseries"), 1);
}

#[test]
fn a_second_site_goes_beside_the_first_one_in_setup_and_is_called_what_it_calls_itself() {
    let stage = Stage::new(&[
        ("GET /api/state", state(Step::Source, true)),
        ("GET /api/connections", Says::Body(200, r#"{"connections":[]}"#.into())),
        (
            "POST /api/connections/try",
            Says::Body(200, r#"{"ok":true,"said":"It works.","hints":[],"field":null,"list":null,"name":"Harbour Index"}"#.into()),
        ),
    ]);
    let mut rt = open(&stage, Route::Home);
    let fill = |rt: &mut Runtime<Model>, part: &str| {
        rt.click(part);
        settle(rt);
        for (key, words) in [("address", "http://192.0.2.10:9696/4/api"), ("key", "example")] {
            rt.update(|m, _| *m.form.as_mut().unwrap().text.get_mut(key).unwrap() = TextEdit::new(words));
        }
        settle(rt);
        press(rt, "button", "Connect");
    };
    fill(&mut rt, "newznab");
    let kept = |stage: &Stage| sent(stage, Method::Post).into_iter().rfind(|a| a.path == "/api/connections").unwrap().body.unwrap();
    assert_eq!(kept(&stage)["name"], "Harbour Index");
    press(&mut rt, "button", "Add another site");
    see(&rt, "Where should arrtery look?");
    see(&rt, "That is all of them");
    fill(&mut rt, "torznab");
    assert_eq!(sent(&stage, Method::Post).iter().filter(|a| a.path == "/api/connections").count(), 2);
    // The way back leads to the first one and then to the step before.
    press(&mut rt, "button", "Back");
    see(&rt, "Where should arrtery look?");
    press(&mut rt, "button", "Back");
    see(&rt, "What do you watch with?");
}

#[test]
fn a_name_of_their_own_is_behind_more_choices_and_goes_before_any_other() {
    let stage = Stage::new(&[
        ("GET /api/state", state(Step::Grabber, true)),
        ("GET /api/connections", Says::Body(200, r#"{"connections":[]}"#.into())),
    ]);
    let mut rt = open(&stage, Route::Home);
    rt.click("sabnzbd");
    settle(&mut rt);
    assert!(!sees(&rt, "What to call it here"));
    press(&mut rt, "button", "More choices");
    see(&rt, "What to call it here");
    for (key, words) in [("address", "http://192.0.2.10:8080"), ("key", "example")] {
        rt.update(|m, _| *m.form.as_mut().unwrap().text.get_mut(key).unwrap() = TextEdit::new(words));
    }
    type_into(&mut rt, "called", "Attic");
    press(&mut rt, "button", "Connect");
    assert_eq!(sent(&stage, Method::Post).pop().unwrap().body.unwrap()["name"], "Attic");
}

#[test]
fn every_question_of_setup_begins_at_its_first_words() {
    let stage = Stage::new(&[("GET /api/state", state(Step::Quality, true))]);
    let mut rt = stage.app(Route::Home).headless_runtime((390.0, 560.0), Env::new(false, 1.0));
    settle(&mut rt);
    let top = |rt: &Runtime<Model>, words: &str| {
        rt.elements().iter().find(|e| !e.exiting && e.text.as_deref() == Some(words)).unwrap_or_else(|| panic!("{words}")).rect[1]
    };
    let before = top(&rt, "How good should it look?");
    rt.wheel(195.0, 300.0, -600.0);
    settle(&mut rt);
    assert!(top(&rt, "How good should it look?") < before - 100.0, "it was scrolled");
    press(&mut rt, "button", "Continue");
    assert_eq!(top(&rt, "Which subtitles do you like to have?"), before);
}

#[test]
fn folders_that_look_swapped_are_asked_about_in_place_of_what_is_in_them() {
    let stage = Stage::new(&[("GET /api/recognition", known(|r| r["odd"] = json!(["films"])))]);
    let mut rt = open(&stage, Route::Home);
    see(&rt, "Did you swap the folders?");
    see(&rt, "looks like shows");
    press(&mut rt, "button", "No, they are films");
    let said = sent(&stage, Method::Put).pop().unwrap().body.unwrap();
    assert_eq!(said["sure"], json!(["films"]));
    stage.say("GET /api/recognition", Says::File("recognition.json"));
    rt.update(|m, _| m.heard(changed(r#""recognition""#)));
    settle(&mut rt);
    assert!(!sees(&rt, "Did you swap"));
}

#[test]
fn films_are_given_a_key_in_setup_as_long_as_arrtery_has_none() {
    let mut say = keyless();
    say.push(("GET /api/state", state(Step::Folders, true)));
    let stage = Stage::new(&say);
    let mut rt = open(&stage, Route::Home);
    press(&mut rt, "button", "Continue");
    see(&rt, "What are your films called?");
    see(&rt, "Get a key at themoviedb.org");
    press(&mut rt, "button", "Back");
    see(&rt, "Where do your shows and films live?");
    press(&mut rt, "button", "Continue");
    press(&mut rt, "button", "Connect");
    see(&rt, "is still empty.");
    press(&mut rt, "button", "Do this later");
    see(&rt, "What do you watch with?");
    // What was left out is said at the end, and what nobody can have is not offered.
    rt.update(|m, _| m.setup_open(Step::Subtitles));
    settle(&mut rt);
    press_starting(&mut rt, "button", "Continue with");
    see(&rt, "Almost everything.");
    see(&rt, "Your films stay without names until you give arrtery a key for TMDB.");
    see(&rt, "Subtitles are not looked for yet.");
    assert!(!sees(&rt, "Where do subtitles come from?"));
}

/// The browser's Back does what the arrow does, and only at the first question it leaves.
#[test]
fn back_in_the_browser_goes_one_question_back() {
    let stage = Stage::new(&[
        ("GET /api/state", state(Step::Source, true)),
        ("GET /api/connections", Says::Body(200, r#"{"connections":[]}"#.into())),
    ]);
    let mut rt = open(&stage, Route::Home);
    let urls = |rt: &mut Runtime<Model>| rt.take_history_requests().iter().map(|r| format!("{r:?}")).collect::<Vec<_>>();
    assert!(urls(&mut rt).is_empty(), "the page somebody came to is there already");
    press(&mut rt, "button", "Do this later");
    see(&rt, "What does the downloading?");
    rt.click("sabnzbd");
    settle(&mut rt);
    see(&rt, "Connect your SABnzbd.");
    let pushed = urls(&mut rt);
    assert!(pushed.len() == 2 && pushed[0].contains("#/setup/1") && pushed[1].contains("#/setup/2"), "{pushed:?}");
    let back = |rt: &mut Runtime<Model>, to: &'static str| {
        rt.update(move |m, tx| m.travelled(to, tx));
        settle(rt);
    };
    back(&mut rt, "http://nas:4747/#/setup/1");
    see(&rt, "What does the downloading?");
    back(&mut rt, "http://nas:4747/");
    see(&rt, "Where should arrtery look?");
    assert!(urls(&mut rt).is_empty(), "going back writes nothing down");
    // The arrow leaves an entry over, and the next question takes it.
    press(&mut rt, "button", "Do this later");
    assert_eq!(urls(&mut rt).len(), 1);
    press(&mut rt, "button", "Back");
    see(&rt, "Where should arrtery look?");
    press(&mut rt, "button", "Do this later");
    assert!(urls(&mut rt).is_empty());
    back(&mut rt, "http://nas:4747/");
    see(&rt, "Where should arrtery look?");
}

/// The same in Settings: out of the folder or the form, and only then out of the page.
#[test]
fn back_in_the_browser_leaves_one_thing_at_a_time_in_settings() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Settings);
    let urls = |rt: &mut Runtime<Model>| rt.take_history_requests().iter().map(|r| format!("{r:?}")).collect::<Vec<_>>().join(" ");
    let back = |rt: &mut Runtime<Model>, to: &'static str| {
        rt.update(move |m, tx| m.travelled(to, tx));
        settle(rt);
    };
    press(&mut rt, "link", "Add a media server");
    assert!(urls(&mut rt).contains("#/settings/connect/media-server"));
    rt.click("jellyfin");
    settle(&mut rt);
    see(&rt, "Connect your Jellyfin.");
    assert!(urls(&mut rt).contains("#/settings/connect/media-server/+1"));
    back(&mut rt, "http://nas:4747/#/settings/connect/media-server");
    see(&rt, "What do you watch with?");
    assert_eq!(urls(&mut rt), "", "the browser knows already");
    back(&mut rt, "http://nas:4747/#/settings");
    see(&rt, "Add a media server");
    // Whoever takes the arrow and then the browser's Back wants to leave.
    press(&mut rt, "link", "Add a media server");
    rt.click("jellyfin");
    settle(&mut rt);
    press(&mut rt, "button", "Back");
    see(&rt, "What do you watch with?");
    back(&mut rt, "http://nas:4747/#/settings/connect/media-server");
    see(&rt, "Add a media server");
    // Forward leads to the page. What was filled in is not kept.
    back(&mut rt, "http://nas:4747/#/settings/connect/media-server/+1");
    see(&rt, "What do you watch with?");
    // A folder that is being picked.
    rt.update(|m, tx| m.go(Route::Setting(Corner::Folders), tx));
    rt.update(|m, _| m.pick(Kind::Film, None));
    settle(&mut rt);
    see(&rt, "Use /media");
    back(&mut rt, "http://nas:4747/#/settings/folders");
    see(&rt, "Where your shows and films live.");
}

#[test]
fn what_is_there_without_a_name_is_not_said_to_be_missing() {
    let titles = json!({"titles": [], "total": 0, "here": 0, "next": null, "unknown": 62, "unnamed": ["Slow Thunder (2013)"]}).to_string();
    let why = "arrtery cannot look up films without a key for TMDB.";
    let ill = json!({"connections": [{"id": 8, "part": "tmdb", "name": "TMDB", "role": "catalogue", "snag": {"cause": "setup", "said": why, "until": null}}], "roots": [], "backups": {"last": null, "snag": null}});
    let finds = json!({"looking": false, "found": [], "snag": {"cause": "setup", "said": why, "until": null}});
    let stage = Stage::new(&[
        ("GET /api/titles", Says::Body(200, titles)),
        ("GET /api/health", Says::Body(200, ill.to_string())),
        ("GET /api/find", Says::Body(200, finds.to_string())),
    ]);
    let mut rt = open(&stage, Route::Library);
    rt.update(|m, _| {
        m.search = TextEdit::new("thunder");
        m.look_for();
        m.find();
    });
    settle(&mut rt);
    see(&rt, "arrtery does not know all your films and shows yet.");
    assert!(!sees(&rt, "is not in your library"));
    // Both notices lead to where it can be mended.
    press_starting(&mut rt, "link", "\u{201c}Slow Thunder (2013)\u{201d} is in your folders. Films need a key before");
    assert_eq!(rt.state.route, Route::Setting(Corner::Connection(8)));
}

#[test]
fn a_question_says_what_the_videos_are_called_and_knows_a_show_from_a_film() {
    let mut shows = example("find.json");
    for f in shows["found"].as_array_mut().unwrap() {
        f["kind"] = "show".into();
    }
    let title = shows["found"][0]["title"].as_str().unwrap().to_owned();
    let stage = Stage::new(&[
        ("GET /api/recognition", Says::File("recognition.first.json")),
        ("GET /api/find", Says::Body(200, shows.to_string())),
    ]);
    let mut rt = open(&stage, Route::Questions);
    rt.update(|m, _| {
        m.hand.put_off = m.recognition.value.as_ref().unwrap().unclear[..3].iter().map(|u| format!("folder-{}", u.id)).collect();
    });
    settle(&mut rt);
    see(&rt, "holiday 2019");
    see(&rt, "uncle falls in.mp4");
    rt.update(|m, _| {
        m.look_up = TextEdit::new("kettle");
        m.find();
    });
    settle(&mut rt);
    see(&rt, &title);
    see(&rt, "Shows live in the other folder");
    assert!(!sees(&rt, "Nothing is called"));
}

/// Tab goes to the answer that is chosen, or it reads as if the first one were.
#[test]
fn tab_enters_a_group_at_the_chosen_answer() {
    let stage = Stage::new(&[]);
    let mut rt = stage.app(Route::Setting(Corner::Quality)).headless_runtime(DESK, Env::new(false, 1.0));
    settle(&mut rt);
    let q = rt.state.quality.value.clone().unwrap();
    let chosen = [words::look(q.tv.look), words::size(q.tv.size), words::look(q.films.look), words::size(q.films.size)];
    assert_ne!(chosen[0], "720p", "the first answer is not the one that is chosen, or this proves nothing");
    let mut met = Vec::new();
    for _ in 0..30 {
        key(&mut rt, Key::Tab);
        settle(&mut rt);
        if let Some(e) = rt.elements().into_iter().find(|e| e.focused && e.role == "radio") {
            met.push(e.accessible_name.unwrap());
        }
        if met.len() == 4 {
            break;
        }
    }
    assert_eq!(met, chosen, "one stop for each question");
}

#[test]
fn what_does_not_fit_is_said_before_it_is_asked_for() {
    let mut folders = example("folders.json");
    folders["tv"]["free_bytes"] = 17_000_000_000_u64.into();
    let stage = Stage::new(&[("GET /api/folders", Says::Body(200, folders.to_string()))]);
    let rt = open(&stage, Route::Found(Kind::Show, "tvmaze:900044".into()));
    see(&rt, "That does not fit");
    see(&rt, "17 GB free");
}

#[test]
fn a_film_that_is_not_out_says_when_it_comes() {
    let mut film = example("title.wanted.json");
    film["status"] = "not_out".into();
    film["said"] = Value::Null;
    film["unit"]["status"] = "not_out".into();
    film["unit"]["said"] = Value::Null;
    film["unit"]["airs"] = "2027-01-01".into();
    let stage = Stage::new(&[("GET /api/titles/31", Says::Body(200, film.to_string()))]);
    see(&open(&stage, Route::Title(31)), "Comes out on 1 January. arrtery gets it as soon as it is there");
}

#[test]
fn a_show_that_is_on_every_day_goes_by_its_days() {
    let mut show = example("title.json");
    show["seasons"][0]["number"] = 2026.into();
    for (i, unit) in show["seasons"][0]["units"].as_array_mut().unwrap().iter_mut().enumerate() {
        unit["title"] = format!("Episode {}", 30 + i).into();
        unit["airs"] = format!("2026-12-{:02}", 14 + i).into();
    }
    show["unsure"][0]["videos"][0]["could_be"][0]["label"] = "2026-12-14".into();
    let mut overview = example("overview.json");
    overview["soon"][0]["label"] = overview["soon"][0]["day"].clone();
    let stage = Stage::new(&[
        ("GET /api/titles/12", Says::Body(200, show.to_string())),
        ("GET /api/overview", Says::Body(200, overview.to_string())),
    ]);
    let rt = open(&stage, Route::Title(12));
    see(&rt, "14 December");
    assert!(!sees(&rt, "Season 2026") && !sees(&rt, "Episode 30") && !sees(&rt, "2026-12-14"));
    let rt = open(&stage, Route::Home);
    see(&rt, "New episode");
}

#[test]
fn a_part_that_is_not_built_yet_is_no_trouble() {
    let unbuilt = || no(404, "not_built", "This part of arrtery is not built yet.");
    let stage = Stage::new(&[("GET /api/wants", unbuilt()), ("GET /api/orders", unbuilt())]);
    let rt = open(&stage, Route::Requests);
    see(&rt, "Requests come later.");
    see(&open(&stage, Route::Activity), "Downloading is not built yet");
}

#[test]
fn keys_for_programs_can_end_with_the_password() {
    let stage = Stage::new(&[("PUT /api/owner", Says::File("owner.changed.json"))]);
    let mut rt = open(&stage, Route::Setting(Corner::Password));
    type_into(&mut rt, "password", "correct horse");
    type_into(&mut rt, "new", "battery staple");
    press_starting(&mut rt, "switch", "End the ");
    press(&mut rt, "button", "Change it");
    assert_eq!(sent(&stage, Method::Put).pop().unwrap().body.unwrap()["end_keys"], json!(true));
}
