//! Numbers, dates and names as people say them.

use crate::api::types::{Cause, Look, Size, Status, TitleRef};
use rune::LocalTime;

/// Now, and where on Earth. Tests and the headless proof hold it still.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Clock {
    Running,
    /// Seconds since 1970, and seconds east of Greenwich.
    Held(i64, i32),
}

impl Clock {
    pub fn now(self, running_ms: i64) -> i64 {
        match self {
            Clock::Running => running_ms.div_euclid(1000),
            Clock::Held(at, _) => at,
        }
    }
    /// Now, for whoever has no frame to ask.
    pub fn read(self) -> i64 {
        #[cfg(target_arch = "wasm32")]
        let running_ms = js_sys::Date::now() as i64;
        #[cfg(not(target_arch = "wasm32"))]
        let running_ms = std::time::UNIX_EPOCH.elapsed().map_or(0, |d| d.as_millis() as i64);
        self.now(running_ms)
    }
    pub fn local(self, at: i64) -> LocalTime {
        match self {
            Clock::Running => LocalTime::at(at.saturating_mul(1000)),
            Clock::Held(_, east) => LocalTime::at_offset(at.saturating_mul(1000), east),
        }
    }
}

/// How the reader writes numbers, dates and the time of day. The words are English; these follow the language settings of
/// the browser or the Mac, so nobody has to work out whether 1.284 is a lot.
#[derive(Clone, Debug, PartialEq)]
pub struct Habits {
    /// Between thousands.
    pub group: String,
    /// How many digits stand between two of those, after the first three: two in India.
    pub again: usize,
    pub decimal: String,
    /// "11:40 PM" and not "23:40".
    pub twelve: bool,
    /// "December 24" and not "24 December".
    pub month_first: bool,
}

impl Habits {
    pub const fn english() -> Habits {
        Habits { group: String::new(), again: 3, decimal: String::new(), twelve: false, month_first: false }
    }
    /// From a language such as "nl-BE", and 1234567.5 as that language writes it with Latin digits.
    pub fn of(language: &str, sample: &str, twelve: bool) -> Habits {
        let mut marks: Vec<String> = Vec::new();
        let mut runs = vec![0];
        for c in sample.chars() {
            if c.is_ascii_digit() {
                *runs.last_mut().expect("never empty") += 1;
            } else if runs.last() == Some(&0) {
                if let Some(mark) = marks.last_mut() {
                    mark.push(c);
                }
            } else {
                marks.push(c.into());
                runs.push(0);
            }
        }
        let (Some(decimal), true) = (marks.pop(), runs.last() == Some(&1)) else { return Habits { twelve, ..Habits::english() } };
        let group = marks.pop().unwrap_or_default();
        // An American writes the month first, and so does whoever only says "English".
        let month_first = matches!(language.split("-u-").next(), Some("en" | "en-US" | "en-CA" | "en-PH"));
        Habits { group, again: if runs.len() > 3 { runs[runs.len() - 3] } else { 3 }, decimal, twelve, month_first }
    }
    /// Asks the browser or the system.
    pub fn read() -> Habits {
        let language = rune::system_languages().first().cloned().unwrap_or_else(|| "en-GB".into());
        #[cfg(target_arch = "wasm32")]
        let sample = {
            let tag = if language.contains("-u-") { language.clone() } else { format!("{language}-u-nu-latn") };
            String::from(js_sys::Number::from(1_234_567.5).to_locale_string(&tag))
        };
        // The Mac app comes later, and asks the system then.
        #[cfg(not(target_arch = "wasm32"))]
        let sample = "1,234,567.5".to_owned();
        Habits::of(&language, &sample, !rune::system_hour_cycle().is_24_hour())
    }
    fn group(&self) -> &str {
        if self.decimal.is_empty() { "," } else { &self.group }
    }
    fn decimal(&self) -> &str {
        if self.decimal.is_empty() { "." } else { &self.decimal }
    }
}

thread_local! {
    static HABITS: std::cell::RefCell<Habits> = const { std::cell::RefCell::new(Habits::english()) };
}
/// From now on numbers and times are written like this. There is one reader to a page, so it is said once, at the start.
pub fn write_like(habits: Habits) {
    HABITS.set(habits);
}
fn habits<T>(ask: impl FnOnce(&Habits) -> T) -> T {
    HABITS.with_borrow(ask)
}

const MONTHS: [&str; 12] =
    ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEK: [&str; 7] = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/// Days since 1970 of a calendar date.
fn days(year: i32, month: u32, day: u32) -> i64 {
    let y = i64::from(year) - i64::from(month <= 2);
    let era = y.div_euclid(400);
    let yoe = y.rem_euclid(400);
    let mp = (i64::from(month) + 9) % 12;
    let doy = (153 * mp + 2) / 5 + i64::from(day) - 1;
    era * 146_097 + yoe * 365 + yoe / 4 - yoe / 100 + doy - 719_468
}
fn days_of(t: LocalTime) -> i64 {
    days(t.year, t.month, t.day)
}
/// "2026-12-24" as year, month, day.
fn date(day: &str) -> Option<(i32, u32, u32)> {
    let mut bits = day.get(..10)?.split('-');
    let (y, m, d) = (bits.next()?.parse().ok()?, bits.next()?.parse().ok()?, bits.next()?.parse().ok()?);
    ((1..=12).contains(&m) && (1..=31).contains(&d)).then_some((y, m, d))
}

fn weekday(days: i64) -> &'static str {
    WEEK[(days + 3).rem_euclid(7) as usize]
}

/// With the year only when it is not the one we are in, nor a few weeks away across New Year.
fn plain_date(year: i32, month: u32, day: u32, this_year: i32) -> String {
    let month = MONTHS[(month as usize - 1).min(11)];
    match (habits(|h| h.month_first), year == this_year) {
        (false, true) => format!("{day} {month}"),
        (false, false) => format!("{day} {month} {year}"),
        (true, true) => format!("{month} {day}"),
        (true, false) => format!("{month} {day}, {year}"),
    }
}

/// The day here at some moment, as "2026-12-24".
pub fn day_at(at: i64, clock: Clock) -> String {
    let t = clock.local(at);
    format!("{:04}-{:02}-{:02}", t.year, t.month, t.day)
}

/// A day still to come, or just past: "today", "tomorrow", "Saturday", "8 January".
pub fn day(day: &str, clock: Clock, now: i64) -> String {
    let Some((y, m, d)) = date(day) else { return day.to_owned() };
    let today = clock.local(now);
    match days(y, m, d) - days_of(today) {
        0 => "today".into(),
        1 => "tomorrow".into(),
        -1 => "yesterday".into(),
        2..=6 => weekday(days(y, m, d)).into(),
        far => plain_date(y, m, d, if far.abs() < 200 { y } else { today.year }),
    }
}

/// The same, as the end of a sentence: "tomorrow", "on Saturday", "on 8 January".
pub fn on(the_day: &str, clock: Clock, now: i64) -> String {
    let day = day(the_day, clock, now);
    if matches!(day.as_str(), "today" | "tomorrow" | "yesterday") { day } else { format!("on {day}") }
}

/// A day by its date, whenever it is: "11 December".
pub fn dated(day: &str) -> String {
    date(day).map_or_else(|| day.to_owned(), |(y, m, d)| plain_date(y, m, d, y))
}

/// The same in as few letters as will do, for a line of them under a chart: "11 Dec". And whether it is a Monday.
pub fn dated_shortly(day: &str) -> (String, bool) {
    let Some((y, m, d)) = date(day) else { return (day.to_owned(), false) };
    let month = MONTHS[(m as usize - 1).min(11)].get(..3).unwrap_or_default();
    let words = if habits(|h| h.month_first) { format!("{month} {d}") } else { format!("{d} {month}") };
    (words, weekday(days(y, m, d)) == WEEK[0])
}
/// "Tuesday 22 December", or "Tuesday, December 22" for who writes it so.
pub fn dated_with_weekday(day: &str) -> String {
    let comma = if habits(|h| h.month_first) { "," } else { "" };
    date(day).map_or_else(|| day.to_owned(), |(y, m, d)| format!("{}{comma} {}", weekday(days(y, m, d)), plain_date(y, m, d, y)))
}

/// "Season 2, episode 5" as it is. A show that goes by days sends a day, "2026-12-24", which is said as people say it.
pub fn label(label: &str) -> String {
    if label.len() == 10 && date(label).is_some() { dated(label) } else { label.to_owned() }
}

/// How long ago: "just now", "3 hours ago", "yesterday", "on Monday", "12 December".
pub fn ago(at: i64, clock: Clock, now: i64) -> String {
    let past = (now - at).max(0);
    let (then, today) = (clock.local(at), clock.local(now));
    let nights = days_of(today) - days_of(then);
    match past {
        0..=59 => "just now".into(),
        60..=3599 => count(past / 60, "minute") + " ago",
        _ if nights == 0 || past < 6 * 3600 => count(past / 3600, "hour") + " ago",
        _ if nights == 1 => "yesterday".into(),
        _ if nights < 7 => format!("on {}", weekday(days_of(then))),
        _ => plain_date(then.year, then.month, then.day, if nights < 200 { then.year } else { today.year }),
    }
}

/// The day something happened, as the head of what happened that day: "Today", "Monday", "12 December".
pub fn day_of(at: i64, clock: Clock, now: i64) -> String {
    let (then, today) = (clock.local(at), clock.local(now));
    match days_of(today) - days_of(then) {
        0 => "Today".into(),
        1 => "Yesterday".into(),
        nights @ 2..=6 => weekday(days_of(today) - nights).into(),
        nights => plain_date(then.year, then.month, then.day, if nights < 200 { then.year } else { today.year }),
    }
}

/// "23:40", or "11:40 PM" for who reads it so.
pub fn time(at: i64, clock: Clock) -> String {
    let t = clock.local(at);
    if habits(|h| h.twelve) {
        // The space does not break, so the two stay on one line.
        return format!("{}:{:02}\u{a0}{}", (t.hour + 11) % 12 + 1, t.minute, if t.hour < 12 { "AM" } else { "PM" });
    }
    format!("{:02}:{:02}", t.hour, t.minute)
}

/// A moment still to come: "in a moment", "in 12 minutes", "at 23:50", "tomorrow at 09:00", "on 31 December".
pub fn until(at: i64, clock: Clock, now: i64) -> String {
    let left = at - now;
    let (then, today) = (clock.local(at), clock.local(now));
    let time = time(at, clock);
    match left {
        i64::MIN..=59 => "in a moment".into(),
        60..=3599 => format!("in {}", count(left / 60, "minute")),
        _ => match days_of(then) - days_of(today) {
            0 => format!("at {time}"),
            1 => format!("tomorrow at {time}"),
            2..=6 => format!("on {} at {time}", weekday(days_of(then))),
            // The same weekday again would sound like this week, and so far ahead nobody counts hours.
            nights => format!("on {}", plain_date(then.year, then.month, then.day, if nights < 200 { then.year } else { today.year })),
        },
    }
}

/// "Thursday evening". Before five it is still the day before for whoever is up.
pub fn part_of_day(clock: Clock, now: i64) -> String {
    let t = clock.local(now);
    if t.hour < 5 {
        return format!("Late on {}", weekday(days_of(t) - 1));
    }
    let part = match t.hour {
        5..=11 => "morning",
        12..=17 => "afternoon",
        18..=22 => "evening",
        _ => "night",
    };
    format!("{} {part}", weekday(days_of(t)))
}

/// The first letter large, for words that stand alone.
pub fn capital(words: &str) -> String {
    let mut all = words.chars();
    all.next().map(|c| c.to_uppercase().chain(all).collect()).unwrap_or_default()
}

pub fn count(n: i64, thing: &str) -> String {
    if n == 1 { format!("1 {thing}") } else { format!("{} {thing}s", thousands(n)) }
}

/// A small number that begins a sentence: "Three".
pub fn number(n: usize) -> String {
    let small = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
    small.get(n).map_or_else(|| thousands(n as i64), |w| (*w).to_owned())
}

pub fn thousands(n: i64) -> String {
    let digits = n.unsigned_abs().to_string();
    let mut out = if n < 0 { "-".to_owned() } else { String::new() };
    habits(|h| {
        for (i, c) in digits.chars().enumerate() {
            let left = digits.len() - i;
            if i > 0 && (left == 3 || left > 3 && (left - 3).is_multiple_of(h.again)) {
                out.push_str(h.group());
            }
            out.push(c);
        }
    });
    out
}

fn short(n: f64) -> String {
    let s = if n < 10.0 { format!("{n:.1}") } else { format!("{n:.0}") };
    s.strip_suffix(".0").map_or_else(|| s.replace('.', &habits(|h| h.decimal().to_owned())), str::to_owned)
}

/// A number with a fraction as somebody typed it, whichever sign they put in it.
pub fn typed_number(words: &str) -> Option<f64> {
    words.trim().replace(',', ".").parse().ok().filter(|n: &f64| n.is_finite() && *n > 0.0)
}
/// A number as `typed_number` reads it back.
pub fn plain_number(n: f64) -> String {
    short(n)
}

/// Disk space as disks are sold: thousands, not 1,024s.
pub fn space(bytes: u64) -> String {
    let b = bytes as f64;
    match b {
        _ if b >= 999.5e9 => format!("{} TB", short(b / 1e12)),
        _ if b >= 999.5e6 => format!("{} GB", short(b / 1e9)),
        _ if b >= 1e6 => format!("{:.0} MB", b / 1e6),
        _ => "less than 1 MB".into(),
    }
}

/// "12 MB a second".
pub fn speed(rate: u64) -> String {
    let r = rate as f64;
    if r >= 9.95e6 {
        format!("{:.0} MB a second", r / 1e6)
    } else if r >= 1e6 {
        format!("{} MB a second", short(r / 1e6))
    } else {
        format!("{:.0} KB a second", (r / 1e3).max(1.0))
    }
}

/// "about 3 GB an hour".
pub fn an_hour(gb: f64) -> String {
    format!("about {} GB an hour", short(gb))
}

pub fn left(seconds: u64) -> String {
    match seconds {
        0..=59 => "less than a minute left".into(),
        60..=3569 => count(((seconds + 30) / 60) as i64, "minute") + " left",
        _ => format!("{} left", length(((seconds + 30) / 60) as u32)),
    }
}

pub fn length(minutes: u32) -> String {
    match (minutes / 60, minutes % 60) {
        (0, m) => format!("{m} min"),
        (h, 0) => format!("{h} h"),
        (h, m) => format!("{h} h {m} min"),
    }
}

pub fn look(look: Look) -> &'static str {
    match look {
        Look::P720 => "720p",
        Look::P1080 => "1080p",
        Look::K4 => "4K",
        Look::Other => "Unknown",
    }
}
pub fn size(size: Size) -> &'static str {
    match size {
        Size::Small => "Small",
        Size::Standard => "Standard",
        Size::Best => "Best",
        Size::Other => "Unknown",
    }
}

/// Whether trouble waits for the owner. The rest mends itself, and is worth a line in Settings at most.
pub fn needs_you(cause: Cause) -> bool {
    matches!(cause, Cause::Login | Cause::Setup | Cause::Storage | Cause::Paused)
}

/// A status in a word or two, for when the server says nothing more.
pub fn status(status: Status) -> &'static str {
    match status {
        Status::Unwanted => "Not asked for",
        Status::NotOut => "Not out yet",
        Status::Wanted => "Looking for it",
        Status::Ordered => "Waiting its turn",
        Status::Fetching => "On its way",
        Status::Filing => "Being filed",
        Status::Here => "Ready",
        Status::Suspect => "Could not be seen",
        Status::Other => "Update this app to see",
    }
}

/// A folder tree by what is in it.
pub fn root(id: &str, path: &str) -> String {
    match id {
        "tv" => "Shows".into(),
        "films" => "Films".into(),
        _ => path.to_owned(),
    }
}

/// "Harbour Lights (2021)". Where two could be meant, the year is what tells them apart.
pub fn with_year(title: &TitleRef) -> String {
    match title.year {
        Some(year) => format!("{} ({year})", title.title),
        None => title.title.clone(),
    }
}

/// "The Lantern Keepers, season 2, episode 5".
pub fn in_full(title: &TitleRef, label: Option<&str>) -> String {
    match label {
        Some(label) => {
            let mut first = label.chars();
            let label: String = first.next().into_iter().flat_map(char::to_lowercase).chain(first).collect();
            format!("{}, {label}", title.title)
        }
        None => title.title.clone(),
    }
}

/// What the server says and what the app adds, one after the other. One alone stays as it is.
pub fn sentences(all: &[String]) -> String {
    match all {
        [one] => one.clone(),
        _ => all.iter().map(|s| format!("{}.", s.trim_end_matches('.'))).collect::<Vec<_>>().join(" "),
    }
}

/// The languages the app offers by name. Another one shows as its code.
pub const LANGUAGES: &[(&str, &str)] = &[
    ("en", "English"),
    ("ar", "Arabic"),
    ("bn", "Bengali"),
    ("pt-br", "Brazilian Portuguese"),
    ("bg", "Bulgarian"),
    ("ca", "Catalan"),
    ("zh", "Chinese"),
    ("hr", "Croatian"),
    ("cs", "Czech"),
    ("da", "Danish"),
    ("nl", "Dutch"),
    ("et", "Estonian"),
    ("fi", "Finnish"),
    ("fr", "French"),
    ("de", "German"),
    ("el", "Greek"),
    ("he", "Hebrew"),
    ("hi", "Hindi"),
    ("hu", "Hungarian"),
    ("is", "Icelandic"),
    ("id", "Indonesian"),
    ("it", "Italian"),
    ("ja", "Japanese"),
    ("ko", "Korean"),
    ("lv", "Latvian"),
    ("lt", "Lithuanian"),
    ("ms", "Malay"),
    ("no", "Norwegian"),
    ("fa", "Persian"),
    ("pl", "Polish"),
    ("pt", "Portuguese"),
    ("ro", "Romanian"),
    ("ru", "Russian"),
    ("sr", "Serbian"),
    ("sk", "Slovak"),
    ("sl", "Slovenian"),
    ("es", "Spanish"),
    ("sv", "Swedish"),
    ("ta", "Tamil"),
    ("te", "Telugu"),
    ("th", "Thai"),
    ("tr", "Turkish"),
    ("uk", "Ukrainian"),
    ("vi", "Vietnamese"),
];

pub fn language(code: &str) -> String {
    LANGUAGES.iter().find(|(c, _)| *c == code).map_or_else(|| code.to_uppercase(), |(_, name)| (*name).to_owned())
}

/// "English", "English and Dutch", "English, Dutch and French".
pub fn listed(names: &[String]) -> String {
    match names {
        [] => String::new(),
        [one] => one.clone(),
        [most @ .., last] => format!("{} and {last}", most.join(", ")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    /// Thursday 24 December 2026, 19:40 in London.
    const NOW: i64 = 1_798_141_200;
    const UTC: Clock = Clock::Held(NOW, 0);

    #[test]
    fn days_are_named_until_they_are_far_off() {
        for (d, says) in [
            ("2026-12-24", "today"),
            ("2026-12-25", "tomorrow"),
            ("2026-12-26", "Saturday"),
            ("2026-12-30", "Wednesday"),
            ("2026-12-31", "31 December"),
            ("2027-01-08", "8 January"),
            ("2027-11-02", "2 November 2027"),
            ("2026-12-23", "yesterday"),
            ("soon", "soon"),
        ] {
            assert_eq!(day(d, UTC, NOW), says, "{d}");
        }
    }

    #[test]
    fn a_moment_is_on_the_readers_own_day() {
        // 21:00 on a Thursday in New York.
        let at = 1_798_164_000;
        for (east, says) in [(-5 * 3600, "2026-12-24"), (0, "2026-12-25"), (11 * 3600, "2026-12-25")] {
            assert_eq!(day_at(at, Clock::Held(NOW, east)), says);
        }
        assert_eq!(day_at(0, UTC), "1970-01-01");
    }

    #[test]
    fn the_past_and_the_future_read_naturally() {
        for (before, says) in [
            (5, "just now"),
            (60, "1 minute ago"),
            (3 * 3600, "3 hours ago"),
            (27 * 3600, "yesterday"),
            (3 * 86400, "on Monday"),
            (30 * 86400, "24 November"),
        ] {
            assert_eq!(ago(NOW - before, UTC, NOW), says);
        }
        for (after, says) in [
            (5, "in a moment"),
            (720, "in 12 minutes"),
            (4 * 3600, "at 23:40"),
            (5 * 3600, "tomorrow at 00:40"),
            (50 * 3600, "on Saturday at 21:40"),
            (6 * 86400, "on Wednesday at 19:40"),
            (7 * 86400, "on 31 December"),
            (9 * 86400, "on 2 January"),
            (400 * 86400, "on 28 January 2028"),
        ] {
            assert_eq!(until(NOW + after, UTC, NOW), says);
        }
    }

    #[test]
    fn what_happened_stands_under_its_day() {
        for (before, says) in
            [(60, "Today"), (20 * 3600, "Yesterday"), (6 * 86400, "Friday"), (7 * 86400, "17 December"), (400 * 86400, "19 November 2025")]
        {
            assert_eq!(day_of(NOW - before, UTC, NOW), says);
        }
    }

    #[test]
    fn the_clock_is_where_the_person_is() {
        assert_eq!(part_of_day(UTC, NOW), "Thursday evening");
        assert_eq!(part_of_day(Clock::Held(NOW, 11 * 3600), NOW), "Friday morning");
        assert_eq!(part_of_day(Clock::Held(NOW, 4 * 3600), NOW), "Thursday night");
        // 03:47 on Friday is no evening to come.
        assert_eq!(part_of_day(UTC, NOW + 8 * 3600 + 420), "Late on Thursday");
        assert_eq!(day("2026-12-25", Clock::Held(NOW, 11 * 3600), NOW), "today");
    }

    #[test]
    fn a_chart_names_its_days_shortly_and_the_one_pointed_at_in_full() {
        assert_eq!(dated_shortly("2026-12-21"), ("21 Dec".into(), true));
        assert_eq!(dated_shortly("2026-12-22"), ("22 Dec".into(), false));
        assert_eq!(dated_with_weekday("2026-12-22"), "Tuesday 22 December");
        write_like(Habits::of("en-US", "1,234,567.5", true));
        assert_eq!((dated_with_weekday("2026-12-22"), dated_shortly("2026-12-21").0), ("Tuesday, December 22".into(), "Dec 21".into()));
        write_like(Habits::english());
    }

    #[test]
    fn sizes_and_lengths() {
        assert_eq!(
            [space(3_104_000_000), space(2_140_000_000_000), space(640_000_000), space(24_800_000_000), space(999_900_000_000)],
            ["3.1 GB", "2.1 TB", "640 MB", "25 GB", "1 TB"]
        );
        assert_eq!([an_hour(0.7), an_hour(3.0), an_hour(28.0)], ["about 0.7 GB an hour", "about 3 GB an hour", "about 28 GB an hour"]);
        assert_eq!([left(20), left(240), left(5400)], ["less than a minute left", "4 minutes left", "1 h 30 min left"]);
        assert_eq!([length(48), length(112), length(120)], ["48 min", "1 h 52 min", "2 h"]);
        assert_eq!([thousands(7), thousands(1284), thousands(1_000_000)], ["7", "1,284", "1,000,000"]);
    }

    /// Numbers, dates and hours follow the reader's settings, though the words stay English.
    #[test]
    fn numbers_and_times_are_written_as_the_reader_writes_them() {
        let said = |language: &str, sample: &str, twelve: bool| {
            write_like(Habits::of(language, sample, twelve));
            let out = [thousands(1_234_567), space(3_104_000_000), dated("2026-12-24"), time(NOW + 4 * 3600, UTC)];
            write_like(Habits::english());
            out
        };
        assert_eq!(said("en-GB", "1,234,567.5", false), ["1,234,567", "3.1 GB", "24 December", "23:40"]);
        assert_eq!(said("en-US", "1,234,567.5", true), ["1,234,567", "3.1 GB", "December 24", "11:40\u{a0}PM"]);
        assert_eq!(said("nl-NL", "1.234.567,5", false), ["1.234.567", "3,1 GB", "24 December", "23:40"]);
        assert_eq!(said("fr-FR", "1\u{202f}234\u{202f}567,5", false)[..2], ["1\u{202f}234\u{202f}567", "3,1 GB"]);
        assert_eq!(said("en-IN", "12,34,567.5", true)[0], "12,34,567");
        assert_eq!(said("xx", "rubbish", false)[..2], ["1,234,567", "3.1 GB"]);
        write_like(Habits::of("en-US", "1,234,567.5", true));
        assert_eq!([time(NOW - 19 * 3600, UTC), time(NOW - 7 * 3600, UTC)], ["12:40\u{a0}AM", "12:40\u{a0}PM"]);
        assert_eq!(day("2027-11-02", UTC, NOW), "November 2, 2027");
        write_like(Habits::english());
        assert_eq!(
            [typed_number("3,5"), typed_number(" 14 "), typed_number("a lot"), typed_number("-2")],
            [Some(3.5), Some(14.0), None, None]
        );
    }

    #[test]
    fn sentences_end_once() {
        let s = |s: &[&str]| sentences(&s.iter().map(|s| (*s).to_owned()).collect::<Vec<_>>());
        assert_eq!(s(&["Looking for it now.", "Next look at 23:40"]), "Looking for it now. Next look at 23:40.");
        assert_eq!([s(&[]), s(&["Watched by Sam"])], ["", "Watched by Sam"]);
    }

    #[test]
    fn lists_end_in_and() {
        let l = |s: &[&str]| listed(&s.iter().map(|s| (*s).to_owned()).collect::<Vec<_>>());
        assert_eq!([l(&[]), l(&["English"]), l(&["English", "Dutch", "French"])], ["", "English", "English, Dutch and French"]);
    }
}
