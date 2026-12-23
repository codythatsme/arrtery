//! Everything the app knows, and the ways it learns more. Screens read this and call these.

use crate::api::asks::{self, Ask, Shelf};
use crate::api::events::{self, Event};
use crate::api::types::*;
use crate::api::{Api, Failure, Reply};
use crate::posters::Posters;
use crate::screens::setup::Setup;
use crate::words::Clock;
use rune::{TextEdit, Tx};
use serde::de::DeserializeOwned;
use std::collections::BTreeMap;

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
    /// Has anybody asked for this yet?
    fn untouched(&self) -> bool {
        self.turn == 0
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Route {
    Home,
    Library,
    Title(u64),
    Requests,
    Activity,
    Settings,
}

impl Route {
    /// From the part of the address after `#`. Anything unknown is Home.
    pub fn read(url: &str) -> Route {
        let path = url.split_once('#').map_or("", |(_, p)| p).trim_matches('/');
        let mut bits = path.split('/');
        match (bits.next(), bits.next()) {
            (Some("library"), None) => Route::Library,
            (Some("title"), Some(id)) => id.parse().map_or(Route::Library, Route::Title),
            (Some("requests"), None) => Route::Requests,
            (Some("activity"), None) => Route::Activity,
            (Some("settings"), None) => Route::Settings,
            _ => Route::Home,
        }
    }
    pub fn url(self) -> String {
        match self {
            Route::Home => "#/".into(),
            Route::Library => "#/library".into(),
            Route::Title(id) => format!("#/title/{id}"),
            Route::Requests => "#/requests".into(),
            Route::Activity => "#/activity".into(),
            Route::Settings => "#/settings".into(),
        }
    }
    /// The entry in the navigation it belongs to.
    pub fn tab(self) -> Route {
        if let Route::Title(_) = self { Route::Library } else { self }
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
    pub orders: Slot<Orders>,
    pub wants: Slot<Wants>,
    pub now: Slot<Now>,
    pub news: Slot<News>,
    pub health: Slot<Health>,
    pub shelf: Shelf,
    pub titles: Slot<Titles>,
    pub search: TextEdit,
    pub title: BTreeMap<u64, Slot<TitleDetail>>,
    pub season: Option<u32>,
    pub parts: Slot<Parts>,
    pub connections: Slot<Connections>,
    pub folders: Slot<Folders>,
    pub quality: Slot<Quality>,
    pub languages: Slot<Languages>,

    pub sign_in: SignIn,
    /// The connection somebody is setting up or changing.
    pub form: Option<crate::form::Form>,
    pub setup: Setup,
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
    found_for: (Option<Kind>, String),
    /// The screen that has the keyboard, and what the browser's tab is called.
    settled: (String, String),
    /// The card in the library that somebody opened, for when they come back.
    opened: Option<u64>,
}

impl Model {
    pub fn new(api: Api<Model>, clock: Clock, posters: Posters, route: Route) -> Self {
        Model {
            api,
            clock,
            posters,
            route,
            server: Slot::default(),
            overview: Slot::default(),
            orders: Slot::default(),
            wants: Slot::default(),
            now: Slot::default(),
            news: Slot::default(),
            health: Slot::default(),
            shelf: Shelf::default(),
            titles: Slot::default(),
            search: TextEdit::default(),
            title: BTreeMap::new(),
            season: None,
            parts: Slot::default(),
            connections: Slot::default(),
            folders: Slot::default(),
            quality: Slot::default(),
            languages: Slot::default(),
            sign_in: SignIn::default(),
            form: None,
            setup: Setup::default(),
            toast: None,
            toasts: 0,
            under_bar: false,
            lost: None,
            away: None,
            trying_again: false,
            found_for: Default::default(),
            settled: Default::default(),
            opened: None,
        }
    }

    /// What is on screen, as a key that is another one on every screen, and as a name for the browser's tab.
    fn place(&self) -> (String, String) {
        let Some(server) = &self.server.value else { return Default::default() };
        let named = |words: &str| format!("{words} · arrtery");
        if server.setup == Step::Owner || server.signed_in && server.setup != Step::Done {
            let at = self.setup.at.unwrap_or(Step::Owner);
            let words = if at == Step::Done { "Set up".to_owned() } else { format!("Setting up, {} of 7", at.place() + 1) };
            return (self.setup_place(), named(&words));
        }
        if !server.signed_in {
            return ("sign-in".into(), named("Sign in"));
        }
        let words = match self.route {
            Route::Home => return (self.route.url(), "arrtery".into()),
            Route::Library => "Library".into(),
            Route::Requests => "Requests".into(),
            Route::Activity => "Activity".into(),
            Route::Settings => "Settings".into(),
            Route::Title(id) => {
                self.title.get(&id).and_then(|t| t.value.as_ref()).map_or_else(|| "Library".into(), |t| t.title.title.clone())
            }
        };
        (self.route.url(), named(&words))
    }

    /// After a change of screen the keyboard and the screen reader go to its first words, and the tab gets its name.
    /// Asked before every picture, so no way of getting somewhere can be forgotten. True when there was something to do.
    pub fn settle_in(&mut self, tx: &mut Tx) -> bool {
        let (key, name) = self.place();
        if (&key, &name) == (&self.settled.0, &self.settled.1) {
            return false;
        }
        if name != self.settled.1 && !name.is_empty() {
            tx.set_title(name.clone());
        }
        if key != self.settled.0 {
            self.under_bar = false;
            match self.opened.take_if(|_| self.route == Route::Library) {
                // Back to the card they came from.
                Some(id) => tx.focus_when_shown_in(id.to_string(), "open", tx.by_keys()),
                // The first screen of all begins where every page does.
                None if self.settled.0.is_empty() => {}
                None => tx.focus_when_shown(crate::look::VOICE, false),
            }
        }
        self.settled = (key, name);
        true
    }

    /// What the browser's tab is called.
    pub fn tab_name(&self) -> &str {
        &self.settled.1
    }

    /// Whether what is on screen is older than it should be, and since when.
    pub fn stale(&self) -> Option<(String, Option<i64>)> {
        if self.away.is_some() {
            return Some(("arrtery is not answering.".into(), self.away));
        }
        self.failing().then(|| ("Not everything here could be fetched just now.".into(), None))
    }
    /// Something on this screen is shown, and the newer answer to it did not come.
    fn failing(&self) -> bool {
        fn old<T>(s: &Slot<T>) -> bool {
            s.value.is_some() && s.failed.is_some()
        }
        match self.route {
            Route::Home => old(&self.overview) || old(&self.orders) || old(&self.now) || old(&self.wants),
            Route::Library => old(&self.titles),
            Route::Title(id) => self.title.get(&id).is_some_and(old),
            Route::Requests => old(&self.wants),
            Route::Activity => old(&self.orders) || old(&self.news),
            Route::Settings => old(&self.health) || old(&self.quality) || old(&self.languages),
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
                m.visit(m.route, true);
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
    fn look_out<T>(&mut self, reply: &Reply<T>) {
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

    /// Signed in, set up, and which screen: fetch what it shows.
    pub fn arrive(&mut self) {
        let Some(server) = &self.server.value else { return };
        match (server.signed_in, server.setup) {
            (_, Step::Owner) | (false, _) => {}
            (true, Step::Done) => self.visit(self.route, false),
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

    pub fn turn_to(&mut self, route: Route) {
        if route != self.route && matches!(route, Route::Title(_)) {
            self.season = None;
        }
        if let (Route::Title(id), Route::Library) = (self.route, route) {
            self.opened = Some(id);
        }
        self.route = route;
        if self.ready() {
            self.visit(route, false);
        }
    }

    /// Fetches what a screen needs. What is here already stays on screen while a newer answer comes.
    fn visit(&mut self, route: Route, again: bool) {
        self.fetch_wants(again);
        self.fetch_health(again);
        match route {
            Route::Home => {
                self.load(asks::overview(), |m| &mut m.overview);
                self.load(asks::orders(), |m| &mut m.orders);
                self.load(asks::now(), |m| &mut m.now);
            }
            Route::Library => self.fetch_titles(),
            Route::Title(id) => self.fetch_title(id),
            Route::Requests => {}
            Route::Activity => {
                self.load(asks::orders(), |m| &mut m.orders);
                self.load(asks::news(), |m| &mut m.news);
            }
            Route::Settings => {
                self.load(asks::connections(), |m| &mut m.connections);
                self.load(asks::folders(), |m| &mut m.folders);
                self.load(asks::quality(), |m| &mut m.quality);
                self.load(asks::languages(), |m| &mut m.languages);
            }
        }
    }

    fn fetch_wants(&mut self, again: bool) {
        if again || self.wants.untouched() || self.route == Route::Requests {
            self.load(asks::wants(), |m| &mut m.wants);
        }
    }
    fn fetch_health(&mut self, again: bool) {
        if again || self.health.untouched() || self.route == Route::Settings {
            self.load(asks::health(), |m| &mut m.health);
        }
    }
    fn fetch_title(&mut self, id: u64) {
        self.load(asks::title(id), move |m| m.title.entry(id).or_default());
    }
    pub fn fetch_titles(&mut self) {
        self.shelf.after = None;
        let turn = self.titles.begin();
        let asked = (self.shelf.kind, self.shelf.words.trim().to_owned());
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
                m.titles.value = Some(Titles { total: before.len() as u64, titles: before, next: None });
            }
            m.titles.land(turn, whole);
        });
    }

    pub fn shelve(&mut self, kind: Option<Kind>) {
        self.shelf.kind = kind;
        self.fetch_titles();
    }

    /// The server says something changed. Only what is on screen is fetched at once; the rest is fetched
    /// when somebody goes there.
    pub fn heard(&mut self, event: Option<Event>) {
        let Some(event) = event else {
            // The line opened, or opened again: anything may have happened meanwhile.
            self.lost = None;
            self.away = None;
            if self.ready() {
                self.visit(self.route, true);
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
            return;
        }
        match event.name.as_str() {
            "playing" => {
                if let Ok(now) = serde_json::from_str(&event.data) {
                    let turn = self.now.begin();
                    self.now.land(turn, Ok(now));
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
        let on = self.route;
        let has = |word: &str| what.iter().any(|w| w == word);
        if has("wants") {
            self.fetch_wants(true);
        }
        if has("health") || has("connections") || has("folders") {
            self.fetch_health(true);
        }
        if has("orders") && matches!(on, Route::Home | Route::Activity) {
            self.load(asks::orders(), |m| &mut m.orders);
        }
        if has("overview") && on == Route::Home {
            self.load(asks::overview(), |m| &mut m.overview);
        }
        if has("news") && on == Route::Activity {
            self.load(asks::news(), |m| &mut m.news);
        }
        if on == Route::Library && what.iter().any(|w| w == "titles" || w.starts_with("title:")) {
            self.fetch_titles();
        }
        if let Route::Title(id) = on
            && has(&format!("title:{id}"))
        {
            self.fetch_title(id);
        }
        if on == Route::Settings && (has("connections") || has("folders") || has("quality") || has("languages")) {
            self.visit(on, false);
        }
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

    /// Yes or no to somebody's want. The screen moves at once, and puts it back if the server says no.
    pub fn answer(&mut self, id: u64, yes: bool, tx: &mut Tx) {
        let Some(wants) = &mut self.wants.value else { return };
        let Some(at) = wants.wants.iter().position(|w| w.id == id) else { return };
        let want = wants.wants.remove(at);
        self.say(if yes { format!("{} is on the list.", want.title.title) } else { format!("Said no to {}.", want.title.title) }, tx);
        self.api.send(asks::answer_want(id, yes), move |m, reply, tx| {
            m.look_out(&reply);
            if let Err(why) = reply {
                if let Some(wants) = &mut m.wants.value {
                    wants.wants.insert(at.min(wants.wants.len()), want);
                }
                m.say(why.said(), tx);
            }
        });
    }

    /// The owner says what an uncertain name means. The question goes at once, and comes back if the server says no.
    pub fn settle_match(&mut self, id: u64, name: &str, units: Vec<u64>, tx: &mut Tx) {
        let Some(title) = self.title.get_mut(&id).and_then(|t| t.value.as_mut()) else { return };
        let Some(at) = title.unsure.iter().position(|u| u.name == name) else { return };
        let was = title.unsure.remove(at);
        self.say(if units.is_empty() { "Then arrtery leaves it alone." } else { "Good. arrtery remembers that." }, tx);
        self.api.send(asks::settle_match(id, name, &units), move |m, reply, tx| {
            m.look_out(&reply);
            match reply {
                Ok(_) => m.fetch_title(id),
                Err(why) => {
                    if let Some(title) = m.title.get_mut(&id).and_then(|t| t.value.as_mut()) {
                        title.unsure.insert(at.min(title.unsure.len()), was);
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
            form.wrong =
                Some(Failure::No { code: "empty".into(), said: format!("Fill in your {field} first."), field: Some(field.into()) });
            tx.focus(field_key(field), true);
            return;
        }
        form.busy = true;
        form.wrong = None;
        self.api.send(asks::sign_in(self.sign_in.name.text.trim(), &self.sign_in.password.text), |m, reply, tx| {
            m.sign_in.busy = false;
            match reply {
                Ok(_) => {
                    m.sign_in = SignIn::default();
                    m.ask_server();
                }
                Err(why) => {
                    if why.field().is_some() {
                        tx.focus(field_key("password"), true);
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
                m.say(format!("You are still signed in. {}", why.said()), tx);
                return;
            }
            m.ask_server();
        });
    }
}

/// The key of the box you type in, inside the field `name`.
pub fn field_key(name: &str) -> String {
    format!("{name}/box")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn addresses_lead_to_screens_and_back() {
        for route in [Route::Home, Route::Library, Route::Title(12), Route::Requests, Route::Activity, Route::Settings] {
            assert_eq!(Route::read(&format!("https://home.example/arrtery/{}", route.url())), route);
        }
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
