//! What setup asks and Settings lets people change: folders, look and size, languages. One set of questions for both.

use super::page::{Page, missing};
use crate::api::Failure;
use crate::api::asks::{self, Answer, Word};
use crate::api::types::*;
use crate::form::{Maybe, switch};
use crate::model::{Corner, Model, Route, Slot, to_field};
use crate::theme::parts::{Button, Field, Loud, chip, chips, hair, leads, notice, sign};
use crate::theme::{Theme, icons, type_};
use crate::words;
use rune::{El, Icon, TextEdit, Tx, col, row, text};

/// What somebody is choosing, before the server has kept it.
#[derive(Default)]
pub struct Draft {
    /// They came back to this, so it comes in from the other side.
    pub back: bool,
    /// Looking through the server's folders for one of the two.
    pub picking: Option<(Kind, Slot<Browse>)>,
    /// What a new folder in there is to be called, while they type it.
    pub new_folder: Option<TextEdit>,
    pub quality: Option<(Choice, Choice)>,
    pub exclude: Option<Exclusions>,
    pub resume_scores: u64,
    pub languages: Option<Vec<String>>,
    /// The other things about subtitles: whom they are for, and which files.
    pub sdh: Option<Sdh>,
    pub foreign: Option<bool>,
    pub only_new: Option<bool>,
    pub busy: bool,
    pub wrong: Option<Failure>,
}

impl Draft {
    /// Another one for every folder somebody looks into.
    pub fn deep(&self) -> String {
        match &self.picking {
            Some((kind, slot)) => format!("{kind:?} {}", slot.value.as_ref().map_or("", |b| &b.path)),
            None => String::new(),
        }
    }
}

type Then = fn(&mut Model, &mut Tx);

/// What the server calls the folder for a kind.
fn root(kind: Kind) -> &'static str {
    if kind == Kind::Show { "tv" } else { "films" }
}

/// The scan pauses for a suspected mismatch. Only the owner can confirm what belongs in a folder.
fn mismatch(m: &Model, kind: Kind) -> bool {
    m.recognition.value.as_ref().is_some_and(|r| r.odd.iter().any(|id| id == root(kind)))
}

pub fn odd(m: &Model, l: &Theme) -> Option<El> {
    let films = mismatch(m, Kind::Film);
    let shows = mismatch(m, Kind::Show);
    let why = match (films, shows) {
        (true, true) => "The films and shows folders appear to be reversed.",
        (true, false) => "The films folder appears to contain shows.",
        (false, true) => "The shows folder appears to contain films.",
        (false, false) => return None,
    };
    let said = format!("{why} Check your folders in Settings to resume scanning.");
    let warning = if m.setup.at == Some(Step::Done) {
        notice(l, "odd", Some("Scan paused"), &format!("{why} Check Folders to resume scanning."))
    } else {
        leads(l, "odd", "Scan paused", &said, Route::Setting(Corner::Folders))
    };
    Some(warning.max_w(720.0))
}

impl Model {
    pub(crate) fn folder(&self, kind: Kind) -> Option<&Folder> {
        let folders = self.folders.value.as_ref()?;
        if kind == Kind::Show { folders.tv.as_ref() } else { folders.films.as_ref() }
    }

    /// Looks into a folder of the server, to find the one for films or shows. Told none, it begins at the one there is,
    /// or beside the other one, or where the server says.
    pub fn pick(&mut self, kind: Kind, path: Option<String>) {
        self.draft.back = false;
        self.draft.new_folder = None;
        self.draft.wrong = None;
        let other = if kind == Kind::Show { Kind::Film } else { Kind::Show };
        let beside = || self.folder(other).and_then(|f| f.path.rsplit_once('/')).map(|(above, _)| above.to_owned());
        let guessed = path.is_none();
        let start = path.or_else(|| self.folder(kind).map(|f| f.path.clone())).or_else(beside).unwrap_or_default();
        if self.draft.picking.as_ref().is_none_or(|(k, _)| *k != kind) {
            self.draft.picking = Some((kind, Slot::default()));
        }
        let turn = self.draft.picking.as_mut().map_or(0, |(_, slot)| slot.begin());
        self.api.send(asks::browse(&start), move |m, reply, _| {
            // Its disk may be gone, which is why they are looking for another one.
            if guessed
                && !start.is_empty()
                && matches!(reply, Err(Failure::No { .. }))
                && m.draft.picking.as_ref().is_some_and(|(k, _)| *k == kind)
            {
                m.pick(kind, Some(String::new()));
            } else if let Some((k, slot)) = &mut m.draft.picking
                && *k == kind
            {
                slot.land(turn, reply);
            }
        });
    }

    /// Makes the folder that they gave a name, and goes into it.
    pub(crate) fn make_folder(&mut self, tx: &mut Tx) {
        let (Some(name), Some((kind, slot))) = (self.draft.new_folder.as_ref(), self.draft.picking.as_ref()) else { return };
        let (name, kind, Some(at)) = (name.text.trim().to_owned(), *kind, slot.value.as_ref().map(|b| b.path.clone())) else { return };
        if name.is_empty() {
            to_field("new-folder", tx);
            return;
        }
        self.draft.busy = true;
        self.draft.wrong = None;
        self.api.send(asks::make_folders(&at, &[&name]), move |m, reply, tx| {
            m.draft.busy = false;
            if !m.draft.picking.as_ref().is_some_and(|(k, _)| *k == kind) {
                return;
            }
            match reply {
                Ok(there) => m.pick(kind, there.folders.into_iter().find(|f| f.name == name).map(|f| f.path)),
                Err(why) => {
                    to_field("new-folder", tx);
                    m.draft.wrong = Some(why);
                }
            }
        });
    }
    /// One press for whoever begins with nothing: a folder for each of the two, and both are chosen.
    fn make_both(&mut self) {
        let Some(at) = self.draft.picking.as_ref().and_then(|(_, slot)| slot.value.as_ref()).map(|b| b.path.clone()) else { return };
        self.draft.busy = true;
        self.draft.wrong = None;
        self.api.send(asks::make_folders(&at, &["films", "tv"]), move |m, reply, _| {
            m.draft.busy = false;
            match reply {
                Ok(there) => {
                    let of = |name: &str| there.folders.iter().find(|f| f.name == name).map(|f| f.path.clone());
                    m.draft.picking = None;
                    m.draft.back = true;
                    m.send_folders(of("tv"), of("films"), Word::Nothing);
                }
                // It is about no field that is on the screen.
                Err(Failure::No { code, said, .. }) => m.draft.wrong = Some(Failure::No { code, said, field: None }),
                Err(why) => m.draft.wrong = Some(why),
            }
        });
    }

    fn picked(&mut self) {
        let Some((kind, slot)) = self.draft.picking.take() else { return };
        self.draft.back = true;
        self.set_folder(kind, slot.value.map(|b| b.path));
    }

    /// Tells the server the two folders, which answers with what it found in them.
    pub fn set_folder(&mut self, kind: Kind, path: Option<String>) {
        self.tell_folders(kind, path, Word::Nothing);
    }
    /// The disk under a folder was replaced, and what is there now is right.
    pub fn folder_anew(&mut self, kind: Kind) {
        let path = self.folder(kind).map(|f| f.path.clone());
        self.tell_folders(kind, path, Word::Anew(root(kind)));
    }
    /// It looked as if it held the other kind, and does not.
    pub fn folder_is_right(&mut self, kind: Kind) {
        let path = self.folder(kind).map(|f| f.path.clone());
        self.tell_folders(kind, path, Word::Sure(root(kind)));
    }
    fn tell_folders(&mut self, kind: Kind, path: Option<String>, word: Word) {
        let other = self.folder(if kind == Kind::Show { Kind::Film } else { Kind::Show }).map(|f| f.path.clone());
        let (tv, films) = if kind == Kind::Show { (path, other) } else { (other, path) };
        self.send_folders(tv, films, word);
    }
    /// Whether what may be in a folder that cannot be read is fetched all the same. It was asked once, and may be said otherwise.
    fn go_on_without(&mut self, kind: Kind, on: bool) {
        self.draft.busy = true;
        self.draft.wrong = None;
        self.api.send(asks::settle_question(&format!("b{}", root(kind)), &Answer::GoOn(on)), move |m, reply, tx| {
            m.look_out(&reply);
            m.draft.busy = false;
            match reply {
                Ok(_) => m.say(if on { "Resumed" } else { "Waiting" }, tx),
                Err(why) => m.say(why.said(), tx),
            }
            m.load(asks::folders(), |m| &mut m.folders);
        });
    }
    fn send_folders(&mut self, tv: Option<String>, films: Option<String>, word: Word) {
        self.draft.busy = true;
        self.draft.wrong = None;
        self.api.send(asks::set_folders(tv.as_deref(), films.as_deref(), word), |m, reply, tx| {
            m.draft.busy = false;
            match reply {
                Ok(folders) => {
                    m.setup.imports.folder_changed(&folders);
                    m.folders.value = Some(folders);
                    if let Some(known) = &mut m.recognition.value {
                        // What it asked about one of them was about the folder it was.
                        known.odd.clear();
                        m.load(asks::recognition(), |m| &mut m.recognition);
                    }
                }
                Err(why) => {
                    // The path may be long, and the button below in the way of it.
                    tx.scroll_into_view(if why.field() == Some("tv") { "Shows/said" } else { "Films/said" });
                    m.draft.wrong = Some(why);
                }
            }
        });
    }

    pub fn chosen_quality(&self) -> Option<(Choice, Choice)> {
        self.draft.quality.or_else(|| self.quality.value.as_ref().map(|q| (q.tv, q.films)))
    }

    pub fn quality_changed(&self) -> bool {
        self.draft.resume_scores > 0
            || self.draft.quality.is_some_and(|q| self.quality.value.as_ref().is_none_or(|saved| (saved.tv, saved.films) != q))
            || self.draft.exclude.is_some_and(|e| self.quality.value.as_ref().is_none_or(|saved| saved.exclude != e))
    }

    pub fn keep_quality(&mut self, then: Then) {
        if self.draft.busy {
            return;
        }
        let (Some((tv, films)), Some(q)) = (self.chosen_quality(), self.quality.value.as_ref()) else { return };
        let exclude = self.draft.exclude.unwrap_or(q.exclude);
        self.draft.busy = true;
        self.draft.wrong = None;
        let from = self.route.clone();
        self.api.send(asks::set_quality(tv, films, exclude, self.draft.resume_scores), move |m, reply, tx| {
            m.draft.busy = false;
            match reply {
                Ok(quality) => {
                    m.quality.value = Some(quality);
                    if m.route == from {
                        m.draft.quality = None;
                        m.draft.exclude = None;
                        m.draft.resume_scores = 0;
                        then(m, tx);
                    }
                }
                Err(why) if m.route == from => {
                    tx.scroll_into_view("wrong");
                    m.draft.wrong = Some(why);
                }
                Err(why) => m.say(why.said(), tx),
            }
        });
    }

    pub fn chosen_languages(&self) -> Vec<String> {
        self.draft.languages.clone().or_else(|| self.languages.value.as_ref().map(|l| l.subtitles.clone())).unwrap_or_default()
    }

    /// Everything about subtitles as it is chosen now.
    pub fn chosen_reading(&self) -> Languages {
        let was = self.languages.value.as_ref();
        Languages {
            subtitles: self.chosen_languages(),
            sound: was.and_then(|w| w.sound.clone()),
            sdh: self.draft.sdh.or(was.map(|w| w.sdh)).unwrap_or(Sdh::Either),
            foreign: self.draft.foreign.or(was.map(|w| w.foreign)).unwrap_or(false),
            only_new: self.draft.only_new.or(was.map(|w| w.only_new)).unwrap_or(false),
        }
    }
    pub fn keep_languages(&mut self, sound: Option<String>, then: Then) {
        let subtitles = self.chosen_languages();
        self.draft.busy = true;
        self.draft.wrong = None;
        let from = self.route.clone();
        let new = Languages { subtitles, sound, ..self.chosen_reading() };
        self.api.send(asks::set_languages(&new), move |m, reply, tx| {
            m.draft.busy = false;
            match reply {
                Ok(languages) => {
                    m.languages.value = Some(languages);
                    if m.route == from {
                        then(m, tx);
                    }
                }
                Err(why) if m.route == from => {
                    tx.scroll_into_view("wrong");
                    m.draft.wrong = Some(why);
                }
                Err(why) => m.say(why.said(), tx),
            }
        });
    }
}

/// The two folders, what is in them, and a way to choose others.
pub fn folders(m: &Model, l: &Theme) -> El {
    if m.folders.value.is_none() && m.folders.failed.is_some() {
        return missing(l, m.folders.failed.as_ref());
    }
    let setup = m.setup.at == Some(Step::Folders);
    let line = |kind: Kind, words: &'static str| {
        let folder = m.folder(kind);
        let action = if folder.is_some() { "Change" } else { "Choose" };
        let mut label = format!("{action} the folder for {}", words.to_lowercase());
        let mut about = col().grow(1.0).shrink().min_w(0.).gap(2.0).child(l.strong(words));
        about = match folder {
            None => about,
            Some(f) => {
                let found = words::count(f.videos as i64, "video");
                let mut facts = vec![match (f.counting, f.videos) {
                    (true, _) => format!("{found} so far"),
                    (false, 0) => "empty".to_owned(),
                    (false, _) => found,
                }];
                if setup {
                    facts.extend(m.setup.imports.tracking_for(kind));
                }
                facts.extend(f.free_bytes.map(|b| format!("{} free", words::space(b))));
                let path = if setup { l.small(&f.path) } else { l.body(&f.path) };
                let facts = facts.join(" · ");
                if setup {
                    label = format!("{label}, {}, {facts}", f.path);
                }
                about.child(path).child(l.small(facts))
            }
        };
        let pick = move |m: &mut Model| m.pick(kind, None);
        let item = if setup && m.setup.importing {
            super::imports::folder_import(m, l, kind)
        } else if setup {
            if folder.is_none() {
                about = about.child(l.small("Choose folder"));
            }
            super::setup::folder_row(l, kind, about, folder.map(|_| action), label, pick)
        } else {
            let change = Button::new(format!("pick-{words}"), action, Loud::Soft).small().label(label).go(l, pick);
            row()
                .w_full()
                .gap(14.)
                .items_center()
                .child(sign(&icons::FOLDER, 28., if folder.is_some() { l.c.ink } else { l.c.soft }))
                .child(about)
                .child(change)
        };
        let mut whole = col().key(words).w_full().gap(10.).py(if setup { 0. } else { 16. }).child(item);
        let field = if kind == Kind::Show { "tv" } else { "films" };
        if let Some(why) = m.draft.wrong.as_ref().filter(|w| w.field() == Some(field)) {
            whole = whole.child(notice(l, "said", None, &why.said()));
        } else if let Some(said) = folder.and_then(|f| f.said.as_deref()) {
            whole = whole.child(notice(l, "said", None, said));
        } else if folder.is_some_and(|f| !f.there) {
            whole = whole.child(notice(l, "said", None, "Folder missing. Reconnect the disk or choose another folder."));
        } else if folder.is_some_and(|f| !f.writable) && !m.dry_run_on() {
            whole = whole.child(notice(l, "said", None, "No permission to write here. Grant write access to the account running arrtery."));
        }
        if folder.is_some_and(|f| f.there) && mismatch(m, kind) {
            let (expected, other) = if kind == Kind::Film { ("films", "shows") } else { ("shows", "films") };
            let why = format!("This folder appears to contain {other}. Choose another folder or confirm it’s for {expected}.");
            let confirm = Button::new("confirm", format!("Keep for {expected}"), Loud::Soft).small().busy(m.draft.busy);
            whole = whole
                .child(notice(l, "mismatch", Some("Scan paused"), &why))
                .child(row().key("keep-folder").child(confirm.go(l, move |m: &mut Model| m.folder_is_right(kind))));
        }
        if let Some(u) = folder.filter(|f| f.there).and_then(|f| f.unread.as_ref()) {
            whole = whole.child(notice(l, "unread", None, &u.said));
            if let Some(on) = u.go_on {
                let other = if on { "Wait until readable" } else { "Get anyway" };
                let other = Button::new("go-on", other, Loud::Soft).small().busy(m.draft.busy).label(format!("{other}: {words}"));
                whole =
                    whole.child(row().key("unread-choice").w_full().child(other.go(l, move |m: &mut Model| m.go_on_without(kind, !on))));
            }
        }
        whole
    };
    if setup {
        col().w_full().gap(10.).child(line(Kind::Film, "Films")).child(line(Kind::Show, "Shows"))
    } else {
        col().w_full().child(hair(l)).child(line(Kind::Show, "Shows")).child(hair(l)).child(line(Kind::Film, "Films")).child(hair(l))
    }
}

/// Looking through the server's folders for one of the two.
pub fn pick(m: &Model, l: &Theme, kind: Kind, slot: &Slot<Browse>) -> Page {
    let what = if kind == Kind::Show { "shows" } else { "films" };
    let mut list = col().key("list").w_full().role("list").label("Folders");
    let row_of = |key: String, glyph: &'static Icon, words: String, label: String, path: String| {
        col().key(key.clone()).w_full().role("listitem").child(
            row()
                .key("go")
                .role("button")
                .label(label)
                .w_full()
                .h(56.0)
                .gap(14.0)
                .items_center()
                .radius(12.0)
                .hover_fill(l.c.line.alpha(0.6))
                .focusable(true)
                .press_on_return()
                .on_press(move |m: &mut Model| m.pick(kind, Some(path.clone())))
                .child(sign(glyph, 24.0, l.c.soft))
                .child(text(words).font(type_::BODY).color(l.c.ink).truncate().grow(1.0))
                .child(sign(&icons::ONWARD, 18.0, l.c.soft)),
        )
    };
    let mut here = String::new();
    if let Some(browse) = &slot.value {
        here.clone_from(&browse.path);
        if let Some(up) = &browse.up {
            list = list.child(row_of("up".into(), &icons::UP, "Up".into(), format!("Up, to {up}"), up.clone())).child(hair(l));
        }
        for folder in &browse.folders {
            list = list.child(row_of(
                folder.path.clone(),
                &icons::FOLDER,
                folder.name.clone(),
                format!("Open {}", folder.name),
                folder.path.clone(),
            ));
        }
    }
    // Nobody makes a folder beside those of the system, and whoever has neither begins with nothing.
    let may_make = !here.is_empty() && here != "/";
    let nothing = m.folder(Kind::Show).is_none() && m.folder(Kind::Film).is_none();
    let empty = slot.value.as_ref().is_some_and(|b| b.folders.is_empty());
    let mut make = col().key("make").w_full().gap(12.0).pt(8.0);
    if let Some(name) = m.draft.new_folder.as_ref().filter(|_| may_make) {
        make = make
            .child(
                Field::new("new-folder", "Folder name", name)
                    .address()
                    .wrong(m.draft.wrong.as_ref().filter(|w| w.field().is_some()).map(Failure::said))
                    .build(l, |m| m.draft.new_folder.as_mut(), |m, tx| m.make_folder(tx), None),
            )
            .child(
                row().child(
                    Button::new("make-it", "Create", Loud::Soft)
                        .small()
                        .busy(m.draft.busy)
                        .go(l, |m: &mut Model, tx: &mut Tx| m.make_folder(tx)),
                ),
            );
    } else if may_make {
        let both = empty && nothing;
        let mut ways = row().w_full().flex_wrap().gap(8.0);
        if both {
            ways = ways.child(
                Button::new("make-both", "Create \u{201c}films\u{201d} and \u{201c}tv\u{201d}", Loud::Soft)
                    .small()
                    .busy(m.draft.busy)
                    .go(l, |m: &mut Model| m.make_both()),
            );
        }
        make = make.child(ways.child(Button::new("make-one", "New folder", Loud::Soft).small().go(l, |m: &mut Model, tx: &mut Tx| {
            m.draft.new_folder = Some(TextEdit::default());
            to_field("new-folder", tx);
        })));
    }
    if let Some(failed) = &slot.failed {
        list = list.child(notice(l, "failed", None, &failed.said()));
    }
    Page {
        key: format!("pick-{what}-{here}"),
        ask: if kind == Kind::Show { "Shows folder" } else { "Films folder" }.into(),
        why: if here.is_empty() { "On the server".into() } else { String::new() },
        body: col().w_full().gap(12.0).child(list).child_if(may_make.then_some(make)),
        main: Some(
            Button::new("main", if here.is_empty() { "Use this folder".into() } else { format!("Use {here}") }, Loud::Main)
                .full(true)
                .middle()
                .off(slot.value.is_none() || here == "/")
                .go(l, |m: &mut Model| m.picked()),
        ),
        skip: None,
    }
}

pub fn gb_of(q: &Quality, c: Choice) -> Option<f64> {
    q.choices.iter().find(|x| x.resolution == c.resolution && x.size == c.size).map(|x| x.gb_per_hour)
}
/// "1080p, standard".
pub fn look_and_size(c: Choice) -> String {
    format!("{}, {}", words::resolution(c.resolution), words::size(c.size).to_lowercase())
}
fn hours_in(free: u64, gb: f64) -> String {
    let hours = (free as f64 / 1e9 / gb) as i64;
    words::count(if hours > 100 { hours / 10 * 10 } else { hours }, "hour")
}

/// Look and size for shows and for films, as what they cost.
fn exclusions(m: &Model, l: &Theme, q: &Quality) -> El {
    let e = m.draft.exclude.unwrap_or(q.exclude);
    col()
        .w_full()
        .gap(6.)
        .child(l.heading("Exclude releases"))
        .child(l.small("Skip matching release names for all shows and films, including imports."))
        .child(switch(l, "exclude-disc", "Full discs", "ISO, BDMV and complete Blu-ray copies", e.full_disc, move |m| {
            m.draft.exclude.get_or_insert(e).full_disc = !e.full_disc;
        }))
        .child(switch(l, "exclude-remux", "Remuxes", "Original disc video repackaged into a file", e.remux, move |m| {
            m.draft.exclude.get_or_insert(e).remux = !e.remux;
        }))
        .child(switch(l, "exclude-3d", "3D releases", "", e.three_d, move |m| {
            m.draft.exclude.get_or_insert(e).three_d = !e.three_d;
        }))
}

fn score_pauses(m: &Model, l: &Theme, h: QualityHolds) -> El {
    let count = h.shows + h.films;
    let titles = [(h.shows, "show"), (h.films, "film")]
        .into_iter()
        .filter(|(n, _)| *n > 0)
        .map(|(n, kind)| words::count(n as i64, kind))
        .collect::<Vec<_>>()
        .join(" and ");
    let mut body = col()
        .w_full()
        .gap(8.)
        .child(notice(
            l,
            "scores",
            Some("Custom format scores aren’t supported"),
            &format!("Download decisions are paused for {titles}, even in dry run."),
        ))
        .child(switch(
            l,
            "resume-scores",
            &format!("Resume {}", words::count(count as i64, "title")),
            "Keep imported resolutions and ignore scores. Saving permanently lifts these pauses.",
            m.draft.resume_scores > 0,
            move |m| {
                m.draft.resume_scores = if m.draft.resume_scores == 0 { count } else { 0 };
            },
        ));
    if h.other > 0 {
        body = body.child(l.small(format!(
            "Other rules still pause downloads for {}. Review each title’s quality separately.",
            words::count(h.other as i64, "title")
        )));
    }
    body
}

pub fn quality(m: &Model, l: &Theme) -> El {
    let mut body = col().w_full().gap(if l.setup { 18. } else { 32. });
    let (Some((tv, films)), Some(q)) = (m.chosen_quality(), m.quality.value.as_ref()) else {
        return body.child(missing(l, m.quality.failed.as_ref()));
    };
    if !l.setup && (q.holds.shows > 0 || q.holds.films > 0) {
        body = body.child(score_pauses(m, l, q.holds));
    }
    body = body.child(exclusions(m, l, q)).child(hair(l));
    let free = |kind| m.folder(kind).and_then(|f| f.free_bytes);
    let (for_tv, for_films) = (free(Kind::Show), free(Kind::Film));
    // The same number twice is one disk, and it can be filled only once.
    let shared = for_tv.filter(|_| for_tv == for_films);
    let own = |free: Option<u64>| free.filter(|_| shared.is_none());
    let set = |kind: Kind| {
        move |m: &mut Model, now: Choice| {
            if let Some(mut both) = m.chosen_quality() {
                *(if kind == Kind::Show { &mut both.0 } else { &mut both.1 }) = now;
                m.draft.quality = Some(both);
            }
        }
    };
    let room = |free: Option<u64>, c: Choice| free.zip(gb_of(q, c)).map(|(free, gb)| format!("Room for about {}", hours_in(free, gb)));
    body = body.child(weigh(l, q, "Shows", tv, room(own(for_tv), tv), set(Kind::Show))).child(hair(l)).child(weigh(
        l,
        q,
        "Films",
        films,
        room(own(for_films), films),
        set(Kind::Film),
    ));
    if let (Some(free), Some(a), Some(b)) = (shared, gb_of(q, tv), gb_of(q, films)) {
        body =
            body.child(hair(l)).child(l.soft(format!("Room for about {} of shows or {} of films", hours_in(free, a), hours_in(free, b))));
    }
    body
}

/// How sharp and how big, for one thing.
pub fn weigh(
    l: &Theme,
    q: &Quality,
    words: &str,
    now: Choice,
    room: Option<String>,
    set: impl Fn(&mut Model, Choice) + Copy + 'static,
) -> El {
    let mut looks: Vec<Resolution> = Vec::new();
    let mut sizes: Vec<Size> = Vec::new();
    for c in &q.choices {
        if !looks.contains(&c.resolution) {
            looks.push(c.resolution);
        }
        if !sizes.contains(&c.size) {
            sizes.push(c.size);
        }
    }
    let mut head = row().w_full().flex_wrap().items_baseline().justify_between().gap(4.0).child(l.heading(words.to_owned()));
    if let Some(gb) = gb_of(q, now) {
        head = head.child(text(words::an_hour(gb)).key("gb").font(type_::STRONG).color(l.c.ink).live_region(rune::LiveRegion::Polite));
    }
    let out = col()
        .key(words.to_owned())
        .w_full()
        .gap(if l.setup { 9. } else { 14. })
        .child(head)
        .child(l.small_strong("Resolution").a11y_hidden())
        .child(chips(
            &format!("Resolution, {}", words.to_lowercase()),
            looks
                .into_iter()
                .map(|resolution| {
                    chip(l, format!("{resolution:?}"), words::resolution(resolution), resolution == now.resolution, move |m: &mut Model| {
                        set(m, Choice { resolution, ..now })
                    })
                })
                .collect::<Vec<_>>(),
        ))
        .child(l.small_strong("File size").a11y_hidden())
        .child(chips(
            &format!("File size, {}", words.to_lowercase()),
            sizes
                .into_iter()
                .map(|size| {
                    chip(l, format!("{size:?}"), words::size(size), size == now.size, move |m: &mut Model| set(m, Choice { size, ..now }))
                })
                .collect::<Vec<_>>(),
        ));
    match room {
        Some(room) => out.child(l.small(room)),
        None => out,
    }
}
type Resolution = crate::api::types::Resolution;
/// The languages to have subtitles in, any number of them.
pub fn languages(m: &Model, l: &Theme) -> El {
    if m.languages.value.is_none() && m.languages.failed.is_some() {
        return missing(l, m.languages.failed.as_ref());
    }
    let chosen = m.chosen_languages();
    let set = |m: &mut Model, now| {
        m.draft.languages = Some(now);
        m.look_out_for_languages();
    };
    if !l.setup {
        return any_languages(l, &chosen, set);
    }

    let open = m.setup.show_languages;
    let mut first = vec!["en", "es", "fr"];
    let mut others = Vec::new();
    if open {
        others.extend(words::LANGUAGES.iter().map(|&(code, _)| code).filter(|code| !first.contains(code)));
    }
    // Keep the grid still while choosing. Bring extra selections into the short list when it closes.
    for code in chosen.iter().map(String::as_str) {
        if !first.contains(&code) && !others.contains(&code) {
            first.push(code);
        }
    }
    let toggle = Button::new("more-languages", if open { "Fewer languages" } else { "More languages" }, Loud::Plain)
        .glyph(if open { &icons::COLLAPSE } else { &icons::EXPAND })
        .small()
        .full(true)
        .go(l, move |m: &mut Model| m.setup.show_languages = !open)
        .expanded(open);
    col()
        .role("group")
        .label("Subtitle languages")
        .w_full()
        .gap(8.)
        .child(language_options(l, first, &chosen, set).key("short-list"))
        .child(toggle)
        .child_if(open.then(|| language_options(l, others, &chosen, set).key("others")))
}

/// Every language, and any number of them chosen.
pub fn any_languages(l: &Theme, chosen: &[String], set: impl Fn(&mut Model, Vec<String>) + Copy + 'static) -> El {
    language_options(l, words::LANGUAGES.iter().map(|&(code, _)| code), chosen, set).role("group").label("Subtitle languages")
}

fn language_options<'a>(
    l: &Theme,
    codes: impl IntoIterator<Item = &'a str>,
    chosen: &[String],
    set: impl Fn(&mut Model, Vec<String>) + Copy + 'static,
) -> El {
    let answers = codes.into_iter().map(|code| {
        let at = chosen.iter().position(|c| c == code);
        let mut next = chosen.to_vec();
        match at {
            Some(at) => drop(next.remove(at)),
            None => next.push(code.to_owned()),
        }
        chip(l, code, words::language(code), at.is_some(), move |m: &mut Model| set(m, next.clone())).role("checkbox")
    });
    row().w_full().flex_wrap().gap(8.0).children(answers.collect::<Vec<_>>())
}
