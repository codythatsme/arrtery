//! Plain http on threads, for the Mac app and for tests. No TLS yet: the Mac app comes later.

use super::RawReply;
use super::asks::{Method, RawAsk};
use super::events::{Event, Reader, wait_s};
use std::io::{BufRead, BufReader};
use std::sync::{Arc, Mutex};
use std::time::Duration;

const MOST: usize = 32 << 20;

#[derive(Clone, Default)]
pub struct Client {
    /// The sign-in, kept for as long as the app runs. A browser keeps its own.
    cookie: Arc<Mutex<Option<String>>>,
}

impl Client {
    fn request(&self, base: &str, method: Method, path: &str) -> rune_http::Request {
        let url = format!("{}{path}", base.trim_end_matches('/'));
        let method = match method {
            Method::Get => rune_http::Method::Get,
            Method::Post => rune_http::Method::Post,
            Method::Put => rune_http::Method::Put,
            Method::Delete => rune_http::Method::Delete,
        };
        let mut request = rune_http::Request::new(method, url);
        if let Some(cookie) = self.cookie.lock().ok().and_then(|c| c.clone()) {
            request = request.header("Cookie", cookie);
        }
        request
    }

    fn fetch(&self, base: &str, ask: &RawAsk) -> RawReply {
        let mut request = self.request(base, ask.method, &ask.path);
        if ask.method != Method::Get {
            request = request.header("X-Arrtery", "1");
        }
        if let Some(body) = &ask.body {
            request = request.header("Content-Type", "application/json").body(body.to_string().into_bytes());
        }
        let answer = rune_http::Client::new().send(&request).ok()?;
        let status = answer.status();
        // Only the name and value go back to the server, not the rules after them.
        if let Some(cookie) = answer.header("Set-Cookie").and_then(|c| c.split(';').next())
            && let Ok(mut kept) = self.cookie.lock()
        {
            *kept = (!cookie.ends_with('=')).then(|| cookie.to_owned());
        }
        let body = answer.read_to_end_limited(MOST).ok()?;
        Some((status, String::from_utf8_lossy(&body).into_owned()))
    }

    pub fn send(&self, base: &str, ask: RawAsk, done: impl FnOnce(RawReply) + Send + 'static) {
        let (client, base) = (self.clone(), base.to_owned());
        std::thread::spawn(move || done(client.fetch(&base, &ask)));
    }

    pub fn bytes(&self, base: &str, path: &str, done: impl FnOnce(Option<Vec<u8>>) + Send + 'static) {
        let request = self.request(base, Method::Get, path);
        std::thread::spawn(move || {
            let answer = rune_http::Client::new().send(&request).ok().filter(|a| a.status() == 200);
            done(answer.and_then(|a| a.read_to_end_limited(MOST).ok()));
        });
    }

    pub fn listen(&self, base: &str, tell: impl Fn(Option<Event>) + Send + 'static) {
        let (client, base) = (self.clone(), base.to_owned());
        std::thread::spawn(move || {
            let mut failed = 0;
            loop {
                let request = client.request(&base, Method::Get, "/api/events").header("Accept", "text/event-stream");
                // No time limit: this line is meant to stay open.
                let config = rune_http::ClientConfig::new().timeout(None);
                if let Ok(answer) = rune_http::Client::with_config(config).send(&request)
                    && answer.status() == 200
                {
                    failed = 0;
                    tell(None);
                    let mut reader = Reader::default();
                    for line in BufReader::new(answer.into_body()).lines().map_while(Result::ok) {
                        if let Some(event) = reader.line(line.trim_end_matches('\r')) {
                            tell(Some(event));
                        }
                    }
                }
                tell(Some(Event::lost()));
                std::thread::sleep(Duration::from_secs_f64(wait_s(failed)));
                failed += 1;
            }
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::sync::mpsc;

    /// A server that gives `answers` to one caller after another, and hands back what it was asked.
    fn server(answers: Vec<String>) -> (String, mpsc::Receiver<String>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let (tx, rx) = mpsc::channel();
        std::thread::spawn(move || {
            for answer in answers {
                let (mut line, _) = listener.accept().unwrap();
                let (mut got, mut bit) = (Vec::new(), [0; 1024]);
                loop {
                    let n = line.read(&mut bit).unwrap();
                    got.extend_from_slice(&bit[..n]);
                    let text = String::from_utf8_lossy(&got).into_owned();
                    let Some((head, body)) = text.split_once("\r\n\r\n") else { continue };
                    let long = head
                        .lines()
                        .find_map(|l| l.to_ascii_lowercase().strip_prefix("content-length: ").and_then(|n| n.parse().ok()))
                        .unwrap_or(0);
                    if body.len() >= long {
                        break;
                    }
                }
                tx.send(String::from_utf8(got).unwrap()).unwrap();
                line.write_all(answer.as_bytes()).unwrap();
            }
        });
        (base, rx)
    }

    fn ok(extra: &str, body: &str) -> String {
        format!("HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n{extra}\r\n{body}", body.len())
    }

    #[test]
    fn changes_carry_the_header_and_the_sign_in_is_kept() {
        let (base, asked) =
            server(vec![ok("Set-Cookie: arrtery=abc; HttpOnly; SameSite=Strict\r\n", "{\"name\":\"Robin\"}"), ok("", "{}")]);
        let client = Client::default();
        let reply = client.fetch(&base, &super::super::asks::sign_in("Robin", "secret words").raw).unwrap();
        assert_eq!(reply, (200, "{\"name\":\"Robin\"}".into()));
        let first = asked.recv().unwrap();
        assert!(first.starts_with("POST /api/session "), "{first}");
        assert!(first.contains("X-Arrtery: 1"), "{first}");
        assert!(first.ends_with(r#"{"name":"Robin","password":"secret words"}"#), "{first}");
        client.fetch(&base, &super::super::asks::downloads().raw).unwrap();
        let second = asked.recv().unwrap();
        assert!(second.contains("Cookie: arrtery=abc\r\n"), "{second}");
        assert!(!second.contains("X-Arrtery"), "{second}");
    }

    #[test]
    fn a_line_that_drops_is_opened_again() {
        let stream = "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nConnection: close\r\n\r\nevent: changed\ndata: {\"what\":[\"downloads\"]}\n\n";
        let (base, _asked) = server(vec![stream.into(), stream.into()]);
        let (tx, rx) = mpsc::channel();
        Client::default().listen(&base, move |event| {
            let _ = tx.send(event.map(|e| e.name));
        });
        let heard: Vec<_> = (0..5).map(|_| rx.recv_timeout(Duration::from_secs(10)).unwrap()).collect();
        assert_eq!(heard, [None, Some("changed".into()), Some(super::super::events::LOST.into()), None, Some("changed".into())]);
    }

    #[test]
    fn nobody_there_is_no_answer() {
        // Bound and dropped, so nothing listens on it.
        let port = TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
        assert_eq!(Client::default().fetch(&format!("http://127.0.0.1:{port}"), &super::super::asks::state().raw), None);
    }
}
