//! The same connection lists serve the editable preview and the confirmed review.
use super::*;
use review::{Skipped, Topic, card, item, other};

fn choose(m: &mut Model, app: App, index: usize) {
    let s = &mut m.setup.imports;
    let Some(link) = s.books.get(&app).and_then(|b| b.links.get(index)) else { return };
    let on = !link.selected;
    if app != App::Prowlarr {
        for (&source, b) in &mut s.books {
            if source != App::Prowlarr {
                for link in &mut b.links {
                    link.selected = false;
                }
            }
        }
    }
    if let Some(b) = s.books.get_mut(&app) {
        b.links[index].selected = on;
    }
}

fn downloader_settings(x: &ImportLink, edit: &Link, confirmed: bool) -> String {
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
    if !x.category.is_empty() {
        settings.push("arrtery category");
    }
    settings.join(", ")
}

fn fields(l: &Theme, app: App, i: usize, x: &ImportLink, edit: &Link, editing: bool) -> El {
    let id = format!("link-{app:?}-{i}");
    let site = app == App::Prowlarr;
    let mut body = col().w_full().gap(10.).pb(8.);
    if !site && editing {
        body = body.child(
            Field::new(format!("host-{id}"), "Different address", &edit.address)
                .address()
                .help("Leave empty to use the address above. Changing it requires the password or API key again.")
                .build(l, move |m| m.setup.imports.books.get_mut(&app)?.links.get_mut(i).map(|x| &mut x.address), |_, _| {}, None),
        );
    }
    if edit.needs_key(x) {
        let label = if site {
            format!("{} API key", x.name)
        } else if x.part == "sabnzbd" {
            "API key".to_owned()
        } else {
            "Password".to_owned()
        };
        let field = Field::new(format!("secret-{id}"), label, &edit.key).secret(false);
        let field = if site {
            field.help("Prowlarr didn’t share this key. Copy it from your site account or turn this site off.")
        } else {
            field
        };
        body =
            body.child(field.build(l, move |m| m.setup.imports.books.get_mut(&app)?.links.get_mut(i).map(|x| &mut x.key), |_, _| {}, None));
    }
    if !site && editing {
        body = body.child(
            Field::new(format!("folder-{id}"), "Finished folder", &edit.folder)
                .help("Leave empty if the downloader uses the same paths.")
                .build(l, move |m| m.setup.imports.books.get_mut(&app)?.links.get_mut(i).map(|x| &mut x.folder), |_, _| {}, None),
        );
    }
    body
}

pub(super) fn review(s: &Imports, l: &Theme, sites: bool) -> El {
    let confirmed = s.screen == Screen::Review;
    let editing = !confirmed && s.edit_links;
    let topic = if sites { Topic::Sites } else { Topic::Downloader };
    let kind = if sites { "site" } else { "downloader" };
    let mut no = Skipped::default();
    let mut choices = Vec::new();
    let mut seen = BTreeMap::new();
    for (&app, b) in &s.books {
        if sites != (app == App::Prowlarr) {
            continue;
        }
        no.add_preview(b, kind, app);
        for (i, (x, edit)) in b.preview.links.iter().zip(&b.links).enumerate() {
            let on = if confirmed { edit.confirmed.is_some() } else { edit.selected };
            let choice = (app, i, x, edit, on);
            // A shared downloader may already have been selected through the other app.
            let index = *seen.entry((&x.part, &x.address, &x.user)).or_insert(choices.len());
            if index == choices.len() {
                choices.push(choice);
            } else if on {
                choices[index] = choice;
            }
        }
    }
    let total = choices.len() + no.count();
    let selected = choices.iter().filter(|(_, _, _, _, on)| *on).count();
    let change = (!confirmed && !choices.is_empty()).then(|| {
        let label = if editing { "Done" } else { "Edit selection" };
        Button::new("edit-links", label, Loud::Plain).small().go(l, move |m: &mut Model| m.setup.imports.edit_links = !editing)
    });
    let title = match (editing && !choices.is_empty(), sites) {
        (true, true) => "Choose sites",
        (true, false) => "Choose downloader",
        _ => "Importing",
    };
    let mut yes = card(l, title, Some(selected), change);
    if choices.is_empty() {
        yes = yes.child(l.soft("No compatible connections found."));
    } else if selected == 0 {
        yes = yes.child(l.small(if sites { "No sites selected" } else { "No downloader selected" }));
    } else if sites {
        yes = yes.child(l.small("Direct site addresses and API keys").pb(3.));
    }
    let mut off = Vec::new();
    let mut first = true;
    for (app, i, x, edit, on) in choices {
        let desc = match x.part.as_str() {
            "newznab" => "Usenet",
            "torznab" => "Torrents",
            _ => app.name(),
        };
        if !editing && !on {
            off.push((x.name.as_str(), desc));
            continue;
        }
        if !first {
            yes = yes.child(hair(l));
        }
        first = false;
        if editing {
            yes = yes.child(switch(l, &format!("link-{app:?}-{i}"), &x.name, &format!("{desc} · {}", x.address), on, move |m| {
                choose(m, app, i)
            }));
        } else if sites {
            yes = yes.child(item(l, true, &x.name, desc));
        } else {
            yes = yes.child(item(l, true, &format!("{} from {}", x.name, app.name()), ""));
        }
        if !on {
            continue;
        }
        if !sites {
            if !editing {
                let (address, folder) = if confirmed {
                    edit.confirmed.as_ref().map(|(a, _, f)| (a.as_str(), f.as_str())).unwrap_or_default()
                } else {
                    (edit.address.text.trim(), edit.folder.text.trim())
                };
                yes = yes.child(l.small(if address.is_empty() { &x.address } else { address }));
                if !folder.is_empty() {
                    yes = yes.child(l.small(format!("Finished folder · {folder}")));
                }
            }
            if !x.user.is_empty() {
                yes = yes.child(l.small(format!("Account · {}", x.user)));
            }
            yes = yes.child(l.small(downloader_settings(x, edit, confirmed)).py(5.));
        }
        if !confirmed && (edit.needs_key(x) || (!sites && editing)) {
            yes = yes.child(fields(l, app, i, x, edit, editing));
        }
    }
    no.add("Not selected", off);
    let settings: &[&str] = if sites {
        &["Prowlarr login and routing", "Cookies and proxy settings", "Site filters and limits", "App sync rules"]
    } else {
        &["Queue, history and original categories", "Remote path mappings", "Priorities and seeding limits", "Completed download handling"]
    };
    let mut body = col().w_full().gap(10.);
    if sites && !confirmed {
        body = body.child(l.soft(format!("{} from Prowlarr", words::count(total as i64, "site"))));
    }
    body.child(yes).child_if(no.show(s, l, topic, true)).child(other(s, l, topic, settings))
}

pub(super) fn page(m: &Model, l: &Theme, sites: bool) -> Page {
    let s = &m.setup.imports;
    let incomplete = s.books.iter().filter(|(app, _)| (**app == App::Prowlarr) == sites).any(|(_, b)| {
        b.preview.links.iter().zip(&b.links).any(|(x, edit)| edit.selected && edit.needs_key(x) && edit.key.text.trim().is_empty())
    });
    let mut body = review(s, l, sites);
    if !sites {
        body = body.child(l.soft("Existing downloads stay separate."));
    }
    if !s.books.iter().any(|(app, b)| (*app == App::Prowlarr) == sites && !b.links.is_empty()) {
        let title = if sites { "Search sites" } else { "Downloader" };
        return panel(
            title,
            body,
            action(l, "Set up manually", false, false, move |m| {
                if sites {
                    forget(m, App::Prowlarr);
                } else {
                    m.setup_back();
                }
            }),
        );
    }
    let n = s.selected(sites);
    let label = if sites { format!("Use {}", words::count(n as i64, "site")) } else { "Use downloader".to_string() };
    let mut p = panel(
        if sites { "Search sites" } else { "Downloader" },
        body,
        action(l, &label, incomplete || n == 0, m.draft.busy, move |m| {
            start_dry(m, move |m| {
                for (app, b) in &mut m.setup.imports.books {
                    if (*app == App::Prowlarr) == sites {
                        b.links_accepted = true;
                        for (source, item) in b.preview.links.iter().zip(&mut b.links) {
                            item.confirm(source);
                        }
                    }
                }
                set_screen(m, Screen::Closed);
                m.setup_onward();
            })
        }),
    );
    if sites {
        p.skip = Some(remove(l, App::Prowlarr));
    } else if staged(m, Role::Downloader).is_some() {
        p.skip = Some(Button::new("forget-client", "Remove downloader", Loud::Plain).go(l, |m: &mut Model| {
            for (a, b) in &mut m.setup.imports.books {
                if *a != App::Prowlarr {
                    for link in &mut b.links {
                        *link = Link::default();
                    }
                }
            }
            set_screen(m, Screen::Closed);
        }));
    }
    p
}
