//! The Mac build's own way to the server: plain http on threads, in front of ui/serve.py.

use arrtery_app::api::{Api, Line};
use arrtery_app::model::{Model, Route};
use arrtery_app::posters::Posters;
use arrtery_app::proof::PHONE;
use arrtery_app::words::Clock;
use rune::{App, Env, Runtime};
use std::io::{BufRead, BufReader};
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};

struct Server(Child, String);
impl Server {
    fn start() -> Server {
        let script = Path::new(env!("CARGO_MANIFEST_DIR")).join("../serve.py");
        let mut child = Command::new("python3").arg(script).stdout(Stdio::piped()).spawn().unwrap();
        let mut line = String::new();
        BufReader::new(child.stdout.take().unwrap()).read_line(&mut line).unwrap();
        Server(child, line.trim().trim_end_matches('/').to_owned())
    }
    /// Asks something of the pretend server itself, past the app.
    fn dev(&self, what: &str, body: &str) -> String {
        let request = rune_http::Request::post(format!("{}/dev/{what}", self.1)).body(body.as_bytes().to_vec());
        String::from_utf8(rune_http::Client::new().send(&request).unwrap().read_to_end_limited(1 << 20).unwrap()).unwrap()
    }
}
impl Drop for Server {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

fn until(rt: &mut Runtime<Model>, what: &str, test: impl Fn(&Runtime<Model>) -> bool) {
    let end = Instant::now() + Duration::from_secs(30);
    while !test(rt) {
        assert!(Instant::now() < end, "waited too long for {what}:\n{}", arrtery_app::proof::tree(rt));
        std::thread::sleep(Duration::from_millis(10));
        rt.frame(0.01);
    }
}

#[test]
fn the_app_talks_to_a_real_server() {
    let server = Server::start();
    let app = App::new(arrtery_app::spec());
    let (handle, line) = (app.handle(), Line::Server(server.1.clone()));
    let mut rt = app
        .init(move || {
            let mut m = Model::new(Api::new(handle, line), Clock::Running, Posters::default(), Route::Library);
            m.start();
            m
        })
        .headless_runtime(PHONE, Env::new(false, 1.0));
    rt.frame(0.0);
    until(&mut rt, "the library", |rt| rt.elements().iter().any(|e| e.text.as_deref() == Some("Paper Harbour")));
    until(&mut rt, "its posters", |rt| rt.state.posters.count() > 5 && rt.state.posters.all_here());

    let asked = |server: &Server| server.dev("asked", "").matches("GET /api/titles\"").count();
    let before = asked(&server);
    // The line for news may still be opening.
    std::thread::sleep(Duration::from_millis(300));
    server.dev("changed", r#"["titles"]"#);
    until(&mut rt, "the library to be fetched again", |_| asked(&server) > before);

    // On a slow machine that may still be on its way, and nobody can say yes to what is not on the screen.
    rt.update(|m, _| m.turn_to(Route::Requests));
    until(&mut rt, "what waits for a yes", |rt| rt.state.wanted().any(|w| w.id == 71));
    rt.update(|m, tx| m.answer(71, true, tx));
    until(&mut rt, "the yes to arrive", |_| server.dev("asked", "").contains("POST /api/wants/71"));
}
