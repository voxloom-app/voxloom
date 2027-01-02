//! Separate from renderer-owned settings. Never infer consent from damaged data.
use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeSet,
    fs::{self, File, OpenOptions},
    io::{self, Write},
    os::unix::fs::OpenOptionsExt,
    path::PathBuf,
};

#[derive(Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Saved {
    automatic: bool,
    last_attempt: Option<u64>,
    dismissed: BTreeSet<String>,
}

pub(super) struct Preferences {
    _lock: File,
    path: PathBuf,
    saved: Saved,
}

impl Preferences {
    pub fn open(dir: PathBuf) -> io::Result<Self> {
        fs::create_dir_all(&dir)?;
        // One process owns the schedule and the right to replace the bundle.
        let lock = OpenOptions::new()
            .create(true)
            .truncate(false)
            .write(true)
            .mode(0o600)
            .custom_flags(libc::O_NOFOLLOW)
            .open(dir.join("updates.lock"))?;
        lock.try_lock().map_err(io::Error::from)?;
        let path = dir.join("updates-v1.json");
        let saved = match OpenOptions::new()
            .read(true)
            .custom_flags(libc::O_NOFOLLOW)
            .open(&path)
        {
            Ok(file) => serde_json::from_reader(file)?,
            Err(e) if e.kind() == io::ErrorKind::NotFound => Saved {
                automatic: true,
                last_attempt: None,
                dismissed: BTreeSet::new(),
            },
            Err(e) => return Err(e),
        };
        Ok(Self {
            _lock: lock,
            path,
            saved,
        })
    }

    fn save(&mut self, change: impl FnOnce(&mut Saved)) -> io::Result<()> {
        let mut next = self.saved.clone();
        change(&mut next);
        let tmp = self
            .path
            .with_extension(format!("{}.tmp", std::process::id()));
        let mut file = OpenOptions::new()
            .create_new(true)
            .write(true)
            .mode(0o600)
            .open(&tmp)?;
        let result = (|| {
            file.write_all(&serde_json::to_vec(&next)?)?;
            file.sync_all()?;
            fs::rename(&tmp, &self.path)
        })();
        if result.is_err() {
            let _ = fs::remove_file(tmp);
            return result;
        }
        self.saved = next;
        Ok(())
    }

    pub fn automatic(&self) -> bool {
        self.saved.automatic
    }

    pub fn set_automatic(&mut self, value: bool) -> io::Result<()> {
        self.save(|s| s.automatic = value)
    }

    pub fn due(&self, now: u64) -> bool {
        self.automatic()
            && self
                .saved
                .last_attempt
                .is_none_or(|last| now.saturating_sub(last) >= 86_400)
    }

    pub fn record_attempt(&mut self, now: u64) -> io::Result<()> {
        self.save(|s| s.last_attempt = Some(now))
    }

    pub fn dismiss(&mut self, version: String) -> io::Result<()> {
        self.save(|s| {
            s.dismissed.insert(version);
        })
    }

    pub fn dismissed(&self, version: &str) -> bool {
        self.saved.dismissed.contains(version)
    }
}
