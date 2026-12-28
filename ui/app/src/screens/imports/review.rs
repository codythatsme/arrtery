//! Describe the current choices using only the preview. A missing setting need not be a default.
use super::*;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Topic {
    Library(App),
    Quality(App),
    Profile(App, usize),
    Sites,
    Downloader,
    Tracking,
}

pub(super) struct Review {
    topic: Topic,
    included: String,
    omitted: Vec<String>,
    extra: &'static str,
}

impl Review {
    fn new(topic: Topic, included: impl Into<String>, extra: &'static str) -> Self {
        Self { topic, included: included.into(), omitted: Vec::new(), extra }
    }

    fn skipped(&mut self, b: &Book, kind: &str, source: Option<App>) {
        for item in b.preview.omissions.iter().filter(|item| item.kind == kind) {
            let count = words::count(item.count as i64, kind);
            let origin = source.map_or(String::new(), |app| format!(" in {}", app.name()));
            self.omitted.push(format!("{count}{origin} · {}", item.reason));
        }
    }

    pub(super) fn show(self, s: &Imports, l: &Theme) -> El {
        let topic = self.topic;
        let open = s.expanded == Some(topic);
        let omitted = self.omitted.join("\n");
        let label = "Not imported";
        let more = row()
            .key(format!("omissions-{topic:?}"))
            .role("button")
            .expanded(open)
            .label(format!("{label} {omitted}"))
            .w_full()
            .gap(8.)
            .py(7.)
            .items_center()
            .radius(8.)
            .hover_fill(l.c.line.alpha(0.6))
            .focusable(true)
            .press_on_return()
            .on_press(move |m: &mut Model| m.setup.imports.expanded = (!open).then_some(topic))
            .child(col().grow(1.).shrink().gap(3.).child(l.small_strong(label)).child(l.small(omitted)))
            .child(sign(&icons::ONWARD, 16., l.c.soft).icon_rotation(if open { std::f32::consts::FRAC_PI_2 } else { 0. }));
        col()
            .w_full()
            .gap(5.)
            .child(l.small_strong("Importing"))
            .child(l.small(self.included))
            .child(more)
            .child_if(open.then(|| col().w_full().gap(3.).child(l.small_strong("Also excluded if configured")).child(l.small(self.extra))))
    }
}

impl Book {
    pub(super) fn tracked(&self, t: &ImportSummary) -> bool {
        self.tracking && t.monitored && !self.paused.contains(&t.id)
    }
    pub(super) fn held(&self, t: &ImportSummary) -> bool {
        self.quality && !t.warnings.is_empty() && !self.relaxed.contains(&t.id)
    }
    pub(super) fn picked(&self) -> u64 {
        self.titles().filter(|t| self.tracked(t) && self.missing.contains(&t.id)).map(|t| t.missing).sum()
    }
}

pub(super) fn library(app: App, b: &Book) -> Review {
    let tracked = b.titles().filter(|t| b.tracked(t)).count();
    let count = b.titles().count();
    let included = if !b.tracking {
        "Title names and IDs · Tracking off".into()
    } else {
        let scope = if app == App::Sonarr { "Titles, season and episode choices" } else { "Titles and film tracking choices" };
        format!("{tracked} tracked · {} untracked\n{scope}", count - tracked)
    };
    let mut r = Review::new(
        Topic::Library(app),
        included,
        "Import lists, blocklists and search sites. Notifications, scripts, accounts, history, subtitles and media server settings.",
    );
    let other = b.preview.titles.len() - count;
    if other > 0 {
        r.omitted.push(format!("{} in other folders", words::count(other as i64, app.noun())));
    }
    r.skipped(b, "title", None);
    let tagged = b.titles().filter(|t| t.tagged).count();
    if tagged > 0 {
        r.omitted.push(format!("Tags on {}", words::count(tagged as i64, app.noun())));
    }
    r.omitted.push("File naming and deletion rules".into());
    r
}

pub(super) fn resolutions(allowed: &[String], preferred: &str) -> String {
    if allowed.len() == 1 { format!("{preferred} only") } else { format!("{} · prefer {preferred}", allowed.join(", ")) }
}

fn limits(b: &Book, app: App, assigned: usize, screen: Screen) -> String {
    if screen == Screen::Review {
        let mut groups = BTreeMap::new();
        for t in b.titles().filter(|t| !t.allowed.is_empty()) {
            *groups.entry((&t.allowed, &t.resolution)).or_insert(0) += 1;
        }
        if groups.len() <= 4 {
            return groups
                .into_iter()
                .map(|((allowed, preferred), n)| format!("{} · {}", words::count(n, app.noun()), resolutions(allowed, preferred)))
                .collect::<Vec<_>>()
                .join("\n");
        }
    }
    format!("Allowed and preferred resolutions for {}", words::count(assigned as i64, app.noun()))
}

pub(super) fn quality(app: App, b: &Book, screen: Screen) -> Review {
    let assigned = b.titles().filter(|t| !t.allowed.is_empty()).count();
    let held = b.titles().filter(|t| b.held(t)).count();
    let included = if !b.quality {
        "No profiles · Library defaults apply".into()
    } else if assigned == 0 {
        "No matching resolutions. Downloads stay paused.".into()
    } else {
        let mut text = limits(b, app, assigned, screen);
        if held > 0 {
            text.push_str(&format!("\nDownloads paused for {}", words::count(held as i64, app.noun())));
        }
        text
    };
    let mut r = Review::new(
        Topic::Quality(app),
        included,
        "Source rankings, editions, delay profiles, release filters, custom scores, language rules and upgrade cutoffs.",
    );
    if !b.quality {
        r.omitted.push(format!("{} resolution limits", app.name()));
    }
    if !b.quality || screen == Screen::Review {
        let warnings: BTreeSet<_> = b.titles().flat_map(|t| t.warnings.iter().map(String::as_str)).collect();
        if !warnings.is_empty() {
            r.omitted.push(warnings.into_iter().collect::<Vec<_>>().join(" · "));
        }
    }
    r.omitted.push("Size limits and automatic upgrades".into());
    r
}

pub(super) fn connections(s: &Imports, sites: bool) -> Review {
    let confirmed = s.screen == Screen::Review;
    let mut selected = Vec::new();
    let mut others = 0;
    let mut r = if sites {
        Review::new(Topic::Sites, "", "Site logins, cookies and proxy settings stay in Prowlarr. App sync and tag rules stay there too.")
    } else {
        Review::new(Topic::Downloader, "", "Remote path mappings, priorities, seeding limits and completed download handling.")
    };
    for (app, b) in &s.books {
        if sites != (*app == App::Prowlarr) {
            continue;
        }
        for (x, edit) in b.preview.links.iter().zip(&b.links) {
            let on = if confirmed { edit.confirmed.is_some() } else { edit.selected };
            if on {
                selected.push((app, x, edit));
            } else if sites {
                others += 1;
            }
        }
        r.skipped(b, if sites { "site" } else { "downloader" }, (!sites).then_some(*app));
    }
    if sites {
        r.included = if selected.is_empty() {
            "No sites selected".into()
        } else {
            let names = if confirmed {
                words::listed(&selected.iter().map(|(_, x, _)| x.name.clone()).collect::<Vec<_>>())
            } else {
                words::count(selected.len() as i64, "site")
            };
            format!("{names} · Feed addresses and Prowlarr API key")
        };
        if others > 0 {
            r.omitted.push(format!("{} left off", words::count(others, "site")));
        }
        r.omitted.push("Site credentials and routing".into());
    } else {
        r.included = if let Some((app, x, edit)) = selected.first() {
            let (changed, folder) = if confirmed {
                edit.confirmed.as_ref().map(|(address, _, folder)| (!address.is_empty(), !folder.is_empty())).unwrap_or_default()
            } else {
                (!edit.address.text.trim().is_empty(), !edit.folder.text.trim().is_empty())
            };
            let mut settings = vec![if changed { "New address" } else { "Address" }];
            if !x.user.is_empty() {
                settings.push("username");
            }
            if changed || x.needs_key {
                settings.push(if x.part == "sabnzbd" { "new API key" } else { "new password" });
            } else if x.part == "sabnzbd" {
                settings.push("saved API key");
            } else if !x.user.is_empty() {
                settings.push("saved password");
            }
            if folder {
                settings.push("finished folder");
            }
            if confirmed && !x.category.is_empty() {
                settings.push("arrtery category");
            }
            format!("{} from {} · {}", x.name, app.name(), settings.join(", "))
        } else {
            "No downloader selected".into()
        };
        r.omitted.push("Queue, history and original categories".into());
    }
    r
}

pub(super) fn tracking(s: &Imports) -> Review {
    let mut picked = 0;
    let mut missing = 0;
    let mut future = 0;
    let mut exceptions = 0;
    let mut unknown = 0;
    let mut upcoming = Vec::new();
    for (app, b) in &s.books {
        if !b.accepted || !b.tracking {
            continue;
        }
        let mut coming = 0;
        let mut tracked = false;
        picked += b.picked();
        for t in b.titles().filter(|t| b.tracked(t)) {
            tracked = true;
            coming += t.upcoming;
            missing += t.missing;
            unknown += t.unknown;
            exceptions += t.seasons.iter().map(|season| season.exceptions).sum::<u64>();
            if b.upcoming && t.future && !t.seasons.is_empty() && !b.stop_future.contains(&t.id) {
                future += 1;
            }
        }
        let kind = if *app == App::Sonarr { "episode" } else { "film" };
        let line = if !tracked {
            format!("No tracked {}s", app.noun())
        } else if b.upcoming && coming > 0 {
            words::count(coming as i64, &format!("upcoming {kind}"))
        } else if b.upcoming {
            format!("Upcoming {kind}s on")
        } else {
            format!("Upcoming {kind}s off")
        };
        upcoming.push(line);
        if *app == App::Sonarr {
            if future > 0 {
                upcoming.push(format!("New seasons for {}", words::count(future, "show")));
            }
            if exceptions > 0 {
                upcoming.push(words::count(exceptions as i64, "episode exception"));
            }
        }
    }
    if picked > 0 {
        upcoming.push(format!("{} selected", words::count(picked as i64, "older release")));
    }
    let included = upcoming.join(" · ");
    let mut r =
        Review::new(Topic::Tracking, included, "List subscriptions, collection monitoring and automatic searches for missing releases.");
    if missing > picked {
        r.omitted.push(format!("{} left off", words::count((missing - picked) as i64, "older release")));
    }
    if unknown > 0 {
        r.omitted.push(format!("{} without a date", words::count(unknown as i64, "release")));
    }
    r.omitted.push("Later changes in the source apps".into());
    r
}

pub(super) fn overview(s: &Imports, l: &Theme) -> Page {
    let mut body = stack();
    for (&app, b) in &s.books {
        if !b.accepted {
            continue;
        }
        let path = b.local.text.trim();
        let folder = if b.root == path { path.to_string() } else { format!("{} → {path}", b.root) };
        body = body
            .child(col().w_full().gap(4.).child(l.strong(format!("{} from {}", b.count(app), app.name()))).child(l.small(folder)))
            .child(library(app, b).show(s, l))
            .child(hair(l))
            .child(l.strong(format!("{} quality", app.name())))
            .child(quality(app, b, s.screen).show(s, l))
            .child(hair(l));
    }
    for (sites, label) in [(true, "Search sites through Prowlarr"), (false, "Downloader")] {
        if s.books.iter().any(|(app, b)| (*app == App::Prowlarr) == sites && b.links.iter().any(|l| l.confirmed.is_some())) {
            body = body.child(l.strong(label)).child(connections(s, sites).show(s, l)).child(hair(l));
        }
    }
    if s.tracked() {
        body = body.child(l.strong("Tracking")).child(tracking(s).show(s, l)).child(hair(l));
    }
    body = body.child(l.soft("Existing local choices take priority. Files stay in place. No changes are sent to the other apps."));
    panel("Import details", body, action(l, "Back to review", false, false, |m| set_screen(m, Screen::Closed)))
}
