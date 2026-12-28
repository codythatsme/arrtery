//! Changing things in Settings, without a window, in front of the examples.

mod common;

use arrtery_app::api::asks::Method;
use arrtery_app::api::events::{Event, LOST};
use arrtery_app::api::types::{Approve, Role};
use arrtery_app::model::{Corner, Model, Route};
use arrtery_app::proof::{Says, Stage, settle};
use common::*;
use rune::{Runtime, TextEdit};
use serde_json::json;

const TWO: &str = r#"{"connections":[
    {"id":2,"part":"newznab","name":"Example Index","role":"source","settings":{"address":"https://api.example.org","key":{"set":true}},"problem":null},
    {"id":3,"part":"sabnzbd","name":"SABnzbd","role":"downloader","settings":{"address":"http://192.0.2.10:8080","key":{"set":true}},"problem":null},
    {"id":6,"part":"newznab","name":"Lantern Index","role":"source","settings":{"address":"https://api.example.net","key":{"set":true}},"problem":null}]}"#;

#[test]
fn every_notice_leads_to_the_thing_it_is_about() {
    for start in [Route::Home, Route::Activity, Route::Settings] {
        let stage = Stage::new(&[("GET /api/health", Says::File("health.trouble.json"))]);
        let mut rt = open(&stage, start.clone());
        press_starting(&mut rt, "link", "SABnzbd. SABnzbd rejects this API key");
        assert_eq!(rt.state.route, Route::Setting(Corner::Connection(3)), "from {start:?}");
        see(&rt, "SABnzbd rejects this API key. Find it under Config, General.");
        rt.update(move |m, _| m.turn_to(start.clone()));
        settle(&mut rt);
        press_starting(&mut rt, "link", "Shows. Disk for shows not found.");
        assert_eq!(rt.state.route, Route::Setting(Corner::Folders));
    }
}

#[test]
fn a_connection_is_changed_with_the_form_of_setup() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Settings);
    press_starting(&mut rt, "link", "SABnzbd");
    assert_eq!(focus(&rt), "SABnzbd");
    assert!(!sees(&rt, "Save"), "there is nothing to save yet");

    press(&mut rt, "button", "Test");
    see(&rt, "Connected");
    let tried = sent(&stage, Method::Post).remove(0);
    assert_eq!((tried.path.as_str(), &tried.body.as_ref().unwrap()["id"]), ("/api/connections/try", &3.into()));
    assert!(sent(&stage, Method::Put).is_empty(), "trying keeps nothing");

    stage.say("POST /api/connections/try", Says::File("try.failed.json"));
    rt.update(|m, _| *m.form.as_mut().unwrap().text.get_mut("key").unwrap() = TextEdit::new("wrong"));
    settle(&mut rt);
    press(&mut rt, "button", "Save");
    see(&rt, "SABnzbd rejects this API key");
    assert!(sent(&stage, Method::Put).is_empty(), "what does not work is not kept");

    stage.say("POST /api/connections/try", Says::File("try.json"));
    press(&mut rt, "button", "Save");
    let put = sent(&stage, Method::Put).remove(0);
    assert_eq!((put.path.as_str(), &put.body.as_ref().unwrap()["settings"]["key"]), ("/api/connections/3", &"wrong".into()));
    see(&rt, "Connected");
    assert!(!sees(&rt, "Save"), "it is saved");
}

#[test]
fn another_one_is_added_and_leads_back() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Settings);
    press(&mut rt, "link", "Add a media server");
    see(&rt, "Media servers");
    rt.click("jellyfin");
    settle(&mut rt);
    see(&rt, "Jellyfin");
    press(&mut rt, "button", "Back");
    see(&rt, "Media servers");
    rt.click("jellyfin");
    settle(&mut rt);
    rt.update(|m, _| {
        let form = m.form.as_mut().unwrap();
        *form.text.get_mut("address").unwrap() = TextEdit::new("http://192.0.2.10:8096");
        *form.text.get_mut("key").unwrap() = TextEdit::new("example");
    });
    press(&mut rt, "button", "Connect");
    see(&rt, "Connected");
    assert_eq!(sent(&stage, Method::Post).last().unwrap().path, "/api/connections");
    press(&mut rt, "button", "Done");
    see(&rt, "All working");
}

/// Two hundred films at once are rarely what somebody means who connects their watchlist.
#[test]
fn a_list_of_years_is_asked_about_before_anything_is_kept() {
    let stage = Stage::new(&[]);
    stage.say("POST /api/connections/try", Says::File("try.list.json"));
    let mut rt = open(&stage, Route::Setting(Corner::Connect(Role::Requests)));
    rt.update(|m, _| {
        let form = m.form.as_mut().unwrap();
        form.by_hand = true;
        *form.text.get_mut("token").unwrap() = TextEdit::new("example-token");
    });
    settle(&mut rt);
    press(&mut rt, "button", "Connect");
    see(&rt, "214 titles on the list");
    see(&rt, "180 yours");
    see(&rt, "2,310 episodes and 52 films, about 5.5 TB");
    assert!(sent(&stage, Method::Post).iter().all(|a| a.path == "/api/connections/try"), "nothing is kept before they say so");
    press_starting(&mut rt, "button", "New additions only");
    let kept = sent(&stage, Method::Post).pop().unwrap();
    assert_eq!((kept.path.as_str(), &kept.body.as_ref().unwrap()["begin"]), ("/api/connections", &"new".into()));
    see(&rt, "Connected");
}

/// A list of three may be all the seasons of three shows, and one of three films is nothing to ask about.
#[test]
fn a_short_list_is_asked_about_when_it_takes_much_room() {
    for (ask, begin) in [(true, "new"), (false, "usual")] {
        let stage = Stage::new(&[]);
        let list = format!(r#"{{"count":3,"yours":3,"films":0,"episodes":124,"about_bytes":210000000000,"ask":{ask}}}"#);
        stage.say(
            "POST /api/connections/try",
            Says::Body(200, format!(r#"{{"ok":true,"said":"","hints":[],"field":null,"list":{list},"waits":null,"name":null}}"#)),
        );
        let mut rt = open(&stage, Route::Setting(Corner::Connect(Role::Requests)));
        rt.update(|m, _| {
            let form = m.form.as_mut().unwrap();
            form.by_hand = true;
            *form.text.get_mut("token").unwrap() = TextEdit::new("example-token");
        });
        settle(&mut rt);
        press(&mut rt, "button", "Connect");
        if ask {
            see(&rt, "124 episodes, about 210 GB");
            press_starting(&mut rt, "button", "New additions only");
        }
        assert_eq!(sent(&stage, Method::Post).pop().unwrap().body.unwrap()["begin"], begin);
    }
}

/// Somebody asked for much before there was anything to fetch it with. The moment it is connected is the moment it begins.
#[test]
fn what_has_waited_for_a_downloader_is_said_before_it_begins() {
    let stage = Stage::new(&[]);
    let waits = "3 films and 124 episodes, about 210 GB";
    stage.say(
        "POST /api/connections/try",
        Says::Body(200, format!(r#"{{"ok":true,"said":"","hints":[],"field":null,"list":null,"waits":"{waits}","name":null}}"#)),
    );
    let mut rt = open(&stage, Route::Setting(Corner::Connect(Role::Downloader)));
    press_starting(&mut rt, "button", "SABnzbd");
    rt.update(|m, _| {
        let form = m.form.as_mut().unwrap();
        *form.text.get_mut("address").unwrap() = TextEdit::new("http://sab.example:8080");
        *form.text.get_mut("key").unwrap() = TextEdit::new("example-key");
    });
    settle(&mut rt);
    press(&mut rt, "button", "Connect");
    see(&rt, waits);
    press_starting(&mut rt, "button", "Not yet");
    assert!(sent(&stage, Method::Post).iter().all(|a| a.path == "/api/connections/try"));
    press(&mut rt, "button", "Connect");
    press_starting(&mut rt, "button", "Connect and download");
    assert_eq!(sent(&stage, Method::Post).last().unwrap().path, "/api/connections");
}

/// And later they may have the rest of it.
#[test]
fn what_was_left_alone_on_a_list_can_be_taken_later() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Setting(Corner::Connection(4)));
    see(&rt, "214 older titles skipped");
    assert!(!sees(&rt, "Save"), "there is nothing to save yet");
    press(&mut rt, "radio", "Everything");
    press(&mut rt, "button", "Save");
    let put = sent(&stage, Method::Put).remove(0);
    assert_eq!((put.path.as_str(), &put.body.as_ref().unwrap()["begin"]), ("/api/connections/4", &"all".into()));
}

/// Whether an empty field shows this.
fn stands_in_a_field(rt: &rune::Runtime<arrtery_app::model::Model>, words: &str) -> bool {
    rt.accessibility_tree().nodes.iter().any(|(_, n)| n.placeholder() == Some(words))
}

/// What a media server calls the folders is found out by arrtery. The form shows it, and does not take it for something they typed.
#[test]
fn what_arrtery_found_out_about_folders_is_shown_and_not_sent_back() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Setting(Corner::Connection(1)));
    let by_itself = |rt: &rune::Runtime<arrtery_app::model::Model>| {
        rt.elements().iter().filter(|e| e.text.as_deref() == Some("Found automatically")).count()
    };
    assert!(stands_in_a_field(&rt, "/data/movies") && stands_in_a_field(&rt, "/data/series"));
    assert_eq!(by_itself(&rt), 2);
    assert!(!sees(&rt, "Save"), "there is nothing to save yet");
    rt.update(|m, _| *m.form.as_mut().unwrap().text.get_mut("tv_there").unwrap() = TextEdit::new("/mnt/tv"));
    settle(&mut rt);
    assert!(!stands_in_a_field(&rt, "/data/series"), "what they typed goes first");
    assert_eq!(by_itself(&rt), 1);
    press(&mut rt, "button", "Save");
    let put = sent(&stage, Method::Put).remove(0).body.unwrap()["settings"].clone();
    assert_eq!((put.get("films_there"), &put["tv_there"]), (None, &"/mnt/tv".into()));

    // Nobody has found it out yet, and then somebody does while they look at the page.
    let mut all: serde_json::Value = serde_json::from_str(include_str!("../../../contract/connections.json")).unwrap();
    all["connections"][0]["found"] = json!({});
    let stage = Stage::new(&[("GET /api/connections", Says::Body(200, all.to_string()))]);
    let mut rt = open(&stage, Route::Setting(Corner::Connection(1)));
    press(&mut rt, "button", "More");
    see(&rt, "Example: /data/films");
    stage.say("GET /api/connections", Says::File("connections.json"));
    rt.update(|m, _| m.heard(Some(arrtery_app::api::events::Event { name: "changed".into(), data: r#"{"what":["connections"]}"#.into() })));
    settle(&mut rt);
    assert!(stands_in_a_field(&rt, "/data/movies"));
}

/// arrtery knows by itself where it is reached, and somebody may know better.
#[test]
fn links_lead_where_they_say() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Setting(Corner::Address));
    assert!(!sees(&rt, "Example:"), "the one they came by stands in the field");
    rt.update(|m, _| m.desk.links.as_mut().unwrap().address = TextEdit::new("http://nas:4747"));
    settle(&mut rt);
    press(&mut rt, "button", "Save");
    let put = sent(&stage, Method::Put).remove(0);
    assert_eq!((put.path.as_str(), put.body.unwrap()), ("/api/address", json!({"address": "http://nas:4747", "links": true})));
    see(&rt, "Saved");
}

/// Where there is one way to do it, that is no question.
#[test]
fn an_account_is_added_without_choosing_where() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Setting(Corner::Connect(Role::Subtitles)));
    see(&rt, "OpenSubtitles");
    press(&mut rt, "button", "Back");
    see(&rt, "All working");
}

/// Two kinds of site and three programs, each with a line that says what it is for.
#[test]
fn a_site_and_a_program_are_chosen_by_what_they_are_for() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Setting(Corner::Connect(Role::Source)));
    see(&rt, "Usenet search sites");
    rt.click("torznab");
    settle(&mut rt);
    see(&rt, "Torznab site");
    let mut rt = open(&stage, Route::Setting(Corner::Connect(Role::Downloader)));
    see(&rt, "Built in, needs a news server account");
    rt.click("qbittorrent");
    settle(&mut rt);
    see(&rt, "qBittorrent");
    assert!(!sees(&rt, "Seeding"), "a good default needs no question");
    press(&mut rt, "button", "More");
    // What an answer means stands beside it.
    see(&rt, "At most 2 weeks");
    see(&rt, "Ratio 2:1");
}

#[test]
fn removing_a_connection_says_what_is_lost_and_asks_once_more() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Setting(Corner::Connection(2)));
    press(&mut rt, "button", "Remove");
    see(&rt, "Your only search site");
    assert_eq!(focus(&rt), "Cancel", "the harmless answer has the keyboard");
    press(&mut rt, "button", "Cancel");
    assert!(!sees(&rt, "Your only search site"));
    assert!(sent(&stage, Method::Delete).is_empty());

    stage.say("DELETE /api/connections/2", no(503, "busy", "Not right now."));
    press(&mut rt, "button", "Remove");
    press_in(&mut rt, "sure", "button", "Remove");
    see(&rt, "Not right now.");
    assert_eq!(rt.state.route, Route::Setting(Corner::Connection(2)));

    stage.say("DELETE /api/connections/2", Says::File("done.json"));
    stage.say("GET /api/connections", Says::Body(200, r#"{"connections":[]}"#.into()));
    press_in(&mut rt, "sure", "button", "Remove");
    see(&rt, "Removed");
    see(&rt, "No search site");
}

#[test]
fn which_site_goes_first_can_be_changed_and_changes_back_when_refused() {
    let stage = Stage::new(&[("GET /api/connections", Says::Body(200, TWO.into()))]);
    let mut rt = open(&stage, Route::Setting(Corner::Connection(6)));
    see(&rt, "Priority");
    press(&mut rt, "button", "Earlier: Lantern Index");
    assert_eq!(sent(&stage, Method::Post)[0].body.as_ref().unwrap()["ids"], serde_json::json!([6, 2]), "only the ones of its kind");
    let names = |rt: &rune::Runtime<arrtery_app::model::Model>| {
        rt.state.connections.value.as_ref().unwrap().connections.iter().map(|c| c.id).collect::<Vec<_>>()
    };
    assert_eq!(names(&rt), [6, 3, 2]);
    stage.say("POST /api/connections/order", no(503, "busy", "Not right now."));
    press(&mut rt, "button", "Later: Lantern Index");
    see(&rt, "Not right now.");
    assert_eq!(names(&rt), [2, 3, 6], "it is what the server says it is");
}

#[test]
fn quality_exclusions_are_independent_of_resuming_score_pauses() {
    let mut quality = example("quality.json");
    quality["holds"] = json!({"shows":42, "films":989, "other":7});
    for resume in [false, true] {
        let stage = Stage::new(&[("GET /api/quality", Says::Body(200, quality.to_string()))]);
        let mut rt = open(&stage, Route::Settings);
        press_starting(&mut rt, "link", "Release exclusions. Unsupported scores");
        see(&rt, "Custom format scores aren’t supported");
        see(&rt, "42 shows and 989 films");
        see(&rt, "7 titles");
        assert!(disabled(&rt, "Save"));
        press_starting(&mut rt, "switch", "Full discs");
        press_starting(&mut rt, "switch", "3D releases");
        press_starting(&mut rt, "switch", "Remuxes");
        press_starting(&mut rt, "switch", "Remuxes");
        if resume {
            press_starting(&mut rt, "switch", "Resume 1,031 titles");
        }
        assert!(sent(&stage, Method::Put).is_empty());
        press(&mut rt, "button", "Save");
        let body = sent(&stage, Method::Put).pop().unwrap().body.unwrap();
        assert_eq!(body["exclude"], json!({"full_disc":true, "three_d":true, "remux":false}));
        assert_eq!(body["resume_scores"], if resume { 1031 } else { 0 });
    }
}

#[test]
fn folders_quality_and_languages_are_changed_with_the_questions_of_setup() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Settings);
    press_starting(&mut rt, "link", "Shows. /media/tv");
    press(&mut rt, "button", "Change the folder for films");
    see(&rt, "Films folder");
    press(&mut rt, "button", "Use /media");
    let put = sent(&stage, Method::Put).remove(0).body.unwrap();
    assert_eq!(put, serde_json::json!({"tv": "/media/tv", "films": "/media"}), "the other one stays");
    press(&mut rt, "button", "Remove shows folder");
    see(&rt, "files stay");
    press_in(&mut rt, "sure", "button", "Remove");
    assert_eq!(sent(&stage, Method::Put).pop().unwrap().body.unwrap(), serde_json::json!({"tv": null, "films": "/media/films"}));
    press(&mut rt, "button", "Back");

    press_starting(&mut rt, "link", "Films. 1080p, best");
    assert!(disabled(&rt, "Save"));
    rt.click_by_role_in("Films", "radio", "4K");
    settle(&mut rt);
    press(&mut rt, "button", "Save");
    assert_eq!(sent(&stage, Method::Put).pop().unwrap().body.unwrap()["films"], serde_json::json!({"resolution": "4k", "size": "best"}));
    see(&rt, "Saved");
    assert_eq!(rt.state.route, Route::Settings);

    press_starting(&mut rt, "link", "Languages. English and Dutch");
    press(&mut rt, "checkbox", "Dutch");
    rt.click("sound-fr");
    settle(&mut rt);
    press(&mut rt, "button", "Save");
    assert_eq!(
        sent(&stage, Method::Put).pop().unwrap().body.unwrap(),
        serde_json::json!({"subtitles": ["en"], "sound": "fr", "sdh": "either", "foreign": false, "only_new": false})
    );
}

#[test]
fn what_else_matters_is_read_as_it_was_typed() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Settings);
    press_starting(&mut rt, "link", "More rules. Never cam, upscaled");
    type_into(&mut rt, "avoid", ", screener");
    type_into(&mut rt, "most_gb_per_hour", "a lot");
    press(&mut rt, "button", "Save");
    see(&rt, "Enter a number, such as 12 or 4.5");
    assert!(sent(&stage, Method::Put).is_empty());
    clear(&mut rt, "most_gb_per_hour");
    type_into(&mut rt, "most_gb_per_hour", "4,5");
    press_starting(&mut rt, "switch", "Upgrade copies without asking");
    press(&mut rt, "button", "Save");
    assert_eq!(
        sent(&stage, Method::Put).remove(0).body.unwrap(),
        serde_json::json!({"avoid": ["cam", "upscaled", "screener"], "prefer": [], "most_gb_per_hour": 4.5, "replace_by_itself": true})
    );
}

#[test]
fn people_can_be_trusted_and_it_is_taken_back_when_refused() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Settings);
    press_starting(&mut rt, "link", "People. Always approved: Sam");
    rt.click_by_role_in("person-3", "radio", "Always approve");
    settle(&mut rt);
    see(&rt, "Saved");
    let put = &sent(&stage, Method::Put)[0];
    assert_eq!((put.path.as_str(), &put.body.as_ref().unwrap()["approve"]), ("/api/requesters/3", &"always".into()));
    stage.say("PUT /api/requesters/2", no(503, "busy", "Not right now."));
    rt.click_by_role_in("person-2", "radio", "Ask me");
    settle(&mut rt);
    see(&rt, "Not right now.");
    let sam = rt.state.requesters.value.as_ref().unwrap().requesters.iter().find(|r| r.id == 2).unwrap().approve;
    assert_eq!(sam, Approve::Always);
}

#[test]
fn the_password_is_changed_and_a_wrong_one_is_said_under_its_field() {
    let stage = Stage::new(&[(
        "PUT /api/owner",
        Says::Body(422, std::fs::read_to_string(arrtery_app::proof::contract().join("error.json")).unwrap()),
    )]);
    let mut rt = open(&stage, Route::Setting(Corner::Password));
    see(&rt, "Robin · signs out other devices");
    press(&mut rt, "button", "Change");
    see(&rt, "Enter your current password");
    type_into(&mut rt, "password", "correct horse");
    type_into(&mut rt, "new", "short");
    press(&mut rt, "button", "Change");
    see(&rt, "At least 8 characters");
    assert!(sent(&stage, Method::Put).is_empty());
    type_into(&mut rt, "new", " but long enough");
    press(&mut rt, "button", "Change");
    see(&rt, "Wrong name or password");
    stage.say("PUT /api/owner", Says::File("owner.changed.json"));
    press(&mut rt, "button", "Change");
    see(&rt, "Password changed · 2 API keys still valid");
    assert_eq!(
        sent(&stage, Method::Put).pop().unwrap().body.unwrap(),
        serde_json::json!({"password": "correct horse", "new": "short but long enough"})
    );
    assert!(rt.state.desk.new.text.is_empty(), "no password is kept");
}

#[test]
fn a_key_is_shown_once_and_can_be_ended() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Setting(Corner::Keys));
    press(&mut rt, "button", "Create");
    see(&rt, "Enter a name");
    type_into(&mut rt, "name", "Doorbell");
    press(&mut rt, "button", "Create");
    see(&rt, "arrtery-example-7Qm2xV9tKc4LhR8w");
    press(&mut rt, "button", "Done");
    assert!(!sees(&rt, "arrtery-example-7Qm2xV9tKc4LhR8w"));
    press(&mut rt, "button", "Revoke Backup script");
    see(&rt, "Revoke Backup script?");
    press_in(&mut rt, "sure", "button", "Revoke");
    assert_eq!(sent(&stage, Method::Delete)[0].path, "/api/keys/2");
    see(&rt, "Revoked");
    assert!(!rt.elements().iter().any(|e| e.key.as_deref() == Some("key-2") && !e.exiting));
}

/// A form half filled in is nobody's to throw away, whatever the server says changed.
#[test]
fn news_from_the_server_leaves_what_is_being_typed_alone() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Setting(Corner::Connection(3)));
    type_into(&mut rt, "key", "half a k");
    rt.update(|m, _| m.heard(changed(r#""connections","health""#)));
    settle(&mut rt);
    assert_eq!(rt.state.form.as_ref().unwrap().text["key"].text, "half a k");
}

#[test]
fn back_in_settings_the_keyboard_is_where_it_was() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Settings);
    press_starting(&mut rt, "link", "SABnzbd");
    assert_eq!((focus(&rt).as_str(), &rt.state.route), ("SABnzbd", &Route::Setting(Corner::Connection(3))));
    press(&mut rt, "button", "Back");
    assert_eq!((focus(&rt).as_str(), &rt.state.route), ("SABnzbd", &Route::Settings));
}

#[test]
fn who_has_several_servers_says_which() {
    let stage = Stage::new(&[("POST /api/connections/door/t-5d0c2f", Says::File("door.several.json"))]);
    let mut rt = open(&stage, Route::Setting(Corner::Connection(1)));
    press(&mut rt, "button", "Sign in again");
    press(&mut rt, "button", "Sign in with Plex");
    rt.update(|m, _| arrtery_app::form::look_through(m, "t-5d0c2f".into()));
    settle(&mut rt);
    see(&rt, "Choose server");
    assert!(!sent(&stage, Method::Post).iter().any(|p| p.path == "/api/connections/try"), "nothing is tried before they chose");
    press_starting(&mut rt, "button", "Holiday house");
    let put = sent(&stage, Method::Put).remove(0);
    let body = put.body.unwrap();
    assert_eq!(
        (put.path.as_str(), &body["ticket"], &body["settings"]["address"]),
        ("/api/connections/1", &"t-5d0c2f".into(), &"http://192.0.2.77:32400".into())
    );
}

#[test]
fn a_new_disk_is_told_apart_from_one_that_is_only_away() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Setting(Corner::Folders));
    assert!(!sees(&rt, "Disk with"), "nobody is asked while all is well");
    stage.say("GET /api/health", Says::File("health.trouble.json"));
    rt.update(|m, _| m.heard(changed(r#""health""#)));
    settle(&mut rt);
    press(&mut rt, "button", "Disk with shows replaced");
    see(&rt, "Missing shows you requested are downloaded again");
    assert!(sent(&stage, Method::Put).is_empty());
    press(&mut rt, "button", "Replace");
    assert_eq!(
        sent(&stage, Method::Put)[0].body.as_ref().unwrap(),
        &serde_json::json!({"tv": "/media/tv", "films": "/media/films", "anew": ["tv"]})
    );
}

/// Films cannot be looked up without a key, though no setting is needed as far as the form knows.
#[test]
fn what_a_notice_is_about_is_never_folded_away() {
    let one = r#"{"connections":[{"id":8,"part":"tmdb","name":"TMDB","role":"catalogue","settings":{},"problem":null}]}"#;
    let ill = r#"{"connections":[{"id":8,"part":"tmdb","name":"TMDB","role":"catalogue","problem":{"cause":"setup","said":"Films cannot be looked up without a key.","until":null}}],"roots":[],"backups":{"last":null,"problem":null}}"#;
    let stage = Stage::new(&[("GET /api/connections", Says::Body(200, one.into())), ("GET /api/health", Says::Body(200, ill.into()))]);
    let mut rt = open(&stage, Route::Home);
    press_starting(&mut rt, "link", "TMDB key missing");
    see(&rt, "Your own key");
    assert!(!sees(&rt, "More"));
}

#[test]
fn a_catalogue_stays_and_forgets_only_what_was_filled_in() {
    let one = |settings: &str| {
        format!(r#"{{"connections":[{{"id":8,"part":"tmdb","name":"TMDB","role":"catalogue","settings":{settings},"problem":null}}]}}"#)
    };
    let stage = Stage::new(&[("GET /api/connections", Says::Body(200, one("{}")))]);
    let mut rt = open(&stage, Route::Setting(Corner::Connection(8)));
    see(&rt, "TMDB");
    assert!(!sees(&rt, "Remove") && !sees(&rt, "Clear settings"), "there is nothing to forget");
    stage.say("GET /api/connections", Says::Body(200, one(r#"{"key":{"set":true}}"#)));
    rt.update(|m, _| m.heard(changed(r#""connections""#)));
    settle(&mut rt);
    press(&mut rt, "button", "Clear settings");
    see(&rt, "Clear settings?");
    press_in(&mut rt, "sure", "button", "Clear settings");
    assert_eq!(sent(&stage, Method::Delete)[0].path, "/api/connections/8");
    see(&rt, "Removed");
}

/// Somebody who watches on one server and asks through another is one person, and only the owner knows it.
#[test]
fn two_names_can_be_one_person() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Setting(Corner::People));
    press(&mut rt, "button", "Merge Imke");
    see(&rt, "Merge Imke with (cannot be undone):");
    assert!(sent(&stage, Method::Put).is_empty(), "nothing yet");
    stage.say("PUT /api/requesters/5", no(409, "both_ask", "They are two people on one server."));
    press(&mut rt, "button", "Sam and Imke");
    see(&rt, "They are two people on one server.");
    see(&rt, "Imke");
    let put = sent(&stage, Method::Put).pop().unwrap();
    assert_eq!((put.path.as_str(), put.body.unwrap()), ("/api/requesters/5", serde_json::json!({"same_as": 2})));
}

#[test]
fn backups_go_where_the_owner_says_and_what_will_not_do_is_said_there() {
    let away = r#"{"error":{"code":"no_folder","said":"The folder for backups, /mnt/usb, does not exist","field":"folder"}}"#;
    let stage = Stage::new(&[("PUT /api/backups", Says::Body(422, away.into()))]);
    let mut rt = open(&stage, Route::Settings);
    press_starting(&mut rt, "link", "Backups. ");
    assert_eq!(rt.state.route, Route::Setting(Corner::Backups));
    see(&rt, "arrtery-2026-12-24.db");
    see(&rt, "1 older");
    type_into(&mut rt, "folder", "/mnt/usb");
    press(&mut rt, "button", "Save");
    see(&rt, "The folder for backups, /mnt/usb, does not exist");
    stage.say("PUT /api/backups", Says::File("backups.json"));
    press(&mut rt, "button", "Save");
    assert_eq!(sent(&stage, Method::Put).pop().unwrap().body.unwrap(), serde_json::json!({"folder": "/mnt/usb", "keep": 7}));
    assert_eq!(rt.state.route, Route::Settings);
    see(&rt, "Saved");
}

#[test]
fn one_more_backup_is_a_press_and_a_number_that_is_none_is_said_at_once() {
    let stage = Stage::new(&[]);
    let mut rt = open(&stage, Route::Setting(Corner::Backups));
    press(&mut rt, "button", "Back up now");
    see(&rt, "Backed up");
    assert_eq!(sent(&stage, Method::Post)[0].path, "/api/backups");
    type_into(&mut rt, "keep", "x");
    press(&mut rt, "button", "Save");
    see(&rt, "1 to 365 days");
    assert!(sent(&stage, Method::Put).is_empty());
}

#[test]
fn a_backup_that_did_not_come_is_said_where_everything_else_is() {
    let stage = Stage::new(&[("GET /api/health", Says::File("health.trouble.json"))]);
    let mut rt = open(&stage, Route::Settings);
    see(&rt, "Backup failed");
    press_starting(&mut rt, "link", "Backup failed");
    assert_eq!(rt.state.route, Route::Setting(Corner::Backups));
}

/// Asking GitHub is the owner's to switch on, and what it says is no alarm.
#[test]
fn a_newer_version_is_told_only_to_whoever_wants_to_hear_of_it() {
    let stage = Stage::new(&[("PUT /api/updates", Says::File("updates.newer.json"))]);
    let mut rt = open(&stage, Route::Setting(Corner::About));
    assert!(!sees(&rt, "0.2.0"));
    see(&rt, "Linux 6.12.0 on x86_64");
    press_starting(&mut rt, "switch", "Check for updates");
    assert_eq!(sent(&stage, Method::Put).pop().unwrap().body.unwrap(), serde_json::json!({"tell": true}));
    see(&rt, "arrtery 0.2.0 available");
}

#[test]
fn the_update_button_asks_for_the_version_on_screen_and_shows_the_progress() {
    let stage = Stage::new(&[("GET /api/updates", Says::File("updates.newer.json"))]);
    let mut rt = open(&stage, Route::Setting(Corner::About));
    press(&mut rt, "button", "Update");
    let ask = sent(&stage, Method::Post).pop().unwrap();
    assert_eq!((ask.path.as_str(), ask.body.unwrap()), ("/api/updates", serde_json::json!({"version": "0.2.0"})));
    see(&rt, "Downloading 40%");
    let has =
        |rt: &Runtime<Model>, name: &str| rt.elements().iter().any(|e| e.role == "button" && e.accessible_name.as_deref() == Some(name));
    assert!(!has(&rt, "Update"), "one is under way");

    for (progress, words) in [
        (r#"{"step":"checking","percent":null,"files":null}"#, "Checking"),
        (r#"{"step":"waiting","percent":null,"files":1}"#, "Waiting for 1 file"),
        (r#"{"step":"restarting","percent":null,"files":null}"#, "Restarting"),
        (r#"{"step":"something new","percent":null,"files":null}"#, "Updating"),
    ] {
        let mut said = example("updates.downloading.json");
        said["progress"] = serde_json::from_str(progress).unwrap();
        stage.say("GET /api/updates", Says::Body(200, said.to_string()));
        rt.update(|m, _| m.heard(changed("\"updates\"")));
        settle(&mut rt);
        see(&rt, words);
    }
    // Its last word does not always arrive before the line breaks.
    stage.say("GET /api/updates", Says::File("updates.downloading.json"));
    rt.update(|m, _| m.heard(changed("\"updates\"")));
    settle(&mut rt);
    see(&rt, "Downloading 40%");
    rt.update(|m, _| m.heard(Some(Event { name: LOST.into(), data: String::new() })));
    settle(&mut rt);
    see(&rt, "Restarting");
}

#[test]
fn an_update_that_failed_says_why_and_can_be_tried_again() {
    let stage = Stage::new(&[("GET /api/updates", Says::File("updates.failed.json"))]);
    let mut rt = open(&stage, Route::Setting(Corner::About));
    see(&rt, "Update failed");
    see(&rt, "The download is damaged: wrong checksum");
    stage.say("POST /api/updates", no(409, "not_the_newest", "Version 0.2.0 is not available"));
    press(&mut rt, "button", "Update");
    see(&rt, "Version 0.2.0 is not available");
    press(&mut rt, "button", "Update");
    assert_eq!(sent(&stage, Method::Post).len(), 2);
}

#[test]
fn in_docker_the_commands_are_shown_and_no_button() {
    let stage = Stage::new(&[("GET /api/updates", Says::File("updates.docker.json"))]);
    let rt = open(&stage, Route::Setting(Corner::About));
    see(&rt, "docker compose pull, then docker compose up -d");
    assert!(!rt.elements().iter().any(|e| e.role == "button" && e.accessible_name.as_deref() == Some("Update")));
}

/// arrtery's own way to Usenet: somebody has an account by the month, and one by the gigabyte for what that lacks.
fn usenet() -> Stage {
    Stage::new(&[
        ("GET /api/parts", Says::Body(200, arrtery_app::proof::parts_with_ours())),
        ("GET /api/connections", Says::Body(200, arrtery_app::proof::two_ways_to_usenet())),
    ])
}
const WORKS: &str = r#"{"ok":true,"said":"Connected","hints":[],"field":null,"list":null,"name":null}"#;

#[test]
fn news_servers_change_places_and_leave_with_all_that_is_theirs() {
    let stage = usenet();
    stage.say("POST /api/connections/try", Says::Body(200, WORKS.into()));
    let mut rt = open(&stage, Route::Setting(Corner::Connection(32)));
    see(&rt, "arrtery (Usenet)");
    see(&rt, "news.example.com");
    see(&rt, "Backup server");
    assert!(!sees(&rt, "User name"), "each is folded until somebody presses it");
    press(&mut rt, "button", "block.example.net. Backup server");
    press(&mut rt, "button", "Move up");
    press(&mut rt, "button", "Save");
    let settings = &sent(&stage, Method::Put)[0].body.clone().unwrap()["settings"];
    let said = |key: &str| settings.get(key).and_then(|v| v.as_str()).unwrap_or("nothing").to_owned();
    assert_eq!([said("address"), said("reserve"), said("allowance"), said("connections")], ["block.example.net", "true", "500", "nothing"]);
    assert_eq!(
        [said("address.2"), said("reserve.2"), said("allowance.2"), said("connections.2")],
        ["news.example.com", "false", "nothing", "30"]
    );
    assert!(settings.get("password").is_none() && settings.get("password.2").is_none(), "the server knows whose each is");

    let mut rt = open(&stage, Route::Setting(Corner::Connection(32)));
    press(&mut rt, "button", "news.example.com. Priority 1");
    press(&mut rt, "button", "Remove news server");
    see(&rt, "User name");
    press(&mut rt, "button", "Save");
    let settings = sent(&stage, Method::Put).pop().unwrap().body.unwrap()["settings"].clone();
    assert_eq!(settings["address"], "block.example.net");
    assert!(settings.as_object().unwrap().keys().all(|k| !k.contains('.')), "{settings}");
}

/// What stops nothing is said where somebody looks at the downloader, without a sign that something is wrong, and not on the way there.
#[test]
fn what_a_downloader_hints_at_is_said_on_its_page_and_nowhere_else() {
    let stage = usenet();
    let hint = "Some files that downloads came in cannot be deleted";
    stage.say("GET /api/connections", Says::Body(200, arrtery_app::proof::that_left_something()));
    see(&open(&stage, Route::Setting(Corner::Connection(32))), hint);
    for elsewhere in [Route::Setting(Corner::Connection(3)), Route::Settings, Route::Home, Route::Activity] {
        assert!(!sees(&open(&stage, elsewhere.clone()), hint), "{elsewhere:?}");
    }
}

#[test]
fn what_is_wrong_with_the_second_news_server_is_said_there() {
    let stage = usenet();
    let mut rt = open(&stage, Route::Setting(Corner::Connection(32)));
    press(&mut rt, "button", "Add news server");
    see(&rt, "New news server");
    press(&mut rt, "button", "Save");
    see(&rt, "Enter server address");
    assert!(sent(&stage, Method::Post).is_empty());
    rt.update(|m, _| {
        let form = m.form.as_mut().unwrap();
        for key in ["address.3", "name.3", "password.3"] {
            *form.text.get_mut(key).unwrap() = TextEdit::new("third.example");
        }
        form.open = 1;
    });
    stage.say(
        "POST /api/connections/try",
        Says::Body(
            200,
            r#"{"ok":false,"said":"It does not accept this password.","hints":[],"field":"password.3","list":null,"name":null}"#.into(),
        ),
    );
    press(&mut rt, "button", "Save");
    see(&rt, "It does not accept this password.");
    assert!(rt.elements().iter().any(|e| e.focused && e.path.contains("/password.3/box/")), "it is unfolded, and has the keyboard");
}

#[test]
fn whoever_moves_from_one_downloader_to_another_is_told_what_to_wait_for() {
    let stage = usenet();
    stage.say("POST /api/connections/try", Says::Body(200, WORKS.into()));
    let rt = open(&stage, Route::Setting(Corner::Connect(Role::Downloader)));
    see(&rt, "arrtery (Usenet)");
    let all = rt.elements();
    let place = |words: &str| all.iter().position(|e| e.text.as_deref() == Some(words)).unwrap();
    assert!(place("arrtery (Usenet)") < place("SABnzbd"), "what needs no other program is offered first");
    // Three things of theirs are at SABnzbd still.
    let mut rt = open(&stage, Route::Setting(Corner::Connection(3)));
    see(&rt, "Priority");
    press(&mut rt, "button", "Remove");
    see(&rt, "Abandons 3 downloads");
    let mut rt = open(&stage, Route::Setting(Corner::Connection(32)));
    press(&mut rt, "button", "Remove");
    see(&rt, "Its downloads move to your other downloader");
}

/// One switch, with what it starts said before it is turned back, and a word on every page while it is on.
#[test]
fn dry_run_is_one_switch_and_is_said_everywhere() {
    let stage = Stage::new(&[
        ("GET /api/state", Says::File("state.dry-run.json")),
        ("GET /api/dry-run", Says::File("dry-run.on.json")),
        ("PUT /api/dry-run", Says::File("dry-run.json")),
    ]);
    let mut rt = open(&stage, Route::Library);
    for route in [Route::Home, Route::Requests, Route::Activity, Route::Settings, Route::Library] {
        rt.update(move |m, _| m.turn_to(route.clone()));
        settle(&mut rt);
        see(&rt, "Dry run");
    }
    press_starting(&mut rt, "link", "Dry run");
    assert_eq!(rt.state.route, Route::Setting(Corner::DryRun));
    see(&rt, "Changes, downloads and sends nothing");
    assert!(!sees(&rt, "No permission to write"), "that matters to nobody while it only looks");
    press_starting(&mut rt, "switch", "Dry run");
    see(&rt, "No permission to write");
    see(&rt, "3 films and 41 episodes, about 96 GB");
    assert!(sent(&stage, Method::Put).is_empty(), "nothing begins before somebody has read what");
    press(&mut rt, "button", "Cancel");
    assert!(!sees(&rt, "Start"));
    press_starting(&mut rt, "switch", "Dry run");
    // A large library that was there before need not get subtitles for years.
    see(&rt, "388 subtitle files, about 3 weeks at 20 a day");
    press_starting(&mut rt, "switch", "Subtitles for new files only");
    press(&mut rt, "button", "Start");
    let put = sent(&stage, Method::Put).remove(0);
    assert_eq!((put.path.as_str(), put.body.unwrap()), ("/api/dry-run", json!({"only": false, "only_new": true})));
    assert!(!sees(&rt, "changes nothing"));

    // The other way there is nothing to be afraid of.
    stage.say("PUT /api/dry-run", Says::File("dry-run.on.json"));
    press_starting(&mut rt, "switch", "Dry run");
    assert_eq!(sent(&stage, Method::Put).pop().unwrap().body.unwrap(), json!({"only": true}));
    see(&rt, "Dry run");
}

/// Whoever wants nothing changed can say so before arrtery is shown a folder.
#[test]
fn setup_asks_first_whether_to_only_look() {
    let stage = Stage::new(&[
        (
            "GET /api/state",
            Says::Body(
                200,
                json!({"version": "0.1.0", "setup": "folders", "signed_in": true, "dry_run": false, "build": null}).to_string(),
            ),
        ),
        ("GET /api/folders", Says::File("folders.empty.json")),
        ("PUT /api/dry-run", Says::File("dry-run.on.json")),
    ]);
    let mut rt = open(&stage, Route::Home);
    press_starting(&mut rt, "switch", "Dry run");
    assert_eq!(sent(&stage, Method::Put).pop().unwrap().body.unwrap(), json!({"only": true}));
    assert!(rt.state.dry_run_on());
}
