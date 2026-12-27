//! The browser's own fetch and EventSource.

use super::asks::RawAsk;
use super::events::{Event, wait_s};
use super::{RawReply, asks::Method};
use js_sys::futures::{JsFuture, spawn_local};
use std::cell::{Cell, RefCell};
use std::rc::Rc;
use wasm_bindgen::closure::Closure;
use wasm_bindgen::{JsCast, JsValue};
use web_sys::{EventSource, Headers, MessageEvent, RequestInit, Response};

/// `/api/…` as the page sees it, so arrtery also works below a path (`https://home.example/arrtery/`).
fn near(path: &str) -> &str {
    path.trim_start_matches('/')
}

/// The same as a whole address, which is what opening another tab wants.
pub fn address_of(page: &str) -> String {
    let here = web_sys::window().and_then(|w| w.location().href().ok()).unwrap_or_default();
    let app = here.split(['#', '?']).next().unwrap_or_default();
    format!("{}/{page}", app.rsplit_once('/').map_or(app, |(above, _)| above))
}

pub fn reload() {
    if let Some(window) = web_sys::window() {
        let _ = window.location().reload();
    }
}

pub fn send(ask: RawAsk, done: impl FnOnce(RawReply) + 'static) {
    spawn_local(async move { done(fetch(ask).await.ok()) });
}

async fn fetch(ask: RawAsk) -> Result<(u16, String), JsValue> {
    let window = web_sys::window().ok_or(JsValue::NULL)?;
    let init = RequestInit::new();
    init.set_method(ask.method.word());
    let headers = Headers::new()?;
    if ask.method != Method::Get {
        headers.set("X-Arrtery", "1")?;
    }
    if let Some(body) = &ask.body {
        headers.set("Content-Type", "application/json")?;
        init.set_body(&JsValue::from_str(&body.to_string()));
    }
    init.set_headers(&headers);
    let answer: Response = JsFuture::from(window.fetch_with_str_and_init(near(&ask.path), &init)).await?.dyn_into()?;
    let body = JsFuture::from(answer.text()?).await?.as_string().unwrap_or_default();
    Ok((answer.status(), body))
}

pub fn later(seconds: f64, done: impl FnOnce() + 'static) {
    let Some(window) = web_sys::window() else { return };
    let call = Closure::once_into_js(done);
    let _ = window.set_timeout_with_callback_and_timeout_and_arguments_0(call.unchecked_ref(), (seconds * 1000.0) as i32);
}

/// EventSource reconnects by itself after a dropped line, but gives up for good when the server answers
/// with an error, as a proxy does while arrtery restarts. So every failure starts a new one here. A phone
/// kills the line in the background without saying so: coming back to the page starts one too.
struct Ear {
    source: RefCell<Option<EventSource>>,
    failed: Cell<u32>,
    turn: Cell<u32>,
    tell: Box<dyn Fn(Option<Event>)>,
    /// What the open line calls. They go when the next line opens, never while one of them runs.
    calls: RefCell<Vec<Box<dyn std::any::Any>>>,
}

thread_local! {
    static EAR: RefCell<Option<Rc<Ear>>> = const { RefCell::new(None) };
}
/// Opens the line now, instead of at the next try: they have just signed in, and until then nobody told them anything.
pub fn listen_now() {
    if let Some(ear) = EAR.with_borrow(Clone::clone) {
        ear.failed.set(0);
        ear.open();
    }
}

pub fn listen(tell: impl Fn(Option<Event>) + 'static) {
    let ear = Rc::new(Ear {
        source: RefCell::new(None),
        failed: Cell::new(0),
        turn: Cell::new(0),
        tell: Box::new(tell),
        calls: RefCell::default(),
    });
    ear.open();
    EAR.set(Some(ear.clone()));
    let Some(document) = web_sys::window().and_then(|w| w.document()) else { return };
    let page = document.clone();
    let back = Closure::<dyn FnMut()>::new(move || {
        if !page.hidden() {
            ear.open();
        }
    });
    let _ = document.add_event_listener_with_callback("visibilitychange", back.as_ref().unchecked_ref());
    back.forget();
}

impl Ear {
    fn open(self: &Rc<Self>) {
        self.turn.set(self.turn.get() + 1);
        let turn = self.turn.get();
        if let Some(old) = self.source.take() {
            old.close();
        }
        let Ok(source) = EventSource::new("api/events") else { return };
        let mut calls: Vec<Box<dyn std::any::Any>> = Vec::new();
        let ear = self.clone();
        let opened = Closure::<dyn FnMut()>::new(move || {
            ear.failed.set(0);
            (ear.tell)(None);
        });
        source.set_onopen(Some(opened.as_ref().unchecked_ref()));
        calls.push(Box::new(opened));
        for name in ["changed", "playing"] {
            let ear = self.clone();
            let heard = Closure::<dyn FnMut(MessageEvent)>::new(move |e: MessageEvent| {
                (ear.tell)(Some(Event { name: name.into(), data: e.data().as_string().unwrap_or_default() }));
            });
            let _ = source.add_event_listener_with_callback(name, heard.as_ref().unchecked_ref());
            calls.push(Box::new(heard));
        }
        let ear = self.clone();
        let broke = Closure::<dyn FnMut()>::new(move || {
            if ear.turn.get() != turn {
                return;
            }
            if let Some(old) = ear.source.take() {
                old.close();
            }
            (ear.tell)(Some(Event::lost()));
            let wait = wait_s(ear.failed.get());
            ear.failed.set(ear.failed.get() + 1);
            let again = ear.clone();
            later(wait, move || {
                if again.turn.get() == turn {
                    again.open();
                }
            });
        });
        source.set_onerror(Some(broke.as_ref().unchecked_ref()));
        calls.push(Box::new(broke));
        self.source.replace(Some(source));
        self.calls.replace(calls);
    }
}

pub fn bytes(path: &str, done: impl FnOnce(Option<Vec<u8>>) + 'static) {
    let path = near(path).to_owned();
    spawn_local(async move {
        let got = async {
            let window = web_sys::window().ok_or(JsValue::NULL)?;
            let answer: Response = JsFuture::from(window.fetch_with_str(&path)).await?.dyn_into()?;
            if !answer.ok() {
                return Err(JsValue::NULL);
            }
            Ok::<_, JsValue>(js_sys::Uint8Array::new(&JsFuture::from(answer.array_buffer()?).await?).to_vec())
        };
        done(got.await.ok());
    });
}
