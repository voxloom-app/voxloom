use super::*;
use serde_json::json;
use std::{fs, path::PathBuf};
use tauri::test::{mock_builder, mock_context, noop_assets, MockRuntime};
use tauri_plugin_updater::{Update, UpdaterExt};

struct Sandbox(PathBuf);
impl Sandbox {
    fn new() -> Self {
        let path = std::env::temp_dir().join(format!(
            "voxloom-updates-{}-{:?}",
            std::process::id(),
            std::thread::current().id()
        ));
        fs::create_dir(&path).unwrap();
        Self(path)
    }
    fn state(&self) -> State {
        State::new(Preferences::open(self.0.clone()).unwrap())
    }
}
impl Drop for Sandbox {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn app() -> tauri::App<MockRuntime> {
    let mut context = mock_context(noop_assets());
    context.package_info_mut().version = "1.0.0".parse().unwrap();
    context.config_mut().plugins.0.insert(
        "updater".into(),
        json!({
            "pubkey": "test", "requireSignedVersion": true, "allowDowngrades": false,
            "endpoints": ["https://example.invalid/manifest"]
        }),
    );
    let app = mock_builder().build(context).unwrap();
    assert!(crate::updater::register(app.handle()).unwrap());
    app
}

// Policy-only fixture. Never install it or start a network thread.
fn offer(app: &AppHandle<MockRuntime>, version: &str) -> Update {
    let file = json!({"url":"https://example.invalid/archive", "signature":"test"});
    app.updater()
        .unwrap()
        .restore_update(json!({
            "version":version, "notes":"\u{202e}Notes <b>",
            "platforms":{"darwin-aarch64":file,"darwin-x86_64":file}
        }))
        .unwrap()
        .unwrap()
}

#[test]
fn persisted_checks_opt_out_and_per_version_dismissals() {
    let dir = Sandbox::new();
    let app = app();
    let mut s = dir.state();
    assert!(Preferences::open(dir.0.clone()).is_err());
    assert!(matches!(s.check(false, 100), Ok(Job::Check)));
    assert!(s.check(false, 101).is_err());
    s.checked(Err(()));
    assert_eq!(s.phase, Phase::CheckFailed);
    drop(s);
    let mut s = dir.state();
    for now in [1, 100, 86_499] {
        assert!(s.check(false, now).is_err());
    }
    s.check(false, 86_500).unwrap();
    s.action("disable", None, 86_501).unwrap();
    s.checked(Ok(Some(offer(app.handle(), "2.0.0"))));
    assert_eq!(s.phase, Phase::Idle);
    drop(s);
    let mut s = dir.state();
    assert!(s.check(false, 200_000).is_err());
    for v in ["2.0.0", "2.0.1"] {
        s.action("check", None, 200_001).unwrap();
        s.checked(Ok(Some(offer(app.handle(), v))));
        assert_eq!(s.phase, Phase::Available);
        s.action("dismiss", Some(v), 200_002).unwrap();
    }
    s.action("enable", None, 200_003).unwrap();
    drop(s);
    let mut s = dir.state();
    for (time, v) in [(300_000, "2.0.1"), (400_000, "2.0.0")] {
        s.check(false, time).unwrap();
        s.checked(Ok(Some(offer(app.handle(), v))));
        assert_eq!(s.phase, Phase::Idle);
    }
    s.check(true, 400_001).unwrap();
    s.checked(Ok(Some(offer(app.handle(), "2.0.0"))));
    assert_eq!(s.phase, Phase::Available);
    s.check(false, 500_000).unwrap();
    s.checked(Ok(Some(offer(app.handle(), "2.0.2"))));
    assert_eq!(s.phase, Phase::Available);
}

#[test]
fn malformed_preferences_do_not_reset_consent_or_overwrite() {
    let dir = Sandbox::new();
    let path = dir.0.join("updates-v1.json");
    for data in [
        "{",
        "{}",
        r#"{"automatic":true,"dismissed":[],"future":true}"#,
    ] {
        fs::write(&path, data).unwrap();
        assert!(Preferences::open(dir.0.clone()).is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), data);
    }
}

fn ready(app: &AppHandle<MockRuntime>, dir: &Sandbox) -> State {
    let mut s = dir.state();
    s.check(false, 100).unwrap();
    s.checked(Ok(Some(offer(app, "2.0.0"))));
    let view = serde_json::to_value(s.view()).unwrap();
    assert_eq!(view["notes"], "Notes <b>");
    assert!(!view.to_string().contains("example.invalid"));
    let v = Some("2.0.0");
    for (cmd, version) in [
        ("download", None),
        ("download", Some("9.9.9")),
        ("restart", v),
        ("later", v),
        ("install", v),
    ] {
        assert!(s.action(cmd, version, 101).is_err());
    }
    assert!(matches!(s.action("download", v, 102), Ok(Job::Download(_))));
    assert!(s.action("download", v, 103).is_err());
    assert!(s.check(true, 104).is_err());
    s.downloaded(Err(()));
    assert_eq!(s.phase, Phase::DownloadFailed);
    assert!(s.on_exit().is_err());
    assert!(matches!(s.action("download", v, 105), Ok(Job::Download(_))));
    s.downloaded(Ok(vec![1, 2, 3]));
    assert_eq!(s.phase, Phase::Ready);
    assert!(s.on_exit().is_err());
    s
}

#[test]
fn recording_and_overlapping_audio_hold_restart_through_insertion() {
    let dir = Sandbox::new();
    let app = app();
    let h = app.handle();
    assert!(update_status(h.clone()).is_none());
    assert!(update_action(h.clone(), "check".into(), None).is_err());
    assert!(begin(h).unwrap().is_none());
    h.manage(Center(Mutex::new(ready(h, &dir))));
    let capture = begin(h).unwrap().unwrap();
    let center = h.state::<Center>();
    let restart = || center.lock().action("restart", Some("2.0.0"), 110);
    assert!(restart().is_err());
    capture.handoff("first", 1, || true);
    drop(capture);
    assert!(restart().is_err());
    let second = begin(h).unwrap().unwrap();
    second.handoff("second", 2, || true);
    drop(second);
    finish(h, "first");
    finish(h, "first");
    assert!(restart().is_err());
    let paste = begin(h).unwrap().unwrap();
    finish(h, "second");
    assert!(restart().is_err());
    drop(paste);
    assert!(matches!(restart(), Ok(Job::Install(_, bytes)) if bytes == [1,2,3]));
    assert!(begin(h).is_err());
    assert!(restart().is_err());
    assert!(center.lock().on_exit().is_err());
}

#[test]
fn lost_page_retires_its_buffers_but_never_an_active_delivery() {
    let dir = Sandbox::new();
    let a = app();
    let h = a.handle();
    h.manage(Center(Mutex::new(ready(h, &dir))));
    let center = h.state::<Center>();
    let capture = begin(h).unwrap().unwrap();
    capture.handoff("lost", 1, || true);
    drop(capture);
    let delivery = begin(h).unwrap().unwrap();
    center.lock().action("later", Some("2.0.0"), 111).unwrap();
    retire_main(h, "settings");
    assert_eq!(center.lock().buffers.len(), 1);
    retire_main(h, "main");
    assert!(center.lock().buffers.is_empty());
    assert_eq!(center.lock().phase, Phase::Ready);
    assert!(center.lock().action("restart", Some("2.0.0"), 112).is_err());
    drop(delivery);
    assert!(!center.lock().busy());
    assert!(center.lock().on_exit().is_err());
    let next = begin(h).unwrap().unwrap();
    next.handoff("new", 2, || true);
    drop(next);
    finish(h, "lost");
    assert!(center.lock().busy());
    finish(h, "new");
    assert!(matches!(
        center.lock().action("restart", Some("2.0.0"), 113),
        Ok(Job::Install(_, _))
    ));
}

#[test]
fn failed_emit_and_late_stop_cannot_strand_an_update() {
    let dir = Sandbox::new();
    let a = app();
    let h = a.handle();
    h.manage(Center(Mutex::new(ready(h, &dir))));
    let center = h.state::<Center>();
    let first = begin(h).unwrap().unwrap();
    first.handoff("dropped", 1, || false);
    drop(first);
    assert!(!center.lock().busy());
    let second = begin(h).unwrap().unwrap();
    retire_main(h, "main");
    second.handoff("late", 2, || true);
    drop(second);
    assert!(!center.lock().busy());
    let third = begin(h).unwrap().unwrap();
    retire_main(h, "main");
    adopt(h, || {
        Some(crate::CaptureStatus {
            generation: 3,
            request_id: "current".into(),
            mode: crate::capture::coordinator::CaptureMode::Full,
        })
    });
    third.handoff("adopted", 3, || true);
    drop(third);
    assert!(center.lock().busy());
    finish(h, "adopted");
    assert!(!center.lock().busy());
}

#[test]
fn a_cancelled_capture_or_abnormal_exit_cannot_arm_a_quit_install() {
    let dir = Sandbox::new();
    let app = app();
    let h = app.handle();
    h.manage(Center(Mutex::new(ready(h, &dir))));
    let center = h.state::<Center>();
    let later = || center.lock().action("later", Some("2.0.0"), 110).unwrap();
    later();
    disarm(h, true);
    assert_eq!(center.lock().phase, Phase::Later);
    let activity = begin(h).unwrap();
    disarm(h, true);
    drop(activity);
    assert!(center.lock().on_exit().is_err());
    later();
    disarm(h, false);
    assert!(center.lock().on_exit().is_err());
}

#[test]
fn last_window_close_is_not_an_explicit_clean_quit() {
    let dir = Sandbox::new();
    let app = app();
    let h = app.handle();
    h.manage(Center(Mutex::new(ready(h, &dir))));
    let center = h.state::<Center>();
    let later = || center.lock().action("later", Some("2.0.0"), 110).unwrap();

    later();
    disarm(h, true); // Idle main close; a hidden overlay may keep the app alive.
    assert_eq!(center.lock().phase, Phase::Later);
    exit_requested(h, None); // Last window destroyed.
    assert!(center.lock().on_exit().is_err());

    later();
    exit_requested(h, Some(1));
    assert!(center.lock().on_exit().is_err());
    later();
    let activity = begin(h).unwrap();
    exit_requested(h, Some(0));
    drop(activity);
    assert!(center.lock().on_exit().is_err());

    later();
    exit_requested(h, Some(0));
    assert!(matches!(center.lock().on_exit(), Ok(Job::Install(_, _))));
}

#[test]
fn later_is_only_claimed_once_on_an_idle_exit() {
    let dir = Sandbox::new();
    let app = app();
    let mut s = ready(app.handle(), &dir);
    assert!(matches!(
        s.action("later", Some("2.0.0"), 110),
        Ok(Job::None)
    ));
    s.workers += 1;
    assert!(s.on_exit().is_err());
    assert!(s.check(false, 900_000).is_err());
    s.workers -= 1;
    assert_eq!(s.phase, Phase::Later);
    assert!(matches!(s.on_exit(), Ok(Job::Install(_, _))));
    assert!(s.on_exit().is_err());
}

#[test]
fn menu_joins_automatic_check_and_recovers_dismissed_offer() {
    let dir = Sandbox::new();
    let a = app();
    let h = a.handle();
    let _window =
        tauri::WebviewWindowBuilder::new(&a, "main", tauri::WebviewUrl::App("index.html".into()))
            .build()
            .unwrap();
    let mut state = dir.state();
    state.check(true, 1).unwrap();
    state.checked(Ok(Some(offer(h, "2.0.0"))));
    state.action("dismiss", Some("2.0.0"), 2).unwrap();
    h.manage(Center(Mutex::new(state)));
    let center = h.state::<Center>();
    for n in 1..=3 {
        assert!(matches!(
            center.lock().check(false, 100_000 * n),
            Ok(Job::Check)
        ));
        menu(h);
        let mut s = center.lock();
        assert_eq!(serde_json::to_value(s.view()).unwrap()["manual"], true);
        assert!(s.check(true, 100_000 * n + 1).is_err());
        s.checked(match n {
            1 => Ok(None),
            2 => Err(()),
            _ => Ok(Some(offer(h, "2.0.0"))),
        });
        assert_eq!(
            s.phase,
            [Phase::Current, Phase::CheckFailed, Phase::Available][n as usize - 1]
        );
    }
}

#[test]
fn manual_join_after_opt_out_does_not_resume_scheduling() {
    let dir = Sandbox::new();
    let a = app();
    let mut s = dir.state();
    s.check(false, 100).unwrap();
    s.action("disable", None, 101).unwrap();
    assert!(matches!(s.action("check", None, 102), Ok(Job::None)));
    s.checked(Ok(Some(offer(a.handle(), "2.0.0"))));
    assert_eq!(s.phase, Phase::Available);
    assert!(s.check(false, 200_000).is_err());
}
