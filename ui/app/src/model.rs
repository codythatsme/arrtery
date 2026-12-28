//! Everything the app knows, and the ways it learns more. Screens read this and call these.

use crate::api::asks::{self, Ask, Shelf, View};
use crate::api::events::{self, Event};
use crate::api::types::*;
use crate::api::{Api, Failure, Reply};
use crate::posters::Posters;
use crate::screens::asking::Asking;
use crate::screens::choices::Draft;
use crate::screens::hand::Hand;
use crate::screens::naming::Naming;
use crate::screens::settings::Desk;
use crate::screens::setup::Setup;
use crate::words::{self, Clock};
use rune::{TextEdit, Tx};
use serde::de::DeserializeOwned;
use std::collections::{BTreeMap, BTreeSet};

/// One answer: here, on its way, or why not. A newer answer replaces an older one, never the reverse.
#[derive(Debug)]
pub struct Slot<T> {
    pub value: Option<T>,
    pub failed: Option<Failure>,
    pub asking: bool,
    turn: u32,
}

impl<T> Default for Slot<T> {
    fn default() -> Self {
        Slot { value: None, failed: None, asking: false, turn: 0 }
    }
}

impl<T> Slot<T> {
    pub(crate) fn begin(&mut self) -> u32 {
        self.asking = true;
        self.turn += 1;
        self.turn
    }
    pub(crate) fn land(&mut self, turn: u32, reply: Reply<T>) {
        if turn != self.turn {
            return;
        }
        self.asking = false;
        match reply {
            Ok(value) => {
                self.value = Some(value);
                self.failed = None;
            }
            Err(why) => self.failed = Some(why),
        }
    }
    /// It is about something else now. What is still on its way is not for this any more.
    pub(crate) fn forget(&mut self) {
        *self = Slot { turn: self.turn + 1, ..Slot::default() };
    }
    /// Whether that is still the newest question.
    pub(crate) fn is_at(&self, turn: u32) -> bool {
        self.turn == turn
    }
    /// Has anybody asked for this yet?
    pub(crate) fn untouched(&self) -> bool {
        self.turn == 0
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Route {
    Home,
    /// Everything only the owner can say, one at a time.
    Questions,
    /// What was watched, and by whom.
    Watching(Whose),
    Library,
    Title(u64),
    /// How good this one should look.
    TitleQuality(u64),
    TitleTags(u64),
    TitleRemove(u64),
    /// Which of its folders is something else.
    TitleNotIt(u64),
    /// The copies there are of one of its units, to choose from.
    Copies(u64, u64),
    /// The subtitles there are for one of them.
    Subtitles(u64, u64),
    /// Which languages this one should have.
    TitleLanguages(u64),
    /// One we do not have, by the key the server gave it.
    Found(Kind, String),
    Requests,
    Activity,
    /// A finished download that nobody can name, to say what it is.
    UntrackedDownload(String),
    Settings,
    Setting(Corner),
}

/// Whose watching a page is about.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Whose {
    All,
    Person(u64),
    Title(u64),
}

/// One thing in Settings.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Corner {
    Connection(u64),
    Connect(Role),
    Folders,
    Tags,
    Quality,
    Languages,
    Advanced,
    DryRun,
    People,
    Password,
    Keys,
    Address,
    Backups,
    About,
}

const ROLES: [(Role, &str); 7] = [
    (Role::Source, "source"),
    (Role::Downloader, "downloader"),
    (Role::MediaServer, "media-server"),
    (Role::Requests, "requests"),
    (Role::Subtitles, "subtitles"),
    (Role::Notifier, "notifier"),
    (Role::Catalogue, "catalogue"),
];
const CORNERS: [(Corner, &str); 12] = [
    (Corner::Folders, "folders"),
    (Corner::Tags, "tags"),
    (Corner::Quality, "quality"),
    (Corner::Languages, "languages"),
    (Corner::Advanced, "advanced"),
    (Corner::DryRun, "dry-run"),
    (Corner::People, "people"),
    (Corner::Password, "password"),
    (Corner::Keys, "keys"),
    (Corner::Address, "address"),
    (Corner::Backups, "backups"),
    (Corner::About, "about"),
];

impl Corner {
    fn read(word: &str, more: Option<&str>) -> Option<Corner> {
        match (word, more) {
            ("connection", Some(id)) => id.parse().ok().map(Corner::Connection),
            ("connect", Some(role)) => ROLES.iter().find(|(_, w)| *w == role).map(|(r, _)| Corner::Connect(*r)),
            (word, None) => CORNERS.iter().find(|(_, w)| *w == word).map(|(c, _)| *c),
            _ => None,
        }
    }
    /// Its words in an address, and the key of the line in Settings that leads to it.
    pub fn word(self) -> String {
        match self {
            Corner::Connection(id) => format!("connection/{id}"),
            Corner::Connect(role) => format!("connect/{}", ROLES.iter().find(|(r, _)| *r == role).map_or("source", |(_, w)| w)),
            other => CORNERS.iter().find(|(c, _)| *c == other).map_or("", |(_, w)| w).to_owned(),
        }
    }
}

/// "#/settings/folders/+1" is a question deep.
fn depth_in(url: &str) -> usize {
    url.rsplit_once("/+").and_then(|(_, n)| n.parse().ok()).unwrap_or(0)
}

impl Route {
    /// From the part of the address after `#`. Anything unknown is Home.
    pub fn read(url: &str) -> Route {
        let path = url.split_once('#').map_or("", |(_, p)| p).trim_matches('/');
        let bits: Vec<&str> = path.split('/').filter(|bit| !bit.starts_with('+')).collect();
        match bits.as_slice() {
            ["questions"] => Route::Questions,
            ["watching", "who", id] => Route::Watching(id.parse().map_or(Whose::All, Whose::Person)),
            ["watching", "title", id] => Route::Watching(id.parse().map_or(Whose::All, Whose::Title)),
            ["watching", ..] => Route::Watching(Whose::All),
            ["library"] => Route::Library,
            ["title", id, more @ ..] => match (id.parse(), more) {
                (Err(_), _) => Route::Library,
                (Ok(id), ["quality"]) => Route::TitleQuality(id),
                (Ok(id), ["tags"]) => Route::TitleTags(id),
                (Ok(id), ["remove"]) => Route::TitleRemove(id),
                (Ok(id), ["not-it"]) => Route::TitleNotIt(id),
                (Ok(id), ["languages"]) => Route::TitleLanguages(id),
                (Ok(id), ["subtitles", unit]) => unit.parse().map_or(Route::Title(id), |unit| Route::Subtitles(id, unit)),
                (Ok(id), ["copies", unit]) => unit.parse().map_or(Route::Title(id), |unit| Route::Copies(id, unit)),
                (Ok(id), _) => Route::Title(id),
            },
            ["find", "film", key] => Route::Found(Kind::Film, (*key).to_owned()),
            ["find", "show", key] => Route::Found(Kind::Show, (*key).to_owned()),
            ["requests"] => Route::Requests,
            ["activity"] => Route::Activity,
            ["activity", "download", id] => Route::UntrackedDownload(asks::plain(id)),
            ["settings", word, more @ ..] => Corner::read(word, more.first().copied()).map_or(Route::Settings, Route::Setting),
            ["settings"] => Route::Settings,
            _ => Route::Home,
        }
    }
    pub fn url(&self) -> String {
        match self {
            Route::Home => "#/".into(),
            Route::Questions => "#/questions".into(),
            Route::Watching(Whose::All) => "#/watching".into(),
            Route::Watching(Whose::Person(id)) => format!("#/watching/who/{id}"),
            Route::Watching(Whose::Title(id)) => format!("#/watching/title/{id}"),
            Route::Library => "#/library".into(),
            Route::Title(id) => format!("#/title/{id}"),
            Route::TitleQuality(id) => format!("#/title/{id}/quality"),
            Route::TitleTags(id) => format!("#/title/{id}/tags"),
            Route::TitleRemove(id) => format!("#/title/{id}/remove"),
            Route::TitleNotIt(id) => format!("#/title/{id}/not-it"),
            Route::Copies(id, unit) => format!("#/title/{id}/copies/{unit}"),
            Route::Subtitles(id, unit) => format!("#/title/{id}/subtitles/{unit}"),
            Route::TitleLanguages(id) => format!("#/title/{id}/languages"),
            Route::Found(kind, key) => format!("#/find/{}/{key}", if *kind == Kind::Film { "film" } else { "show" }),
            Route::Requests => "#/requests".into(),
            Route::Activity => "#/activity".into(),
            Route::UntrackedDownload(id) => format!("#/activity/download/{}", asks::escaped(id)),
            Route::Settings => "#/settings".into(),
            Route::Setting(corner) => format!("#/settings/{}", corner.word()),
        }
    }
    /// Where Back leads: the page it was opened from, for whoever came by an address too.
    pub fn up(&self) -> Route {
        match self {
            Route::Title(_) | Route::Found(..) => Route::Library,
            Route::TitleQuality(id)
            | Route::TitleTags(id)
            | Route::TitleRemove(id)
            | Route::TitleNotIt(id)
            | Route::TitleLanguages(id)
            | Route::Copies(id, _)
            | Route::Subtitles(id, _) => Route::Title(*id),
            Route::Watching(Whose::Title(id)) => Route::Title(*id),
            Route::Setting(_) => Route::Settings,
            Route::UntrackedDownload(_) => Route::Activity,
            _ => Route::Home,
        }
    }
    /// The entry in the navigation it belongs to.
    pub fn tab(&self) -> Route {
        match self {
            Route::Questions | Route::Watching(_) => Route::Home,
            Route::Found(..) => Route::Library,
            on if on.title().is_some() => Route::Library,
            Route::Setting(_) => Route::Settings,
            Route::UntrackedDownload(_) => Route::Activity,
            other => other.clone(),
        }
    }
    /// The key of what leads here on the page above it.
    fn opened_by(&self) -> String {
        match self {
            Route::Title(id) => id.to_string(),
            Route::Found(_, key) => format!("find-{key}"),
            Route::TitleQuality(_) => "quality".into(),
            Route::TitleTags(_) => "tags".into(),
            Route::TitleRemove(_) => "remove".into(),
            Route::TitleNotIt(_) => "not-it".into(),
            Route::TitleLanguages(_) => "languages".into(),
            Route::Copies(_, unit) | Route::Subtitles(_, unit) => format!("unit-{unit}"),
            Route::Setting(corner) => corner.word(),
            Route::Questions => "questions".into(),
            Route::Watching(_) => "watched".into(),
            Route::UntrackedDownload(id) => format!("untracked_download-{id}"),
            _ => String::new(),
        }
    }
    /// The title it is about.
    pub fn title(&self) -> Option<u64> {
        match self {
            Route::Title(id)
            | Route::TitleTags(id)
            | Route::TitleQuality(id)
            | Route::TitleRemove(id)
            | Route::TitleNotIt(id)
            | Route::TitleLanguages(id)
            | Route::Copies(id, _)
            | Route::Subtitles(id, _) => Some(*id),
            _ => None,
        }
    }
}

#[derive(Default)]
pub struct SignIn {
    pub name: TextEdit,
    pub password: TextEdit,
    pub shown: bool,
    pub busy: bool,
    pub wrong: Option<Failure>,
}

pub struct Model {
    pub api: Api<Model>,
    pub clock: Clock,
    pub posters: Posters,
    pub route: Route,

    pub server: Slot<ServerState>,
    pub overview: Slot<Overview>,
    pub downloads: Slot<Downloads>,
    pub requests: Slot<Requests>,
    pub now: Slot<Now>,
    /// When that came: whoever watches gets further by themselves.
    pub now_at: i64,
    pub news: Slot<News>,
    pub health: Slot<Health>,
    pub shelf: Shelf,
    pub titles: Slot<Titles>,
    pub tags: Slot<Tags>,
    pub search: TextEdit,
    pub title: BTreeMap<u64, Slot<TitleDetail>>,
    pub season: Option<u32>,
    pub parts: Slot<Parts>,
    pub connections: Slot<Connections>,
    pub folders: Slot<Folders>,
    pub quality: Slot<Quality>,
    pub languages: Slot<Languages>,
    pub advanced: Slot<Advanced>,
    pub requesters: Slot<Requesters>,
    pub keys: Slot<Keys>,
    pub owner: Slot<Session>,
    pub address: Slot<Address>,
    pub backups: Slot<Backups>,
    pub updates: Slot<Updates>,
    pub dry_run: Slot<DryRun>,
    pub recognition: Slot<Recognition>,
    /// Everything there is by the words in the search, and one of those.
    pub finds: Slot<Finds>,
    pub found: Slot<FoundWhole>,
    pub offers: Slot<Offers>,
    pub subtitles: Slot<Subtitles>,
    /// What the languages somebody is choosing would mean for the library.
    pub outlook: Slot<Outlook>,
    /// Finished things that nobody ordered.
    pub untracked_downloads: Slot<UntrackedDownloads>,
    /// Copies that would be better than the ones that are here.
    pub suggestions: Slot<Suggestions>,
    pub questions: Slot<Questions>,
    pub plays: Slot<Plays>,
    pub totals: Slot<PlayTotals>,
    pub people: Slot<People>,

    pub sign_in: SignIn,
    /// The connection somebody is setting up or changing.
    pub form: Option<crate::form::Form>,
    pub setup: Setup,
    /// What somebody is choosing, in setup or in Settings, before it is kept.
    pub draft: Draft,
    /// The same for what only Settings has.
    pub desk: Desk,
    /// And for a title: how much of it, and how good.
    pub asking: Asking,
    /// What they unfolded, typed or put off on the screen they are on.
    pub hand: Hand,
    /// What they say something is, when its name does not.
    pub naming: Naming,
    /// What is gone from a list because somebody pressed something, while the server hears of it.
    pub gone: BTreeSet<String>,
    /// What the server would not have, and why. It stands beside what it is about until they go somewhere else.
    pub refused: BTreeMap<String, String>,
    /// What they type to say what one of those is.
    pub look_up: TextEdit,
    /// A sentence about what just happened. It goes by itself.
    pub toast: Option<String>,
    toasts: u32,

    /// Something of the page is under the bar at the top of a desk.
    pub under_bar: bool,
    /// Since when nothing is heard from the server any more.
    lost: Option<i64>,
    /// The same, once it has lasted long enough to be worth a word.
    pub away: Option<i64>,
    trying_again: bool,
    /// What the titles on screen are an answer to.
    found_for: Shelf,
    /// The screen that has the keyboard, and what the browser's tab is called.
    settled: (String, String),
    /// Where somebody opened something, and what, for when they come back.
    opened: Option<(Route, String)>,
    /// The library is opened to search in it, so the keyboard goes to the search box and not to the heading.
    to_search: bool,
    /// How many questions deep the browser thinks that they are: see `depth`.
    inside: usize,
    /// Counts what is typed into a search, so that only the last of it is looked for outside.
    typed: u32,
    ticking: bool,
}

/// How the key of every question of setup begins.
const SETUP: &str = "setup ";

impl Model {
    pub fn new(api: Api<Model>, clock: Clock, posters: Posters, route: Route) -> Self {
        Model {
            api,
            clock,
            posters,
            route,
            server: Slot::default(),
            overview: Slot::default(),
            downloads: Slot::default(),
            requests: Slot::default(),
            now: Slot::default(),
            now_at: 0,
            news: Slot::default(),
            health: Slot::default(),
            shelf: Shelf::default(),
            titles: Slot::default(),
            tags: Slot::default(),
            search: TextEdit::default(),
            title: BTreeMap::new(),
            season: None,
            parts: Slot::default(),
            connections: Slot::default(),
            folders: Slot::default(),
            quality: Slot::default(),
            languages: Slot::default(),
            advanced: Slot::default(),
            backups: Slot::default(),
            updates: Slot::default(),
            dry_run: Slot::default(),
            requesters: Slot::default(),
            keys: Slot::default(),
            owner: Slot::default(),
            address: Slot::default(),
            recognition: Slot::default(),
            finds: Slot::default(),
            found: Slot::default(),
            offers: Slot::default(),
            subtitles: Slot::default(),
            outlook: Slot::default(),
            untracked_downloads: Slot::default(),
            suggestions: Slot::default(),
            questions: Slot::default(),
            plays: Slot::default(),
            totals: Slot::default(),
            people: Slot::default(),
            sign_in: SignIn::default(),
            form: None,
            setup: Setup::default(),
            draft: Draft::default(),
            desk: Desk::default(),
            asking: Asking::default(),
            hand: Hand::default(),
            naming: Naming::default(),
            gone: BTreeSet::new(),
            refused: BTreeMap::new(),
            look_up: TextEdit::default(),
            toast: None,
            toasts: 0,
            under_bar: false,
            lost: None,
            away: None,
            trying_again: false,
            found_for: Default::default(),
            settled: Default::default(),
            opened: None,
            to_search: false,
            inside: 0,
            typed: 0,
            ticking: false,
        }
    }

    /// What is on screen, as a key that is another one on every screen, and as a name for the browser's tab.
    fn place(&self) -> (String, String) {
        let Some(server) = &self.server.value else { return Default::default() };
        let named = |words: &str| format!("{words} · arrtery");
        if server.setup == Step::Owner || server.signed_in && server.setup != Step::Done {
            let words = format!("Setting up, {}", self.setup.progress());
            return (format!("{SETUP}{}", self.setup_place()), named(&words));
        }
        if !server.signed_in {
            return ("sign-in".into(), named("Sign in"));
        }
        let mut key = self.route.url();
        let words = match &self.route {
            Route::Home => return (key, "arrtery".into()),
            Route::Questions => {
                // Another question is another screen.
                key.push_str(&self.question_now().map_or_else(String::new, |q| q.key()));
                "Needs review".into()
            }
            // Another person is another answer on the same screen.
            Route::Watching(_) => {
                key.truncate("#/watching".len());
                "Watched".into()
            }
            Route::Library => "Library".into(),
            Route::Requests => "Requests".into(),
            Route::Activity | Route::UntrackedDownload(_) => "Activity".into(),
            Route::Settings => "Settings".into(),
            Route::Setting(_) => {
                key.push_str(&self.corner_place());
                "Settings".into()
            }
            Route::Found(..) => self.found.value.as_ref().map_or_else(|| "Library".into(), |f| f.found.title.clone()),
            _ => self.titled(&self.route).map_or_else(|| "Library".into(), |t| t.title.title.clone()),
        };
        (key, named(&words))
    }
    /// Everything we know about the title of a screen.
    pub fn titled(&self, route: &Route) -> Option<&TitleDetail> {
        self.title.get(&route.title()?)?.value.as_ref()
    }

    /// After a change of screen the keyboard and the screen reader go to its first words, and the tab gets its name.
    /// Asked before every picture, so no way of getting somewhere can be forgotten. True when there was something to do.
    pub fn settle_in(&mut self, tx: &mut Tx) -> bool {
        self.look_ahead();
        self.begin_naming();
        self.tell_depth(tx);
        let (key, name) = self.place();
        if (&key, &name) == (&self.settled.0, &self.settled.1) {
            return false;
        }
        if name != self.settled.1 && !name.is_empty() {
            tx.set_title(name.clone());
        }
        if key != self.settled.0 {
            self.under_bar = false;
            // The first screen of all has an entry already, and a page that comes with an answer is no step of anybody's.
            if key.starts_with(SETUP) && self.settled.0.starts_with(SETUP) {
                self.setup_turned(tx);
            }
            let to_search = std::mem::take(&mut self.to_search);
            match self.opened.take_if(|(at, _)| *at == self.route) {
                _ if to_search => tx.focus_when_shown(crate::theme::SEARCH, true),
                // Back to what they opened.
                Some((_, key)) => tx.focus_when_shown_in(key, "open", tx.by_keys()),
                // The first screen of all begins where every page does.
                None if self.settled.0.is_empty() => {}
                None => tx.focus_when_shown(crate::theme::VOICE, false),
            }
        }
        self.settled = (key, name);
        true
    }

    /// What the browser's tab is called.
    pub fn tab_name(&self) -> &str {
        &self.settled.1
    }

    /// Nothing is heard from the server, not even for a moment.
    pub fn is_lost(&self) -> bool {
        self.lost.is_some()
    }
    /// Whether what is on screen is older than it should be, and since when.
    pub fn stale(&self) -> Option<String> {
        if let Some(at) = self.away {
            return Some(format!("Lost connection to arrtery at {}. Retrying…", words::time(at, self.clock)));
        }
        self.failing().then(|| "Some information could not be updated. Retrying…".into())
    }
    /// Something on this screen is shown, and the newer answer to it did not come.
    fn failing(&self) -> bool {
        fn old<T>(s: &Slot<T>) -> bool {
            s.value.is_some() && s.failed.is_some()
        }
        match &self.route {
            Route::Home => old(&self.overview) || old(&self.downloads) || old(&self.now) || old(&self.requests) || old(&self.recognition),
            Route::Questions => old(&self.recognition) || old(&self.questions),
            Route::Watching(_) => old(&self.plays) || old(&self.totals) || old(&self.now),
            Route::Library => old(&self.titles) || old(&self.tags),
            Route::TitleTags(id) => old(&self.tags) || self.title.get(id).is_some_and(old),
            Route::Copies(id, _) => old(&self.offers) || self.title.get(id).is_some_and(old),
            Route::Subtitles(id, _) => old(&self.subtitles) || self.title.get(id).is_some_and(old),
            Route::Title(id) | Route::TitleQuality(id) | Route::TitleRemove(id) | Route::TitleNotIt(id) | Route::TitleLanguages(id) => {
                self.title.get(id).is_some_and(old)
            }
            Route::Found(..) => old(&self.found),
            Route::Requests => old(&self.requests),
            Route::Activity => old(&self.downloads) || old(&self.news),
            Route::UntrackedDownload(_) => old(&self.untracked_downloads),
            Route::Settings => old(&self.health) || old(&self.connections) || old(&self.quality) || old(&self.languages),
            Route::Setting(corner) => match corner {
                Corner::Connection(_) | Corner::Connect(_) => old(&self.connections) || old(&self.parts),
                Corner::Folders => old(&self.folders),
                Corner::Tags => old(&self.tags),
                Corner::Quality => old(&self.quality),
                Corner::Languages => old(&self.languages),
                Corner::Advanced => old(&self.advanced),
                Corner::People => old(&self.requesters),
                Corner::Keys => old(&self.keys),
                Corner::Address => old(&self.address),
                Corner::Backups => old(&self.backups),
                Corner::DryRun => old(&self.dry_run),
                Corner::Password | Corner::About => false,
            },
        }
    }
    fn try_again(&mut self) {
        if self.trying_again {
            return;
        }
        self.trying_again = true;
        self.api.later(8.0, |m, _| {
            m.trying_again = false;
            if m.ready() && m.failing() {
                m.visit(true);
            }
        });
    }
    /// A restart of the server takes a second or two, and nobody needs to hear of it.
    pub fn still_lost(&mut self) {
        self.away = self.lost;
    }

    /// Asks, and puts the answer in the slot `pick` finds.
    pub fn load<T: DeserializeOwned + Send + 'static>(&mut self, ask: Ask<T>, pick: impl Fn(&mut Model) -> &mut Slot<T> + Send + 'static) {
        let turn = pick(self).begin();
        self.api.send(ask, move |m, reply, _| {
            m.look_out(&reply);
            let failed = reply.is_err();
            pick(m).land(turn, reply);
            if failed {
                m.try_again();
            }
        });
    }

    /// Signed out is not about one answer: it is about everything on the screen.
    pub(crate) fn look_out<T>(&mut self, reply: &Reply<T>) {
        if matches!(reply, Err(Failure::SignedOut))
            && let Some(server) = &mut self.server.value
        {
            server.signed_in = false;
        }
    }

    pub fn start(&mut self) {
        self.ask_server();
        self.api.listen(|m, event, _| m.heard(event));
    }

    pub fn ask_server(&mut self) {
        let turn = self.server.begin();
        self.api.send(asks::state(), move |m, reply, tx| {
            let away = reply.is_err();
            let first = m.server.value.is_none();
            m.server.land(turn, reply);
            if away {
                // Quietly again until it answers: nobody should have to reload a page.
                m.api.later(3.0, |m, _| m.ask_server());
            } else {
                if first {
                    tx.instant();
                }
                m.arrive();
            }
        });
    }

    /// arrtery was updated while this page was open: the page of the new version comes with it.
    fn look_at_version(&mut self) {
        self.api.send(asks::state(), |m, reply, _| {
            if let (Ok(new), Some(was)) = (reply, &mut m.server.value)
                && new.version != was.version
            {
                (was.version, was.build) = (new.version, new.build);
                m.api.reload();
            }
        });
    }

    /// Signed in, set up, and which screen: fetch what it shows.
    pub fn arrive(&mut self) {
        let Some(server) = &self.server.value else { return };
        match (server.signed_in, server.setup) {
            (_, Step::Owner) | (false, _) => {}
            (true, Step::Done) => self.visit(false),
            (true, step) => self.setup_begin(step),
        }
    }

    pub fn ready(&self) -> bool {
        self.server.value.as_ref().is_some_and(|s| s.signed_in && s.setup == Step::Done)
    }

    /// Goes to a screen from a press: the address changes with it, so Back works.
    pub fn go(&mut self, route: Route, tx: &mut Tx) {
        if route != self.route {
            let _ = tx.push_url(&route.url());
        }
        self.turn_to(route);
    }
    pub fn go_to_search(&mut self, tx: &mut Tx) {
        self.go(Route::Library, tx);
        self.to_search = true;
    }
    /// The same as `go`, once an answer is here, unless they have gone somewhere else meanwhile: nobody is pulled back.
    pub fn go_from(&mut self, from: &Route, to: Route, tx: &mut Tx) {
        if self.route == *from {
            self.go(to, tx);
        }
    }
    /// To the page this one was opened from.
    pub fn go_up(&mut self, tx: &mut Tx) {
        self.go(self.route.up(), tx);
    }

    /// The address changed under us: somebody went back or forward in the browser, or typed another one.
    pub fn travelled(&mut self, url: &str, tx: &mut Tx) {
        if self.setup.at.is_some() && !self.ready() {
            self.setup_travelled(url);
            return;
        }
        let (route, depth) = (Route::read(url), depth_in(url));
        if route != self.route || depth > self.inside {
            // What was open there is not kept, so there is only the page itself to go forward to.
            if depth > 0 {
                let _ = tx.replace_url(&route.url());
            }
            self.turn_to(route);
        } else if self.depth() > depth {
            while self.depth() > depth && self.step_out() {}
            self.inside = self.depth();
        } else if self.has_inside() {
            // They closed it another way, and the browser still had an entry for it. They want to leave.
            let up = self.route.up();
            let _ = tx.replace_url(&up.url());
            self.turn_to(up);
        }
    }
    /// How many questions deep somebody is on a page that asks more than one: a folder that is being picked, the form of what
    /// was chosen from a list. Each is an entry in the browser's history, so that its Back does what the arrow does.
    fn depth(&self) -> usize {
        match &self.route {
            Route::Setting(_) => self.corner_depth(),
            Route::UntrackedDownload(_) => usize::from(self.naming.title.is_some()),
            _ => 0,
        }
    }
    fn has_inside(&self) -> bool {
        matches!(self.route, Route::Setting(_) | Route::UntrackedDownload(_))
    }
    /// Out of the last of them. False: there was none.
    pub(crate) fn step_out(&mut self) -> bool {
        match &self.route {
            Route::Setting(_) => self.corner_step_out(),
            Route::UntrackedDownload(_) => self.naming.title.take().is_some(),
            _ => false,
        }
    }
    /// The browser hears of it, however it came about.
    fn tell_depth(&mut self, tx: &mut Tx) {
        let depth = self.depth();
        if depth == self.inside {
            return;
        }
        let base = self.route.url();
        let url = if depth > 0 { format!("{base}/+{depth}") } else { base };
        // The arrow, or an answer, took them out of it. The entry it had is one of the page they are on now.
        let _ = if depth > self.inside { tx.push_url(&url) } else { tx.replace_url(&url) };
        self.inside = depth;
    }

    pub fn turn_to(&mut self, route: Route) {
        if route != self.route && self.ready() {
            if route.title() != self.route.title() {
                self.season = None;
            }
            if route == self.route.up() {
                self.opened = Some((route.clone(), self.route.opened_by()));
            }
            // What was begun on the screen before is not for this one.
            self.inside = 0;
            self.form = None;
            self.draft = Draft::default();
            self.desk = Desk::default();
            self.asking = Asking::default();
            if !matches!((&self.route, &route), (Route::Watching(_), Route::Watching(_))) {
                self.hand = Hand { first: self.hand.first.take().filter(|_| route == Route::Questions), ..Hand::default() };
            }
            self.refused.clear();
            self.naming = Naming::default();
            if matches!(self.route, Route::Questions | Route::UntrackedDownload(_)) {
                self.look_up = TextEdit::default();
                self.finds.forget();
            }
            if matches!(route, Route::Watching(_)) {
                // Somebody else's are no answer to this.
                self.plays.forget();
                self.totals.forget();
            }
            self.found.forget();
            self.offers.forget();
            self.subtitles.forget();
            self.outlook.forget();
        }
        self.route = route;
        if self.ready() {
            self.visit(false);
        }
    }

    /// Fetches what the screen needs. What is here already stays on screen while a newer answer comes.
    fn visit(&mut self, again: bool) {
        self.fetch_requests(again);
        self.fetch_health(again);
        match self.route.clone() {
            Route::Home => {
                self.load(asks::overview(), |m| &mut m.overview);
                self.load(asks::downloads(), |m| &mut m.downloads);
                self.fetch_now();
                self.load(asks::recognition(), |m| &mut m.recognition);
                self.load(asks::questions(), |m| &mut m.questions);
                self.load(asks::folders(), |m| &mut m.folders);
            }
            Route::Questions => {
                self.load(asks::questions(), |m| &mut m.questions);
                self.load(asks::recognition(), |m| &mut m.recognition);
            }
            Route::Watching(whose) => {
                if whose == Whose::All {
                    self.fetch_now();
                }
                self.fetch_plays(whose);
            }
            Route::Library => {
                self.fetch_tags();
                self.fetch_titles();
                // Whether all that is in the folders is known by now.
                if again || self.recognition.untouched() {
                    self.load(asks::recognition(), |m| &mut m.recognition);
                }
                if again || self.finds.value.is_none() {
                    self.find();
                }
            }
            Route::Title(id) => {
                self.fetch_title(id);
                // Which download brings which episode, for stopping it, and what it waits for.
                self.load(asks::downloads(), |m| &mut m.downloads);
                self.load(asks::questions(), |m| &mut m.questions);
                // It may be in one that nobody can look into.
                self.load(asks::folders(), |m| &mut m.folders);
            }
            Route::TitleQuality(id) => {
                self.fetch_title(id);
                self.load(asks::quality(), |m| &mut m.quality);
            }
            Route::TitleTags(id) => {
                self.fetch_title(id);
                self.fetch_tags();
            }
            Route::TitleRemove(id) | Route::TitleNotIt(id) => self.fetch_title(id),
            Route::Copies(id, unit) => {
                self.fetch_title(id);
                self.fetch_offers(unit);
            }
            Route::Subtitles(id, unit) => {
                self.fetch_title(id);
                self.fetch_parts();
                self.fetch_subtitles(unit);
            }
            Route::TitleLanguages(id) => {
                self.fetch_title(id);
                self.load(asks::languages(), |m| &mut m.languages);
            }
            Route::Found(kind, key) => {
                self.load(asks::found(kind, &key), |m| &mut m.found);
                self.load(asks::quality(), |m| &mut m.quality);
                // How much room there is for it.
                self.load(asks::folders(), |m| &mut m.folders);
            }
            Route::Requests => {
                self.load(asks::requesters(), |m| &mut m.requesters);
                self.load(asks::quality(), |m| &mut m.quality);
                // How much room there is for it.
                self.load(asks::folders(), |m| &mut m.folders);
            }
            Route::Activity => {
                self.load(asks::downloads(), |m| &mut m.downloads);
                // Folders nobody can name are asked about here as well.
                self.load(asks::recognition(), |m| &mut m.recognition);
                self.load(asks::questions(), |m| &mut m.questions);
                self.load(asks::untracked_downloads(), |m| &mut m.untracked_downloads);
                self.load(asks::suggestions(), |m| &mut m.suggestions);
                self.load(asks::news(None), |m| &mut m.news);
            }
            Route::UntrackedDownload(_) => self.load(asks::untracked_downloads(), |m| &mut m.untracked_downloads),
            Route::Settings => {
                self.fetch_parts();
                self.load(asks::connections(), |m| &mut m.connections);
                self.load(asks::folders(), |m| &mut m.folders);
                self.load(asks::quality(), |m| &mut m.quality);
                self.load(asks::languages(), |m| &mut m.languages);
                self.load(asks::advanced(), |m| &mut m.advanced);
                self.load(asks::requesters(), |m| &mut m.requesters);
                self.load(asks::keys(), |m| &mut m.keys);
                self.load(asks::owner(), |m| &mut m.owner);
                self.load(asks::address(), |m| &mut m.address);
                self.load(asks::updates(), |m| &mut m.updates);
            }
            Route::Setting(corner) => self.visit_corner(corner),
        }
    }

    /// What can be connected changes only with another version of arrtery.
    pub(crate) fn fetch_parts(&mut self) {
        if self.parts.value.is_none() {
            self.load(asks::parts(), |m| &mut m.parts);
        }
    }

    pub(crate) fn fetch_now(&mut self) {
        let turn = self.now.begin();
        self.api.send(asks::now(), move |m, reply, _| {
            m.look_out(&reply);
            m.now.land(turn, reply);
            m.now_at = m.clock.read();
            m.tick();
        });
    }
    /// Whoever watches gets further between two words from the server, and the page shows it.
    fn tick(&mut self) {
        let moving = self.now.value.as_ref().is_some_and(|n| n.playbacks.iter().any(|s| !s.paused));
        if self.ticking || !moving || !matches!(self.route, Route::Home | Route::Watching(_)) {
            return;
        }
        self.ticking = true;
        self.api.later(20.0, |m, _| {
            m.ticking = false;
            m.tick();
        });
    }

    fn fetch_requests(&mut self, again: bool) {
        if again || self.requests.untouched() || matches!(self.route, Route::Requests) {
            self.load(asks::requests(), |m| &mut m.requests);
        }
    }
    fn fetch_health(&mut self, again: bool) {
        if again || self.health.untouched() || matches!(self.route.tab(), Route::Settings) {
            self.load(asks::health(), |m| &mut m.health);
        }
    }
    pub(crate) fn fetch_title(&mut self, id: u64) {
        self.load(asks::title(id), move |m| m.title.entry(id).or_default());
    }
    pub(crate) fn fetch_tags(&mut self) {
        let turn = self.tags.begin();
        self.api.send(asks::tags(), move |m, reply, _| {
            m.look_out(&reply);
            if !m.tags.is_at(turn) {
                return;
            }
            if let Ok(list) = &reply {
                if m.shelf.tag.is_some_and(|id| !list.tags.iter().any(|t| t.id == id)) {
                    m.shelf.tag = None;
                    if m.route == Route::Library {
                        m.fetch_titles();
                        m.find();
                    }
                }
            } else {
                m.try_again();
            }
            m.tags.land(turn, reply);
        });
    }
    pub fn fetch_titles(&mut self) {
        self.shelf.after = None;
        let turn = self.titles.begin();
        let asked = self.shelf.clone();
        self.api.send(asks::titles(&self.shelf), move |m, reply, _| {
            m.look_out(&reply);
            if turn != m.titles.turn {
                return;
            }
            if reply.is_ok() {
                m.found_for = asked;
            } else {
                // What is there answered other words. Under these it would be a lie.
                if m.found_for != asked {
                    m.titles.value = None;
                }
                m.try_again();
            }
            m.titles.land(turn, reply);
        });
    }

    /// Another letter in the search: the library answers at once, and everybody else when they stop typing.
    pub fn look_for(&mut self) {
        self.shelf.words.clone_from(&self.search.text);
        self.fetch_titles();
        self.typed_more();
    }
    pub fn typed_more(&mut self) {
        self.finds.forget();
        self.typed += 1;
        let mine = self.typed;
        self.api.later(0.4, move |m, _| {
            if m.typed == mine {
                m.find();
            }
        });
    }
    /// Everything there is by the words on this screen. Under two letters that is no question.
    pub fn find(&mut self) {
        let (words, kind) = match self.route {
            // Of both kinds: a show in the folder with films is better said to be one than to be unknown.
            Route::Questions | Route::UntrackedDownload(_) => (self.look_up.text.clone(), None),
            _ if self.shelf.tag.is_some() => return,
            _ => (self.shelf.words.clone(), self.shelf.kind),
        };
        if words.trim().chars().count() > 1 {
            self.load_growing(asks::find(&words, kind), |m| &mut m.finds, |f| f.looking, Model::find);
        }
    }
    pub fn fetch_offers(&mut self, unit: u64) {
        self.load_growing(
            asks::offers(unit),
            |m| &mut m.offers,
            |o| o.looking,
            |m| {
                if let Route::Copies(_, unit) = m.route {
                    m.fetch_offers(unit);
                }
            },
        );
    }
    pub fn fetch_subtitles(&mut self, unit: u64) {
        self.load_growing(
            asks::subtitles(unit, self.asking.language.as_deref()),
            |m| &mut m.subtitles,
            |s| s.looking,
            |m| {
                if let Route::Subtitles(_, unit) = m.route {
                    m.fetch_subtitles(unit);
                }
            },
        );
    }
    /// An answer that comes in pieces, because somebody outside is still being asked. The server says when there is
    /// more; should its word get lost, this looks again by itself.
    fn load_growing<T: DeserializeOwned + Send + 'static>(
        &mut self,
        ask: Ask<T>,
        slot: fn(&mut Model) -> &mut Slot<T>,
        growing: fn(&T) -> bool,
        again: fn(&mut Model),
    ) {
        let turn = slot(self).begin();
        self.api.send(ask, move |m, reply, _| {
            m.look_out(&reply);
            if turn != slot(m).turn {
                return;
            }
            let failed = reply.is_err();
            let more = reply.as_ref().is_ok_and(growing);
            slot(m).land(turn, reply);
            if failed {
                m.try_again();
            }
            if more {
                m.api.later(3.0, move |m, _| {
                    if turn == slot(m).turn {
                        again(m);
                    }
                });
            }
        });
    }

    /// The next piece of the library, when somebody scrolls towards the end of this one.
    pub fn more_titles(&mut self) {
        let Some(next) = self.titles.value.as_ref().and_then(|t| t.next.clone()) else { return };
        if self.titles.asking {
            return;
        }
        let turn = self.titles.begin();
        let shelf = Shelf { after: Some(next), ..self.shelf.clone() };
        self.api.send(asks::titles(&shelf), move |m, reply, _| {
            m.look_out(&reply);
            if !m.titles.is_at(turn) {
                return;
            }
            let before = m.titles.value.take().map(|t| t.titles).unwrap_or_default();
            let whole = reply.map(|mut page| {
                let fresh: Vec<Card> =
                    page.titles.into_iter().filter(|new| before.iter().all(|old| old.title.id != new.title.id)).collect();
                // A page of nothing new would have us ask for ever.
                page.next = page.next.filter(|_| !fresh.is_empty());
                page.titles = before.iter().cloned().chain(fresh).collect();
                page
            });
            if whole.is_err() {
                m.titles.value = Some(Titles {
                    total: before.len() as u64,
                    here: before.len() as u64,
                    titles: before,
                    next: None,
                    unknown: 0,
                    unnamed: Vec::new(),
                });
            }
            m.titles.land(turn, whole);
        });
    }

    pub fn sort_by(&mut self, view: View) {
        self.shelf.view = view;
        self.fetch_titles();
    }
    pub fn shelve(&mut self, kind: Option<Kind>) {
        self.shelf.kind = kind;
        self.fetch_titles();
        self.finds.forget();
        self.find();
    }
    pub fn filter_tag(&mut self, id: Option<u64>) {
        self.shelf.tag = id;
        self.hand.open.remove("tags");
        self.titles.forget();
        self.shelve(self.shelf.kind);
    }

    /// The server says something changed. Only what is on screen is fetched at once; the rest is fetched
    /// when somebody goes there.
    pub fn heard(&mut self, event: Option<Event>) {
        let Some(event) = event else {
            // The line opened, or opened again: anything may have happened meanwhile.
            self.lost = None;
            self.away = None;
            self.look_at_version();
            if self.ready() {
                self.visit(true);
            }
            return;
        };
        if event.name == events::LOST {
            if self.lost.is_none() {
                self.lost = Some(self.clock.read());
                self.api.later(4.0, |m, _| m.still_lost());
            }
            return;
        }
        if !self.ready() {
            // And what is in them may turn out to be of the other kind.
            if self.setup.at == Some(Step::Done) && event.name == "changed" && event.data.contains("\"recognition\"") {
                self.load(asks::recognition(), |m| &mut m.recognition);
            }
            // In setup the videos in a folder are still being counted while somebody looks at the number.
            if self.setup.at == Some(Step::Folders) && event.name == "changed" && event.data.contains("\"folders\"") {
                self.load(asks::folders(), |m| &mut m.folders);
            }
            return;
        }
        match event.name.as_str() {
            "playing" => {
                if let Ok(now) = serde_json::from_str(&event.data) {
                    let turn = self.now.begin();
                    self.now.land(turn, Ok(now));
                    self.now_at = self.clock.read();
                    self.tick();
                }
            }
            "changed" => {
                let what = serde_json::from_str::<Changed>(&event.data).map(|c| c.what).unwrap_or_default();
                self.changed(&what);
            }
            _ => {}
        }
    }

    fn changed(&mut self, what: &[String]) {
        let on = self.route.clone();
        let has = |word: &str| what.iter().any(|w| w == word);
        if has("requests") {
            self.fetch_requests(true);
        }
        // Somebody turned that switch on another page.
        if has("state") {
            self.ask_server();
        }
        if has("health") || has("connections") || has("folders") {
            self.fetch_health(true);
        }
        if has("downloads") && matches!(on, Route::Home | Route::Activity | Route::Title(_)) {
            self.load(asks::downloads(), |m| &mut m.downloads);
        }
        if has("overview") && on == Route::Home {
            self.load(asks::overview(), |m| &mut m.overview);
        }
        if has("questions") && matches!(on, Route::Home | Route::Activity | Route::Questions | Route::Title(_)) {
            self.load(asks::questions(), |m| &mut m.questions);
        }
        if has("untracked_downloads") && matches!(on, Route::Activity | Route::UntrackedDownload(_)) {
            self.load(asks::untracked_downloads(), |m| &mut m.untracked_downloads);
        }
        if has("suggestions") && on == Route::Activity {
            self.load(asks::suggestions(), |m| &mut m.suggestions);
        }
        if let Route::Watching(whose) = on
            && has("plays")
        {
            self.fetch_plays(whose);
        }
        if has("requesters") && on == Route::Requests {
            self.load(asks::requesters(), |m| &mut m.requesters);
        }
        if has("recognition")
            && matches!(on, Route::Home | Route::Questions | Route::Activity | Route::Library | Route::Setting(Corner::Folders))
        {
            self.load(asks::recognition(), |m| &mut m.recognition);
        }
        if has("news") && on == Route::Activity {
            self.load(asks::news(None), |m| &mut m.news);
        }
        if has("tags") && matches!(on, Route::Library | Route::TitleTags(_) | Route::Setting(Corner::Tags)) {
            self.fetch_tags();
        }
        if on == Route::Library && what.iter().any(|w| w == "titles" || w.starts_with("title:") || w == "tags" && self.shelf.tag.is_some())
        {
            self.fetch_titles();
        }
        if matches!(on, Route::Library | Route::Questions | Route::UntrackedDownload(_)) && has("find") {
            self.find();
        }
        // Its picture came after it.
        if let Route::Found(kind, key) = &on
            && has("find")
            && self.found.value.as_ref().is_some_and(|f| f.found.poster.is_none())
        {
            self.load(asks::found(*kind, key), |m| &mut m.found);
        }
        if let Some(id) = on.title()
            && (has(&format!("title:{id}")) || has("tags"))
        {
            self.fetch_title(id);
        }
        if matches!(on, Route::Questions | Route::UntrackedDownload(_)) {
            for id in what.iter().filter_map(|w| w.strip_prefix("title:")?.parse().ok()) {
                if self.title.contains_key(&id) {
                    self.fetch_title(id);
                }
            }
        }
        if let Route::Copies(_, unit) = on
            && has(&format!("offers:{unit}"))
        {
            self.fetch_offers(unit);
        }
        if let Route::Subtitles(_, unit) = on
            && has(&format!("subtitles:{unit}"))
        {
            self.fetch_subtitles(unit);
        }
        if on.tab() == Route::Settings
            && ["connections", "folders", "quality", "languages", "requesters", "keys", "backups", "updates", "state"].into_iter().any(has)
        {
            self.visit(false);
        }
    }

    /// Tells the server something, and says so on screen: `done` when it is done, and why when it is not.
    pub fn tell<T: DeserializeOwned + Send + 'static>(
        &mut self,
        ask: Ask<T>,
        done: impl FnOnce(&mut Model, T, &mut Tx) + Send + 'static,
        not: impl FnOnce(&mut Model) + Send + 'static,
    ) {
        self.api.send(ask, move |m, reply, tx| {
            m.look_out(&reply);
            match reply {
                Ok(answer) => done(m, answer, tx),
                Err(why) => {
                    not(m);
                    m.say(why.said(), tx);
                }
            }
        });
    }

    pub fn say(&mut self, words: impl Into<String>, tx: &mut Tx) {
        let words = words.into();
        tx.announce(words.clone(), rune::LiveRegion::Polite);
        self.toast = Some(words);
        self.toasts += 1;
        let mine = self.toasts;
        self.api.later(4.0, move |m, _| {
            if m.toasts == mine {
                m.toast = None;
            }
        });
    }

    /// The owner says what uncertain names mean, of one or of a whole season. The question goes at once, and comes back if the
    /// server says no.
    pub fn settle_matches(&mut self, id: u64, all: Vec<(String, Vec<u64>)>, tx: &mut Tx) {
        let said = |name: &str| all.iter().any(|(n, _)| n == name);
        let mut left = Vec::new();
        let (mut was, mut season) = (Vec::new(), None);
        if let Some(title) = self.title.get_mut(&id).and_then(|t| t.value.as_mut()) {
            was.clone_from(&title.unsure);
            for d in &mut title.unsure {
                if !d.videos.iter().any(|v| said(&v.name)) {
                    continue;
                }
                season = Some(d.season);
                // What is true of one is true of all of them, and the server knows which episodes that makes them.
                if d.alike {
                    d.videos.clear();
                }
                d.videos.retain(|v| !said(&v.name));
                left.push((d.season, d.videos.len() as u64));
            }
            title.unsure.retain(|d| !d.videos.is_empty());
        }
        let known = self.recognition.value.as_ref().map(|r| r.episodes.clone());
        if let Some(r) = &mut self.recognition.value {
            for e in r.episodes.iter_mut().filter(|e| e.title.id == id) {
                if let Some((_, n)) = left.iter().find(|(season, _)| *season == e.season) {
                    e.videos = *n;
                }
            }
            r.episodes.retain(|e| e.videos > 0);
        }
        self.naming = Default::default();
        self.say(if all.iter().all(|(_, units)| units.is_empty()) { "Ignored" } else { "Saved" }, tx);
        let key = season.map(|s| crate::screens::videos::key(id, s));
        if let Some(key) = &key {
            self.refused.remove(key);
        }
        self.api.send(asks::settle_matches(id, &all), move |m, reply, tx| {
            m.look_out(&reply);
            match reply {
                Ok(_) => {
                    m.fetch_title(id);
                    m.load(asks::recognition(), |m| &mut m.recognition);
                }
                Err(why) => {
                    if let Some(title) = m.title.get_mut(&id).and_then(|t| t.value.as_mut()) {
                        title.unsure = was;
                    }
                    if let (Some(r), Some(known)) = (&mut m.recognition.value, known) {
                        r.episodes = known;
                    }
                    if let Some(key) = key {
                        m.refused.insert(key, why.said());
                    }
                    m.say(why.said(), tx);
                }
            }
        });
    }

    pub fn sign_in(&mut self, tx: &mut Tx) {
        let form = &mut self.sign_in;
        if form.busy {
            return;
        }
        if form.name.text.trim().is_empty() || form.password.text.is_empty() {
            let field = if form.name.text.trim().is_empty() { "name" } else { "password" };
            form.wrong = Some(Failure::No { code: "empty".into(), said: format!("Enter your {field}."), field: Some(field.into()) });
            to_field(field, tx);
            return;
        }
        form.busy = true;
        form.wrong = None;
        self.api.send(asks::sign_in(self.sign_in.name.text.trim(), &self.sign_in.password.text), |m, reply, tx| {
            m.sign_in.busy = false;
            match reply {
                Ok(_) => {
                    m.sign_in = SignIn::default();
                    m.api.listen_now();
                    m.ask_server();
                }
                Err(why) => {
                    if why.field().is_some() {
                        to_field("password", tx);
                    }
                    m.sign_in.wrong = Some(why);
                }
            }
        });
    }

    pub fn sign_out(&mut self) {
        self.api.send(asks::sign_out(), |m, reply, tx| {
            if let Err(why) = reply
                && why != Failure::SignedOut
            {
                // Somebody at a shared computer must not walk away believing otherwise.
                m.say(format!("Still signed in. {}", why.said()), tx);
                return;
            }
            m.ask_server();
        });
    }
}

/// The keyboard goes to the box you type in, inside the field `name`.
pub fn to_field(name: &str, tx: &mut Tx) {
    tx.focus_when_shown_in(name, "box", true);
}
/// The same, and the field comes into the window with what is said about it: on a phone the button may be three screens away.
pub fn show_field(name: &str, tx: &mut Tx) {
    to_field(name, tx);
    tx.scroll_center(name);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn addresses_lead_to_screens_and_back() {
        let mut all = vec![
            Route::Home,
            Route::Questions,
            Route::Watching(Whose::All),
            Route::Watching(Whose::Person(2)),
            Route::Watching(Whose::Title(13)),
            Route::Library,
            Route::Title(12),
            Route::TitleQuality(12),
            Route::TitleTags(12),
            Route::TitleRemove(12),
            Route::TitleNotIt(12),
            Route::Copies(12, 1214),
            Route::Subtitles(12, 1214),
            Route::TitleLanguages(12),
            Route::Found(Kind::Show, "tvmaze:900044".into()),
            Route::Requests,
            Route::Activity,
            Route::Settings,
            Route::Setting(Corner::Connection(3)),
        ];
        all.extend(ROLES.map(|(role, _)| Route::Setting(Corner::Connect(role))));
        all.extend(CORNERS.map(|(corner, _)| Route::Setting(corner)));
        for route in all {
            assert_eq!(Route::read(&format!("https://home.example/arrtery/{}", route.url())), route);
        }
        assert_eq!(Route::read("https://home.example/#/settings/attic"), Route::Settings);
        assert_eq!(Route::read("https://home.example/"), Route::Home);
        assert_eq!(Route::read("https://home.example/#/title/x"), Route::Library);
        assert_eq!(Route::read("https://home.example/#/nowhere/12"), Route::Home);
    }

    #[test]
    fn an_old_answer_never_replaces_a_newer_one() {
        let mut slot = Slot::default();
        let (first, second) = (slot.begin(), slot.begin());
        slot.land(second, Ok("new"));
        slot.land(first, Ok("old"));
        assert_eq!(slot.value, Some("new"));
        let third = slot.begin();
        slot.land(third, Err(Failure::Away));
        assert_eq!((slot.value, slot.failed), (Some("new"), Some(Failure::Away)), "what we had stays on screen");
    }
}
