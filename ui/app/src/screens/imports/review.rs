//! Keep what the source actually reported apart from settings it might have.
use super::*;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Topic {
    Library(App),
    Quality(App),
    Profile(App, usize),
    Sites,
    Downloader,
    Tracking,
    Missing(App),
}

fn source(topic: Topic) -> &'static str {
    match topic {
        Topic::Library(a) | Topic::Missing(a) | Topic::Quality(a) | Topic::Profile(a, _) => a.name(),
        Topic::Sites => "Prowlarr",
        Topic::Downloader | Topic::Tracking => "the source apps",
    }
}

pub(super) fn card(l: &Theme, title: &str, count: Option<usize>, action: Option<El>) -> El {
    let head = row()
        .w_full()
        .items_center()
        .gap(8.)
        .child(row().items_center().gap(8.).grow(1.).shrink().child(l.heading(title).shrink()).child_if(
            count.map(|n| row().radius(12.).fill(l.c.ink.alpha(0.08)).px(7.).py(2.).child(l.small_strong(words::thousands(n as i64)))),
        ))
        .child_if(action);
    col().w_full().px(15.).pt(12.).pb(9.).radius(14.).fill(l.c.raised).border(1., l.c.line).child(head)
}

pub(super) fn item(l: &Theme, included: bool, name: &str, detail: &str) -> El {
    let icon = if included { sign(&icons::CHECK, 18., l.c.ink) } else { sign(&icons::EXCLUDED, 18., l.c.soft) };
    row()
        .w_full()
        .py(if included { 5. } else { 4. })
        .gap(9.)
        .items_center()
        .child(icon)
        .child(l.strong(name).grow(1.).shrink())
        .child_if((!detail.is_empty()).then(|| l.small(detail).shrink()))
}

pub(super) fn other(s: &Imports, l: &Theme, topic: Topic, settings: &[&str]) -> El {
    let open = s.expanded == Some(topic);
    let label = format!("Other settings left in {}", source(topic));
    let more = row()
        .key(format!("other-{topic:?}"))
        .role("button")
        .expanded(open)
        .label(label.clone())
        .w_full()
        .gap(8.)
        .py(10.)
        .items_center()
        .radius(8.)
        .hover_fill(l.c.line.alpha(0.6))
        .focusable(true)
        .press_on_return()
        .on_press(move |m: &mut Model| m.setup.imports.expanded = (!open).then_some(topic))
        .child(l.small(label).grow(1.).shrink())
        .child(sign(&icons::ONWARD, 16., l.c.soft).icon_rotation(if open { std::f32::consts::FRAC_PI_2 } else { 0. }));
    let mut body = col().w_full().child(more);
    if open {
        body = body.child(l.small_strong("Excluded if configured"));
        for setting in settings {
            body = body.child(item(l, false, setting, ""));
        }
    }
    body
}

/// Show a short list first, even when an entire library belongs to one folder.
fn names(s: &Imports, l: &Theme, topic: Topic, group: usize, entries: Vec<(&str, &str)>) -> El {
    let mut list = col().w_full();
    let total = entries.len();
    let expanded = s.list.as_ref().filter(|&&(t, g, _)| t == topic && g == group);
    let page = expanded.map_or(0, |&(_, _, p)| p.min(total.saturating_sub(1) / PAGE));
    let start = page * PAGE;
    let limit = if expanded.is_some() { PAGE } else { 6 };
    if expanded.is_some() && total > PAGE {
        list = list.child(l.small(format!("{}–{} of {}", start + 1, (start + PAGE).min(total), words::thousands(total as i64))));
    }
    for (i, (name, detail)) in entries.into_iter().skip(start).take(limit).enumerate() {
        if i > 0 && group == 0 {
            list = list.child(hair(l));
        }
        list = list.child(if matches!(topic, Topic::Missing(_)) {
            row().w_full().py(5.).gap(9.).items_center().child(l.strong(name).grow(1.).shrink()).child(l.small(detail).shrink())
        } else {
            item(l, group == 0, name, detail)
        });
    }
    if total > 6 {
        let control = |label: &str, target: Option<usize>| {
            Button::new(format!("list-{topic:?}-{group}-{label}"), label, Loud::Plain)
                .small()
                .go(l, move |m: &mut Model| m.setup.imports.list = target.map(|n| (topic, group, n)))
        };
        if expanded.is_none() {
            list = list.child(row().child(control(&format!("View all {}", words::thousands(total as i64)), Some(0))));
        } else {
            let mut nav = row().items_center().child(control("Show fewer", None));
            if page > 0 {
                nav = nav.child(control("Previous", Some(page - 1)));
            }
            if start + PAGE < total {
                nav = nav.child(control("Next", Some(page + 1)));
            }
            list = list.child(nav);
        }
    }
    list
}

#[derive(Default)]
pub(super) struct Skipped<'a> {
    groups: Vec<(String, Vec<(&'a str, &'a str)>)>,
}

impl<'a> Skipped<'a> {
    pub(super) fn add(&mut self, reason: impl Into<String>, entries: Vec<(&'a str, &'a str)>) {
        if !entries.is_empty() {
            self.groups.push((reason.into(), entries));
        }
    }

    pub(super) fn add_preview(&mut self, b: &'a Book, kind: &str, app: App) {
        for group in b.preview.omissions.iter().filter(|g| g.kind == kind) {
            let reason = if group.names.len() == 1 && group.reason == "Arrtery can’t search these sites directly" {
                "Arrtery can’t search this site directly".to_owned()
            } else if kind == "downloader" || group.reason == "Disabled" {
                format!("{} in {}", group.reason, app.name())
            } else {
                group.reason.clone()
            };
            self.add(reason, group.names.iter().map(|name| (name.as_str(), "")).collect());
        }
    }

    pub(super) fn count(&self) -> usize {
        self.groups.iter().map(|(_, entries)| entries.len()).sum()
    }

    pub(super) fn show(self, s: &Imports, l: &Theme, topic: Topic, count: bool) -> Option<El> {
        if self.groups.is_empty() {
            return None;
        }
        let heading = if topic == Topic::Tracking { "Tracking off" } else { "Not importing" };
        let mut card = card(l, heading, count.then(|| self.count()), None);
        for (i, (reason, entries)) in self.groups.into_iter().enumerate() {
            if i > 0 {
                card = card.child(hair(l));
            }
            if !reason.is_empty() {
                card = card.child(l.small(reason).pt(8.).pb(2.));
            }
            card = card.child(names(s, l, topic, i + 1, entries));
        }
        Some(card)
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

pub(super) fn library(s: &Imports, l: &Theme, app: App, b: &Book) -> El {
    let topic = Topic::Library(app);
    let tracked = b.titles().filter(|t| b.tracked(t)).count();
    let count = b.titles().count();
    let summary = if b.tracking {
        format!("{} · {} untracked", b.tracking_count(), words::thousands((count - tracked) as i64))
    } else {
        "Title names and IDs · Tracking off".into()
    };
    let included = b
        .titles()
        .map(|t| {
            let detail = if !b.tracking {
                ""
            } else if b.tracked(t) {
                "Tracked"
            } else {
                "Untracked"
            };
            (t.name.as_str(), detail)
        })
        .collect();
    let mut files = b.on_file(app);
    if app == App::Radarr {
        let absent = b.titles().filter(|t| t.present == 0).count();
        if absent > 0 {
            files.push_str(&format!(" · {} without a file", words::thousands(absent as i64)));
        }
    }
    let mut yes =
        card(l, "Importing", Some(count), None).child(l.small(summary)).child(l.small(files).pb(3.)).child(names(s, l, topic, 0, included));
    if b.tracking && app == App::Sonarr {
        yes = yes.child(l.small("Includes season and episode choices").pt(3.));
    }
    let tagged = b.titles().filter(|t| t.tagged).count();
    if tagged > 0 {
        let label = format!("Tags on {}", words::count(tagged as i64, app.noun()));
        yes = yes.child(item(l, true, &label, "")).child(l.small("For filtering the library only. Tag rules stay in the source app."));
    }
    let mut no = Skipped::default();
    let outside: Vec<_> = b.preview.titles.iter().filter(|t| t.root != b.root).map(|t| (t.name.as_str(), "")).collect();
    no.add(format!("{} in other folders", words::count(outside.len() as i64, app.noun())), outside);
    no.add_preview(b, "title", app);
    let skipped = b.titles().filter(|t| t.skipped_tags).count();
    let mut settings = Vec::new();
    let tags = format!("Unavailable tags on {}", words::count(skipped as i64, app.noun()));
    if skipped > 0 {
        settings.push((tags.as_str(), ""));
    }
    if !b.tracking {
        settings.push(("Tracking choices", ""));
    }
    no.add("Settings", settings);
    col().w_full().gap(10.).child(yes).child_if(no.show(s, l, topic, skipped == 0 && b.tracking)).child(other(
        s,
        l,
        topic,
        &[
            "File naming and deletion rules",
            "Import lists, blocklists and search sites",
            "Notifications, scripts and accounts",
            "History, subtitles and media server settings",
        ],
    ))
}

pub(super) fn resolutions(allowed: &[String], preferred: &str) -> String {
    if allowed.len() == 1 { format!("{preferred} only") } else { format!("{} · prefer {preferred}", allowed.join(", ")) }
}

pub(super) fn quality(s: &Imports, l: &Theme, app: App, b: &Book) -> El {
    let topic = Topic::Quality(app);
    let held = b.held_count();
    let mut matched = BTreeMap::new();
    let mut skipped = BTreeMap::new();
    for t in b.titles() {
        let profile = (profile_name(t), t.profile_id, &t.allowed, &t.resolution);
        if b.quality && !t.allowed.is_empty() {
            *matched.entry(profile).or_insert(0) += 1;
        }
        if !b.quality || !t.warnings.is_empty() {
            let reason = if b.quality { t.warnings.as_slice() } else { &[] };
            skipped.entry(reason).or_insert_with(BTreeMap::new).entry(profile).or_insert_with(Vec::new).push(t.id);
        }
    }
    let mut yes = card(l, "Importing", Some(matched.len()), None);
    let note = if !b.quality {
        "Library defaults apply"
    } else if matched.is_empty() {
        "No matching resolutions"
    } else {
        "Allowed and preferred resolutions"
    };
    yes = yes.child(l.small(note).pb(3.));
    for (i, ((name, _, allowed, resolution), n)) in matched.into_iter().enumerate() {
        if i > 0 {
            yes = yes.child(hair(l));
        }
        yes = yes.child(item(l, true, name, &words::count(n, app.noun()))).child(l.small(resolutions(allowed, resolution)).pl(27.).pb(5.));
    }
    let mut body = col().w_full().gap(10.);
    if b.quality && b.scored() {
        body = body.child(notice(
            l,
            &format!("scores-{app:?}"),
            Some("Custom format scores aren’t supported"),
            "Scores won’t block or rank releases. “Use resolution only” ignores all unmatched rules for that group.",
        ));
    }
    body = body.child(yes);
    if !skipped.is_empty() {
        let mut no = card(l, "Not importing", None, None);
        let mut i = 0;
        for (reason, profiles) in skipped {
            if i > 0 {
                no = no.child(hair(l));
            }
            if b.quality {
                for warning in reason {
                    no = no.child(item(l, false, warning, ""));
                }
            } else {
                no = no.child(l.small(format!("{} preferences turned off", app.name())).pt(8.));
            }
            for ((name, id, allowed, _), ids) in profiles {
                let label = format!("{name} · {}", words::count(ids.len() as i64, app.noun()));
                i += 1;
                if !b.quality {
                    no = no.child(item(l, false, &label, ""));
                    continue;
                }
                no = no.child(l.small_strong(label).pl(27.).py(4.));
                if let Some(profile) = b.preview.profiles.iter().find(|p| p.id == id && !p.details.is_empty()) {
                    let topic = Topic::Profile(app, i);
                    let open = s.expanded == Some(topic);
                    let more = profile.details.len() > 4;
                    if more {
                        let label = if open { "Hide rules".to_owned() } else { format!("Show {} unmatched rules", profile.details.len()) };
                        no = no.child(row().child(Button::new(format!("details-{app:?}-{i}"), label, Loud::Soft).small().go(
                            l,
                            move |m: &mut Model| {
                                m.setup.imports.expanded = (!open).then_some(topic);
                            },
                        )));
                    }
                    if !more || open {
                        let mut details = col().w_full().pl(27.).gap(3.).pb(6.).child(l.small_strong("Unmatched rules"));
                        for detail in &profile.details {
                            details = details.child(l.small(detail));
                        }
                        no = no.child(details);
                    }
                }
                if allowed.is_empty() {
                    no = no.child(l.small("Downloads stay paused until you choose a quality for this title.").pb(6.));
                    continue;
                }
                let relaxed = ids.iter().all(|id| b.relaxed.contains(id));
                if s.screen == Screen::Review {
                    if relaxed {
                        no = no.child(l.small("Using resolution only").pl(27.).pb(6.));
                    }
                } else {
                    no = no.child(switch(
                        l,
                        &format!("relax-{i}"),
                        "Use resolution only",
                        if relaxed { "These rules won’t apply." } else { "Turn on to ignore these rules and allow downloads." },
                        relaxed,
                        move |m| {
                            if let Some(b) = m.setup.imports.books.get_mut(&app) {
                                b.holds_reviewed = false;
                                for id in &ids {
                                    if relaxed {
                                        b.relaxed.remove(id);
                                    } else {
                                        b.relaxed.insert(*id);
                                    }
                                }
                                m.setup.imports.remember();
                            }
                        },
                    ));
                }
            }
        }
        if held > 0 {
            no = no.child(notice(
                l,
                &format!("paused-{app:?}"),
                Some(&format!("Downloads paused for {}", words::count(held as i64, app.noun()))),
                "Dry run skips download decisions for these titles.",
            ));
        } else if !b.quality && b.titles().any(|t| !t.warnings.is_empty()) {
            no = no.child(notice(
                l,
                &format!("defaults-{app:?}"),
                None,
                "Downloads won’t pause for these rules when you use library defaults.",
            ));
        }
        body = body.child(no);
    }
    body.child(other(
        s,
        l,
        topic,
        &[
            "Size limits and automatic upgrades",
            "Source rankings, editions and release filters",
            "Custom scores, language rules and upgrade cutoffs",
            "Delay profiles",
        ],
    ))
}

pub(super) fn tracking(s: &Imports, l: &Theme) -> El {
    let mut yes = card(l, "Importing", None, None);
    let mut backlog = Vec::new();
    let mut no = Skipped::default();
    for (&app, b) in &s.books {
        if !b.accepted || !b.tracking {
            continue;
        }
        let tracked: Vec<_> = b.titles().filter(|t| b.tracked(t)).collect();
        let kind = if app == App::Sonarr { "episode" } else { "film" };
        let coming = tracked.iter().map(|t| t.upcoming).sum::<u64>();
        if tracked.is_empty() {
            yes = yes.child(l.small(format!("No tracked {}s in {}", app.noun(), app.name())));
        } else if b.upcoming {
            let label = if coming == 0 { format!("Upcoming {kind}s on") } else { words::count(coming as i64, &format!("upcoming {kind}")) };
            yes = yes.child(item(l, true, &label, app.name()));
        } else {
            yes = yes.child(item(l, true, &format!("Tracking choices for {}", words::count(tracked.len() as i64, app.noun())), app.name()));
            no.add(format!("Upcoming {kind}s off"), tracked.iter().map(|t| (t.name.as_str(), app.name())).collect());
        }
        no.add(
            format!("Tracking turned off for {}s", app.noun()),
            b.titles().filter(|t| t.monitored && b.paused.contains(&t.id)).map(|t| (t.name.as_str(), app.name())).collect(),
        );
        if app == App::Sonarr {
            let future =
                tracked.iter().filter(|t| b.upcoming && t.future && !t.seasons.is_empty() && !b.stop_future.contains(&t.id)).count();
            let exceptions = tracked.iter().flat_map(|t| &t.seasons).map(|season| season.exceptions).sum::<u64>();
            if b.upcoming {
                no.add(
                    "New seasons turned off",
                    tracked
                        .iter()
                        .filter(|t| t.future && !t.seasons.is_empty() && b.stop_future.contains(&t.id))
                        .map(|t| (t.name.as_str(), app.name()))
                        .collect(),
                );
            }
            if future > 0 {
                yes = yes.child(item(l, true, &format!("New seasons for {}", words::count(future as i64, "show")), ""));
            }
            if exceptions > 0 {
                yes = yes.child(item(l, true, &words::count(exceptions as i64, "episode exception"), ""));
            }
        }
        let picked = b.picked();
        if picked > 0 {
            yes = yes.child(item(l, true, &format!("{} selected", words::count(picked as i64, &format!("missing {kind}"))), app.name()));
        }
        let off: Vec<_> = tracked.iter().filter(|t| t.missing > 0 && !b.missing.contains(&t.id)).collect();
        if !off.is_empty() {
            let count: u64 = off.iter().map(|t| t.missing).sum();
            let total = words::count(count as i64, &format!("missing {kind}"));
            let label = if app == App::Sonarr { format!("{total} across {}", words::count(off.len() as i64, "show")) } else { total };
            let details: Vec<_> = off.iter().map(|t| words::count(t.missing as i64, "episode")).collect();
            let rows = off.iter().zip(&details).map(|(t, n)| (t.name.as_str(), if app == App::Sonarr { n.as_str() } else { "" })).collect();
            let why = match (app, off.len()) {
                (App::Sonarr, 1) => "The show is included. Arrtery won’t request the missing episodes.",
                (App::Sonarr, _) => "The shows are included. Arrtery won’t request these missing episodes.",
                (_, 1) => "The film is included. Arrtery won’t request its missing file.",
                _ => "The films are included. Arrtery won’t request their missing files.",
            };
            backlog.push(card(l, "Requests off", None, None).child(l.small(label).pt(6.)).child(l.small(why).py(6.)).child(names(
                s,
                l,
                Topic::Missing(app),
                0,
                rows,
            )));
        }
        let unknown = tracked.iter().map(|t| t.unknown).sum::<u64>();
        no.add(
            format!("{} without a date", words::count(unknown as i64, "release")),
            tracked.iter().filter(|t| t.unknown > 0).map(|t| (t.name.as_str(), app.name())).collect(),
        );
    }
    let mut body = col().w_full().gap(10.).child(yes);
    for card in backlog {
        body = body.child(card);
    }
    body.child_if(no.show(s, l, Topic::Tracking, false)).child(other(
        s,
        l,
        Topic::Tracking,
        &["List subscriptions and collection monitoring", "Automatic searches for missing releases", "Later changes in the source apps"],
    ))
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
            .child(library(s, l, app, b))
            .child(hair(l))
            .child(l.strong(format!("{} quality", app.name())))
            .child(quality(s, l, app, b))
            .child(hair(l));
    }
    for (sites, label) in [(true, "Direct search sites"), (false, "Downloader")] {
        if s.books.iter().any(|(app, b)| (*app == App::Prowlarr) == sites && b.links.iter().any(|l| l.confirmed.is_some())) {
            body = body.child(l.strong(label)).child(connections::review(s, l, sites)).child(hair(l));
        }
    }
    if s.tracked() {
        body = body.child(l.strong("Tracking")).child(tracking(s, l)).child(hair(l));
    }
    body = body.child(l.soft("Existing local choices take priority. Files stay in place. No changes are sent to the other apps."));
    panel("Import details", body, action(l, "Back to review", false, false, |m| set_screen(m, Screen::Closed)))
}
