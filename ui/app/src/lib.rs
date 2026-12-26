//! arrtery's app: one set of views for the browser and the Mac.

#![forbid(unsafe_code)]

/// Several checkouts share one folder of compiled things, and Cargo goes by the age of a file: what another checkout
/// built a minute ago looks newer than what stands here, and its tests would be run in place of ours. Cargo builds
/// again when a variable that is read like this has another value than last time. `./dev` and ui/build.py set it.
pub const CHECKOUT: Option<&str> = option_env!("ARRTERY_CHECKOUT");

pub mod api;
pub mod form;
pub mod model;
pub mod posters;
#[cfg(not(target_arch = "wasm32"))]
pub mod proof;
pub mod screens;
pub mod theme;
pub mod words;

use api::{Api, Line};
use model::{Model, Route};
use posters::Posters;
use rune::{App, AppSpec, Tx};
use words::{Clock, Habits};

/// The app around a model. The headless proof uses the same one.
pub fn spec() -> AppSpec<Model> {
    let mut spec = AppSpec::new("arrtery", (1280.0, 860.0), || unreachable!("App::init makes the model"), screens::view);
    spec.fonts = theme::FONTS;
    spec.families = (theme::FAMILY, "ui-monospace");
    spec.setup = Some(|m: &mut Model, waker| m.posters.start(waker));
    spec.poll = Some(|m: &mut Model, _, tx| {
        let filled = m.fill_corner();
        let moved = m.settle_in(tx) || filled;
        for path in m.posters.take_wanted() {
            let place = path.clone();
            m.api.bytes(&path, move |m, bytes, _| m.posters.arrived(&place, bytes));
        }
        m.posters.landed() || moved
    });
    spec
}

#[cfg_attr(target_arch = "wasm32", wasm_bindgen::prelude::wasm_bindgen(start))]
pub fn start() {
    #[cfg(target_arch = "wasm32")]
    let (line, route) = (Line::Server(String::new()), rune::web::current_url().map_or(Route::Home, |url| Route::read(&url)));
    #[cfg(not(target_arch = "wasm32"))]
    let (line, route) = (Line::Server(std::env::var("ARRTERY").unwrap_or_else(|_| "http://localhost:4747".into())), Route::Home);
    // A page that is loaded again in the middle of setup has its entries in the browser's history still.
    #[cfg(target_arch = "wasm32")]
    let entry = rune::web::current_url().map_or(0, |url| screens::setup::entry(&url));
    #[cfg(not(target_arch = "wasm32"))]
    let entry = 0;
    words::write_like(Habits::read());
    let app = App::new(spec());
    let (handle, ready) = (app.handle(), app.handle());
    // The dots that beat need no more than this, and a phone's battery is worth it.
    let app = app.ambient_fps(30.0);
    app.init(move || {
        let mut m = Model::new(Api::new(handle, line), Clock::Running, Posters::default(), route);
        m.setup.past.entry = entry;
        m
    })
    .on_url_change(|m: &mut Model, url: &str, tx: &mut Tx| m.travelled(url, tx))
    .on_ready(move |_| ready.update(|m, _| m.start()))
    .run();
}
