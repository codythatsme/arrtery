//! The active question stays in the same place. Long answers scroll inside the card so the actions stay reachable.

use super::super::settings::dry_run;
use super::steps::Stop;
use super::{Model, Page, Screen, Step, form, page, role_of};
use crate::api::types::Kind;
use crate::form::Maybe;
use crate::theme::parts::{hair, notice, sign};
use crate::theme::{Theme, icons, motion, type_};
use rune::{Color, El, ScrollSpec, TextStyle, Transition, col, el, row, text};

const WIDTH: f32 = 486.;
const HEAD: f32 = 62.;

pub fn view(m: &Model, l: &Theme) -> El {
    let step = m.setup.at.unwrap_or(Step::Owner);
    let width = (l.width - if l.width < 360. { 20. } else { 28. }).min(WIDTH);
    let height = l.height - l.safe[0] - l.safe[2];
    let room = height - HEAD - 1.;
    let top = if l.wide { (room * 0.125).clamp(16., 108.) } else { 68. };
    let mut whole = col().w_full().h_full().role("main").pt(l.safe[0]).items_center().child(header(m, l)).child(hair(l));
    if l.wide {
        let side = ((l.width - width) / 2. - 160.).clamp(12., 48.);
        whole = whole.child(
            col()
                .key("index")
                .w(158.)
                .max_h((room - top - 8.).max(60.))
                .absolute((l.width + width) / 2. + side, l.safe[0] + HEAD + top + 6.)
                .scroll(ScrollSpec::default())
                .child(index(m, l)),
        );
        whole = whole.child(previous(m, l, width, top));
    } else {
        whole = whole.child(progress(m, l, width, top));
    }

    let available = (room - top - 16.).max(108.);
    // Back can reverse the direction after the outgoing card was drawn.
    let shift = if m.draft.back { -available } else { available };
    let slide = |d| Transition::offset(0., d).combined(Transition::opacity());
    let next = card(m, l, page(m, l, step), width, available).transition(slide(shift));
    whole = whole.child(
        col()
            .key("cards")
            .w_full()
            .h(available + 28.)
            .mt(-12.)
            .pt(12.)
            .items_center()
            .clip_rounded(0.)
            .child_exit(slide(-shift))
            .child(next),
    );
    if m.setup.show_steps && !l.wide {
        whole = whole.child(sheet(m, l, height));
    }
    whole
}

fn header(m: &Model, l: &Theme) -> El {
    let mut head = row()
        .key("setup-header")
        .w_full()
        .h(HEAD)
        .px(if l.wide { 34. } else { 18. })
        .items_center()
        .gap(6.)
        .child(sign(&icons::MARK, 27., l.c.pulse))
        .child(text("arrtery").font(TextStyle::new(23., 700.).lh(28.).tracking(-1.)).color(l.c.ink))
        .child(el().w(1.).h(18.).mx(8.).fill(l.c.line))
        .child(l.soft("Setup"))
        .child(el().grow(1.));
    if m.dry_run_on() && !matches!(m.setup.at, None | Some(Step::Folders | Step::Done)) {
        head = head.child(sign(&icons::EYE, 16., l.c.soft)).child(l.small("Dry run"));
    }
    if l.wide && m.setup.place() < m.setup.count() {
        head = head.child(l.small(m.setup.progress()).ml(14.));
    }
    head
}

pub(super) fn summary(m: &Model, stop: Stop) -> String {
    match stop {
        Stop::Page(Step::Owner) => "Created".into(),
        Stop::Page(Step::Folders) => {
            let n = [Kind::Film, Kind::Show].into_iter().filter(|k| m.folder(*k).is_some()).count();
            crate::words::count(n as i64, "folder")
        }
        Stop::Page(Step::Quality) => m
            .chosen_quality()
            .map(|(a, b)| {
                let films = crate::words::resolution(b.resolution);
                if a.resolution == b.resolution {
                    films.to_owned()
                } else {
                    format!("{films} · {}", crate::words::resolution(a.resolution))
                }
            })
            .unwrap_or_default(),
        Stop::Page(Step::Subtitles) => crate::words::count(m.chosen_languages().len() as i64, "language"),
        Stop::Page(step) => {
            role_of(step).and_then(|r| super::imports::staged(m, r).or_else(|| m.connected(r).map(|c| c.name.clone()))).unwrap_or_default()
        }
        Stop::Tracking => String::new(),
    }
}

fn previous(m: &Model, l: &Theme, width: f32, top: f32) -> El {
    let space = col().w(width).h(top).pt((top - 68.).max(0.));
    let Some(before) = m.setup.place().checked_sub(1).and_then(|i| m.setup.stops().nth(i)) else { return space };
    if top < 62. {
        return space;
    }
    let bad = m.setup_problem(before);
    let value = summary(m, before);
    let mut hint = row()
        .w_full()
        .h(44.)
        .px(19.)
        .items_center()
        .gap(9.)
        .radius(14.)
        .fill(l.c.raised)
        .border(1., l.c.line)
        .layer_opacity(0.48)
        .child(sign(if bad { &icons::NOTICE } else { &icons::CHECK }, 16., if bad { l.c.amber } else { l.c.soft }))
        .child(l.small(before.name()).nowrap())
        .child(el().grow(1.))
        .child(text(value.clone()).font(type_::SMALL).color(l.c.soft).truncate().shrink());
    if m.setup_can_visit(before) {
        hint = hint
            .role("button")
            .label(format!("Return to {} {value}", before.name()))
            .focusable(true)
            .press_on_return()
            .hover_fill(l.c.line)
            .on_press(move |m: &mut Model| m.setup_visit(before));
    } else {
        hint = hint.a11y_hidden();
    }
    space.child(hint)
}

fn progress(m: &Model, l: &Theme, width: f32, top: f32) -> El {
    let pos = m.setup.place();
    let count = m.setup.count();
    let mut bars = row().w_full().gap(4.).a11y_hidden();
    let mut errors = 0;
    for (i, stop) in m.setup.stops().enumerate() {
        let bad = m.setup_problem(stop);
        errors += usize::from(bad);
        if i < count {
            let ink = if bad {
                l.c.amber
            } else if i == pos {
                l.c.pulse
            } else if m.setup_completed(stop) {
                l.c.ink
            } else {
                l.c.line
            };
            bars = bars.child(el().key(stop.name()).grow(1.).h(4.).radius(2.).fill(ink).motion(motion::MOVE));
        }
    }
    let stage = if pos == count { "Review".to_owned() } else { format!("Step {}", m.setup.progress()) };
    let words = if errors > 0 { crate::words::count(errors as i64, "error") } else { "All steps".into() };
    let ink = if errors > 0 { l.c.amber } else { l.c.soft };
    col()
        .key("steps")
        .w(width)
        .h(top)
        .px(5.)
        .gap(9.)
        .justify_center()
        .role("button")
        .label(format!("{stage}, {words}"))
        .focusable(true)
        .press_on_return()
        .on_press(|m: &mut Model| m.setup.show_steps = true)
        .child(
            row()
                .w_full()
                .gap(6.)
                .items_center()
                .child(l.small(stage))
                .child(el().grow(1.))
                .child_if((errors > 0).then(|| sign(&icons::NOTICE, 16., ink)))
                .child(text(words).color(ink).font(type_::SMALL_STRONG))
                .child(sign(&icons::EXPAND, 16., ink)),
        )
        .child(bars)
}

fn index(m: &Model, l: &Theme) -> El {
    let mut list = col().w_full().role("navigation").label("Setup steps");
    for stop in m.setup.stops() {
        let here = m.setup.current() == stop;
        let past = !here && m.setup_completed(stop);
        let bad = m.setup_problem(stop);
        let ink = if bad {
            l.c.amber
        } else if here {
            l.c.ink
        } else {
            l.c.soft
        };
        let dot = if bad {
            sign(&icons::NOTICE, 18., ink)
        } else if here {
            el().size(16., 16.).radius(8.).fill(l.c.pulse.alpha(0.14)).center().child(el().size(8., 8.).radius(4.).fill(l.c.pulse))
        } else if past {
            sign(&icons::CHECK, 16., ink)
        } else {
            el().size(8., 8.).radius(4.).border(1., l.c.edge)
        };
        let name = stop.name();
        let value = (!l.wide && past && !bad).then(|| summary(m, stop)).filter(|s| !s.is_empty());
        let label = if bad {
            format!("{name}, needs attention")
        } else if here {
            format!("{name}, current step")
        } else if let Some(v) = &value {
            format!("{name}, {v}")
        } else {
            name.to_owned()
        };
        let mut item = row()
            .key(name)
            .w_full()
            .h(if l.wide { 36. } else { 48. })
            .gap(10.)
            .px(6.)
            .items_center()
            .radius(8.)
            .role("button")
            .label(label)
            .child(el().size(18., 18.).center().a11y_hidden().child(dot))
            .child(text(name).color(ink).font(if here || bad { type_::SMALL_STRONG } else { type_::SMALL }));
        if let Some(value) = value {
            item = item.child(el().grow(1.)).child(text(value).font(type_::SMALL).color(l.c.soft).truncate().shrink());
        }
        if m.setup_can_visit(stop) {
            item =
                item.focusable(true).press_on_return().hover_fill(l.c.line.alpha(0.65)).on_press(move |m: &mut Model| m.setup_visit(stop));
        } else {
            item = item.disabled(true);
        }
        if stop == Stop::Page(Step::Done) {
            list = list.child(hair(l).my(8.));
        }
        list = list.child(item.motion(motion::MOVE));
    }
    list
}

fn sheet(m: &Model, l: &Theme, height: f32) -> El {
    let close = |m: &mut Model| m.setup.show_steps = false;
    let title = row().w_full().items_center().child(l.heading("Setup steps")).child(el().grow(1.)).child(
        row()
            .key("close")
            .size(40., 40.)
            .center()
            .radius(20.)
            .fill(l.c.bg)
            .child(sign(&icons::CLOSE, 18., l.c.soft))
            .role("button")
            .label("Close")
            .focusable(true)
            .press_on_return()
            .on_press(close),
    );
    let panel = col()
        .w_full()
        .max_w(500.)
        .max_h(height - 8.)
        .fill(l.c.raised)
        .radius(22.)
        .px(18.)
        .pt(10.)
        .pb(16. + l.safe[2])
        .items_center()
        .gap(10.)
        .child(el().size(40., 4.).radius(2.).fill(l.c.line))
        .child(title)
        .child(col().w_full().shrink().min_h(0.).scroll(ScrollSpec::default()).child(index(m, l)))
        .role("dialog")
        .label("Setup steps")
        .modal(true, close)
        .transition(Transition::offset(0., 240.).combined(Transition::opacity()))
        .motion(motion::MOVE);
    col()
        .key("step-menu")
        .absolute(0., 0.)
        .size(l.width, l.height)
        .raise()
        .items_center()
        .justify_end()
        .fill(Color::BLACK.alpha(0.32))
        .child(panel)
}

fn card(m: &Model, l: &Theme, mut page: Page, width: f32, available: f32) -> El {
    let step = m.setup.at.unwrap_or(Step::Owner);
    let root = step == Step::Folders && m.setup.imports.screen == Screen::Closed && m.draft.picking.is_none() && !m.setup.naming;
    let back = step != Step::Owner && !root && !m.setup.imports.applied;
    let pad = if l.wide {
        24.
    } else if l.width < 360. {
        14.
    } else {
        18.
    };
    let mut title =
        col().w_full().gap(6.).child(l.voice(page.ask).font(TextStyle::new(if l.wide { 28. } else { 26. }, 650.).lh(32.).tracking(-0.8)));
    if !page.why.is_empty() {
        title = title.child(l.small(page.why));
    }
    let review = matches!(
        m.setup.imports.screen,
        Screen::Library(_) | Screen::Rules(_) | Screen::Sites | Screen::Downloader | Screen::Tracking | Screen::Review
    );
    let mut inside = col()
        .w_full()
        .px(pad)
        .pt(if review { 16. } else { pad })
        .pb(pad)
        .gap(if review { 12. } else { 18. })
        .child(title.key("question"))
        .child(page.body.key("fields"));
    if page.main.is_none() {
        page.main = page.skip.take();
    }
    if let Some(other) = page.skip {
        inside = inside.child(other.key("secondary"));
    }
    if let Some(why) = m.draft.wrong.as_ref().filter(|w| w.field().is_none()) {
        inside = inside.child(notice(l, "wrong", None, &why.said()));
    }
    if let Some(form) = m.form.as_ref().filter(|f| f.done.is_none()) {
        inside = inside.child_if(form::trouble(l, form));
    }
    let has_foot = back || page.main.is_some();
    let mut foot = row().key("actions").w_full().h(68.).px(if width < 340. { 8. } else { 13. }).items_center().gap(6.);
    if back {
        let mut button = row().key("back").h(44.).px(8.).radius(10.).items_center().gap(5.).role("button").label("Back").child(sign(
            &icons::BACK,
            18.,
            l.c.soft,
        ));
        if width >= 350. && m.draft.picking.is_none() {
            button = button.child(l.small("Back"));
        }
        if m.draft.busy || m.form.as_ref().is_some_and(|f| f.busy) {
            button = button.disabled(true)
        } else {
            button = button.focusable(true).press_on_return().hover_fill(l.c.line).on_press(|m: &mut Model| m.setup_back());
        }
        foot = foot.child(button);
    } else if root {
        foot = foot.child(if m.setup.imports.any() {
            row().items_center().gap(6.).child(sign(&icons::EYE, 16., l.c.soft)).child(l.small("Dry run on"))
        } else {
            dry_run::first(m, l)
        });
    }
    foot = foot.child(el().grow(1.)).child_if(page.main.map(|b| b.w_fit().shrink().min_w(0.)));
    let body = col()
        .key("answer")
        .w_full()
        .max_h((available - if has_foot { 69. } else { 0. }).max(60.))
        .scroll(ScrollSpec::default())
        .scroll_edge_fade(12.)
        .radius(15.)
        .fill(l.c.raised)
        .child(inside);
    col()
        .key(page.key)
        .w(width)
        .radius(16.)
        .fill(l.c.raised.mix(l.c.bg, 0.45))
        .border(1., l.c.line)
        .shadow(4., 14., Color::BLACK.alpha(if l.dark { 0.17 } else { 0.045 }))
        .child(body)
        .child_if(has_foot.then(|| hair(l)))
        .child_if(has_foot.then_some(foot))
        .motion(motion::MOVE)
}

pub(super) fn folder_mode(m: &Model, l: &Theme) -> El {
    let mut modes = row().w_full().gap(3.).px(4.).py(4.).fill(l.c.bg).radius(11.).role("radiogroup").label("Library source").focus_group();
    for (importing, label, icon) in [(false, "Choose folders", &icons::FOLDER), (true, "Import", &icons::FETCH)] {
        let on = m.setup.importing == importing;
        let ink = if on { l.c.ink } else { l.c.soft };
        let mut tab = row()
            .key(label)
            .role("radio")
            .label(label)
            .checked(on)
            .focus_selected(on)
            .h(38.)
            .grow(1.)
            .flex_basis(0.)
            .radius(8.)
            .gap(6.)
            .center()
            .focusable(true)
            .press_on_return()
            .on_press(move |m: &mut Model| m.setup.importing = importing)
            .child_if((l.width >= 380.).then(|| sign(icon, 16., ink)))
            .child(text(label).font(type_::SMALL_STRONG).color(ink));
        if on {
            tab = tab.fill(l.c.raised).shadow(1., 4., Color::BLACK.alpha(0.12));
        }
        modes = modes.child(tab.motion(motion::TOUCH));
    }
    modes
}

pub(in super::super) fn either(l: &Theme) -> El {
    let line = || el().grow(1.).h(1.).fill(l.c.line);
    row().w_full().gap(12.).items_center().child(line()).child(l.small("or")).child(line())
}

fn option(l: &Theme, art: El, detail: El, action: Option<&str>) -> El {
    row()
        .w_full()
        .min_h(68.)
        .px(12.)
        .py(10.)
        .gap(10.)
        .items_center()
        .radius(12.)
        .border(1., l.c.line)
        .hover_fill(l.c.line.alpha(0.6))
        .role("button")
        .focusable(true)
        .press_on_return()
        .press_scale(0.98)
        .child(art)
        .child(detail)
        .child_if(action.filter(|_| l.wide).map(|a| l.small(a)))
        .child(sign(&icons::ONWARD, 16., l.c.soft))
}

pub(in super::super) fn choice(l: &Theme, glyph: &'static rune::Icon, title: &str, about: &str) -> El {
    let art = el().size(36., 36.).radius(10.).fill(l.c.bg).center().child(sign(glyph, 19., l.c.ink));
    let detail = col().grow(1.).shrink().min_w(0.).gap(2.).child(l.strong(title)).child_if((!about.is_empty()).then(|| l.small(about)));
    option(l, art, detail, None)
}

pub(in super::super) fn folder_row(
    l: &Theme,
    kind: Kind,
    detail: El,
    action: Option<&str>,
    label: String,
    go: impl Fn(&mut Model) + 'static,
) -> El {
    let art = if kind == Kind::Film { &icons::FILMS } else { &icons::SHOWS };
    option(l, rune::icon(art, if l.wide { 62. } else { 50. }).a11y_hidden(), detail, action).label(label).on_press(go)
}

/// Discovery, credentials and connection status share a heading and a stationary footer.
pub(in super::super) fn connection_page(id: &str, title: String, phase: &str, content: El, main: El) -> Page {
    let body = col()
        .w_full()
        .min_h(180.)
        .justify_center()
        .child(content.key(phase.to_owned()).transition(Transition::opacity()).motion(motion::TOUCH));
    Page { key: format!("connect-{id}"), ask: title, why: String::new(), body, main: Some(main), skip: None }
}
