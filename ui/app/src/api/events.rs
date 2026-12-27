//! Server-sent events, without the I/O: reading them, and how long to wait before trying again.

/// One event as it came down the line.
#[derive(Clone, Debug, PartialEq)]
pub struct Event {
    pub name: String,
    pub data: String,
}

impl Event {
    /// Not from the server: the line to it broke. Opening it again goes on by itself.
    pub fn lost() -> Event {
        Event { name: LOST.into(), data: String::new() }
    }
}
/// No event of the server has this name.
pub const LOST: &str = "(lost)";

/// Lines in, events out. A browser does this by itself; the Mac app reads the stream with it.
#[derive(Default)]
pub struct Reader {
    name: String,
    data: Vec<String>,
}

impl Reader {
    /// `line` without its line ending. An empty line ends an event.
    pub fn line(&mut self, line: &str) -> Option<Event> {
        if line.is_empty() {
            let name = std::mem::take(&mut self.name);
            let data = std::mem::take(&mut self.data);
            if data.is_empty() {
                return None;
            }
            return Some(Event { name: if name.is_empty() { "message".into() } else { name }, data: data.join("\n") });
        }
        let (field, value) = line.split_once(':').unwrap_or((line, ""));
        let value = value.strip_prefix(' ').unwrap_or(value);
        match field {
            "event" => self.name = value.to_owned(),
            "data" => self.data.push(value.to_owned()),
            _ => {} // a comment that keeps the line open, an id, a retry
        }
        None
    }
}

/// Seconds before the next try, after `failed` tries in a row: quick at first, never more than half a minute.
pub fn wait_s(failed: u32) -> f64 {
    f64::from(2u32.saturating_pow(failed.min(5))).min(30.0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn events_are_read_line_by_line() {
        let mut reader = Reader::default();
        let mut got = Vec::new();
        for line in include_str!("../../../../contract/events.txt").lines() {
            got.extend(reader.line(line));
        }
        assert_eq!(got.len(), 2);
        assert_eq!(got[0], Event { name: "changed".into(), data: r#"{"what":["downloads","title:12"]}"#.into() });
        assert_eq!(got[1].name, "playing");
        let now: crate::api::types::Now = serde_json::from_str(&got[1].data).unwrap();
        assert_eq!(now.playbacks.len(), 2);
    }

    #[test]
    fn data_over_several_lines_is_joined_and_comments_are_skipped() {
        let mut reader = Reader::default();
        assert_eq!(reader.line(": still here"), None);
        assert_eq!(reader.line(""), None);
        assert_eq!(reader.line("data: one"), None);
        assert_eq!(reader.line("data:two"), None);
        assert_eq!(reader.line(""), Some(Event { name: "message".into(), data: "one\ntwo".into() }));
    }

    #[test]
    fn waits_grow_and_stop_growing() {
        assert_eq!([0, 1, 2, 3, 4, 5, 9].map(wait_s), [1.0, 2.0, 4.0, 8.0, 16.0, 30.0, 30.0]);
    }
}
