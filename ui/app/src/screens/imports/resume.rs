//! The server owns the previews. Keep just their session-bound tickets and selections in this tab.
use super::*;
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Default)]
struct Pending {
    books: BTreeMap<App, Selection>,
    reading: Option<(App, String)>,
}

// An explicit list so neither source data nor credentials can end up in browser storage.
#[derive(Serialize, Deserialize)]
struct Selection {
    ticket: String,
    root: Option<usize>,
    tracking: bool,
    quality: bool,
    holds_reviewed: bool,
    upcoming: bool,
    missing: BTreeSet<u64>,
    paused: BTreeSet<u64>,
    stop_future: BTreeSet<u64>,
    relaxed: BTreeSet<u64>,
    links: Vec<usize>,
    reenter: bool,
}

impl Selection {
    fn of(b: &Book) -> Self {
        let mut links = Vec::new();
        let mut reenter = false;
        for (i, link) in b.links.iter().enumerate() {
            if let Some((address, key, folder)) = &link.confirmed {
                if address.is_empty() && key.is_empty() && folder.is_empty() {
                    links.push(i);
                } else {
                    reenter = true;
                }
            }
        }
        Self {
            ticket: b.preview.ticket.clone(),
            root: b.saved.as_ref().and_then(|(root, _, _)| b.preview.roots.iter().position(|r| r == root)),
            tracking: b.saved.as_ref().is_some_and(|(_, _, tracking)| *tracking),
            quality: b.quality,
            holds_reviewed: b.holds_reviewed,
            upcoming: b.upcoming,
            missing: b.missing.clone(),
            paused: b.paused.clone(),
            stop_future: b.stop_future.clone(),
            relaxed: b.relaxed.clone(),
            links,
            reenter,
        }
    }

    fn restore(self, app: App, preview: ImportPreview, local: Option<String>) -> Option<Book> {
        if preview.state != "ready" || self.ticket.is_empty() || preview.ticket != self.ticket {
            return None;
        }
        let mut b = Book::new(preview, app);
        if let Some(index) = self.root {
            let local = local?;
            b.root = b.preview.roots.get(index)?.clone();
            b.local = TextEdit::new(local.clone());
            b.saved = Some((b.root.clone(), local, self.tracking));
            b.accepted = true;
            b.tracking = self.tracking;
        }
        b.quality = self.quality;
        b.holds_reviewed = self.holds_reviewed;
        b.upcoming = self.upcoming;
        b.missing = self.missing;
        b.paused = self.paused;
        b.stop_future = self.stop_future;
        b.relaxed = self.relaxed;
        b.links_accepted = !self.links.is_empty() || self.reenter;
        for (i, link) in b.links.iter_mut().enumerate() {
            link.selected = self.links.contains(&i) && !b.preview.links[i].needs_key;
            link.confirmed = link.selected.then(Default::default);
        }
        Some(b)
    }
}

impl Pending {
    fn of(s: &Imports) -> Self {
        if s.applied {
            return Self::default();
        }
        let books = s.books.iter().filter(|(_, b)| b.active()).map(|(&app, b)| (app, Selection::of(b))).collect();
        let reading = match (s.screen, &s.progress) {
            (Screen::Connect(app), Some(ticket)) if !s.finding && !ticket.is_empty() => Some((app, ticket.clone())),
            (Screen::Library(app), _) => s.books.get(&app).filter(|b| !b.active()).map(|b| (app, b.preview.ticket.clone())),
            _ => None,
        };
        Self { books, reading }
    }
}

#[cfg(target_arch = "wasm32")]
fn storage() -> Option<(web_sys::Storage, String)> {
    let window = web_sys::window()?;
    let key = format!("arrtery.imports:{}", window.location().pathname().ok()?);
    Some((window.session_storage().ok()??, key))
}

#[cfg(target_arch = "wasm32")]
pub(super) fn save(s: &Imports) {
    let Some((store, key)) = storage() else { return };
    let pending = Pending::of(s);
    if pending.books.is_empty() && pending.reading.is_none() {
        let _ = store.remove_item(&key);
    } else if let Ok(data) = serde_json::to_string(&pending) {
        let _ = store.set_item(&key, &data);
    }
}

#[cfg(target_arch = "wasm32")]
pub(in crate::screens) fn resume(m: &mut Model) -> bool {
    let Some((store, key)) = storage() else { return false };
    let Some(saved) = store.get_item(&key).ok().flatten() else { return false };
    let Ok(pending) = serde_json::from_str::<Pending>(&saved) else {
        let _ = store.remove_item(&key);
        return false;
    };
    m.setup.imports.restoring = true;
    m.draft.busy = true;
    let turn = m.folders.begin();
    m.api.send(asks::folders(), move |m, reply, _| {
        m.look_out(&reply);
        m.folders.land(turn, reply);
        next(m, pending);
    });
    true
}

#[cfg(target_arch = "wasm32")]
fn next(m: &mut Model, mut pending: Pending) {
    if let Some((app, selection)) = pending.books.pop_first() {
        let ask = asks::setup_import(json!({"action":"poll", "ticket":selection.ticket}));
        m.api.send(ask, move |m, reply, _| {
            m.look_out(&reply);
            let local = m.folder(app.kind()).map(|f| f.path.clone());
            let reenter = selection.reenter;
            let s = &mut m.setup.imports;
            if let Some(book) = reply.ok().and_then(|p| selection.restore(app, p, local)) {
                m.setup.importing |= book.accepted;
                s.books.insert(app, book);
                if reenter {
                    let step = if app == App::Prowlarr { "Search sites" } else { "Downloader" };
                    s.recovery.push(format!("Re-enter your custom connection details in {step}."));
                }
            } else {
                s.recovery.push(format!("Couldn’t restore the {} preview. Connect again to include it.", app.name()));
            }
            next(m, pending);
        });
        return;
    }
    m.draft.busy = false;
    if let Some(at) = m.setup.at {
        m.setup_open(at);
    }
    let s = &mut m.setup.imports;
    if let Some((app, ticket)) = pending.reading.filter(|(_, t)| !t.is_empty()) {
        m.setup.importing |= m.setup.at == Some(Step::Folders);
        s.open(Screen::Connect(app));
        s.progress = Some(ticket.clone());
        s.restoring = false;
        let job = s.generation;
        poll(m, app, false, job, json!({"action":"poll","ticket":ticket}));
    } else {
        s.restoring = false;
        s.remember();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn preview() -> ImportPreview {
        serde_json::from_str(include_str!("../../../../../contract/import.json")).unwrap()
    }

    #[test]
    fn reload_preserves_accepted_choices_without_copying_library_data_or_connection_edits() {
        let mut b = Book::new(preview(), App::Sonarr);
        b.saved = Some((b.root.clone(), "/mapped".into(), true));
        b.accepted = true;
        b.holds_reviewed = true;
        b.upcoming = false;
        b.missing.insert(3);
        b.links[0].confirmed = Some(("override".into(), "entered".into(), "folder".into()));
        let mut s = Imports::default();
        s.books.insert(App::Sonarr, b);
        s.open(Screen::Connect(App::Radarr));
        s.progress = Some("reading".into());
        let data = serde_json::to_string(&Pending::of(&s)).unwrap();
        for private in ["/media", "/mapped", "Harbour", "override", "entered", "folder"] {
            assert!(!data.contains(private));
        }
        let mut pending: Pending = serde_json::from_str(&data).unwrap();
        assert_eq!(pending.reading, Some((App::Radarr, "reading".into())));
        let selection = pending.books.remove(&App::Sonarr).unwrap();
        assert!(selection.reenter);
        let b = selection.restore(App::Sonarr, preview(), Some("/mapped".into())).unwrap();
        assert!(b.accepted && b.tracking && !b.upcoming && b.holds_reviewed);
        assert_eq!(b.picked(), 3);
        assert_eq!(b.local.text, "/mapped");
        assert!(b.links[0].confirmed.is_none());
        s.applied = true;
        let empty = Pending::of(&s);
        assert!(empty.reading.is_none() && empty.books.is_empty());
    }

    #[test]
    fn reload_never_accepts_an_unconfirmed_folder_or_a_different_preview() {
        let mut b = Book::new(preview(), App::Sonarr);
        let mut s = Imports::default();
        s.open(Screen::Library(App::Sonarr));
        s.books.insert(App::Sonarr, Book::new(preview(), App::Sonarr));
        let pending = Pending::of(&s);
        assert_eq!(pending.reading, Some((App::Sonarr, "example".into())));
        assert!(pending.books.is_empty());
        b.saved = Some((b.root.clone(), b.root.clone(), false));
        b.accepted = true;
        let mut other = preview();
        other.ticket = "other".into();
        assert!(Selection::of(&b).restore(App::Sonarr, other, Some(b.root.clone())).is_none());
        assert!(Selection::of(&b).restore(App::Sonarr, preview(), None).is_none());
        let restored = Selection::of(&b).restore(App::Sonarr, preview(), Some(b.root.clone())).unwrap();
        assert!(!restored.tracking);
    }
}
