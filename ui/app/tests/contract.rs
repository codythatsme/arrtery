//! Holds the app's types against contract/: every example is read and written back unchanged, and every
//! body in contract/index.json is what the app would send.

use arrtery_app::api::asks::{self, Answer, Monitor, NewConnection, RawAsk, Word};
use arrtery_app::api::types::*;
use serde::{Serialize, de::DeserializeOwned};
use serde_json::Value;
use std::path::PathBuf;

fn contract() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../contract")
}
fn index() -> Vec<Value> {
    serde_json::from_str(&std::fs::read_to_string(contract().join("index.json")).unwrap()).unwrap()
}
fn text(file: &str) -> String {
    std::fs::read_to_string(contract().join(file)).unwrap_or_else(|e| panic!("{file}: {e}"))
}

fn round<T: Serialize + DeserializeOwned>(file: &str) {
    let example: Value = serde_json::from_str(&text(file)).unwrap();
    let read: T = serde_json::from_value(example.clone()).unwrap_or_else(|e| panic!("{file}: {e}"));
    let back = serde_json::to_value(&read).unwrap();
    // `900.0` and `900` are the same number to a reader.
    assert_eq!(plain(back), plain(example), "{file} says something the app does not read, or the other way round");
}
fn plain(value: Value) -> Value {
    match value {
        Value::Number(n) => Value::from(n.as_f64().unwrap()),
        Value::Array(a) => a.into_iter().map(plain).collect(),
        Value::Object(o) => o.into_iter().map(|(k, v)| (k, plain(v))).collect(),
        other => other,
    }
}

#[test]
fn every_example_is_read_whole() {
    let mut seen = Vec::new();
    for row in index() {
        let (ask, file) = (row["ask"].as_str().unwrap(), row["answer"].as_str().unwrap());
        seen.push(file.to_owned());
        if row["status"].as_u64().is_some_and(|s| s >= 400) {
            round::<Wrong>(file);
            continue;
        }
        let (method, path) = ask.split_once(' ').unwrap();
        let path = path.split('?').next().unwrap();
        let bits: Vec<&str> = path.trim_start_matches("/api/").split('/').collect();
        match (method, bits.as_slice()) {
            ("POST", ["setup", "import"]) => round::<ImportPreview>(file),
            ("GET", ["state"]) => round::<ServerState>(file),
            ("POST", ["setup", "owner"] | ["session"]) => round::<Session>(file),
            (
                "POST",
                ["setup", "step"]
                | ["units", _, "subtitles"]
                | ["tracks", _]
                | ["requests" | "untracked-downloads" | "questions" | "suggestions", _]
                | ["titles", _, "match" | "monitor"]
                | ["recognition", ..]
                | ["downloads"],
            )
            | ("POST", ["units", _, "another"] | ["connections", "order"])
            | ("PUT", ["requesters", _])
            | ("POST", ["tags"])
            | ("PUT", ["tags", _])
            | ("PUT", ["titles", _, "quality" | "languages" | "tags"])
            | ("DELETE", _) => round::<Done>(file),
            ("PUT", ["owner"]) => round::<PasswordChanged>(file),
            (_, ["owner"]) => round::<Session>(file),
            ("GET", ["keys"]) => round::<Keys>(file),
            ("POST", ["keys"]) => round::<NewKey>(file),
            ("GET", ["recognition"]) => round::<Recognition>(file),
            ("GET", ["find"]) => round::<Finds>(file),
            ("GET", ["find", _, _]) => round::<FoundWhole>(file),
            ("POST", ["titles"] | ["titles", _, "not-it"]) => round::<Asked>(file),
            ("GET", ["units", _, "offers"]) => round::<Offers>(file),
            ("GET", ["units", _, "subtitles"]) => round::<Subtitles>(file),
            ("GET", ["languages", "outlook"]) => round::<Outlook>(file),
            ("GET", ["requesters"]) => round::<Requesters>(file),
            (_, ["folders"]) => round::<Folders>(file),
            ("GET" | "POST", ["browse"]) => round::<Browse>(file),
            ("GET", ["parts"]) => round::<Parts>(file),
            ("GET", ["connections"]) => round::<Connections>(file),
            ("POST", ["connections", "try"]) => round::<Tried>(file),
            ("POST", ["connections", "door"]) => round::<Door>(file),
            ("POST", ["connections", "door", _]) => round::<Passed>(file),
            ("POST" | "PUT", ["connections", ..]) => round::<Connection>(file),
            (_, ["address"]) => round::<Address>(file),
            (_, ["quality"]) => round::<Quality>(file),
            (_, ["languages"]) => round::<Languages>(file),
            (_, ["advanced"]) => round::<Advanced>(file),
            (_, ["dry-run"]) => round::<DryRun>(file),
            (_, ["backups"]) => round::<Backups>(file),
            (_, ["updates"]) => round::<Updates>(file),
            ("GET", ["titles"]) => round::<Titles>(file),
            ("GET", ["tags"]) => round::<Tags>(file),
            ("GET", ["titles", _]) => round::<TitleDetail>(file),
            ("GET", ["downloads"]) => round::<Downloads>(file),
            ("GET", ["requests"]) => round::<Requests>(file),
            ("GET", ["untracked-downloads"]) => round::<UntrackedDownloads>(file),
            ("GET", ["suggestions"]) => round::<Suggestions>(file),
            ("GET", ["questions"]) => round::<Questions>(file),
            ("GET", ["plays"]) => round::<Plays>(file),
            ("GET", ["people"]) => round::<People>(file),
            ("GET", ["plays", "totals"]) => round::<PlayTotals>(file),
            ("GET", ["now"]) => round::<Now>(file),
            ("GET", ["overview"]) => round::<Overview>(file),
            ("GET", ["news"]) => round::<News>(file),
            ("GET", ["health"]) => round::<Health>(file),
            ("GET", ["events"]) => {} // read in src/api/events.rs
            _ => panic!("the app has no type for {ask}"),
        }
    }
    for entry in std::fs::read_dir(contract()).unwrap() {
        let name = entry.unwrap().file_name().into_string().unwrap();
        if name.ends_with(".json") && name != "index.json" {
            assert!(seen.contains(&name), "{name} is in contract/ but not in index.json");
        }
    }
}

#[test]
fn every_picture_named_is_there() {
    let mut named = 0;
    for entry in std::fs::read_dir(contract()).unwrap() {
        let path = entry.unwrap().path();
        if path.extension().is_some_and(|e| e == "json") {
            for bit in std::fs::read_to_string(&path).unwrap().split("\"/api/posters/").skip(1) {
                let id = bit.split('"').next().unwrap();
                assert!(contract().join(format!("posters/{id}.webp")).exists(), "{} names poster {id}", path.display());
                named += 1;
            }
        }
    }
    assert!(named > 20);
}

/// The app asks each question exactly as index.json does.
#[test]
fn every_question_is_asked_as_agreed() {
    let settings = |pairs: &[(&str, &str)]| pairs.iter().map(|(k, v)| ((*k).to_owned(), (*v).to_owned())).collect();
    let sab = NewConnection {
        part: "sabnzbd".into(),
        settings: settings(&[("address", "http://192.0.2.10:8080"), ("key", "example-key"), ("category", "arrtery")]),
        ..NewConnection::default()
    };
    let kept = NewConnection { settings: settings(&[("address", "http://192.0.2.10:8080"), ("category", "arrtery")]), ..sab.clone() };
    let wrong = NewConnection { settings: settings(&[("address", "http://192.0.2.10:8080"), ("key", "wrong")]), ..sab.clone() };
    let plex = NewConnection {
        part: "plex".into(),
        settings: settings(&[("address", "http://192.0.2.10:32400")]),
        ticket: Some("t-5d0c2f".into()),
        ..NewConnection::default()
    };
    let list =
        NewConnection { part: "plex.watchlist".into(), settings: settings(&[("token", "example-token")]), ..NewConnection::default() };
    let begun = NewConnection { begin: Some("new".into()), ..list.clone() };
    let (tv, films) =
        (Choice { resolution: Resolution::P1080, size: Size::Standard }, Choice { resolution: Resolution::P1080, size: Size::Best });
    let languages: Languages = serde_json::from_str(&text("languages.json")).unwrap();
    let advanced: Advanced = serde_json::from_str(&text("advanced.json")).unwrap();
    let known: Recognition = serde_json::from_str(&text("recognition.first.json")).unwrap();
    let show: FoundWhole = serde_json::from_str(&text("found.json")).unwrap();
    let film: FoundWhole = serde_json::from_str(&text("found.film.json")).unwrap();
    let small = Choice { resolution: Resolution::K4, size: Size::Small };
    let asked: Vec<RawAsk> = vec![
        asks::state().raw,
        asks::make_owner("Robin", "correct horse").raw,
        asks::at_step(Step::Downloader).raw,
        asks::setup_import(serde_json::json!({"action":"poll","ticket":"example"})).raw,
        asks::sign_in("Robin", "correct horse").raw,
        asks::sign_in("Robin", "wrong").raw,
        asks::sign_out().raw,
        asks::owner().raw,
        asks::set_password("correct horse", "battery staple", false).raw,
        asks::set_password("battery staple", "correct horse", true).raw,
        asks::keys().raw,
        asks::make_key("Doorbell", false).raw,
        asks::make_key("Doorbell", true).raw,
        asks::drop_key(2).raw,
        asks::order_connections(&[6, 2]).raw,
        asks::recognition().raw,
        asks::go_through(true).raw,
        asks::go_through(false).raw,
        asks::recognise(3, &asks::Ruling::It(known.unclear[0].guesses[0].clone())).raw,
        asks::recognise(3, &asks::Ruling::Never).raw,
        asks::recognise(12, &asks::Ruling::NeverTheFolder).raw,
        asks::find(" moth", None).raw,
        asks::found(Kind::Show, &show.found.key()).raw,
        asks::found(Kind::Film, &film.found.key()).raw,
        asks::title(31).raw,
        asks::ask_for(&film.found, Monitor::All, None).raw,
        asks::ask_for(&show.found, Monitor::Season(2), Some(small)).raw,
        asks::monitor(12, Monitor::New).raw,
        asks::monitor(12, Monitor::Season(1)).raw,
        asks::monitor(12, Monitor::Unit(1215)).raw,
        asks::monitor(12, Monitor::Without(1215)).raw,
        asks::set_own_quality(12, Some(small)).raw,
        asks::set_own_quality(12, None).raw,
        asks::not_it(14, "/media/films/Salt and Satellites (2025)").raw,
        asks::remove_title(12, false).raw,
        asks::offers(3100).raw,
        asks::another(1213).raw,
        asks::take_offer(3100, "f1b").raw,
        asks::requesters().raw,
        asks::set_approve(3, Approve::Always).raw,
        asks::folders().raw,
        asks::set_folders(Some("/media/tv"), Some("/media/films"), Word::Nothing).raw,
        asks::set_folders(Some("/media/tv"), Some("/media/films"), Word::Anew("tv")).raw,
        asks::set_folders(Some("/media/tv"), Some("/media/films"), Word::Sure("films")).raw,
        asks::browse("/media").raw,
        asks::make_folders("/media", &["films", "tv"]).raw,
        asks::parts().raw,
        asks::connections().raw,
        asks::connect(&sab).raw,
        asks::reconnect(3, &kept).raw,
        asks::disconnect(3).raw,
        asks::try_connection(&sab, None).raw,
        asks::try_connection(&kept, Some(3)).raw,
        asks::try_connection(&wrong, None).raw,
        asks::try_connection(&list, None).raw,
        asks::connect(&begun).raw,
        asks::open_door("plex").raw,
        asks::through_door("t-5d0c2f").raw,
        asks::connect(&plex).raw,
        asks::address().raw,
        asks::set_address("https://arrtery.example", true).raw,
        asks::set_address("", false).raw,
        asks::quality().raw,
        asks::set_quality(tv, films, Exclusions { full_disc: true, ..Exclusions::default() }, 0).raw,
        asks::languages().raw,
        asks::set_languages(&languages).raw,
        asks::outlook(&languages.subtitles, languages.foreign).raw,
        asks::set_own_languages(12, Some(&["en".to_owned()])).raw,
        asks::set_own_languages(12, None).raw,
        asks::subtitles(1400, Some("nl")).raw,
        asks::subtitles(1213, None).raw,
        asks::look_for_subtitles(1213).raw,
        asks::take_subtitles(1400, "f3b", "nl").raw,
        asks::wrong_subtitles(238).raw,
        asks::advanced().raw,
        asks::set_advanced(&advanced).raw,
        asks::dry_run().raw,
        asks::set_dry_run(true, false).raw,
        asks::set_dry_run(false, true).raw,
        asks::titles(&Default::default()).raw,
        asks::tags().raw,
        asks::create_tag("Weekend").raw,
        asks::rename_tag(1, "Saturdays").raw,
        asks::set_tags(12, &[1], &["Family".into()]).raw,
        asks::titles(&asks::Shelf { tag: Some(1), ..Default::default() }).raw,
        asks::delete_tag(1).raw,
        asks::titles(&asks::Shelf { view: asks::View::Newest, ..Default::default() }).raw,
        asks::titles(&asks::Shelf { view: asks::View::Missing, ..Default::default() }).raw,
        asks::title(12).raw,
        asks::title(14).raw,
        asks::downloads().raw,
        asks::drop_download("o7f3a", true).raw,
        asks::requests().raw,
        asks::settle_matches(12, &[("Lantern.Keepers.Special.1080p.WEB-EXAMPLE".into(), vec![1210])]).raw,
        asks::settle_matches(12, &[("Lantern.Keepers.Special.1080p.WEB-EXAMPLE".into(), vec![])]).raw,
        asks::settle_matches(
            24,
            &[
                ("Kitchen for Strangers/Season 02/Kitchen for Strangers - S02E02 - Salt & Smoke.mkv".into(), vec![2420]),
                ("Kitchen for Strangers/Season 02/Kitchen for Strangers - S02E01 - A Word Before Dinner.mkv".into(), vec![]),
            ],
        )
        .raw,
        asks::title(24).raw,
        asks::untracked_downloads().raw,
        asks::name_untracked_download("3-SABnzbd_nzo_g7h8i9", &[1215]).raw,
        asks::settle_untracked_download("3-SABnzbd_nzo_d4e5f6", true).raw,
        asks::settle_untracked_download("3-SABnzbd_nzo_g7h8i9", false).raw,
        asks::questions().raw,
        asks::settle_question("d3", &Answer::Removed(false)).raw,
        asks::settle_question("p41", &Answer::Password("open sesame".into())).raw,
        asks::settle_question("e38-f5120", &Answer::Is(vec![2705])).raw,
        asks::settle_question("n7", &Answer::Is(vec![])).raw,
        asks::suggestions().raw,
        asks::settle_suggestion(4, true).raw,
        asks::monitor_early(31).raw,
        asks::answer_request(71, true, None, None).raw,
        asks::answer_request(71, true, Some(small), None).raw,
        asks::answer_request(69, true, None, Some(asks::Only::Latest)).raw,
        asks::answer_request(71, false, None, None).raw,
        asks::settle_question("w22", &Answer::GoOn(true)).raw,
        asks::settle_question("bfilms", &Answer::GoOn(true)).raw,
        asks::same_person(5, 2).raw,
        asks::now().raw,
        asks::overview().raw,
        asks::plays(None, None, None).raw,
        asks::plays(Some(2), Some(13), Some("1797969600-5507")).raw,
        asks::people().raw,
        asks::play_totals(28, None).raw,
        asks::play_totals(28, Some(2)).raw,
        asks::news(None).raw,
        asks::news(Some("894")).raw,
        asks::health().raw,
        asks::backups().raw,
        asks::plan_backups(Some("/mnt/backups"), 14).raw,
        asks::plan_backups(None, 7).raw,
        asks::back_up_now().raw,
        asks::updates().raw,
        asks::tell_of_updates(true).raw,
        asks::update_to("0.2.0").raw,
    ];
    let agreed: Vec<(String, Option<Value>)> = index()
        .iter()
        .filter(|row| row["ask"] != "GET /api/events") // a stream, not a question
        .map(|row| (row["ask"].as_str().unwrap().to_owned(), row.get("body").cloned().map(plain)))
        .collect();
    let mine: Vec<_> = asked.into_iter().map(|a| (format!("{} {}", a.method.word(), a.path), a.body.map(plain))).collect();
    for ask in &mine {
        assert!(agreed.contains(ask), "not in index.json: {ask:?}");
    }
    for ask in &agreed {
        assert!(mine.contains(ask), "the app never asks {ask:?}");
    }
}
