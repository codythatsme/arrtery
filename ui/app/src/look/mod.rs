//! The design language, as code. ui/DESIGN.md says why; change them together.

pub mod charts;
pub mod icons;
pub mod parts;

use rune::{Color, Cx, El, Shadow, TextStyle, oklch, text};
use rune_kit::{Kit, PaletteSeed};

/// The one family. `main` registers the file in ui/app/fonts.
pub const FAMILY: &str = "Bricolage Grotesque";
pub static FONTS: &[&[u8]] = &[include_bytes!("../../fonts/bricolage.ttf")];

/// Wide enough for the navigation along the top and two columns.
pub const WIDE: f32 = 860.0;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Colours {
    /// The page.
    pub bg: Color,
    /// Fields, and the few things that lie on the page.
    pub raised: Color,
    /// Hairlines, empty tracks. Decoration only: too faint to carry meaning.
    pub line: Color,
    /// The edge of something you can type in or choose.
    pub edge: Color,
    /// Words, and the main button.
    pub ink: Color,
    /// Quieter words.
    pub soft: Color,
    /// The accent. It means: this is moving right now.
    pub pulse: Color,
    /// Needs you. Always beside words and an icon.
    pub amber: Color,
    /// What such words lie on.
    pub wash: Color,
}

impl Colours {
    pub fn of(dark: bool) -> Colours {
        if dark {
            Colours {
                bg: oklch(0.165, 0.018, 345.0),
                raised: oklch(0.215, 0.022, 345.0),
                line: oklch(0.300, 0.022, 345.0),
                edge: oklch(0.540, 0.022, 345.0),
                ink: oklch(0.955, 0.010, 345.0),
                soft: oklch(0.755, 0.020, 345.0),
                pulse: oklch(0.665, 0.215, 18.0),
                amber: oklch(0.830, 0.125, 80.0),
                wash: oklch(0.245, 0.035, 75.0),
            }
        } else {
            Colours {
                bg: oklch(0.972, 0.007, 345.0),
                raised: oklch(0.995, 0.003, 345.0),
                line: oklch(0.885, 0.012, 345.0),
                edge: oklch(0.600, 0.022, 345.0),
                ink: oklch(0.225, 0.035, 345.0),
                soft: oklch(0.475, 0.030, 345.0),
                pulse: oklch(0.555, 0.215, 18.0),
                amber: oklch(0.500, 0.105, 68.0),
                wash: oklch(0.945, 0.030, 80.0),
            }
        }
    }
}

/// The key of the sentence that opens a screen.
pub const VOICE: &str = "voice";

/// Four sizes. A screen has one `voice`, and it is a sentence.
pub mod type_ {
    use super::TextStyle;
    pub const VOICE: TextStyle = TextStyle::new(30.0, 640.0).lh(34.0).tracking(-0.5);
    pub const VOICE_WIDE: TextStyle = TextStyle::new(44.0, 640.0).lh(48.0).tracking(-1.0);
    pub const HEADING: TextStyle = TextStyle::new(20.0, 620.0).lh(26.0).tracking(-0.2);
    pub const BODY: TextStyle = TextStyle::new(16.0, 400.0).lh(24.0);
    pub const STRONG: TextStyle = TextStyle::new(16.0, 600.0).lh(24.0);
    pub const SMALL: TextStyle = TextStyle::new(13.5, 430.0).lh(19.0);
    pub const SMALL_STRONG: TextStyle = TextStyle::new(13.5, 600.0).lh(19.0);
}

/// Springs, by what they explain. Reduce Motion is Rune's to honour.
pub mod motion {
    use rune::Spring;
    /// Under a finger.
    pub const TOUCH: Spring = Spring::new(0.22, 0.0);
    /// Something changed place or size.
    pub const MOVE: Spring = Spring::new(0.38, 0.0);
    /// Progress. Slow, so a jump in the numbers still reads as one thing flowing.
    pub const FLOW: Spring = Spring::new(0.9, 0.0);
}

/// What a view needs to know to draw itself.
#[derive(Clone)]
pub struct Look {
    pub dark: bool,
    pub width: f32,
    pub height: f32,
    pub wide: bool,
    /// Top, right, bottom, left: notches and home bars.
    pub safe: [f32; 4],
    pub scale: f32,
    pub c: Colours,
    pub kit: Kit,
}

impl Look {
    pub fn of<S>(cx: &mut Cx<S>) -> Look {
        let dark = cx.system_dark();
        let (width, height) = cx.window_size();
        let c = Colours::of(dark);
        cx.foreground(c.ink);
        cx.focus_ring(2.0, 3.0, c.ink);
        cx.web_focus();
        Look { dark, width, height, wide: width >= WIDE, safe: cx.safe_area(), scale: cx.env().scale, c, kit: kit(dark, &c) }
    }

    /// Space between the content and the sides of the window.
    pub fn margin(&self) -> f32 {
        if self.wide { ((self.width - 1200.0) / 2.0).max(40.0) } else { 20.0 }
    }
    /// What is left between the margins.
    pub fn inside(&self) -> f32 {
        self.width - 2.0 * self.margin()
    }

    /// The sentence that opens a screen. A new screen begins here for whoever uses the keyboard or listens: it is
    /// focused when it comes (`Model::settle_in`), and is no stop on the way of Tab.
    pub fn voice(&self, words: impl Into<String>) -> El {
        let font = if self.wide { type_::VOICE_WIDE } else { type_::VOICE };
        text(words.into()).font(font).color(self.c.ink).wrap_anywhere().role("heading").level(1).key(VOICE).focusable(true).tab_index(-1)
    }
    pub fn heading(&self, words: impl Into<String>) -> El {
        text(words.into()).font(type_::HEADING).color(self.c.ink).wrap_anywhere().role("heading").level(2)
    }
    pub fn body(&self, words: impl Into<String>) -> El {
        text(words.into()).font(type_::BODY).color(self.c.ink).wrap_anywhere()
    }
    pub fn strong(&self, words: impl Into<String>) -> El {
        text(words.into()).font(type_::STRONG).color(self.c.ink).wrap_anywhere()
    }
    pub fn soft(&self, words: impl Into<String>) -> El {
        text(words.into()).font(type_::BODY).color(self.c.soft).wrap_anywhere()
    }
    pub fn small(&self, words: impl Into<String>) -> El {
        text(words.into()).font(type_::SMALL).color(self.c.soft).wrap_anywhere()
    }
    pub fn small_strong(&self, words: impl Into<String>) -> El {
        text(words.into()).font(type_::SMALL_STRONG).color(self.c.ink).wrap_anywhere()
    }
}

/// rune-kit's tokens in arrtery's colours, for the controls that come from it.
fn kit(dark: bool, c: &Colours) -> Kit {
    let mut k = Kit::from_palette(PaletteSeed { bg: c.bg, fg: c.ink, accent: c.pulse });
    k.dark = dark;
    k.c.bg_base = c.raised;
    k.c.page = c.bg;
    k.c.text_base = c.ink;
    k.c.text_muted = c.soft;
    k.c.text_faint = c.soft;
    k.c.icon_muted = c.soft;
    k.c.border_focus = c.ink;
    k.c.danger.fg = c.amber;
    k.ring = None;
    k.elevation = k.elevation.with_input(vec![Shadow { spread: 1.0, color: c.edge, ..Shadow::default() }]);
    k.metrics.field = Some(rune_kit::FieldMetrics {
        height: 52.0,
        large_height: 52.0,
        padding_x: 16.0,
        radius: 14.0,
        focus_width: 2.0,
        focus_offset: 0.0,
    });
    k.ty.ui_compact = type_::BODY;
    k
}

/// WCAG's contrast between two colours, from 1 to 21.
pub fn contrast(a: Color, b: Color) -> f32 {
    let light = |c: Color| 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    let (a, b) = (light(a), light(b));
    (a.max(b) + 0.05) / (a.min(b) + 0.05)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// WCAG AA: 4.5 for words, 3 for the edge of a control and for a mark that carries meaning.
    #[test]
    fn every_pair_we_use_can_be_read() {
        for dark in [false, true] {
            let c = Colours::of(dark);
            for (name, fg, least) in
                [("ink", c.ink, 7.0), ("soft", c.soft, 4.5), ("amber", c.amber, 4.5), ("pulse", c.pulse, 4.5), ("edge", c.edge, 3.0)]
            {
                for (on, bg) in [("bg", c.bg), ("raised", c.raised), ("wash", c.wash)] {
                    if on == "wash" && matches!(name, "pulse" | "edge") {
                        continue; // never drawn there
                    }
                    let got = contrast(fg, bg);
                    assert!(got >= least, "{name} on {on}, dark {dark}: {got:.2}, needs {least}");
                    println!("| {} | `{name}` on `{on}` | {got:.1} |", if dark { "dark" } else { "light" });
                }
            }
            assert!(contrast(c.bg, c.ink) >= 12.0, "words on the main button");
        }
    }

    /// ui/DESIGN.md is what people read. It says the same as the code.
    #[test]
    fn the_design_page_has_the_colours_we_draw_with() {
        let page = include_str!("../../../DESIGN.md");
        let (day, night) = (Colours::of(false), Colours::of(true));
        for (name, light, dark) in [
            ("bg", day.bg, night.bg),
            ("raised", day.raised, night.raised),
            ("line", day.line, night.line),
            ("edge", day.edge, night.edge),
            ("ink", day.ink, night.ink),
            ("soft", day.soft, night.soft),
            ("pulse", day.pulse, night.pulse),
            ("amber", day.amber, night.amber),
            ("wash", day.wash, night.wash),
        ] {
            let row =
                page.lines().find(|l| l.starts_with(&format!("| `{name}` |")) && l.contains('#')).unwrap_or_else(|| panic!("no {name}"));
            for colour in [light, dark] {
                assert!(row.contains(&colour.hex()[..7]), "{name} is {}, and DESIGN.md says {row}", colour.hex());
            }
        }
    }
}
