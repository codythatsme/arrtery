//! Tracking is part of the import preview. Only the server's seven steps survive a restart.

use super::{Form, Model, Screen, Setup, Step, imports, role_of};
use crate::api::types::Kind;

#[derive(Clone, Copy, PartialEq)]
pub(super) enum Stop {
    Page(Step),
    Tracking,
}

impl Stop {
    pub(super) fn name(self) -> &'static str {
        match self {
            Self::Page(Step::Owner | Step::Other) => "Sign-in",
            Self::Page(Step::Folders) => "Folders",
            Self::Page(Step::MediaServer) => "Media server",
            Self::Page(Step::Source) => "Search sites",
            Self::Page(Step::Downloader) => "Downloader",
            Self::Page(Step::Quality) => "Quality",
            Self::Page(Step::Subtitles) => "Subtitles",
            Self::Tracking => "Tracking",
            Self::Page(Step::Done) => "Review",
        }
    }
}

impl Setup {
    pub(super) fn current(&self) -> Stop {
        if self.imports.tracking_step() { Stop::Tracking } else { Stop::Page(self.at.unwrap_or(Step::Owner)) }
    }

    pub(super) fn stops(&self) -> impl Iterator<Item = Stop> {
        Step::ALL.into_iter().map(Stop::Page).chain(self.imports.tracked().then_some(Stop::Tracking)).chain([Stop::Page(Step::Done)])
    }

    pub(super) fn place(&self) -> usize {
        if self.imports.tracking_step() {
            Step::ALL.len()
        } else if self.at == Some(Step::Done) {
            self.count()
        } else {
            self.at.unwrap_or(Step::Owner).place()
        }
    }

    pub(super) fn count(&self) -> usize {
        Step::ALL.len() + usize::from(self.imports.tracked())
    }

    pub(crate) fn progress(&self) -> String {
        if self.place() == self.count() { "Review".into() } else { format!("{} of {}", self.place() + 1, self.count()) }
    }
}

impl Model {
    pub(super) fn setup_completed(&self, stop: Stop) -> bool {
        match stop {
            Stop::Page(Step::Done) => false,
            Stop::Tracking => !self.setup.imports.review(),
            Stop::Page(step) => self.setup.reached_review || self.server.value.as_ref().is_some_and(|s| step.place() < s.setup.place()),
        }
    }

    pub(super) fn setup_problem(&self, stop: Stop) -> bool {
        if stop == Stop::Page(Step::Folders) {
            let paused = self.recognition.value.as_ref().is_some_and(|r| !r.odd.is_empty());
            if paused
                || self.folders.failed.is_some()
                || [Kind::Film, Kind::Show]
                    .into_iter()
                    .filter_map(|k| self.folder(k))
                    .any(|f| !f.there || f.said.is_some() || f.unread.is_some() || !f.writable && !self.dry_run_on())
            {
                return true;
            }
        }
        let problem = |f: &Form| f.failed.is_some() || f.tried.as_ref().is_some_and(|t| !t.ok);
        if let Stop::Page(step) = stop
            && let Some((form, _)) = self.setup.edits.get(&step)
        {
            return problem(form);
        }
        stop == self.setup.current()
            && (self.draft.wrong.is_some() || self.setup.imports.problem() || self.form.as_ref().is_some_and(problem))
    }

    pub(super) fn setup_can_visit(&self, stop: Stop) -> bool {
        if self.setup.imports.applied
            || self.draft.busy
            || self.form.as_ref().is_some_and(|f| f.busy)
            || self.setup.current() == stop
            || self.setup.at.unwrap_or(Step::Owner) == Step::Owner
        {
            return false;
        }
        // Continue saves these answers. Don't let a jump to Review skip the save.
        let to = match stop {
            Stop::Page(step) => step.place(),
            Stop::Tracking => Step::ALL.len(),
        };
        if to > Step::Quality.place()
            && (self.quality_changed() || self.setup.at == Some(Step::Quality) && self.setup.imports.pending_rules().is_some())
            || to > Step::Subtitles.place()
                && self
                    .draft
                    .languages
                    .as_ref()
                    .is_some_and(|languages| self.languages.value.as_ref().is_none_or(|saved| &saved.subtitles != languages))
        {
            return false;
        }
        match stop {
            Stop::Page(Step::Owner | Step::Other) => false,
            Stop::Page(Step::Done) => self.setup.reached_review && !self.setup.imports.review(),
            Stop::Tracking => self.setup.reached_review && self.setup.imports.tracked(),
            Stop::Page(step) => self.setup.reached_review || self.server.value.as_ref().is_some_and(|s| step.place() <= s.setup.place()),
        }
    }

    pub(super) fn setup_visit(&mut self, stop: Stop) {
        self.setup.show_steps = false;
        if !self.setup_can_visit(stop) {
            return;
        }
        if let Some(step) = self.setup.at.filter(|&s| role_of(s).is_some())
            && self.form.as_ref().is_some_and(|f| f.done.is_none() && !f.asks_door())
            && let Some(mut form) = self.form.take()
        {
            form.shown = false;
            self.setup.edits.insert(step, (form, self.setup.another));
        }
        // Leave an unfinished import exactly as Back would, including cancelling discovery.
        let reviewing = self.setup.current() == Stop::Page(Step::Done);
        let from = self.setup.place();
        while self.setup.imports.screen != Screen::Closed {
            imports::back(self);
        }
        match stop {
            Stop::Page(step) => {
                if reviewing {
                    self.setup.editing = Some(step);
                }
                self.setup_open(step);
            }
            Stop::Tracking => {
                self.setup_open(Step::Done);
                imports::set_screen(self, Screen::Tracking);
            }
        }
        self.draft.back = self.setup.place() < from;
    }
}
