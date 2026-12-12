//! Opt-in timing only. Never block a command on disk, the UI or an earlier mark.
use std::sync::mpsc::SyncSender;
use std::sync::OnceLock;
use std::time::Instant;

type Mark = (Instant, &'static str);
static SENDER: OnceLock<SyncSender<Mark>> = OnceLock::new();

pub fn mark(name: &'static str) {
    if let Some(tx) = SENDER.get() {
        let _ = tx.try_send((Instant::now(), name));
    }
}

// Exit means the command scope ended, NOT that a write succeeded.
pub struct Span(&'static str);
impl Drop for Span {
    fn drop(&mut self) {
        mark(self.0);
    }
}
pub fn span(begin: &'static str, end: &'static str) -> Span {
    mark(begin);
    Span(end)
}

#[cfg(target_os = "macos")]
pub mod mac {
    use super::*;
    use serde::{Deserialize, Serialize};
    use std::collections::VecDeque;
    use std::fs::{self, OpenOptions};
    use std::io::{self, Write};
    use std::os::unix::fs::OpenOptionsExt;
    use std::path::Path;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::time::Duration;
    use tauri::{AppHandle, Listener, Manager};

    const FILE: &str = "voxloom-stall-v1.json";
    const MARKS: &str = include_str!("../../scripts/stall-marks.json");
    #[derive(Deserialize, Clone)]
    struct Catalog<'a> {
        #[serde(borrow)]
        ui: Vec<&'a str>,
        #[serde(borrow)]
        native: Vec<&'a str>,
    }
    impl Catalog<'static> {
        fn allows(&self, name: &str) -> bool {
            self.native.contains(&name) || self.ui.contains(&name)
        }

        fn parse_ui(&self, payload: &str) -> Option<&'static str> {
            let name = serde_json::from_str::<&str>(payload).ok()?;
            self.ui.iter().copied().find(|allowed| *allowed == name)
        }
    }

    #[derive(Default, Serialize)]
    struct Snapshot {
        v: u8,
        now: u64,
        main: Option<u64>,
        ui: Option<u64>,
        events: VecDeque<(u64, &'static str)>,
    }

    impl Snapshot {
        fn push(&mut self, ms: u64, name: &'static str) {
            match name {
                "Main" => self.main = Some(ms),
                "Pulse" => self.ui = Some(ms),
                _ => {
                    if self.events.len() == 96 {
                        self.events.pop_front();
                    }
                    self.events.push_back((ms, name));
                }
            }
        }

        fn publish(&self, dir: &Path) -> io::Result<()> {
            // An interrupted publish must not block every later snapshot (PID reuse).
            let temp = dir.join(format!(
                ".voxloom-stall-{}-{}.tmp",
                std::process::id(),
                self.now
            ));
            let mut file = OpenOptions::new()
                .create_new(true)
                .write(true)
                .mode(0o600)
                .open(&temp)?;
            let result = (|| {
                file.write_all(&serde_json::to_vec(self)?)?;
                fs::rename(&temp, dir.join(FILE))
            })();
            if result.is_err() {
                let _ = fs::remove_file(temp);
            }
            result
        }
    }

    pub fn start(app: &AppHandle) {
        if option_env!("VITE_STALL_TRACE") != Some("1") {
            return;
        }
        let Ok(dir) = app.path().cache_dir() else {
            return;
        };
        let Ok(catalog) = serde_json::from_str::<Catalog<'static>>(MARKS) else {
            return;
        };
        let origin = Instant::now();
        let (tx, rx) = std::sync::mpsc::sync_channel::<Mark>(128);
        if SENDER.set(tx).is_err() {
            return;
        }
        mark("Boot");
        let input = catalog.clone();
        app.listen("stall:mark", move |event| {
            if let Some(name) = input.parse_ui(event.payload()) {
                mark(name);
            }
        });
        let handle = app.clone();
        let _ = std::thread::Builder::new()
            .name("stall-snapshot".into())
            .spawn(move || {
                static PENDING: AtomicBool = AtomicBool::new(false);
                let mut snapshot = Snapshot {
                    v: 1,
                    ..Default::default()
                };
                let mut last_event = origin;
                loop {
                    std::thread::sleep(Duration::from_secs(1));
                    let mut dirty = false;
                    for (time, name) in rx.try_iter().take(128) {
                        if !catalog.allows(name) {
                            continue;
                        }
                        if !matches!(name, "Main" | "Pulse") {
                            last_event = time;
                        }
                        snapshot.push(time.duration_since(origin).as_millis() as u64, name);
                        dirty = true;
                    }
                    // Keep the independent clock advancing even if both UI paths stop.
                    let active = last_event.elapsed() < Duration::from_secs(300);
                    if dirty || active {
                        snapshot.now = origin.elapsed().as_millis() as u64;
                        let _ = snapshot.publish(&dir);
                    }
                    if active && !PENDING.swap(true, Ordering::Relaxed) {
                        let _ = handle.run_on_main_thread(|| {
                            mark("Main");
                            PENDING.store(false, Ordering::Relaxed);
                        });
                    }
                }
            });
    }

    #[cfg(test)]
    mod tests {
        use super::*;
        #[test]
        fn publishes_private_replaceable_snapshots() {
            use std::os::unix::fs::PermissionsExt;
            let home = std::env::temp_dir().join(format!("stall-test-{}", std::process::id()));
            fs::create_dir(&home).unwrap();
            let cache = home.join("Library/Caches");
            fs::create_dir_all(&cache).unwrap();
            let interrupted =
                cache.join(format!(".voxloom-stall-{}-29999.tmp", std::process::id()));
            fs::write(&interrupted, b"unrelated").unwrap();
            let old_name = cache.join(format!(".voxloom-stall-{}.tmp", std::process::id()));
            fs::write(&old_name, b"previous").unwrap();
            let mut s = Snapshot {
                v: 1,
                now: 29999,
                ..Default::default()
            };
            s.push(0, "Boot");
            assert_eq!(
                s.publish(&cache).unwrap_err().kind(),
                io::ErrorKind::AlreadyExists
            );
            s.now = 30000;
            s.publish(&cache).unwrap();
            s.push(500, "Snapshot");
            s.push(29000, "Main");
            s.push(28000, "Pulse");
            s.publish(&cache).unwrap();
            let file = cache.join(FILE);
            assert_eq!(
                fs::metadata(&file).unwrap().permissions().mode() & 0o777,
                0o600
            );
            assert_eq!(fs::read(file).unwrap(), serde_json::to_vec(&s).unwrap());
            assert_eq!(fs::read(interrupted).unwrap(), b"unrelated");
            assert_eq!(fs::read(old_name).unwrap(), b"previous");
            // Opt into the cross-language check on hosts with the frontend toolchain.
            if std::env::var_os("CHECK_STALL_REPORT").is_some() {
                let output = std::process::Command::new("node")
                    .arg("../scripts/stall-report.mjs")
                    .env("HOME", &home)
                    .output()
                    .unwrap();
                assert!(output.status.success());
                let text = String::from_utf8(output.stdout).unwrap();
                assert!(text.contains("29500ms") && text.contains("500 Snapshot"));
                assert!(text.contains("main lag 1000ms | UI lag 2000ms"));
            }
            fs::remove_dir_all(home).unwrap();
        }

        #[test]
        fn only_ui_markers_are_admitted_and_heartbeats_never_evict_stages() {
            let catalog: Catalog = serde_json::from_str(MARKS).unwrap();
            for bad in [
                "null",
                "123",
                r#""private""#,
                r#""Infer""#,
                r#"{"Stop":null}"#,
            ] {
                assert_eq!(catalog.parse_ui(bad), None);
            }
            assert!(catalog.allows(catalog.parse_ui(r#""Target""#).unwrap()));
            assert!(!catalog.allows("private"));
            let mut trace = Snapshot::default();
            for i in 0..100 {
                trace.push(i, "Stt");
            }
            trace.push(100, "Target");
            for i in 101..500 {
                trace.push(i, "Pulse");
                trace.push(i, "Main");
            }
            assert_eq!(trace.events.len(), 96);
            assert_eq!(trace.events.back(), Some(&(100, "Target")));
            assert_eq!((trace.main, trace.ui), (Some(499), Some(499)));
        }
    }
}
