//! Everything arrtery asks, in one place and in one manner: what it is about, what is unclear, the answers, and a way to
//! put it off. One at a time, whatever it is and wherever it comes from.

use super::hand::refused;
use super::naming;
use super::page::{missing, soon};
use super::shell::scroller;
use super::unclear;
use super::videos;
use crate::api::asks::{self, Answer};
use crate::api::types::*;
use crate::form::Maybe;
use crate::model::{Model, Route, to_field};
use crate::theme::parts::{Button, Field, Loud, answer, answers, back, leads, poster, sign, subject};
use crate::theme::{Theme, icons, motion};
use crate::words;
use rune::{El, Icon, TextEdit, Transition, Tx, col, row};

/// One thing only the owner can say.
#[derive(Clone, Copy)]
pub enum Asked<'a> {
    /// Something that is being fetched, or vanished, waits for a word.
    Waiting(&'a Question),
    /// A folder nobody can name.
    Folder(&'a Unclear),
    /// Videos of one season that are not what their names say. What they are called is not here yet, or it is.
    Videos(&'a Episodes, Option<&'a Doubts>),
}

/// Whether one of these is named in what is said, as it is written there.
fn names_one_of(said: &str, names: &[String]) -> bool {
    names.iter().any(|n| said.contains(&format!("“{n}”")))
}

impl Question {
    fn is_film(&self) -> bool {
        self.title.as_ref().is_some_and(|t| t.kind == Kind::Film)
    }
    /// What is the matter, in a few words.
    fn state(&self) -> &'static str {
        match self.kind {
            Doubt::Password => "Encrypted download",
            Doubt::Name if self.is_film() => "Film unclear",
            Doubt::Episode | Doubt::Name => videos::unclear(1),
            Doubt::Downloads if self.count == 1 => "Missing download",
            Doubt::Downloads => "Missing downloads",
            Doubt::Files if self.count == 1 => "Missing file",
            Doubt::Files => "Missing files",
            Doubt::Spoilt => "Failed downloads",
            Doubt::Unread if self.count == 1 => "Folder unreadable",
            Doubt::Unread => "Folders unreadable",
            Doubt::Other => "Reload needed",
        }
    }
}
impl Asked<'_> {
    pub fn key(&self) -> String {
        match self {
            Asked::Waiting(q) => q.key(),
            Asked::Folder(u) => format!("folder-{}", u.id),
            Asked::Videos(e, _) => videos::key(e.title.id, e.season),
        }
    }
    /// The title that needs a word. `None`: a folder without a name, or a downloader.
    fn title(&self) -> Option<u64> {
        match self {
            Asked::Waiting(q) => q.title.as_ref().map(|t| t.id),
            Asked::Folder(_) => None,
            Asked::Videos(e, _) => Some(e.title.id),
        }
    }
    /// What is the matter, and with what, for the way that leads to it.
    fn in_short(&self) -> (String, String) {
        match self {
            Asked::Waiting(q) => {
                // Which episode it is for is what the question is about, except where it needs a password.
                let label = q.label.as_deref().filter(|_| matches!(q.kind, Doubt::Password | Doubt::Spoilt));
                let what = q.title.as_ref().map(|t| words::in_full(t, label)).unwrap_or_default();
                let about = match q.kind {
                    Doubt::Name if q.is_film() => q.title.as_ref().map(words::with_year).unwrap_or_default(),
                    Doubt::Downloads => q.name.clone().unwrap_or_default(),
                    Doubt::Password => format!("Enter the password to unpack “{what}”."),
                    Doubt::Episode | Doubt::Name | Doubt::Spoilt if q.title.is_some() => what,
                    _ => q.said.clone(),
                };
                (q.state().into(), about)
            }
            Asked::Folder(u) => ("Unidentified title".into(), format!("“{}” — {}", u.name, u.said)),
            Asked::Videos(e, _) => {
                let videos = words::count(e.videos as i64, "video");
                (videos::unclear(e.videos).into(), format!("{} · {videos}", videos::named(&e.title.title, e.season)))
            }
        }
    }
}

impl Model {
    /// Those the server keeps, without what was answered a moment ago.
    pub fn questions_open(&self) -> impl Iterator<Item = &Question> {
        self.questions.value.iter().flat_map(|q| &q.questions).filter(|q| !self.gone.contains(&q.key()))
    }
    /// All of them, the ones something waits for first.
    pub fn asked(&self) -> Vec<Asked<'_>> {
        let mut all: Vec<Asked> = self.questions_open().map(Asked::Waiting).collect();
        let Some(known) = &self.recognition.value else { return all };
        // Folders that look swapped are one question in place of all in them, and it is asked on the front page.
        all.extend(known.unclear.iter().map(Asked::Folder));
        // The server has them in order, those with the most videos first.
        for e in &known.episodes {
            match self.title.get(&e.title.id).and_then(|t| t.value.as_ref()) {
                // What came with a download has no folder in its name, and is asked about above.
                Some(t) => {
                    let of_folder = |d: &&Doubts| d.season == e.season && d.videos.iter().any(|v| v.name.contains('/'));
                    all.extend(t.unsure.iter().find(of_folder).map(|d| Asked::Videos(e, Some(d))));
                }
                None => all.push(Asked::Videos(e, None)),
            }
        }
        all
    }
    /// Whether this title waits because it may be in a folder that cannot be read, and only the owner can say to go on.
    pub(super) fn question_about_folder(&self, t: &TitleDetail) -> Option<&Question> {
        let said = t.said.as_deref()?;
        self.questions_open().find(|q| q.kind == Doubt::Unread && names_one_of(said, &q.files))
    }
    /// Whether it waits for a folder that cannot be read. What to do about that, or what they said, is where the folders are.
    pub(super) fn waits_for_folder(&self, t: &TitleDetail) -> bool {
        let unread = self.folder(t.title.kind).and_then(|f| f.unread.as_ref());
        unread.zip(t.said.as_deref()).is_some_and(|(u, said)| names_one_of(said, &u.folders))
    }
    /// The one that is asked now: the one they came for, or the first that was not put off.
    pub fn question_now(&self) -> Option<Asked<'_>> {
        let all: Vec<Asked> = self.asked().into_iter().filter(|q| !self.hand.put_off.contains(&q.key())).collect();
        let first = self.hand.first.as_ref().and_then(|key| all.iter().find(|q| q.key() == *key).copied());
        first.or_else(|| all.first().copied())
    }
    /// To the questions, with this one first.
    pub fn go_ask(&mut self, key: String, tx: &mut Tx) {
        self.hand.first = Some(key);
        self.go(Route::Questions, tx);
    }
    /// What the videos of a title are called is known by its page alone. It is fetched when they are next.
    pub(crate) fn look_ahead(&mut self) {
        if self.route != Route::Questions {
            return;
        }
        if let Some(Asked::Videos(e, None)) = self.question_now()
            && let id = e.title.id
            && self.title.get(&id).is_none_or(|t| t.untouched())
        {
            self.fetch_title(id);
        }
    }
    fn put_off_question(&mut self, key: String) {
        self.hand.put_off.push(key);
        self.hand.word = TextEdit::default();
        self.hand.open.clear();
        self.naming = Default::default();
        self.look_up = TextEdit::default();
        self.finds.forget();
    }
    pub fn answer_question(&mut self, id: &str, answer: Answer, tx: &mut Tx) {
        let Some(q) = self.questions_open().find(|q| q.id == id) else { return };
        let said = match &answer {
            Answer::Removed(false) if q.kind == Doubt::Files => "Waiting",
            Answer::Removed(false) => "Getting again",
            Answer::Password(_) => "Trying password",
            Answer::Is(units) if units.is_empty() => "Ignored",
            Answer::Removed(true) | Answer::Is(_) => "Saved",
            Answer::GoOn(true) => "Resumed",
            Answer::GoOn(false) if q.kind == Doubt::Unread => "Waiting",
            Answer::GoOn(false) => "Stopped",
        };
        let key = q.key();
        self.naming = Default::default();
        let typed = std::mem::take(&mut self.hand.word);
        self.settle::<Questions>(key, said.into(), asks::settle_question(id, &answer), move |m| m.hand.word = typed, tx);
    }
    /// Nobody knows the password, so this copy is given up for another.
    fn no_password(&mut self, id: &str, download: &str, tx: &mut Tx) {
        let Some(q) = self.questions_open().find(|q| q.id == id) else { return };
        self.settle::<Questions>(q.key(), "Trying another".into(), asks::drop_download(download, true), |_| {}, tx);
    }
    fn try_password(&mut self, id: &str, tx: &mut Tx) {
        let word = self.hand.word.text.trim().to_owned();
        if word.is_empty() {
            to_field("password", tx);
        } else {
            self.answer_question(id, Answer::Password(word), tx);
        }
    }
}

/// The one line that leads to all of them, from wherever somebody is. `but`: those that are on the page already.
pub fn way_in(m: &Model, l: &Theme, but: &[String]) -> Option<El> {
    let all: Vec<Asked> = m.asked().into_iter().filter(|q| !but.contains(&q.key())).collect();
    let first = all.first()?;
    let more = m.recognition.value.as_ref().map_or(0, |r| r.more);
    // As many as there are titles to say something about. Forty videos of one show are not forty things to worry about.
    let titles: std::collections::BTreeSet<u64> = all.iter().filter_map(Asked::title).collect();
    let others = all.iter().filter(|q| q.title().is_none()).count();
    let n = (titles.len() + others) as u64 + more;
    let (mut title, mut said) = first.in_short();
    if n > 1 {
        let identifying = all.iter().all(|item| match item {
            Asked::Waiting(q) => matches!(q.kind, Doubt::Episode | Doubt::Name),
            Asked::Folder(_) | Asked::Videos(..) => true,
        });
        if identifying {
            title = if more == 0 && all.iter().all(|item| matches!(item, Asked::Videos(..))) {
                format!("{} shows with unidentified episodes", words::thousands(n as i64))
            } else {
                words::count(n as i64, "unidentified title")
            };
        } else {
            if !matches!(first, Asked::Waiting(q) if q.kind == Doubt::Password) {
                said = format!("{title}: {said}");
            }
            title = format!("{} to review", words::count(n as i64, "item"));
        }
    }
    Some(leads(l, "questions", &title, &said, Route::Questions).max_w(720.0))
}

/// One question, laid out like every other.
pub struct Sheet {
    pub ask: String,
    /// What it is about.
    pub what: El,
    pub body: Vec<El>,
    /// The way to say that it is none of arrtery's business, or that nobody knows.
    pub never: Option<El>,
}

pub fn view(m: &Model, l: &Theme) -> El {
    let way = back(l, "Back to the front page", |m: &mut Model, tx: &mut Tx| m.go(Route::Home, tx));
    let sheet = |page: El| {
        let wide = if l.wide { 720.0 } else { l.inside() };
        scroller(l, col().w_full().items_center().px(l.margin()).pt(if l.wide { 28.0 } else { 4.0 }).child(page.w(wide)))
    };
    let Some(q) = m.question_now() else {
        // Either of the two may have something to ask still.
        let coming = |none: bool, failed: Option<&crate::api::Failure>| none && failed.is_none_or(|f| !f.unbuilt());
        if coming(m.recognition.value.is_none(), m.recognition.failed.as_ref()) {
            return sheet(col().gap(20.0).child(way).child(missing(l, m.recognition.failed.as_ref())));
        }
        if coming(m.questions.value.is_none(), m.questions.failed.as_ref()) {
            return sheet(col().gap(20.0).child(way).child(missing(l, m.questions.failed.as_ref())));
        }
        let voice = if m.hand.put_off.is_empty() || m.asked().is_empty() { "Review complete" } else { "Saved for later" };
        let home = Button::new("main", "Done", Loud::Main).go(l, |m: &mut Model, tx: &mut Tx| m.go(Route::Home, tx));
        return sheet(col().gap(18.0).child(way).child(l.voice(voice)).child(row().pt(8.0).child(home)));
    };
    let key = q.key();
    // Those that they put off are not in front of them any more.
    let left =
        m.asked().iter().filter(|q| !m.hand.put_off.contains(&q.key())).count() as u64 + m.recognition.value.as_ref().map_or(0, |r| r.more);
    let head = row().w_full().items_center().justify_between().child(way).child_if((left > 1).then(|| {
        let words = format!("{} left", words::thousands(left as i64));
        l.small(words).w_fit().nowrap()
    }));
    let it = match q {
        Asked::Folder(u) => unclear::folder(m, l, u),
        Asked::Waiting(q) => waiting(m, l, q),
        Asked::Videos(e, Some(d)) => videos::sheet(m, l, &e.title, d),
        Asked::Videos(e, None) => Sheet {
            ask: videos::unclear(e.videos).into(),
            what: about(l, Some((m, &e.title)), &icons::FOLDER, &videos::named(&e.title.title, e.season), "", &[], 0),
            body: vec![match m.title.get(&e.title.id).and_then(|t| t.failed.as_ref()) {
                None => soon(l),
                why => missing(l, why),
            }],
            never: None,
        },
    };
    let mine = key.clone();
    let ways = row()
        .w_full()
        .flex_wrap()
        .gap(8.0)
        .pt(4.0)
        .child(Button::new("later", "Later", Loud::Soft).small().go(l, move |m: &mut Model| m.put_off_question(mine.clone())))
        .child_if(it.never);
    let page = col()
        .key(key.clone())
        .gap(22.0)
        .child(head)
        .child(l.voice(it.ask))
        .child_if(refused(m, l, &key))
        .child(it.what)
        .children(it.body)
        .child(ways);
    let coming = Transition::asymmetric(Transition::offset(24.0, 0.0).combined(Transition::opacity()), Transition::opacity());
    sheet(page.transition(coming).motion(motion::MOVE))
}

/// What a question is about: its picture or a sign, what it is called, what is unclear, and the first few names of `count`.
pub fn about(
    l: &Theme,
    art: Option<(&Model, &TitleRef)>,
    glyph: &'static Icon,
    head: &str,
    said: &str,
    names: &[String],
    count: u64,
) -> El {
    let art = match art {
        Some((m, title)) => poster(&m.posters, l, title, 64.0, 96.0, 8.0),
        None => sign(glyph, 28.0, l.c.soft),
    };
    let mut lines = col().grow(1.0).shrink().gap(4.0).child(l.strong(head.to_owned()));
    if !said.is_empty() {
        lines = lines.child(l.body(said.to_owned()));
    }
    if !names.is_empty() {
        let mut list = col().key("names").w_full().pt(4.0).gap(2.0);
        for name in names {
            list = list.child(l.small(name.clone()));
        }
        let more = count.saturating_sub(names.len() as u64);
        if more > 0 {
            list = list.child(l.small(format!("{} more", words::thousands(more as i64))));
        }
        lines = lines.child(list);
    }
    subject(l, art, lines)
}

/// What the server keeps until somebody says.
fn waiting(m: &Model, l: &Theme, q: &Question) -> Sheet {
    let id = q.id.clone();
    let tell = |answer: Answer| {
        let id = id.clone();
        move |m: &mut Model, tx: &mut Tx| m.answer_question(&id, answer.clone(), tx)
    };
    let art = q.title.as_ref().map(|t| (m, t));
    let named = match (&q.title, q.kind) {
        (Some(t), Doubt::Password | Doubt::Spoilt) => words::in_full(t, q.label.as_deref()),
        (None, Doubt::Spoilt) => "All downloads".into(),
        (Some(t), Doubt::Name) if q.is_film() => words::with_year(t),
        (Some(t), _) => t.title.clone(),
        (None, _) => q.name.clone().unwrap_or_default(),
    };
    // With a title the name is something somebody else gave it. Without one it is the name of the place.
    let names = if q.title.is_some() && q.kind != Doubt::Spoilt { q.name.as_slice() } else { &q.files };
    let what = |glyph| about(l, art, glyph, &named, &q.said, names, q.count);
    let which = || {
        let id = id.clone();
        let tell = move |_: &str, units, m: &mut Model, tx: &mut Tx| m.answer_question(&id, Answer::Is(units), tx);
        match &q.title {
            Some(t) => naming::which(m, l, t.id, &q.could_be, tell, ""),
            None => super::title::which_episode(l, &q.could_be, tell, "", vec![]),
        }
    };
    let ask = q.state().to_owned();
    match q.kind {
        Doubt::Password => {
            let (enter, press) = (id.clone(), id.clone());
            let field = Field::new("password", "Password", &m.hand.word).address().build(
                l,
                |m| Some(&mut m.hand.word),
                move |m, tx| m.try_password(&enter, tx),
                None,
            );
            let go =
                Button::new("main", "Try", Loud::Main).full(!l.wide).go(l, move |m: &mut Model, tx: &mut Tx| m.try_password(&press, tx));
            Sheet {
                ask,
                what: what(&icons::FETCH),
                body: vec![field, row().w_full().child(go)],
                never: q.download.clone().map(|download| {
                    let id = id.clone();
                    let give_up = move |m: &mut Model, tx: &mut Tx| m.no_password(&id, &download, tx);
                    Button::new("never", "Try another copy", Loud::Plain).small().go(l, give_up)
                }),
            }
        }
        Doubt::Downloads => Sheet {
            ask,
            what: what(&icons::FETCH),
            body: vec![answers(
                l,
                "Answers",
                [
                    answer(l, "no", "Get again", Some("Retry the same downloads"), tell(Answer::Removed(false))),
                    answer(
                        l,
                        "yes",
                        if q.count == 1 { "I removed it" } else { "I removed them" },
                        Some("Look for other copies instead"),
                        tell(Answer::Removed(true)),
                    ),
                ],
            )],
            never: None,
        },
        Doubt::Files => Sheet {
            ask,
            what: what(&icons::FOLDER),
            body: vec![answers(
                l,
                "Answers",
                [
                    answer(l, "no", if q.count == 1 { "Wait for it" } else { "Wait for them" }, None, tell(Answer::Removed(false))),
                    answer(
                        l,
                        "yes",
                        if q.count == 1 { "I removed it" } else { "I removed them" },
                        Some("Remove from the library without downloading again"),
                        tell(Answer::Removed(true)),
                    ),
                ],
            )],
            never: None,
        },
        Doubt::Spoilt => {
            let go = answer(l, "go", if q.title.is_some() { "Try next copy" } else { "Resume downloads" }, None, tell(Answer::GoOn(true)));
            // Of everything together nobody can say no here. What is not wanted is stopped on its own page.
            let stop = q.title.is_some().then(|| answer(l, "stop", "Stop", None, tell(Answer::GoOn(false))));
            Sheet { ask, what: what(&icons::FETCH), body: vec![answers(l, "Answers", std::iter::once(go).chain(stop))], never: None }
        }
        Doubt::Unread => Sheet {
            ask,
            what: what(&icons::FOLDER),
            body: vec![answers(
                l,
                "Answers",
                [
                    answer(l, "wait", "Wait until readable", None, tell(Answer::GoOn(false))),
                    answer(l, "go", "Get anyway", Some("May create duplicates"), tell(Answer::GoOn(true))),
                ],
            )],
            never: None,
        },
        // Whether an upload is this film has no more than two answers.
        Doubt::Name if q.is_film() => {
            let units: Vec<u64> = q.could_be.iter().map(|c| c.unit).collect();
            Sheet {
                ask,
                what: what(&icons::FETCH),
                body: vec![answers(
                    l,
                    "Answers",
                    [
                        answer(l, "yes", "This film", None, tell(Answer::Is(units))),
                        answer(l, "no", "Something else", None, tell(Answer::Is(vec![]))),
                    ],
                )],
                never: None,
            }
        }
        Doubt::Episode | Doubt::Name => Sheet { ask, what: what(&icons::FETCH), body: vec![which()], never: None },
        // A newer arrtery asks something this page does not know how to answer.
        Doubt::Other => Sheet { ask, what: what(&icons::NOTICE), body: vec![], never: None },
    }
}
