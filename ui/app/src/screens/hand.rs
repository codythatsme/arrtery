//! What every list of things to do something about has in common: a press answers at once on screen, and what the server
//! will not have comes back with the reason beside it.

use crate::api::asks::{self, Ask};
use crate::api::types::*;
use crate::theme::parts::sign;
use crate::theme::{Theme, icons, type_};
use crate::model::{Model, Slot};
use rune::{El, LiveRegion, TextEdit, Tx, row, text};
use std::collections::{BTreeMap, BTreeSet};

/// What somebody unfolded, typed or put off on a screen. It is over when they leave it.
#[derive(Default)]
pub struct Hand {
    /// What is unfolded, by its key.
    pub open: BTreeSet<String>,
    /// A look and size other than usual for something somebody asked for, by the number of the want.
    pub quality: BTreeMap<u64, Choice>,
    /// Less than all of a show that somebody asked for, by the number of the want.
    pub only: BTreeMap<u64, asks::Only>,
    /// The password of a download.
    pub word: TextEdit,
    /// The question they came for goes first.
    pub first: Option<String>,
    /// Questions they would rather not think about now.
    pub put_off: Vec<String>,
    /// What they chose for single videos of a season, by the video's name, before they say yes to all of them.
    pub said: BTreeMap<String, Vec<u64>>,
    /// The day of a chart they point at.
    pub day: Option<usize>,
}

impl Hand {
    pub fn is_open(&self, key: &str) -> bool {
        self.open.contains(key)
    }
    pub fn turn(&mut self, key: &str) {
        if !self.open.remove(key) {
            self.open.insert(key.to_owned());
        }
    }
    /// The same where only one at a time is unfolded: `kin` is how the keys of such things begin.
    pub fn turn_only(&mut self, kin: &[&str], key: &str) {
        let was = self.is_open(key);
        self.open.retain(|k| !kin.iter().any(|kin| k.starts_with(kin)));
        if !was {
            self.open.insert(key.to_owned());
        }
    }
}

/// A list the server gives us, and how to know one of the things in it.
pub(crate) trait Listed: Sized + Send + 'static {
    fn slot(m: &mut Model) -> &mut Slot<Self>;
    fn again() -> Ask<Self>;
    fn forget(&mut self, key: &str);
}

macro_rules! listed {
    ($($list:ident, $slot:ident, $again:expr, $all:ident, $key:expr;)*) => {
        $(impl Listed for $list {
            fn slot(m: &mut Model) -> &mut Slot<Self> {
                &mut m.$slot
            }
            fn again() -> Ask<Self> {
                $again
            }
            fn forget(&mut self, key: &str) {
                self.$all.retain(|it| $key(it) != key);
            }
        })*
    };
}
listed! {
    UntrackedDownloads, untracked_downloads, asks::untracked_downloads(), untracked_downloads, UntrackedDownload::key;
    Questions, questions, asks::questions(), questions, Question::key;
    Suggestions, suggestions, asks::suggestions(), suggestions, Suggestion::key;
    Requests, requests, asks::requests(), requests, Request::key;
}

impl Listed for Downloads {
    fn slot(m: &mut Model) -> &mut Slot<Self> {
        &mut m.downloads
    }
    fn again() -> Ask<Self> {
        asks::downloads()
    }
    fn forget(&mut self, key: &str) {
        self.now.retain(|o| o.key() != key);
        self.next.retain(|n| n.key() != key);
    }
}
impl NextUp {
    pub fn key(&self) -> String {
        format!("next-{}", self.unit)
    }
}

macro_rules! keyed {
    ($($of:ident $word:literal)*) => {
        $(impl $of {
            /// What it is called among everything that can be on a screen.
            pub fn key(&self) -> String {
                format!(concat!($word, "-{}"), self.id)
            }
        })*
    };
}
keyed! { Download "download" UntrackedDownload "untracked_download" Question "question" Request "request" Suggestion "suggestion" }

impl Model {
    /// Tells the server what somebody decided about one thing in a list. It leaves the list at once, and comes back if the
    /// server says no.
    pub(crate) fn settle<L: Listed + serde::de::DeserializeOwned>(
        &mut self,
        key: String,
        said: String,
        ask: Ask<Done>,
        undo: impl FnOnce(&mut Model) + Send + 'static,
        tx: &mut Tx,
    ) {
        // Pressed twice before the picture changed.
        if !self.gone.insert(key.clone()) {
            return;
        }
        self.refused.remove(&key);
        self.say(said, tx);
        self.api.send(ask, move |m, reply, tx| {
            m.look_out(&reply);
            m.gone.remove(&key);
            match reply {
                Ok(_) => {
                    let slot = L::slot(m);
                    if let Some(list) = &mut slot.value {
                        list.forget(&key);
                    }
                    // An answer that is on its way was given before this.
                    if slot.asking {
                        m.load(L::again(), L::slot);
                    }
                }
                Err(why) => {
                    undo(m);
                    m.refused.insert(key, why.said());
                    m.say(why.said(), tx);
                }
            }
        });
    }
}

/// Why something came back, beside it.
pub fn refused(m: &Model, l: &Theme, key: &str) -> Option<El> {
    let why = m.refused.get(key)?;
    let words = text(why.clone()).font(type_::SMALL_STRONG).color(l.c.amber).wrap_anywhere().grow(1.0).shrink();
    Some(
        row()
            .key("refused")
            .role("status")
            .live_region(LiveRegion::Polite)
            .w_full()
            .gap(6.0)
            .child(sign(&icons::NOTICE, 18.0, l.c.amber))
            .child(words),
    )
}
