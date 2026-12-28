//! Talking to the server: requests out, typed answers back on the app's own thread, never a panic.

pub mod asks;
pub mod events;
#[cfg(not(target_arch = "wasm32"))]
mod native;
pub mod types;
#[cfg(target_arch = "wasm32")]
mod web;

use asks::{Ask, RawAsk};
use rune::{AppHandle, Tx};
use serde::de::DeserializeOwned;
use std::sync::Arc;

/// Why there is no answer. `said` in it is written for a person.
#[derive(Clone, Debug, PartialEq)]
pub enum Failure {
    /// Nothing came back: the server is off, or the network is.
    Away,
    /// It wants a sign-in first.
    SignedOut,
    /// It answered no, and says why.
    No { code: String, said: String, field: Option<String> },
    /// It answered something this app cannot read: most likely one of the two is older.
    Garbled(String),
}

impl Failure {
    pub fn said(&self) -> String {
        match self {
            Failure::Away => {
                "arrtery is not responding. Check that the server is running and that you can reach it from this network.".into()
            }
            Failure::SignedOut => "Signed out. Sign in again.".into(),
            Failure::No { said, .. } => said.clone(),
            Failure::Garbled(_) => "Unreadable answer. Reload the page, or update arrtery.".into(),
        }
    }
    /// The server knows of it and does not have it yet. That is nobody's trouble.
    pub fn unbuilt(&self) -> bool {
        matches!(self, Failure::No { code, .. } if code == "not_built")
    }
    pub fn field(&self) -> Option<&str> {
        match self {
            Failure::No { field, .. } => field.as_deref(),
            _ => None,
        }
    }
}

pub type Reply<T> = Result<T, Failure>;
/// Status and body, or `None` when nothing came back.
pub type RawReply = Option<(u16, String)>;

pub fn read<T: DeserializeOwned>(reply: RawReply) -> Reply<T> {
    let (status, body) = reply.ok_or(Failure::Away)?;
    if (200..300).contains(&status) {
        return serde_json::from_str(&body).map_err(|e| Failure::Garbled(e.to_string()));
    }
    match serde_json::from_str::<types::Wrong>(&body) {
        // A wrong password is a 401 too, and has something to say.
        Ok(wrong) if status != 401 || wrong.error.code != "signed_out" => {
            Err(Failure::No { code: wrong.error.code, said: wrong.error.said, field: wrong.error.field })
        }
        _ if status == 401 => Err(Failure::SignedOut),
        // A proxy in front of a server that is off answers for it.
        _ if matches!(status, 502..=504) => Err(Failure::Away),
        Ok(_) | Err(_) => Err(Failure::Garbled(format!("status {status}"))),
    }
}

/// Answers for the headless proof and the tests, which have no server.
pub type Canned = Arc<dyn Fn(&RawAsk) -> RawReply + Send + Sync>;

pub enum Line {
    /// The browser asks the server its page came from. The Mac app has an address to ask.
    #[cfg_attr(target_arch = "wasm32", allow(dead_code))]
    Server(String),
    #[cfg_attr(target_arch = "wasm32", allow(dead_code))]
    Canned(Canned),
}

/// The way to the server. `S` is the app's state.
pub struct Api<S: 'static> {
    handle: AppHandle<S>,
    line: Line,
    #[cfg(not(target_arch = "wasm32"))]
    client: native::Client,
}

impl<S: 'static> Api<S> {
    pub fn new(handle: AppHandle<S>, line: Line) -> Self {
        Api {
            handle,
            line,
            #[cfg(not(target_arch = "wasm32"))]
            client: native::Client::default(),
        }
    }

    pub fn send<T: DeserializeOwned + Send + 'static>(&self, ask: Ask<T>, then: impl FnOnce(&mut S, Reply<T>, &mut Tx) + Send + 'static) {
        let handle = self.handle.clone();
        let done = move |reply: RawReply| {
            let reply = read(reply);
            handle.update(move |s, tx| then(s, reply, tx));
        };
        match &self.line {
            Line::Canned(answer) => done(answer(&ask.raw)),
            #[cfg(target_arch = "wasm32")]
            Line::Server(_) => web::send(ask.raw, done),
            #[cfg(not(target_arch = "wasm32"))]
            Line::Server(base) => self.client.send(base, ask.raw, done),
        }
    }

    /// Bytes from the server, such as a poster.
    pub fn bytes(&self, path: &str, then: impl FnOnce(&mut S, Option<Vec<u8>>, &mut Tx) + Send + 'static) {
        let handle = self.handle.clone();
        let done = move |got| handle.update(move |s, tx| then(s, got, tx));
        match &self.line {
            Line::Canned(_) => done(None),
            #[cfg(target_arch = "wasm32")]
            Line::Server(_) => web::bytes(path, done),
            #[cfg(not(target_arch = "wasm32"))]
            Line::Server(base) => self.client.bytes(base, path, done),
        }
    }

    /// Hears about changes for as long as the app runs, coming back by itself. `heard` gets `None` each
    /// time the line opens again, because what happened meanwhile was missed, and `events::LOST` when it breaks.
    pub fn listen(&self, heard: impl Fn(&mut S, Option<events::Event>, &mut Tx) + Send + Sync + 'static) {
        let handle = self.handle.clone();
        let heard = Arc::new(heard);
        let tell = move |event| {
            let heard = heard.clone();
            handle.update(move |s, tx| heard(s, event, tx));
        };
        match &self.line {
            Line::Canned(_) => {}
            #[cfg(target_arch = "wasm32")]
            Line::Server(_) => web::listen(tell),
            #[cfg(not(target_arch = "wasm32"))]
            Line::Server(base) => self.client.listen(base, tell),
        }
    }

    /// The whole address of a page of the server, for opening it beside the app.
    pub fn address_of(&self, page: &str) -> String {
        match &self.line {
            Line::Canned(_) => format!("http://localhost/{page}"),
            #[cfg(target_arch = "wasm32")]
            Line::Server(_) => web::address_of(page),
            #[cfg(not(target_arch = "wasm32"))]
            Line::Server(base) => format!("{}/{page}", base.trim_end_matches('/')),
        }
    }

    /// Loads the page again. The Mac app has none.
    pub fn reload(&self) {
        #[cfg(target_arch = "wasm32")]
        if let Line::Server(_) = self.line {
            web::reload();
        }
    }

    /// Tries the line for news again at once. The Mac app looks again by itself, within half a minute.
    pub fn listen_now(&self) {
        #[cfg(target_arch = "wasm32")]
        if let Line::Server(_) = self.line {
            web::listen_now();
        }
    }

    /// Runs `then` after a while.
    pub fn later(&self, seconds: f64, then: impl FnOnce(&mut S, &mut Tx) + Send + 'static) {
        if let Line::Canned(_) = self.line {
            return; // nothing changes by waiting
        }
        let handle = self.handle.clone();
        let done = move || handle.update(then);
        #[cfg(target_arch = "wasm32")]
        web::later(seconds, done);
        #[cfg(not(target_arch = "wasm32"))]
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_secs_f64(seconds));
            done();
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use types::{Done, Session};

    fn reply(status: u16, body: &str) -> RawReply {
        Some((status, body.into()))
    }

    #[test]
    fn every_way_to_fail_is_a_value() {
        assert_eq!(read::<Done>(None), Err(Failure::Away));
        assert_eq!(read::<Done>(reply(502, "<html>Bad gateway</html>")), Err(Failure::Away));
        assert_eq!(
            read::<Done>(reply(401, r#"{"error":{"code":"signed_out","said":"Not signed in","field":null}}"#)),
            Err(Failure::SignedOut)
        );
        assert_eq!(read::<Done>(reply(401, "")), Err(Failure::SignedOut));
        assert!(matches!(read::<Session>(reply(200, "{}")), Err(Failure::Garbled(_))));
        assert!(matches!(read::<Session>(reply(500, "oh no")), Err(Failure::Garbled(_))));
        let wrong = read::<Session>(reply(401, include_str!("../../../../contract/error.json"))).unwrap_err();
        assert_eq!(wrong.field(), Some("password"));
        assert_eq!(wrong.said(), "Wrong username or password");
    }
}
