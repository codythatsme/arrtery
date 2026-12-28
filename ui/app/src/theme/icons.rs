//! Icons drawn for arrtery: a 24 grid, one round pen 1.8 wide. They take the colour of the words beside them.

use rune::Icon;

macro_rules! icons {
    ($($name:ident = $word:literal, $body:literal;)*) => {
        $(pub static $name: Icon = Icon { name: $word, view: 24.0, body: $body };)*
        #[cfg(test)]
        static ALL: &[&Icon] = &[$(&$name),*];
    };
}

icons! {
    TAG = "tag", r#"<path d="M4 4h8l8 8a1.5 1.5 0 0 1 0 2l-6 6a1.5 1.5 0 0 1-2 0l-8-8z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" fill="none"/><circle cx="8.3" cy="8.3" r="1.35" fill="currentColor"/>"#;
    HOME = "home", r#"<path d="M4 11.2 12 4.5l8 6.7V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>"#;
    LIBRARY = "library", r#"<path d="M4 5.5h5.5v13H4zM12.2 5.5h3.6v13h-3.6zM18.4 6l2.6 12.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>"#;
    ASKED = "asked", r#"<path d="M4.5 5.5h15a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H12L7.5 20v-3.5h-3a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1zM12 8.2v5.6M9.2 11h5.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>"#;
    ACTIVITY = "activity", r#"<path d="M3 12.5h4l2.6-7 4.6 13 2.6-6H21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>"#;
    SETTINGS = "settings", r#"<path d="M4 7.5h8.5M17.5 7.5H20M4 16.5h2.5M11.5 16.5H20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="15" cy="7.5" r="2.4" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="9" cy="16.5" r="2.4" fill="none" stroke="currentColor" stroke-width="1.8"/>"#;
    BACK = "back", r#"<path d="M8.5 5.5 2 12l6.5 6.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>"#;
    NEXT = "next", r#"<path d="M4 12h16m-7-7 7 7-7 7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>"#;
    EXPAND = "expand", r#"<path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>"#;
    COLLAPSE = "collapse", r#"<path d="m6 15 6-6 6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>"#;
    ONWARD = "onward", r#"<path d="M9.5 5.5 16 12l-6.5 6.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>"#;
    CHECK = "check", r#"<path d="m5.5 12.5 4.3 4.3L18.8 7.6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>"#;
    EXCLUDED = "excluded", r#"<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8.5 12h7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>"#;
    PLUS = "plus", r#"<path d="M12 5.5v13M5.5 12h13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>"#;
    DOWN = "down", r#"<path d="M12 5v13.5M6 12.7l6 5.8 6-5.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>"#;
    CLOSE = "close", r#"<path d="m6.5 6.5 11 11M17.5 6.5l-11 11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>"#;
    SEARCH = "search", r#"<circle cx="10.8" cy="10.8" r="6.3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="m15.6 15.6 4.4 4.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>"#;
    FOLDER = "folder", r#"<path d="M3.5 7a1.2 1.2 0 0 1 1.2-1.2h4.6l2 2.4h8a1.2 1.2 0 0 1 1.2 1.2v8.4a1.2 1.2 0 0 1-1.2 1.2H4.7a1.2 1.2 0 0 1-1.2-1.2z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>"#;
    UP = "up", r#"<path d="M12 19V5.5M6 11.3l6-5.8 6 5.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>"#;
    EYE = "eye", r#"<path d="M2.8 12S6 6 12 6s9.2 6 9.2 6S18 18 12 18s-9.2-6-9.2-6z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="12" r="2.6" fill="none" stroke="currentColor" stroke-width="1.8"/>"#;
    PLAY = "play", r#"<path d="M8 5.6v12.8a.8.8 0 0 0 1.2.7l10.4-6.4a.8.8 0 0 0 0-1.4L9.2 4.9A.8.8 0 0 0 8 5.6z" fill="currentColor"/>"#;
    PAUSE = "pause", r#"<path d="M8.5 6v12M15.5 6v12" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>"#;
    AWAY = "away", r#"<path d="M9.5 6H5.7A1.2 1.2 0 0 0 4.5 7.2v11.1a1.2 1.2 0 0 0 1.2 1.2h11.1a1.2 1.2 0 0 0 1.2-1.2v-3.8M13.5 4.5h6v6M19 5l-8 8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>"#;
    NOTICE = "notice", r#"<path d="M12 4.2 21 19.5H3z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 10v4.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="12" cy="16.9" r="1.1" fill="currentColor"/>"#;
    CLOCK = "clock", r#"<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 7.5V12l3 2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>"#;
    FIND = "find", r#"<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4.5 12h15M12 4c-5 5-5 11 0 16 5-5 5-11 0-16z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>"#;
    FETCH = "fetch", r#"<path d="M12 4.5v10M7 10l5 5 5-5M5 19.5h14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>"#;
    SCREEN = "screen", r#"<rect x="3.5" y="5" width="17" height="11.5" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8.5 20h7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>"#;
    WORDS = "words", r#"<rect x="3.5" y="5" width="17" height="14" rx="1.8" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M7 12h3.5M13 12h4M7 15.5h6M15.5 15.5H17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>"#;
}

pub static FILMS: Icon = Icon::svg("films", include_str!("../../assets/films.svg"));
pub static SHOWS: Icon = Icon::svg("shows", include_str!("../../assets/shows.svg"));
pub static MARK: Icon = Icon::svg("arrtery", include_str!("../../assets/mark.svg"));

/// TMDB's own logo, in its own colours, as its terms ask of whoever uses its data. From
/// https://www.themoviedb.org/about/logos-attribution, with the style sheet inside it written out.
pub static TMDB: Icon = Icon::svg("TMDB", include_str!("../../assets/tmdb.svg"));

#[cfg(test)]
mod tests {
    #[test]
    fn every_icon_takes_its_colour_from_the_words_beside_it() {
        for icon in super::ALL {
            assert!(icon.body.contains("currentColor"), "{}", icon.name);
            assert!(!icon.body.contains('#'), "{} names a colour of its own", icon.name);
        }
    }
}
