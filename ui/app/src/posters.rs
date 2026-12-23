//! Posters, by the path the server gives. The browser fetches and decodes its own; elsewhere a thread does.

use rune::{Color, Image, ImageCache, Pixels, Waker, oklch};
use std::cell::RefCell;
use std::collections::{BTreeMap, BTreeSet};

#[derive(Default)]
pub struct Posters {
    cache: Option<ImageCache>,
    /// Where they lie on disk, when they do not come from a server.
    dir: Option<std::path::PathBuf>,
    #[cfg_attr(target_arch = "wasm32", allow(dead_code))]
    whole: RefCell<BTreeMap<String, Option<Image>>>,
    /// Twelve points tall: all that is left is colour.
    glows: RefCell<BTreeMap<String, Image>>,
    lit: RefCell<BTreeMap<(String, bool), Option<Pixels>>>,
    asked: RefCell<BTreeSet<String>>,
    wanted: RefCell<Vec<String>>,
    /// Glows a screen asked for before they were there.
    awaited: RefCell<BTreeSet<String>>,
}

const GLOW: f32 = 12.0;

pub enum Shown {
    Coming,
    Here(Image),
    /// There is none, or it cannot be read. The page draws one from the title.
    None,
}

impl Posters {
    pub fn on_disk(dir: impl Into<std::path::PathBuf>) -> Self {
        Posters { dir: Some(dir.into()), ..Posters::default() }
    }

    pub fn start(&mut self, waker: Waker) {
        self.cache = Some(ImageCache::new(waker));
    }

    pub fn show(&self, path: &str, width: f32, scale: f32) -> Shown {
        let Some(cache) = self.cache.as_ref() else { return Shown::Coming };
        #[cfg(target_arch = "wasm32")]
        let image = cache.url(path.trim_start_matches('/'), width, scale);
        #[cfg(not(target_arch = "wasm32"))]
        let image = {
            let _ = (width, scale);
            self.want(cache, path);
            match self.whole.borrow().get(path) {
                None => return Shown::Coming,
                Some(None) => return Shown::None,
                Some(Some(image)) => image.clone(),
            }
        };
        if image.error().is_some() { Shown::None } else { Shown::Here(image) }
    }

    /// The poster's hues as light on the page `bg`, strongest at the top and gone at the bottom.
    pub fn glow(&self, path: &str, bg: Color, dark: bool) -> Option<Pixels> {
        let cache = self.cache.as_ref()?;
        if let Some(lit) = self.lit.borrow().get(&(path.to_owned(), dark)) {
            return lit.clone();
        }
        self.want(cache, path);
        let glows = self.glows.borrow();
        let Some(small) = glows.get(path).filter(|small| small.size().is_some()) else {
            self.awaited.borrow_mut().insert(path.to_owned());
            return None;
        };
        let lit = small.pixels().to_rgba().map(|(w, h, rgba)| light(w as usize, h as usize, &rgba, bg, dark));
        self.lit.borrow_mut().insert((path.to_owned(), dark), lit.clone());
        lit
    }

    fn want(&self, cache: &ImageCache, path: &str) {
        if !self.asked.borrow_mut().insert(path.to_owned()) {
            return;
        }
        match &self.dir {
            Some(dir) => {
                let name = path.rsplit('/').next().unwrap_or_default();
                self.land(cache, path, std::fs::read(dir.join(name).with_extension("webp")).ok());
            }
            None => self.wanted.borrow_mut().push(path.to_owned()),
        }
    }

    /// Paths somebody has to fetch now.
    pub fn take_wanted(&self) -> Vec<String> {
        self.wanted.take()
    }

    /// A glow somebody waits for has arrived, so the screen should be drawn again.
    pub fn landed(&self) -> bool {
        let glows = self.glows.borrow();
        let mut awaited = self.awaited.borrow_mut();
        let before = awaited.len();
        awaited.retain(|path| glows.get(path).is_none_or(|small| small.size().is_none()));
        awaited.len() < before
    }

    /// Nothing is still being read or fetched.
    pub fn all_here(&self) -> bool {
        let done = |image: &Image| image.size().is_some() || image.error().is_some();
        self.wanted.borrow().is_empty() && self.awaited.borrow().is_empty() && self.glows.borrow().values().all(done) && self.whole.borrow().values().flatten().all(done)
    }

    pub fn arrived(&self, path: &str, bytes: Option<Vec<u8>>) {
        if let Some(cache) = &self.cache {
            self.land(cache, path, bytes);
        }
    }

    fn land(&self, cache: &ImageCache, path: &str, bytes: Option<Vec<u8>>) {
        let Some(bytes) = bytes else {
            #[cfg(not(target_arch = "wasm32"))]
            self.whole.borrow_mut().insert(path.to_owned(), None);
            return;
        };
        let bytes: std::sync::Arc<[u8]> = bytes.into();
        self.glows.borrow_mut().insert(path.to_owned(), cache.load_scaled(bytes.clone(), GLOW, 1.0));
        #[cfg(not(target_arch = "wasm32"))]
        self.whole.borrow_mut().insert(path.to_owned(), Some(cache.load(bytes)));
    }
}

/// Only the hues of a poster survive: how light they are is the page's business. So words stay readable
/// on a white poster's light in the dark, and on a black one's by day, whatever the poster.
fn light(w: usize, h: usize, rgba: &[u8], bg: Color, dark: bool) -> Pixels {
    const W: usize = 32;
    const H: usize = 48;
    let (level, most) = if dark { (0.315, 0.10) } else { (0.885, 0.065) };
    // OKLab's two colour axes at every point of the small picture.
    let hues: Vec<[f32; 2]> = rgba
        .chunks_exact(4)
        .map(|p| {
            let [_, a, b] = lab([p[0], p[1], p[2]].map(|v| linear(f32::from(v) / 255.0)));
            [a, b]
        })
        .collect();
    let [ground, ga, gb] = lab([bg.r, bg.g, bg.b]);
    let mut out = Vec::with_capacity(W * H * 4);
    for y in 0..H {
        let v = (y as f32 + 0.5) / H as f32;
        // Eased at both ends, so there is no line where it stops.
        let fade = (1.0 - v) * (1.0 - v) * (1.0 + 2.0 * v);
        for x in 0..W {
            let u = (x as f32 + 0.5) / W as f32;
            // A soft brush about a third of the picture wide.
            let (mut a, mut b, mut sum) = (0.0, 0.0, 0.0);
            for (i, hue) in hues.iter().enumerate() {
                let dx = ((i % w) as f32 + 0.5) / w as f32 - u;
                let dy = ((i / w) as f32 + 0.5) / h as f32 - v * 0.8;
                let near = (-(dx * dx + dy * dy) / 0.045).exp();
                a += hue[0] * near;
                b += hue[1] * near;
                sum += near;
            }
            let (a, b) = (a / sum.max(1e-6), b / sum.max(1e-6));
            let chroma = (a * a + b * b).sqrt();
            let keep = if chroma > most { most / chroma } else { 1.0 };
            let c = oklab(ground + (level - ground) * fade, ga + (a * keep - ga) * fade, gb + (b * keep - gb) * fade);
            out.extend([c.r, c.g, c.b].map(|v| (coded(v.clamp(0.0, 1.0)) * 255.0).round() as u8));
            out.push(255);
        }
    }
    Pixels::from_rgba(W as u32, H as u32, out)
}

fn oklab(l: f32, a: f32, b: f32) -> Color {
    oklch(l, (a * a + b * b).sqrt(), b.atan2(a).to_degrees())
}
fn linear(v: f32) -> f32 {
    if v <= 0.04045 { v / 12.92 } else { ((v + 0.055) / 1.055).powf(2.4) }
}
fn coded(v: f32) -> f32 {
    if v <= 0.003_130_8 { v * 12.92 } else { 1.055 * v.powf(1.0 / 2.4) - 0.055 }
}
/// Linear sRGB to OKLab, by Björn Ottosson's matrices.
fn lab([r, g, b]: [f32; 3]) -> [f32; 3] {
    let l = (0.412_221_47 * r + 0.536_332_55 * g + 0.051_445_995 * b).cbrt();
    let m = (0.211_903_5 * r + 0.680_699_5 * g + 0.107_396_96 * b).cbrt();
    let s = (0.088_302_46 * r + 0.281_718_85 * g + 0.629_978_7 * b).cbrt();
    [
        0.210_454_26 * l + 0.793_617_8 * m - 0.004_072_047 * s,
        1.977_998_5 * l - 2.428_592_2 * m + 0.450_593_7 * s,
        0.025_904_037 * l + 0.782_771_77 * m - 0.808_675_77 * s,
    ]
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::look::{Colours, contrast};

    #[test]
    fn words_can_be_read_on_any_posters_light() {
        let posters: [[u8; 3]; 7] = [[255, 255, 255], [0, 0, 0], [255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 230, 0], [128, 128, 128]];
        for dark in [false, true] {
            let c = Colours::of(dark);
            for poster in posters {
                let rgba: Vec<u8> = std::iter::repeat_n([poster[0], poster[1], poster[2], 255], 8 * 12).flatten().collect();
                light(8, 12, &rgba, c.bg, dark)
                    .with_rgba(|_, _, out| {
                        for p in out.chunks_exact(4) {
                            let on = Color { r: linear(f32::from(p[0]) / 255.0), g: linear(f32::from(p[1]) / 255.0), b: linear(f32::from(p[2]) / 255.0), a: 1.0 };
                            let got = contrast(c.soft, on);
                            assert!(got >= 4.5, "{poster:?}, dark {dark}: {got:.2}");
                        }
                        let last = &out[out.len() - 4..];
                        let bottom = Color { r: linear(f32::from(last[0]) / 255.0), g: linear(f32::from(last[1]) / 255.0), b: linear(f32::from(last[2]) / 255.0), a: 1.0 };
                        assert!(contrast(bottom, c.bg) < 1.01, "it ends in the page itself");
                    })
                    .unwrap();
            }
        }
    }
}
