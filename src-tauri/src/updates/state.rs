use super::preferences::Preferences;
use serde::Serialize;
use std::collections::HashMap;
use tauri_plugin_updater::Update;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) enum Phase {
    Idle,
    Checking,
    Current,
    CheckFailed,
    Available,
    Downloading,
    DownloadFailed,
    Ready,
    Later,
    Installing,
    InstallFailed,
}
use Phase::*;

#[derive(Serialize)]
pub(crate) struct View {
    pub(super) revision: u64,
    automatic: bool,
    pub(super) phase: Phase,
    version: Option<String>,
    notes: Option<String>,
    progress: Option<u8>,
    pub(super) busy: bool,
    manual: bool,
}

pub(super) enum Job {
    None,
    Check,
    Download(Update),
    Install(Update, Vec<u8>),
}

pub(super) struct State {
    preferences: Preferences,
    pub revision: u64,
    pub phase: Phase,
    manual: bool,
    ignore_check: bool,
    update: Option<Update>,
    progress: Option<u8>,
    package: Option<Vec<u8>>,
    pub workers: usize,
    pub buffers: HashMap<String, u64>,
    pub renderer: u64,
    pub adopted_capture: Option<u64>,
}

impl State {
    pub fn new(preferences: Preferences) -> Self {
        Self {
            preferences,
            phase: Idle,
            revision: 0,
            manual: false,
            ignore_check: false,
            update: None,
            progress: None,
            package: None,
            workers: 0,
            buffers: HashMap::new(),
            renderer: 0,
            adopted_capture: None,
        }
    }

    pub fn busy(&self) -> bool {
        self.workers != 0 || !self.buffers.is_empty()
    }

    pub fn view(&self) -> View {
        View {
            revision: self.revision,
            phase: self.phase,
            automatic: self.preferences.automatic(),
            manual: self.manual,
            busy: self.busy(),
            progress: self.progress,
            version: self.update.as_ref().map(|u| u.version.clone()),
            notes: self
                .update
                .as_ref()
                .and_then(|u| u.body.as_deref())
                .map(|body| {
                    body.trim()
                        .chars()
                        .filter(|c| !matches!(c, '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}'))
                        .take(4096)
                        .collect::<String>()
                })
                .filter(|s| !s.is_empty()),
        }
    }

    pub fn check(&mut self, manual: bool, now: u64) -> Result<Job, ()> {
        // Adopt an in-flight daily check without rescheduling or fetching
        // twice. An explicit request overrides suppression, not opt-out.
        if manual && self.phase == Checking && !self.manual {
            self.manual = true;
            self.ignore_check = false;
            return Ok(Job::None);
        }
        if !matches!(
            self.phase,
            Idle | Available | Current | CheckFailed | DownloadFailed | InstallFailed
        ) || (!manual && !self.preferences.due(now))
        {
            return Err(());
        }
        // Persist before making even a failed request. A crash or a relaunch
        // must not turn a check failure into an automatic retry loop.
        self.preferences.record_attempt(now).map_err(|_| ())?;
        self.manual = manual;
        self.ignore_check = false;
        self.phase = Checking;
        self.update = None;
        Ok(Job::Check)
    }

    pub fn checked(&mut self, result: Result<Option<Update>, ()>) {
        self.phase = match result {
            _ if self.ignore_check => Idle,
            Err(()) => CheckFailed,
            Ok(None) => Current,
            Ok(Some(update)) if !self.manual && self.preferences.dismissed(&update.version) => Idle,
            Ok(Some(update)) => {
                self.update = Some(update);
                Available
            }
        };
    }

    pub fn action(&mut self, action: &str, version: Option<&str>, now: u64) -> Result<Job, ()> {
        if self.phase == Installing {
            return Err(());
        }
        if version.is_none() {
            match action {
                "check" => return self.check(true, now),
                "enable" | "disable" => {
                    let enable = action == "enable";
                    self.preferences.set_automatic(enable).map_err(|_| ())?;
                    if !enable && !self.manual {
                        if self.phase == Checking {
                            self.ignore_check = true;
                        }
                        if self.phase == Available {
                            self.phase = Idle;
                            self.update = None;
                        }
                    }
                    return Ok(Job::None);
                }
                _ => return Err(()),
            }
        }
        let update = self.update.as_ref().ok_or(())?;
        if version != Some(update.version.as_str()) {
            return Err(());
        }
        match (action, self.phase) {
            ("dismiss", Available | DownloadFailed | InstallFailed) => {
                self.preferences
                    .dismiss(update.version.clone())
                    .map_err(|_| ())?;
                self.update = None;
                self.phase = Idle;
            }
            ("download", Available | DownloadFailed | InstallFailed) => {
                self.phase = Downloading;
                return Ok(Job::Download(update.clone()));
            }
            ("later", Ready) => self.phase = Later,
            ("restart", Ready | Later) => return self.claim_install(),
            _ => return Err(()),
        }
        Ok(Job::None)
    }

    pub fn progress(&mut self, percent: u8) {
        self.progress = Some(percent);
    }

    pub fn downloaded(&mut self, bytes: Result<Vec<u8>, ()>) {
        self.progress = None;
        self.package = bytes.ok();
        self.phase = if self.package.is_some() {
            Ready
        } else {
            DownloadFailed
        };
    }

    fn claim_install(&mut self) -> Result<Job, ()> {
        if self.busy() {
            return Err(());
        }
        let update = self.update.clone().ok_or(())?;
        let package = self.package.take().ok_or(())?;
        self.phase = Installing;
        Ok(Job::Install(update, package))
    }

    pub fn on_exit(&mut self) -> Result<Job, ()> {
        if self.phase != Later {
            return Err(());
        }
        self.claim_install()
    }
}
