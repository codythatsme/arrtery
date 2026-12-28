//! The handful of things every screen is made of.

use super::{Theme, icons, motion, type_};
use crate::api::types::TitleRef;
use crate::model::{Model, Route};
use crate::posters::{Posters, Shown};
use rune::{Autofill, Color, El, Icon, IntoPressHandler, LiveRegion, SurfaceFit, TextEdit, Tx, col, el, icon, oklch, row, text};
use rune_kit::TextInput;

/// A picture that repeats what the words beside it say.
pub fn sign(glyph: &'static Icon, size: f32, colour: Color) -> El {
    icon(glyph, size).color(colour).a11y_hidden()
}

pub fn hair(l: &Theme) -> El {
    el().w_full().h(1.0).fill(l.c.line).a11y_hidden()
}

/// What a question is about: a sign or picture and the words beside it, below a hairline. The answers bring one of their own.
pub fn subject(l: &Theme, art: El, lines: El) -> El {
    let line = row().w_full().gap(16.0).py(16.0).items_start().child(art).child(lines.grow(1.0).shrink());
    col().key("what").w_full().child(hair(l)).child(line)
}

/// How loud a button is. A screen has at most one `Main`.
#[derive(Clone, Copy, PartialEq)]
pub enum Loud {
    Main,
    Soft,
    Plain,
}

pub struct Button {
    key: String,
    words: String,
    glyph: Option<&'static Icon>,
    loud: Loud,
    off: bool,
    busy: bool,
    small: bool,
    full: bool,
    middle: bool,
    label: Option<String>,
}

impl Button {
    pub fn new(key: impl Into<String>, words: impl Into<String>, loud: Loud) -> Button {
        Button {
            key: key.into(),
            words: words.into(),
            glyph: None,
            loud,
            off: false,
            busy: false,
            small: false,
            full: false,
            middle: false,
            label: None,
        }
    }
    pub fn glyph(mut self, glyph: &'static Icon) -> Self {
        self.glyph = Some(glyph);
        self
    }
    pub fn off(mut self, off: bool) -> Self {
        self.off = off;
        self
    }
    /// Working on it: the words say so, and it cannot be pressed twice.
    pub fn busy(mut self, busy: bool) -> Self {
        self.busy = busy;
        self
    }
    pub fn small(mut self) -> Self {
        self.small = true;
        self
    }
    pub fn full(mut self, full: bool) -> Self {
        self.full = full;
        self
    }
    /// The words end in a path, whose last part matters most: what does not fit is left out in the middle.
    pub fn middle(mut self) -> Self {
        self.middle = true;
        self
    }
    /// What a screen reader says when the words alone would not be enough ("Yes" to what?).
    pub fn label(mut self, label: impl Into<String>) -> Self {
        self.label = Some(label.into());
        self
    }

    pub fn go<M>(self, l: &Theme, press: impl IntoPressHandler<M>) -> El {
        let advance = l.setup && self.loud == Loud::Main;
        let inactive = advance && self.off && !self.busy;
        let ink = match self.loud {
            Loud::Main if inactive => l.c.soft,
            Loud::Main if advance && !l.dark => l.c.raised,
            Loud::Main => l.c.bg,
            Loud::Soft | Loud::Plain => l.c.ink,
        };
        let height = if advance {
            44.0
        } else if self.small {
            40.0
        } else {
            52.0
        };
        let mut face = row()
            .key(self.key)
            .role("button")
            .label(self.label.unwrap_or_else(|| self.words.clone()))
            .h(height)
            .radius(if l.setup { 10.0 } else { height / 2.0 })
            .gap(8.0)
            .center();
        face = match self.loud {
            Loud::Main if inactive => face.fill(l.c.line).px(15.0),
            Loud::Main if advance => face.fill(l.c.pulse).hover_fill(l.c.pulse.mix(l.c.ink, 0.1)).px(15.0),
            Loud::Main => face.fill(l.c.ink).hover_fill(l.c.ink.mix(l.c.bg, 0.12)).px(if self.small { 18.0 } else { 26.0 }),
            Loud::Soft => face.border(1.0, l.c.edge).fill(l.c.raised.alpha(0.0)).hover_fill(l.c.line.alpha(0.6)).px(if self.small {
                17.0
            } else {
                25.0
            }),
            Loud::Plain => face.fill(l.c.raised.alpha(0.0)).hover_fill(l.c.line.alpha(0.6)).px(if self.small { 12.0 } else { 16.0 }),
        };
        if self.full {
            face = face.w_full();
        }
        if self.busy {
            face = face.busy(true).child(Dots.build(ink));
        } else if let Some(glyph) = self.glyph {
            face = face.child(sign(glyph, if self.small { 18.0 } else { 20.0 }, ink));
        }
        let font = if advance {
            rune::TextStyle::new(15., 610.).lh(20.)
        } else if self.small {
            type_::SMALL_STRONG
        } else {
            type_::STRONG
        };
        let words = text(self.words).font(font).color(ink);
        face = face.child(if self.middle { words.truncate_middle() } else { words.truncate() });
        if advance && !self.busy && self.glyph.is_none() && !self.middle {
            face = face.child(sign(&icons::NEXT, 17., ink));
        }
        if self.off || self.busy {
            return face.disabled(true).layer_opacity(if self.busy || inactive { 1.0 } else { 0.4 });
        }
        face.focusable(true).press_on_return().press_scale(0.97).motion(motion::TOUCH).on_press(press)
    }
}

/// Three dots that breathe in turn, for work with no known end.
struct Dots;
impl Dots {
    fn build(self, colour: Color) -> El {
        let dot =
            |i: u8| el().size(5.0, 5.0).radius(2.5).fill(colour).looping(rune::LoopSpec::opacity(1.1, f64::from(i) * 0.16, 0.25, 1.0));
        row().gap(4.0).items_center().a11y_hidden().child(dot(0)).child(dot(1)).child(dot(2))
    }
}

/// The same three dots by themselves, where something is still on its way. For a moment there is nothing, so that what
/// is quick stays still.
pub fn dots(colour: Color) -> El {
    Dots.build(colour)
}

/// Back, with its arrow on the margin and room for a thumb around it.
pub fn back<M>(l: &Theme, label: &str, press: impl IntoPressHandler<M>) -> El {
    row()
        .key("back")
        .role("button")
        .label(label)
        .size(48.0, 48.0)
        .items_center()
        .radius(12.0)
        .focusable(true)
        .press_on_return()
        .press_scale(0.94)
        .motion(motion::TOUCH)
        .on_press(press)
        .child(sign(&icons::BACK, 26.0, l.c.ink))
}

/// One of a few answers that exclude each other.
pub fn chip<M>(l: &Theme, key: impl Into<String>, words: impl Into<String>, on: bool, press: impl IntoPressHandler<M>) -> El {
    let words = words.into();
    let (fill, ink, edge) = if on && l.setup {
        (l.c.raised.mix(l.c.pulse, 0.07), l.c.pulse.mix(l.c.ink, 0.17), l.c.pulse)
    } else if on {
        (l.c.ink, l.c.bg, l.c.ink)
    } else {
        (l.c.raised.alpha(0.0), l.c.ink, l.c.edge)
    };
    let button = if l.setup { row().px(11.).radius(10.).grow(1.) } else { row().px(16.).radius(20.) };
    button
        .key(key.into())
        .role("radio")
        .label(words.clone())
        .checked(on)
        // Tab enters a group at the answer that is chosen, and not at the first one.
        .focus_selected(on)
        .h(40.0)
        .center()
        .fill(fill)
        .border(1.0, edge)
        .hover_fill(if on { fill } else { l.c.line.alpha(0.6) })
        .focusable(true)
        .press_on_return()
        .press_scale(0.97)
        .motion(motion::TOUCH)
        .on_press(press)
        .child(text(words).font(type_::SMALL_STRONG).color(ink))
}

/// Chips side by side that wrap, and the arrow keys walk through.
pub fn chips(label: &str, chips: impl IntoIterator<Item = El>) -> El {
    row().role("radiogroup").label(label).w_full().flex_wrap().gap(8.0).focus_group().children(chips)
}

/// A labelled box to type in, with what is wrong right under it.
pub struct Field<'a> {
    key: String,
    label: String,
    help: String,
    wrong: Option<String>,
    edit: &'a TextEdit,
    secret: Option<bool>,
    placeholder: String,
    autofill: Option<Autofill>,
    address: bool,
}

impl<'a> Field<'a> {
    pub fn new(key: impl Into<String>, label: impl Into<String>, edit: &'a TextEdit) -> Self {
        Field {
            key: key.into(),
            label: label.into(),
            help: String::new(),
            wrong: None,
            edit,
            secret: None,
            placeholder: String::new(),
            autofill: None,
            address: false,
        }
    }
    pub fn help(mut self, help: impl Into<String>) -> Self {
        self.help = help.into();
        self
    }
    pub fn wrong(mut self, wrong: Option<String>) -> Self {
        self.wrong = wrong;
        self
    }
    /// Hidden as dots unless `shown`.
    pub fn secret(mut self, shown: bool) -> Self {
        self.secret = Some(shown);
        self
    }
    pub fn placeholder(mut self, words: impl Into<String>) -> Self {
        self.placeholder = words.into();
        self
    }
    pub fn autofill(mut self, hint: Autofill) -> Self {
        self.autofill = Some(hint);
        self
    }
    /// An address or a path: no capitals, no corrections.
    pub fn address(mut self) -> Self {
        self.address = true;
        self
    }

    pub fn build(
        self,
        l: &Theme,
        lens: impl for<'m> Fn(&'m mut Model) -> Option<&'m mut TextEdit> + 'static,
        submit: impl Fn(&mut Model, &mut Tx) + 'static,
        eye: Option<fn(&mut Model)>,
    ) -> El {
        let mut input = TextInput::new(self.edit)
            .label(self.label.clone())
            .placeholder(self.placeholder)
            .width(None)
            .text_style(type_::BODY)
            .on_edit_opt(lens)
            .on_submit(submit);
        if let Some(hint) = self.autofill {
            input = input.autofill(hint);
        }
        if self.address {
            input = input.autocorrect(false).autocapitalize(rune::Autocapitalize::None).spellcheck(false);
        }
        if let Some(shown) = self.secret {
            // It stays a secret while it is shown: nobody may copy it, and it is wiped from memory.
            input = input.secure().revealed(shown);
            if let Some(turn) = eye {
                let words = if shown { "Hide" } else { "Show" };
                input = input.trailing(
                    row()
                        .key("eye")
                        .role("button")
                        .label(format!("{words} {}", crate::words::lower(&self.label)))
                        .h(36.0)
                        .px(10.0)
                        .radius(18.0)
                        .center()
                        .focusable(true)
                        .press_on_return()
                        .hover_fill(l.c.line.alpha(0.6))
                        .on_press(turn)
                        .child(text(words).font(type_::SMALL_STRONG).color(l.c.ink)),
                );
            }
        }
        let described = self.wrong.clone().or_else(|| (!self.help.is_empty()).then(|| self.help.clone()));
        if let Some(words) = &described {
            input = input.description(words.clone());
        }
        let wrong = self.wrong.is_some();
        let mut out = col()
            .key(self.key)
            .w_full()
            .gap(8.0)
            .child(l.small_strong(self.label).a11y_hidden())
            .child(input.invalid(wrong).build(&l.kit).key("box"));
        if let Some(words) = self.wrong {
            out = out.child(row().key("wrong").w_full().gap(6.0).child(sign(&icons::NOTICE, 18.0, l.c.amber)).child(
                text(words).font(type_::SMALL_STRONG).color(l.c.amber).wrap_anywhere().grow(1.0).shrink().live_region(LiveRegion::Polite),
            ));
        } else if !self.help.is_empty() {
            out = out.child(l.small(self.help).key("help"));
        }
        out
    }
}

/// Something needs the owner: what, in the server's words, and what to do about it. Nothing more is said when the title says it.
pub fn notice(l: &Theme, key: &str, title: Option<&str>, said: &str) -> El {
    let mut words = col().grow(1.0).shrink().gap(2.0);
    if let Some(title) = title {
        words = words.child(text(title.to_owned()).font(type_::STRONG).color(l.c.ink).wrap_anywhere());
    }
    if !said.is_empty() {
        let colour = if title.is_some() { l.c.soft } else { l.c.ink };
        words = words.child(text(said.to_owned()).font(type_::BODY).color(colour).wrap_anywhere());
    }
    row()
        .key(key)
        .role("status")
        .w_full()
        .gap(12.0)
        .py(14.0)
        .px(16.0)
        .radius(16.0)
        .fill(l.c.wash)
        .child(col().pt(1.0).child(sign(&icons::NOTICE, 22.0, l.c.amber)))
        .child(words)
}

/// The same, and pressing it leads to the thing it is about.
pub fn leads(l: &Theme, key: &str, title: &str, said: &str, to: Route) -> El {
    let stop = if title.ends_with('?') || said.is_empty() { "" } else { "." };
    notice(l, key, Some(title), said)
        .role("link")
        .label(format!("{title}{stop} {said}").trim_end().to_owned())
        .focusable(true)
        .press_scale(0.99)
        .motion(motion::TOUCH)
        .on_press(move |m: &mut Model, tx: &mut Tx| m.go(to.clone(), tx))
        .child(col().self_center().child(sign(&icons::ONWARD, 18.0, l.c.ink)))
}

/// How far something got. The one place the accent always means the same: it is moving.
pub fn progress(l: &Theme, key: &str, part: f32, label: &str) -> El {
    bar(l, key, part, label, l.c.pulse)
}
/// The same for something that stands still.
pub fn halted(l: &Theme, key: &str, part: f32, label: &str) -> El {
    bar(l, key, part, label, l.c.soft)
}
fn bar(l: &Theme, key: &str, part: f32, label: &str, colour: Color) -> El {
    let part = part.clamp(0.0, 1.0);
    row()
        .key(key)
        .role("progressbar")
        .label(label)
        .range_value(f64::from(part * 100.0).round(), 0.0, 100.0)
        .w_full()
        .h(4.0)
        .radius(2.0)
        .fill(l.c.line)
        .clip_rounded(2.0)
        .child(el().key("fill").h_full().w_frac(part.max(0.02)).radius(2.0).fill(colour).motion(motion::FLOW))
}

/// A small dot that beats slowly: something is alive here.
pub fn beat(l: &Theme) -> El {
    el().size(8.0, 8.0).radius(4.0).fill(l.c.pulse).looping(rune::LoopSpec::opacity(1.8, 0.0, 0.45, 1.0)).a11y_hidden()
}

pub const POSTER: f32 = 1.5;

/// A poster, or one drawn from the title when there is none. Screen readers skip it: the words beside it
/// already say what it is.
pub fn poster(posters: &Posters, l: &Theme, title: &TitleRef, w: f32, h: f32, radius: f32) -> El {
    let mut face = el().w(w).h(h).radius(radius).clip_rounded(radius).fill(l.c.line).a11y_hidden();
    match title.poster.as_deref().map_or(Shown::None, |path| posters.show(path, w, l.scale)) {
        Shown::Here(image) => face = face.pixels_fit(image.pixels(), SurfaceFit::Fill),
        Shown::Coming => {}
        Shown::None => face = face.fill(own_colour(title.id)).child(own_poster(title, w, h)),
    }
    // A line of light keeps a dark poster from melting into a dark page, and a white one into a white page.
    face.child(
        el().absolute(0.0, 0.0)
            .w(w)
            .h(h)
            .radius(radius)
            .border(1.0, if l.dark { Color::WHITE.alpha(0.09) } else { Color::BLACK.alpha(0.08) }),
    )
}

fn own_colour(id: u64) -> Color {
    oklch(0.40, 0.075, (id * 47 % 360) as f32)
}

/// About how wide a word is, in times its size. What can be broken anywhere, as Chinese, Japanese, Korean and Thai can,
/// asks for no more than a few letters side by side.
fn width_of(word: &str) -> f32 {
    let anywhere =
        |c: char| matches!(c, '\u{e00}'..='\u{eff}' | '\u{1100}'..='\u{11ff}' | '\u{2e80}'..='\u{d7ff}' | '\u{f900}'..='\u{faff}');
    if word.chars().any(anywhere) {
        return 4.6;
    }
    let wide = |c: char| match c {
        'm' | 'w' | 'M' | 'W' => 0.92,
        'i' | 'l' | 'j' | 't' | 'f' | 'I' => 0.42,
        'A'..='Z' => 0.7,
        c if c.is_ascii() => 0.6,
        // Latin letters with something on them are in our own font. Cyrillic, Greek and the rest come from whatever the
        // system has, and the usual one on Linux is a wide one.
        ..'\u{370}' => 0.68,
        _ => 0.82,
    };
    word.chars().map(wide).sum()
}

fn own_poster(title: &TitleRef, w: f32, h: f32) -> El {
    let size = (w / 5.6).clamp(11.0, 44.0);
    let longest = title.title.split_whitespace().map(width_of).fold(1.0, f32::max);
    let size = size.min((w * 0.84) / longest);
    let pad = w * 0.08;
    let mut face = col().absolute(0.0, 0.0).w(w).h(h).padding(pad).justify_between().child(
        text(title.title.clone())
            .font(rune::TextStyle::new(size, 660.0).lh(size * 1.02).tracking(-size * 0.02))
            .color(oklch(0.96, 0.02, (title.id * 47 % 360) as f32))
            .wrap_anywhere()
            .max_w_full(),
    );
    if let Some(year) = title.year {
        face = face.child(text(year.to_string()).font(rune::TextStyle::new((size * 0.55).max(10.0), 500.0)).color(oklch(
            0.86,
            0.05,
            (title.id * 47 % 360) as f32,
        )));
    }
    face
}

/// The poster's own colours behind the top of a page, fading into it.
pub fn glow(l: &Theme, posters: &Posters, title: Option<&TitleRef>, h: f32) -> El {
    let light = title.and_then(|t| t.poster.as_deref()).and_then(|path| posters.glow(path, l.c.bg, l.dark));
    let mut out = el().key("glow").absolute(0.0, 0.0).w(l.width).h(h).a11y_hidden();
    if let (Some(light), Some(title)) = (light, title) {
        out = out.child(
            el().key(format!("light-{}", title.id))
                .absolute(0.0, 0.0)
                .w(l.width)
                .h(h)
                .pixels_fit(&light, SurfaceFit::Stretch)
                .transition(rune::Transition::opacity()),
        );
    }
    out
}

/// One of several answers in words, each with what it means under it. `answers` lays them out.
pub fn answer<M>(l: &Theme, key: impl Into<String>, words: &str, second: Option<&str>, press: impl IntoPressHandler<M>) -> El {
    let mut lines = col().grow(1.0).shrink().gap(1.0).child(l.body(words.to_owned()));
    let mut said = words.to_owned();
    if let Some(second) = second {
        said = format!("{said}. {second}");
        lines = lines.child(l.small(second.to_owned()));
    }
    col().key(key.into()).role("listitem").w_full().child(hair(l)).child(
        row()
            .key("open")
            .role("button")
            .label(said)
            .w_full()
            .min_h(56.0)
            .gap(12.0)
            .py(12.0)
            .items_center()
            .radius(10.0)
            .hover_fill(l.c.line.alpha(0.6))
            .focusable(true)
            .press_on_return()
            .press_scale(0.99)
            .motion(motion::TOUCH)
            .on_press(press)
            .child(lines)
            .child(sign(&icons::ONWARD, 18.0, l.c.soft)),
    )
}
pub fn answers(l: &Theme, label: &str, all: impl IntoIterator<Item = El>) -> El {
    col().key("answers").role("list").label(label).w_full().children(all).child(hair(l))
}

/// Where a list would be: what it has none of.
pub fn empty(l: &Theme, words: &str) -> El {
    col().w_full().max_w(460.0).py(24.0).child(l.soft(words))
}

/// What there is to know about one thing: the name of each fact, and what it is.
pub fn facts(l: &Theme, all: impl IntoIterator<Item = (&'static str, String)>) -> El {
    let line = |(name, value): (&'static str, String)| {
        let value = text(value).font(type_::SMALL).color(l.c.ink).wrap_anywhere().grow(1.0).shrink();
        row().key(name).w_full().gap(12.0).items_start().child(l.small(name).w(92.0).nowrap()).child(value)
    };
    col().key("facts").w_full().gap(3.0).children(all.into_iter().map(line).collect::<Vec<_>>())
}
